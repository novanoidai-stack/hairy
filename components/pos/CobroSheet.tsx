import { useEffect, useMemo, useState, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import qrcode from 'qrcode-generator';
import { supabase, SUPABASE_URL } from '@/lib/supabase';
import { getUserProfile } from '@/lib/auth';
import { identidadActiva } from '@/lib/identidadActiva';
import { mensajeDeError } from '@/lib/errores';
import { useLectorCodigoBarras } from '@/lib/hooks/useLectorCodigoBarras';
import { usePerfil } from '@/lib/hooks/usePerfil';
import {
  algoHecho, aTiempo, avanzar, citasCobradas, cobroPara, cobrosHechos, nadaCobrado, parte, redondo, repartirTicket, SIN_RED, yaCobrado,
  type Intento, type Llamada, type Parte,
} from '@/lib/caja/intentoCobro';
import { calcularTicket, repartoMixto } from '@/lib/caja/ticket';
import { nuevaClave } from '@/lib/clave';
import { avisarCobroAbierto, avisarCobroHecho } from '@/lib/club/avisoCobro';
import { fichasDeVenta } from '@/lib/club/cuentas';
import { fichas } from '@/lib/club/textos';
import { olvidarClub, useClub } from '@/lib/club/useClub';
import { fraseDeVale, type ValeConDueno } from '@/lib/club/vales';
import { aCentimos, centimosATexto, formatEUR } from '@/lib/dinero';
import { urlSuelta } from '@/lib/negocio/enlaces';
import { useDireccion } from '@/lib/negocio/miNegocio';
import { avisoAlVender } from '@/lib/tienda/apartados';
import { useApartadosAlVender } from '@/lib/tienda/useTienda';
import { Ionicons } from '@expo/vector-icons';
import {
  Aviso, Boton, Campo, Enlace, Entrada, Fila, Hoja, Interruptor, Lista, Pliegue, Segmento, Selector,
} from '@/components/numeros/kit.web';
import { useValesDelCobro } from '@/components/club/valesDelCobro.web';
import { CuerpoAMedias, PieAMedias } from './CobroAMedias.web';
import { SelectorCatalogo, type ItemCatalogo, type TipoCatalogo } from './SelectorCatalogo';
import { BuscaClienta, type ClientaElegida } from './BuscaClienta.web';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

export type CobroMetodo = 'efectivo' | 'datafono' | 'bizum' | 'mixto';

interface AlCerrar {
  /** `dudoso`: se ha cerrado sin saber si se cobro. Quien la abre vuelve a leer lo suyo. */
  onClose: (dudoso?: boolean) => void;
  /** Lo cobrado, y que citas han quedado cobradas: si se corta la red pueden no ser todas las pedidas. */
  onSuccess: (cobroIds: string[], citasCobradas: string[]) => void;
}

interface CobroSheetCitaProps extends AlCerrar {
  mode: 'cita';
  // Una cita (ficha de cita) o varias (cobro multiple desde Caja).
  citaIds: string[];
  // Pendiente ya neto de señal (lo calcula el caller, igual para 1 o N citas).
  pendienteCents: number;
  // Señal ya pagada (informativa); si es 0 no se muestra la linea.
  senalCents?: number;
  titulo?: string;
  subtitulo?: string;
  // Color de la categoria del servicio cobrado (punto junto al subtitulo). Opcional.
  subtituloColor?: string;
  // Render embebido (sin overlay), p.ej. en la pestaña Pagos de la ficha de cita.
  inline?: boolean;
  // Lineas precargadas (productos elegidos en la pestaña Productos de la cita).
  // `tipo` es opcional por compatibilidad: quien no lo manda esta pasando
  // productos, que es lo unico que se podia adjuntar antes.
  lineasIniciales?: Array<{
    nombre: string;
    precio: string;
    cantidad: string;
    ref_id?: string;
    tipo?: TipoCatalogo;
  }>;
  // Producto que encaja con el servicio. Lo elige lib/upsellCandidato, sin IA y sin esperas.
  sugerencia?: { id: string; nombre: string; precio_cents: number } | null;
}

interface CobroSheetWalkinProps extends AlCerrar {
  mode: 'walkin';
  // Venta sin cita. Vacia, o ya con lo que se lleva: un producto apartado en la web, por ejemplo.
  titulo?: string;
  lineasIniciales?: CobroSheetCitaProps['lineasIniciales'];
  clientaInicial?: ClientaElegida | null;
  // El apartado de la web que se esta cobrando: ese no avisa de que alguien lo tiene apartado.
  apartadoId?: string;
}

interface CobroSheetPresupuestoProps extends AlCerrar {
  mode: 'presupuesto';
  // Cobro de un presupuesto aceptado: las lineas salen del propio presupuesto
  // (RPC crear_cobro_desde_presupuesto). pendienteCents = total del presupuesto.
  presupuestoId: string;
  pendienteCents: number;
  titulo?: string;
  subtitulo?: string;
  subtituloColor?: string;
}

type CobroSheetProps = CobroSheetCitaProps | CobroSheetWalkinProps | CobroSheetPresupuestoProps;

const METODOS: Array<[CobroMetodo, string]> = [
  ['efectivo', 'Efectivo'],
  ['datafono', 'Tarjeta'],
  ['bizum', 'Bizum'],
];

const TEXTO_METODO: Record<CobroMetodo, string> = {
  efectivo: 'en efectivo',
  datafono: 'con tarjeta',
  bizum: 'por Bizum',
  mixto: 'dividido',
};

// El metodo con el que se cobro la ultima vez: asi casi siempre basta un toque. Se guarda por
// dispositivo porque cada mostrador tiene su costumbre.
const CLAVE_METODO = 'mecha.caja.metodo';
function metodoRecordado(): CobroMetodo {
  try {
    const v = window.localStorage.getItem(CLAVE_METODO);
    return v === 'datafono' || v === 'bizum' ? v : 'efectivo';
  } catch {
    return 'efectivo';
  }
}
function recordarMetodo(m: CobroMetodo) {
  if (m === 'mixto') return;
  try { window.localStorage.setItem(CLAVE_METODO, m); } catch { /* sin almacenamiento se pregunta cada vez */ }
}

interface LineaWalkin {
  nombre: string;
  precio: string;
  cantidad: string;
  // Producto del catalogo al que corresponde la linea, si lo hay. Ya se venia
  // rellenando al elegir del selector; faltaba declararlo.
  ref_id?: string;
  // Que es esta linea. Viaja hasta cobro_lineas.tipo, de donde Informes saca el
  // desglose de ingresos por servicio y el registro de productos vendidos. Antes
  // el servidor lo DEDUCIA ("trae ref_id => es producto"), que era cierto solo
  // mientras el selector cargaba unicamente productos.
  tipo: TipoCatalogo;
}

// Etiqueta corta por tipo para la fila del ticket. 'suplemento' es como se
// llama un add-on en cobro_lineas; al usuario se le dice "Extra".
const ETIQUETA_TIPO: Record<TipoCatalogo, string> = {
  servicio: 'Servicio',
  producto: 'Producto',
  suplemento: 'Extra',
};

// Detalle de cada cita del ticket: hace falta para poder corregir el importe
// LINEA A LINEA cuando se cobran varias a la vez (antes solo se podia con una).
interface CitaCobrable {
  id: string;
  nombre: string;
  // Precio de catalogo del servicio, BRUTO de señal (es lo que espera el RPC
  // en p_base_cents: la señal la descuenta el mismo).
  precioCents: number;
  senalCents: number;
  // De quien es y que servicio lleva, para saber que vales del club caben. Null tambien si no se pudo leer.
  clienteId: string | null;
  clienteNombre: string | null;
  servicioId: string | null;
}

// Una relacion de Supabase llega como objeto o como array segun la cardinalidad
// que infiera PostgREST. Se normaliza en un sitio en vez de en cada uso.
const relacionUnica = <X,>(v: X | X[] | null | undefined): X | null =>
  Array.isArray(v) ? (v[0] ?? null) : (v ?? null);

const SENAL_PAGADA = ['completado', 'pagado', 'succeeded', 'paid'];

const soloCifras = (s: string) => s.replace(/[^0-9.,]/g, '');
const aCents = (s: string) => Math.max(0, aCentimos(s) ?? 0);
const unidadesDe = (l: { cantidad: string }) => Math.max(1, parseInt(l.cantidad, 10) || 1);

// Motor de cobro unico (POS-0/1/1.5): usado desde la ficha de cita, desde Caja
// (cobro de pendientes) y desde el cobro rapido/walk-in de Caja. El caso "cita"
// llama a `crear_cobro_desde_cita` (descuenta señal, valida negocio/estado); el
// caso "walkin" llama a `crear_cobro_walkin` (lineas libres, sin cita).
export function CobroSheet(props: CobroSheetProps) {
  const { onClose, onSuccess } = props;
  const isWalkin = props.mode === 'walkin';
  const inline = (props as { inline?: boolean }).inline === true;

  const [metodo, setMetodo] = useState<CobroMetodo>(metodoRecordado);
  const [efectivoSplit, setEfectivoSplit] = useState(''); // parte en efectivo cuando metodo='mixto'
  const [descuento, setDescuento] = useState('');
  // El descuento puede ser importe fijo (€) o porcentaje sobre lo pendiente.
  const [descuentoTipo, setDescuentoTipo] = useState<'eur' | 'pct'>('eur');
  const [propina, setPropina] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [bonoDisponible, setBonoDisponible] = useState<any>(null);
  const [usarBono, setUsarBono] = useState(false);
  const qc = useQueryClient();
  const perfil = usePerfil();
  const direccion = useDireccion(perfil?.negocio_id);
  const club = useClub();

  // Lo que se ensenaba del cobro anterior se quita: ya se esta cobrando otro.
  useEffect(() => { avisarCobroAbierto(); }, []);

  // --- Tarjeta Regalo ---
  const [trCodigo, setTrCodigo] = useState('');
  const [trBuscando, setTrBuscando] = useState(false);
  interface TarjetaRegaloInfo { id: string; saldo_actual_cents: number; codigo: string; fecha_caducidad: string | null }
  const [trTarjeta, setTrTarjeta] = useState<TarjetaRegaloInfo | null>(null);
  const [trUsarSaldo, setTrUsarSaldo] = useState(false);

  const buscarTarjetaRegalo = async () => {
    if (!trCodigo.trim()) return;
    setTrBuscando(true);
    setError('');
    try {
      const profile = await getUserProfile();
      if (!profile?.negocio_id) { setError('No autorizado'); return; }
      const { data, error: dbErr } = await supabase
        .from('tarjetas_regalo')
        .select('id, saldo_actual_cents, codigo, fecha_caducidad')
        .eq('negocio_id', profile.negocio_id)
        .eq('codigo', trCodigo.trim().toUpperCase())
        .maybeSingle();
      if (dbErr) throw dbErr;
      const tarjeta = data as TarjetaRegaloInfo | null;
      const no = !tarjeta ? 'No hay ninguna tarjeta regalo con ese código.'
        : tarjeta.saldo_actual_cents <= 0 ? 'Esa tarjeta regalo ya no tiene saldo.'
          : tarjeta.fecha_caducidad && new Date(tarjeta.fecha_caducidad) < new Date() ? 'Esa tarjeta regalo ha caducado.' : '';
      if (no) { setError(no); setTrTarjeta(null); return; }
      setTrTarjeta(tarjeta);
      setTrUsarSaldo(true);
    } catch (e) {
      setError(mensajeDeError(e, 'No se ha podido buscar la tarjeta. Prueba otra vez.'));
    } finally {
      setTrBuscando(false);
    }
  };

  // --- Cobro online por QR de mostrador (solo mode='cita', 1 cita): genera un enlace de
  // pago del total; el cliente escanea y paga (Bizum/tarjeta/Apple/Google Pay). El webhook
  // concilia el cobro en el libro. Ver iniciar_cobro_online / /app/pagar/[token]. ---
  const [qrEnlace, setQrEnlace] = useState('');
  const [qrBusy, setQrBusy] = useState(false);
  const [qrCopiado, setQrCopiado] = useState(false);
  const qrSvg = useMemo(() => {
    if (!qrEnlace) return '';
    try {
      const qr = qrcode(0, 'M');
      qr.addData(qrEnlace);
      qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch { return ''; }
  }, [qrEnlace]);

  // --- Lineas libres del ticket + profesional opcional (comision) ---
  const [lineas, setLineas] = useState<LineaWalkin[]>(() => {
    const iniciales = (props as { lineasIniciales?: CobroSheetCitaProps['lineasIniciales'] }).lineasIniciales ?? [];
    return iniciales.map((l) => ({
      ...l,
      // Sin tipo declarado se mantiene la regla vieja: con ref_id era producto.
      tipo: l.tipo ?? (l.ref_id ? 'producto' : 'servicio'),
    }));
  });
  const [lineaNombre, setLineaNombre] = useState('');
  const [lineaPrecio, setLineaPrecio] = useState('');
  const [profesionalId, setProfesionalId] = useState('');
  const [profesionales, setProfesionales] = useState<Array<{ id: string; nombre: string }>>([]);
  // Cliente en la venta suelta: opcional, pero sin el la venta queda anonima y
  // no hay forma de saber quien compro que (ni de contarlo en su ficha ni en el
  // registro de productos vendidos). El RPC ya aceptaba p_cliente_id; era el
  // formulario el que nunca lo mandaba.
  const [clienta, setClienta] = useState<ClientaElegida | null>(props.mode === 'walkin' ? props.clientaInicial ?? null : null);

  // Los productos siguen aparte del catalogo unificado porque el lector de
  // codigo de barras necesita `codigo_barras`, que solo tienen ellos.
  const [productos, setProductos] = useState<Array<{ id: string; nombre: string; categoria: string; precio: number; codigo_barras?: string | null; enLaWeb: boolean }>>([]);
  // Catalogo del selector: productos + servicios + extras en una sola lista.
  const [catalogo, setCatalogo] = useState<ItemCatalogo[]>([]);
  const [catalogoCargando, setCatalogoCargando] = useState(true);
  const [selectorAbierto, setSelectorAbierto] = useState(false);

  useEffect(() => {
    if (props.mode !== 'walkin' && props.mode !== 'cita') return;
    (async () => {
      const profile = await getUserProfile();
      if (!profile?.negocio_id) { setCatalogoCargando(false); return; }
      const { data } = await supabase
        .from('profesionales')
        .select('id, nombre')
        .eq('negocio_id', profile.negocio_id)
        .eq('activo', true)
        .order('nombre');
      setProfesionales(data ?? []);
      // Salon con un solo correo: el cobro se apunta por defecto a quien esta
      // atendiendo (la persona identificada en el dispositivo), no al jefe.
      // Se puede cambiar a mano en el desplegable, como siempre.
      const identidad = identidadActiva(profile.negocio_id);
      if (identidad?.profesionalId && (data ?? []).some((p) => p.id === identidad.profesionalId)) {
        setProfesionalId((prev) => prev || identidad.profesionalId!);
      }
      // Las tres patas del catalogo, en paralelo. Los add-ons se piden TODOS los
      // del salon (no los de un servicio concreto): aqui se venden sueltos, asi
      // que el cargador por servicio del contrato 1 no aplica a esta consulta.
      const [prodsRes, srvsRes, addsRes] = await Promise.all([
        supabase
          .from('productos')
          .select('id, nombre, categoria, precio_cents, codigo_barras, escaparate')
          .eq('negocio_id', profile.negocio_id)
          .eq('activo', true)
          .order('nombre'),
        supabase
          .from('servicios')
          .select('id, nombre, categoria, precio, duracion_activa_min')
          .eq('negocio_id', profile.negocio_id)
          .eq('activo', true)
          .order('nombre'),
        supabase
          .from('service_addons')
          .select('id, nombre, precio')
          .eq('negocio_id', profile.negocio_id)
          .eq('activo', true)
          .order('nombre'),
      ]);
      // Sin catalogo se sigue pudiendo cobrar a mano, pero hay que decirlo: un
      // selector vacio en silencio parece "este salon no tiene servicios".
      const fallo = prodsRes.error ?? srvsRes.error ?? addsRes.error;
      if (fallo) setError(mensajeDeError(fallo, 'No se ha podido cargar el catálogo.'));

      const prods = prodsRes.data ?? [];
      setProductos(
        prods.map((p) => ({
          id: p.id,
          nombre: p.nombre,
          categoria: p.categoria || 'general',
          precio: p.precio_cents / 100,
          codigo_barras: p.codigo_barras ?? null,
          enLaWeb: !!p.escaparate,
        })),
      );
      setCatalogo([
        ...(srvsRes.data ?? []).map((s): ItemCatalogo => ({
          id: s.id,
          tipo: 'servicio',
          nombre: s.nombre,
          categoria: s.categoria || 'general',
          precioCents: Math.round(Number(s.precio ?? 0) * 100),
          duracionMin: s.duracion_activa_min ?? undefined,
        })),
        ...prods.map((p): ItemCatalogo => ({
          id: p.id,
          tipo: 'producto',
          nombre: p.nombre,
          categoria: p.categoria || 'general',
          precioCents: p.precio_cents,
        })),
        ...(addsRes.data ?? []).map((a): ItemCatalogo => ({
          id: a.id,
          tipo: 'suplemento',
          nombre: a.nombre,
          categoria: 'extras',
          precioCents: Math.round(Number(a.precio ?? 0) * 100),
        })),
      ]);
      setCatalogoCargando(false);
    })();
  }, [props.mode]);

  useEffect(() => {
    if (props.mode !== 'cita') return;
    if (props.citaIds.length !== 1) return;
    (async () => {
      try {
        const { data: cita } = await supabase.from('citas').select('cliente_id, servicio_id').eq('id', props.citaIds[0]).single();
        if (!cita?.cliente_id || !cita?.servicio_id) return;
        const { data: bonos } = await supabase.from('bonos')
          .select('*')
          .eq('cliente_id', cita.cliente_id)
          .eq('servicio_id', cita.servicio_id)
          .eq('estado', 'activo')
          .gt('sesiones_disponibles', 0)
          .order('created_at', { ascending: true })
          .limit(1);
        if (bonos && bonos.length > 0) {
          setBonoDisponible(bonos[0]);
        }
      } catch (err) {}
    })();
  }, [props.mode, 'citaIds' in props ? props.citaIds.join(',') : null]);

  // --- Desglose por cita: quien cobra ve UNA fila por servicio, con su precio,
  // y puede corregir cada una. Antes se cobraban N citas contra un unico numero
  // agregado y por eso la correccion estaba capada a citaIds.length === 1. ---
  const [citasDetalle, setCitasDetalle] = useState<CitaCobrable[]>([]);
  const [detalleFallo, setDetalleFallo] = useState(false);
  useEffect(() => {
    if (props.mode !== 'cita') return;
    (async () => {
      const { data, error: dbErr } = await supabase
        .from('citas')
        .select('id, cliente_id, servicio_id, clientes(nombre), servicios(nombre, precio), pagos(tipo, importe_cents, estado)')
        .in('id', props.citaIds);
      if (dbErr || !data) { setDetalleFallo(true); return; }
      type FilaCita = {
        id: string;
        cliente_id: string | null;
        servicio_id: string | null;
        clientes: { nombre: string | null } | Array<{ nombre: string | null }> | null;
        servicios: { nombre: string | null; precio: number | null } | Array<{ nombre: string | null; precio: number | null }> | null;
        pagos: Array<{ tipo: string | null; importe_cents: number | null; estado: string | null }> | null;
      };
      const filas = data as unknown as FilaCita[];
      // Se respeta el orden en que las paso el caller, no el que devuelva la BD.
      const porId = new Map(filas.map((f) => [f.id, f]));
      setCitasDetalle(
        props.citaIds.flatMap((id) => {
          const f = porId.get(id);
          if (!f) return [];
          const srv = relacionUnica(f.servicios);
          return [{
            id,
            nombre: srv?.nombre || 'Servicio',
            precioCents: Math.round(Number(srv?.precio ?? 0) * 100),
            senalCents: (f.pagos ?? [])
              .filter((p) => p.tipo === 'senal' && SENAL_PAGADA.includes(p.estado ?? ''))
              .reduce((s, p) => s + (p.importe_cents ?? 0), 0),
            clienteId: f.cliente_id,
            clienteNombre: relacionUnica(f.clientes)?.nombre ?? null,
            servicioId: f.servicio_id,
          }];
        }),
      );
      setDetalleFallo(false);
    })();
  }, [props.mode, props.mode === 'cita' ? props.citaIds.join(',') : '']);

  // --- Edicion del importe antes de cobrar: el dueño ajusta lo que se cobra de
  // verdad (el extra "vale 12 EUR" pero hoy toca otra cosa). El importe final
  // viaja como p_base_cents y queda auditado en cobros y cobro_lineas, de donde
  // leen caja e informes.
  //
  // Se levantan los dos limites que lo escondian:
  //  - citaIds.length === 1 -> ahora hay una fila por cita y cada una se corrige
  //    por separado, que es lo unico que puede significar "editar N importes".
  //  - venta suelta -> ahi no hay "base": cada linea del ticket es editable.
  // Queda EL TERCERO a proposito: con bono el servicio lo cubre el bono y sigue
  // valiendo 0 EUR. Editable si es lo demas del ticket. Decision de producto del
  // 6 sep 2026: corregir el importe no puede significar "pago Y gasto sesion". ---
  const puedeEditarBase = props.mode === 'cita' && !usarBono;
  // Importe corregido por cita (centimos, BRUTO de señal). Sin entrada = precio
  // de catalogo, y el RPC ni recibe p_base_cents.
  const [basesPorCita, setBasesPorCita] = useState<Record<string, number>>({});
  const [editandoCita, setEditandoCita] = useState<string | null>(null);
  const [baseInput, setBaseInput] = useState('');

  // --- Add-ons de la cita(s): solo dinero (no ocupan agenda desde 2026-09-01),
  // pero hay que cobrarlos. El RPC los suma server-side; aqui solo se muestran
  // para que el total del ticket cuadre con lo que ve el usuario. ---
  const [addonsCita, setAddonsCita] = useState<Array<{ citaId: string; nombre: string; precio: number }>>([]);
  useEffect(() => {
    if (props.mode !== 'cita') return;
    (async () => {
      try {
        const { data } = await supabase
          .from('cita_addons')
          .select('cita_id, service_addons(nombre, precio)')
          .in('cita_id', props.citaIds);
        setAddonsCita(
          (data ?? []).flatMap((ca: any) => (ca.service_addons ? [{ ...ca.service_addons, citaId: ca.cita_id }] : [])),
        );
      } catch { /* mejor esfuerzo: el RPC igualmente los cobra */ }
    })();
  }, [props.mode, props.mode === 'cita' ? props.citaIds.join(',') : '']);
  const addonsCents = addonsCita.reduce((s, a) => s + Math.round(a.precio * 100), 0);

  // Elegir del catalogo mete la linea DIRECTAMENTE en el ticket: la peticion de
  // Jose era "cobrar un servicio sin escribirlo a mano", no rellenar el campo de
  // nombre por el. El precio queda editable en la propia fila.
  const elegirDelCatalogo = (item: ItemCatalogo) => {
    setLineas((prev) => {
      // Repetir el mismo articulo sube la cantidad, como hace el lector.
      const i = prev.findIndex((l) => l.ref_id === item.id && l.tipo === item.tipo);
      if (i === -1) {
        return [...prev, {
          nombre: item.nombre,
          precio: centimosATexto(item.precioCents),
          cantidad: '1',
          ref_id: item.id,
          tipo: item.tipo,
        }];
      }
      const copia = prev.slice();
      copia[i] = { ...copia[i], cantidad: String(unidadesDe(copia[i]) + 1) };
      return copia;
    });
    setSelectorAbierto(false);
  };

  // Linea suelta escrita a mano: sigue existiendo para lo que no esta en el
  // catalogo (un arreglo puntual, una consulta). Sin ref_id y por tanto sin
  // atribucion en Informes, que es justo lo que evita el selector.
  const agregarLinea = () => {
    if (!lineaNombre.trim() || aCents(lineaPrecio) <= 0) return;
    setLineas((prev) => [...prev, { nombre: lineaNombre.trim(), precio: lineaPrecio, cantidad: '1', tipo: 'servicio' }]);
    setLineaNombre('');
    setLineaPrecio('');
  };
  // Escaner de mostrador: pasar el champu por el lector lo mete en el ticket.
  // El escaner se presenta como un teclado, asi que lo que distingue una lectura
  // de alguien escribiendo es la velocidad (ver lib/pos/lectorCodigoBarras.ts).
  const [avisoEscaner, setAvisoEscaner] = useState('');
  useLectorCodigoBarras({
    activo: props.mode === 'walkin' || props.mode === 'cita',
    onCodigo: (codigo) => {
      const prod = productos.find((p) => p.codigo_barras && p.codigo_barras === codigo);
      if (!prod) {
        setAvisoEscaner(`Ese código (${codigo}) no está en ningún producto.`);
        return;
      }
      setAvisoEscaner('');
      // Si ya estaba en el ticket, sube la cantidad en vez de repetir linea.
      setLineas((prev) => {
        const i = prev.findIndex((l) => l.ref_id === prod.id && l.tipo === 'producto');
        if (i === -1) {
          return [...prev, { nombre: prod.nombre, precio: prod.precio.toString(), cantidad: '1', ref_id: prod.id, tipo: 'producto' }];
        }
        const copia = prev.slice();
        copia[i] = { ...copia[i], cantidad: String(unidadesDe(copia[i]) + 1) };
        return copia;
      });
    },
    onLecturaMala: () => setAvisoEscaner('No se ha leído bien el código. Vuelve a pasarlo.'),
  });

  const quitarLinea = (idx: number) => setLineas((prev) => prev.filter((_, i) => i !== idx));
  const cambiarCantidad = (idx: number, cantidad: string) => {
    setLineas((prev) => prev.map((l, i) => (i === idx ? { ...l, cantidad: cantidad.replace(/\D/g, '') } : l)));
  };
  // El precio de CUALQUIER linea se corrige antes de cobrar, venga del catalogo
  // o escrita a mano (peticion 2 de Jose, la parte que faltaba).
  const cambiarPrecioLinea = (idx: number, precio: string) => {
    setLineas((prev) => prev.map((l, i) => (i === idx ? { ...l, precio: soloCifras(precio) } : l)));
  };

  const apartados = useApartadosAlVender(perfil?.negocio_id, productos.some((p) => p.enLaWeb) && lineas.some((l) => l.tipo === 'producto' && l.ref_id));
  const apartadoPorOtro = (l: LineaWalkin) => (l.tipo !== 'producto' || !l.ref_id ? null : avisoAlVender(
    l.ref_id, lineas.filter((x) => x.tipo === 'producto' && x.ref_id === l.ref_id).reduce((n, x) => n + unidadesDe(x), 0),
    apartados, Date.now(), props.mode === 'walkin' ? props.apartadoId : null,
  ));

  const lineasBaseCents = lineas.reduce((s, l) => s + aCents(l.precio) * unidadesDe(l), 0);

  const pendienteBaseCents = 'pendienteCents' in props ? props.pendienteCents : 0;
  const senalCents = props.mode === 'cita' ? (props.senalCents ?? 0) : 0;

  // Filas de servicio del ticket. Si el desglose no llega (fallo de red) y solo
  // hay una cita, se sintetiza con lo que ya dio el caller: asi no se pierde la
  // correccion de importe que ya existia para el caso de una cita.
  const filasCita: CitaCobrable[] = citasDetalle.length > 0
    ? citasDetalle
    : (props.mode === 'cita' && props.citaIds.length === 1
        ? [{
            id: props.citaIds[0], nombre: props.subtitulo || 'Servicio', precioCents: pendienteBaseCents + senalCents, senalCents,
            clienteId: null, clienteNombre: null, servicioId: null,
          }]
        : []);

  const baseDeCita = (c: CitaCobrable) => basesPorCita[c.id] ?? c.precioCents;
  const addonsDeCita = (id: string) => addonsCita.reduce((s, a) => s + (a.citaId === id ? Math.round(a.precio * 100) : 0), 0);
  // Lo que queda por pagar de cada cita, como lo cuenta el servidor: su senal se descuenta de ella y nunca rebaja
  // la de al lado. Sin el desglose, vale el total que dio quien abrio la hoja.
  const quedaDe = (c: CitaCobrable) => Math.max(0, baseDeCita(c) + addonsDeCita(c.id) - c.senalCents);
  const conDesglose = props.mode === 'cita' && filasCita.length === props.citaIds.length;
  const baseEfectivaCents = conDesglose ? filasCita.reduce((s, c) => s + quedaDe(c), 0) - addonsCents : pendienteBaseCents;

  // Un cliente puede acumular decenas de citas sin cobrar (en la demo hay
  // conceptos de 14 y 27 servicios). Con tantas, una fila por cita entierra el
  // total y los botones de metodo bajo un scroll enorme. Hasta cinco se
  // enseñan; a partir de ahi, resumen y "ver desglose" para quien quiera
  // corregir una en concreto.
  const [desgloseAbierto, setDesgloseAbierto] = useState(false);
  const desgloseColapsable = filasCita.length > 5;
  const filasVisibles = desgloseColapsable && !desgloseAbierto ? [] : filasCita;

  const confirmarBase = (citaId: string) => {
    setBasesPorCita((prev) => {
      const copia = { ...prev };
      // Vaciar y confirmar = volver al precio de catalogo.
      if (!baseInput.trim()) delete copia[citaId];
      else copia[citaId] = aCents(baseInput);
      return copia;
    });
    setEditandoCita(null);
  };

  const propinaCents = aCents(propina);
  const cuenta = {
    baseCents: baseEfectivaCents,
    addonsCents,
    lineasCents: lineasBaseCents,
    descuento: aCents(descuento) / 100,
    descuentoTipo,
    propinaCents,
    usarBono,
    saldoTarjetaCents: trUsarSaldo && trTarjeta ? trTarjeta.saldo_actual_cents : 0,
  };

  // --- Vales del club. Sin club (o cobrando un presupuesto) no hay nada de esto: ni consultas, ni filas. ---
  const vales = useValesDelCobro({
    // Con el enlace de pago ya hecho, su importe no puede cambiar.
    activo: !!club && props.mode !== 'presupuesto' && !qrEnlace && (isWalkin || citasDetalle.length > 0),
    negocioId: perfil?.negocio_id ?? '',
    quien: isWalkin
      ? (clienta ? [{ id: clienta.id, nombre: clienta.nombre }] : [])
      : [...new Map(citasDetalle.flatMap((c) => (c.clienteId ? [[c.clienteId, c.clienteNombre] as const] : [])))].map(([id, nombre]) => ({ id, nombre })),
    ticket: {
      modo: isWalkin ? 'venta' : 'cita',
      citas: citasDetalle.map((c) => ({
        id: c.id, clienteId: c.clienteId, servicioId: c.servicioId, nombre: c.nombre, precioCents: baseDeCita(c), senalCents: c.senalCents,
        addonsCents: addonsDeCita(c.id),
      })),
      lineas: lineas.map((l) => ({ tipo: l.tipo, refId: l.ref_id ?? null, nombre: l.nombre, unidadCents: aCents(l.precio), cantidad: unidadesDe(l) })),
      clienteId: clienta?.id ?? null,
      descuentoCents: calcularTicket(cuenta).descuentoCents,
      usarBono,
    },
    onCliente: setClienta,
    onServicio: (v: ValeConDueno) => setLineas((prev) => [...prev, {
      nombre: catalogo.find((i) => i.tipo === 'servicio' && i.id === v.servicio_id)?.nombre ?? v.nombre,
      precio: centimosATexto(v.valor_cents), cantidad: '1', ref_id: v.servicio_id ?? undefined, tipo: 'servicio',
    }]),
  });
  const {
    descuentoCents,
    valeAplicadoCents,
    netoCents,
    tarjetaAplicadaCents: trAplicadoCents,
    totalCents,
  } = calcularTicket({ ...cuenta, valeCents: vales.deDinero?.cents });
  // El servidor no apunta una venta sin cita de cero euros. Si un vale paga el servicio entero, o solo se lleva
  // la bebida, no hay venta: se dan los vales y ya esta. Con productos no, que saldrian del local sin apuntar.
  // Lo que paga una tarjeta regalo si es venta.
  const enteroCents = netoCents + propinaCents;
  const soloVales = isWalkin && enteroCents <= 0
    && (lineas.length === 0 ? vales.entregar.length > 0 : vales.deDinero !== null && !lineas.some((l) => l.tipo === 'producto'));
  // Split efectivo+datafono (solo cobro de 1 cita). El datafono es el resto: siempre cuadra.
  const puedeMixto = props.mode === 'cita' && props.citaIds.length === 1;
  const { efectivoCents: efectivoSplitCents, datafonoCents: datafonoSplitCents } =
    repartoMixto(totalCents, aCents(efectivoSplit));

  const lineasPayload = lineas.map((l) => ({
    nombre: l.nombre,
    precio_cents: aCents(l.precio),
    cantidad: unidadesDe(l),
    ref_id: l.ref_id,
    tipo: l.tipo,
  }));

  // Un cobro que se ha quedado a medias. Mientras lo haya, en vez del ticket se ve como va y que falta.
  const [intento, setIntento] = useState<Intento | null>(null);
  const enviandoRef = useRef(false);
  const terminadoRef = useRef(false);
  const abiertaRef = useRef(true);

  // Sin pantalla de exito: cobrar es lo frecuente y esa pantalla era un tercer toque. Quien abre la
  // hoja confirma con su propio aviso. Con club, ademas, CobroHecho ensena lo que se ha ganado.
  const terminar = async (i: Intento) => {
    if (terminadoRef.current) return;
    terminadoRef.current = true;
    const ids = cobrosHechos(i);
    const fallos = await vales.entregarCon((v) => cobroPara(i, v.cliente_id));
    recordarMetodo(metodo);
    if (club) {
      void olvidarClub(qc);
      avisarCobroHecho({ ids, fallos });
    }
    onSuccess(ids, citasCobradas(i));
  };

  // Que se cobra y con que llamadas. La primera lleva los productos, la propina y el vale: con varias citas es la
  // del vale. Se monta una vez y al reintentar van las mismas, que es lo que impide cobrar dos veces.
  const montarIntento = (): Intento => {
    const tarjeta: Intento['tarjeta'] = trAplicadoCents > 0 ? { cents: trAplicadoCents, aplicadoCents: 0, estado: 'pendiente', motivo: '' } : null;
    const vale = vales.deDinero;
    const una = (nombre: string, citaId: string | null, llamada: Llamada): Intento => ({ partes: [parte({ nombre, citaId, llamada, cents: enteroCents, propinaCents })], tarjeta });

    if (props.mode === 'walkin') {
      const args = {
        p_lineas: lineasPayload, p_metodo: metodo, p_propina_cents: propinaCents, p_descuento_cents: descuentoCents + valeAplicadoCents,
        p_profesional_id: profesionalId || null, p_clave: nuevaClave(),
      };
      return una('Venta', null, vale
        ? { rpc: 'club_cobrar_con_vale', args: { ...args, p_vale_id: vale.vale.id } }
        : { rpc: 'crear_cobro_walkin', args: { ...args, p_cliente_id: clienta?.id ?? null } });
    }
    if (props.mode === 'presupuesto') {
      return una('Presupuesto', null, {
        rpc: 'crear_cobro_desde_presupuesto',
        args: { p_presupuesto_id: props.presupuestoId, p_metodo: metodo, p_propina_cents: propinaCents, p_descuento_cents: descuentoCents },
      });
    }
    // El bono cubre la cita; los productos, los extras y su descuento se cobran aparte dentro del mismo cobro.
    if (usarBono && bonoDisponible) {
      const llamada: Llamada = {
        rpc: 'consumir_bono_cita',
        args: {
          p_cita_id: props.citaIds[0], p_bono_id: bonoDisponible.id, p_propina_cents: propinaCents, p_lineas_extra: lineasPayload,
          p_descuento_cents: descuentoCents, p_metodo: metodo === 'mixto' ? 'efectivo' : metodo,
        },
      };
      return { partes: [parte({ nombre: filasCita[0]?.nombre ?? 'Servicio', citaId: props.citaIds[0], llamada, cents: totalCents })], tarjeta: null };
    }

    const primera = vale?.citaId ?? props.citaIds[0];
    const orden = [primera, ...props.citaIds.filter((id) => id !== primera)];
    const filas = new Map(filasCita.map((c) => [c.id, c]));
    const variasPersonas = new Set(filasCita.map((c) => c.clienteId)).size > 1;
    const nombreDe = (c: CitaCobrable | undefined, n: number) =>
      (!c ? `Servicio ${n + 1}` : variasPersonas && c.clienteNombre ? `${c.nombre} de ${c.clienteNombre}` : c.nombre);
    const reparto = conDesglose
      ? repartirTicket(orden.map((id) => ({ id, nombre: '', quedaCents: quedaDe(filas.get(id)!) })), { lineasCents: lineasBaseCents, descuentoCents, propinaCents, valeCents: valeAplicadoCents })
      : null;
    return {
      partes: orden.map((id, n) => {
        const descuentoSuyo = reparto?.[n].descuentoCents ?? (n === 0 ? descuentoCents + valeAplicadoCents : 0);
        // El importe corregido a mano va por cita y sin quitarle la senal: el servidor la descuenta. Sin correccion
        // no se manda y usa su catalogo.
        const args = {
          p_cita_id: id,
          p_metodo: metodo,
          p_propina_cents: n === 0 ? propinaCents : 0,
          p_descuento_cents: descuentoSuyo,
          ...(basesPorCita[id] !== undefined ? { p_base_cents: basesPorCita[id] } : {}),
          // El servidor pide que sume el cobro entero: lo que paga la tarjeta regalo cuenta con lo del datafono.
          ...(metodo === 'mixto' ? { p_efectivo_cents: efectivoSplitCents, p_datafono_cents: enteroCents - efectivoSplitCents } : {}),
        };
        return parte({
          nombre: nombreDe(filas.get(id), n),
          citaId: id,
          clienteId: filas.get(id)?.clienteId,
          cents: reparto?.[n].cents ?? (orden.length === 1 ? enteroCents : null),
          propinaCents: args.p_propina_cents,
          llamada: vale && n === 0
            ? { rpc: 'club_cobrar_con_vale', args: { ...args, p_vale_id: vale.vale.id, p_lineas: lineasPayload } }
            : { rpc: 'crear_cobro_desde_cita', args: { ...args, p_lineas_extra: n === 0 ? lineasPayload : [] } },
        });
      }),
      tarjeta,
    };
  };

  // El navegador puede decir que no hay red cuando la hay (una VPN, por ejemplo): antes de no cobrar, se comprueba.
  const hayRed = async (): Promise<boolean> => navigator.onLine !== false
    || aTiempo(fetch(SUPABASE_URL, { method: 'HEAD', mode: 'no-cors', cache: 'no-store' }), 4000).then(() => true, () => false);

  const pedir = async <T,>(peticion: () => PromiseLike<{ data: unknown; error: unknown }>): Promise<T> => {
    if (!(await hayRed())) throw SIN_RED;
    const { data, error: fallo } = await aTiempo(peticion());
    if (fallo) throw fallo;
    return data as T;
  };

  const puertos = {
    llamar: (l: Llamada) => pedir<string>(() => supabase.rpc(l.rpc, l.args)),
    cobroDe: async (p: Parte) => (await pedir<{ cobro_id: string | null } | null>(() => (props.mode === 'presupuesto'
      ? supabase.from('presupuestos').select('cobro_id').eq('id', props.presupuestoId).maybeSingle()
      : supabase.from('citas').select('cobro_id').eq('id', p.citaId).maybeSingle())))?.cobro_id ?? null,
    // El servidor bloquea la tarjeta y hace saldo y movimientos en una sola transaccion. No hay otro camino a
    // proposito: esas tablas no tienen politicas de escritura.
    descontarTarjeta: (cobroIds: string[], cents: number) => pedir<number>(() => supabase.rpc('pagar_con_tarjeta_regalo', {
      p_tarjeta_id: trTarjeta?.id, p_cobros: cobroIds, p_importe_cents: cents,
    })),
    frase: (e: unknown) => {
      if (e === SIN_RED) return SIN_RED.message;
      const porQue = fraseDeVale(e) ?? mensajeDeError(e, 'No se ha podido cobrar.');
      return yaCobrado(e) && props.mode === 'cita' && props.citaIds.length > 1 ? `${porQue} Cierra esto y vuelve a abrirlo para cobrar lo demás.` : porQue;
    },
  };

  const mover = async (i: Intento) => {
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setEnviando(true);
    setError('');
    try {
      const como = await avanzar(i, puertos);
      // Si han cerrado mientras tanto no queda nadie que lo termine: se da por hecho lo que se haya cobrado.
      if (redondo(como) || (!abiertaRef.current && algoHecho(como))) { await terminar(como); return; }
      // El vale puede haberse usado en otro sitio mientras tanto.
      if (vales.hay) void olvidarClub(qc);
      if (nadaCobrado(como)) {
        const [primera] = como.partes;
        setIntento(null);
        setError(como.partes.length > 1 ? `${primera.nombre}: ${primera.motivo}` : primera.motivo);
      } else {
        setIntento(como);
      }
    } catch (e) {
      // Lo que falla al cobrar ya lo cuenta avanzar(): esto seria otra cosa, y no se sabe hasta donde llego.
      setIntento(null);
      setError(mensajeDeError(e, 'Ha fallado algo al cobrar. Mira en Caja antes de repetirlo.'));
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  const confirmar = async () => {
    if (enviandoRef.current) return;
    if (isWalkin && lineas.length === 0 && !soloVales) { setError('Añade al menos una línea.'); return; }
    // Una cita que ya pago entera la senal se cierra sin cobrar nada mas.
    if (enteroCents <= 0 && !usarBono && !soloVales && senalCents <= 0) {
      if (!vales.deDinero) { setError('El total debe ser mayor que 0.'); return; }
      if (isWalkin) { setError('El vale deja la venta a cero, y sin cita hay que cobrar algo. Quita el vale o añade algo más.'); return; }
    }
    if (props.mode === 'cita' && props.citaIds.length > 1 && descuentoCents > 0 && !conDesglose) {
      setError('No se han podido cargar los precios, y sin ellos el descuento no se puede repartir. Cierra esto y vuelve a abrirlo.');
      return;
    }
    if (!soloVales) { await mover(montarIntento()); return; }
    setError('');
    enviandoRef.current = true;
    setEnviando(true);
    try {
      const fallos = await vales.entregarCon(() => null, vales.deDinero ? [vales.deDinero.vale] : []);
      void olvidarClub(qc);
      if (fallos.length > 0) { setError(fallos.join(' ')); return; }
      onSuccess([], []);
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  // Cerrar con el cobro a medias. Lo cobrado se cuenta a quien abrio la hoja; si no se sabe, que vuelva a mirar.
  const cerrar = () => {
    // Con el catalogo abierto, Esc cierra el catalogo y no el cobro entero.
    if (enviando || selectorAbierto) return;
    if (intento && algoHecho(intento)) void terminar(intento);
    else onClose(!!intento);
  };
  // Dentro de la cita se sale con la flecha de volver o abriendo otra, y de eso aqui no se avisa. Lo que no se sabe si
  // se ha cobrado, que se vuelva a mirar.
  const alSalirRef = useRef<() => void>(() => {});
  useEffect(() => {
    alSalirRef.current = () => {
      if (intento && algoHecho(intento)) void terminar(intento);
      else if (intento && inline) onClose(true);
    };
  });
  useEffect(() => {
    abiertaRef.current = true;
    return () => { abiertaRef.current = false; alSalirRef.current(); };
  }, []);

  const qrBusyRef = useRef(false);

  const generarQr = async () => {
    if (qrBusyRef.current) return;
    if (props.mode !== 'cita' || props.citaIds.length !== 1) return;
    // iniciar_cobro_online no sabe de vales: se pagaria con descuento y el vale seguiria vivo.
    if (vales.hay) { setError('Con un vale no se puede cobrar por enlace. Cobra aquí o quita el vale.'); return; }
    // Ni de tarjetas regalo: el enlace pediria el total entero.
    if (trAplicadoCents > 0) { setError('Con una tarjeta regalo no se puede cobrar por enlace. Cobra aquí o deja de usar su saldo.'); return; }
    if (totalCents <= 0) { setError('El total debe ser mayor que 0.'); return; }
    setError('');
    qrBusyRef.current = true;
    setQrBusy(true);
    try {
      const citaId = props.citaIds[0];
      const baseOriginal = filasCita[0]?.precioCents ?? (pendienteBaseCents + senalCents);
      const baseElegida = basesPorCita[citaId] !== undefined ? basesPorCita[citaId] : baseOriginal;
      const baseConExtras = baseElegida + lineasBaseCents;
      const tieneAjuste = basesPorCita[citaId] !== undefined || lineasBaseCents > 0;

      const { data, error: rpcErr } = await supabase.rpc('iniciar_cobro_online', {
        p_cita_id: citaId,
        p_metodo: 'online',
        p_propina_cents: propinaCents,
        p_descuento_cents: descuentoCents,
        // Importe corregido a mano o con productos extra añadidos en el POS
        ...(tieneAjuste ? { p_base_cents: baseConExtras } : {}),
      });
      if (rpcErr) throw rpcErr;
      const token = (data as { token?: string })?.token;
      if (!token) throw new Error('No se pudo generar el enlace de pago.');
      setQrEnlace(urlSuelta(direccion, 'pagar', token));
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudo generar el QR de cobro.'));
    } finally {
      qrBusyRef.current = false;
      setQrBusy(false);
    }
  };

  const copiarEnlace = async () => {
    try {
      await navigator.clipboard.writeText(qrEnlace);
      setQrCopiado(true);
      setTimeout(() => setQrCopiado(false), 1800);
    } catch { /* clipboard no disponible */ }
  };

  // ─────────────────────────────────────────────────────────────────────────────────
  // RENDER
  // Arriba lo que se cobra; lo que casi nunca se toca, plegado. Abajo, siempre a la vista, el
  // total, el metodo y un boton que dice lo que va a pasar: dos toques desde la lista de Caja.
  // ─────────────────────────────────────────────────────────────────────────────────
  const titulo = props.mode === 'cita'
    ? (props.titulo || `Cobrar ${props.citaIds.length} cita${props.citaIds.length > 1 ? 's' : ''}`)
    : props.mode === 'presupuesto'
      ? (props.titulo || 'Cobrar presupuesto')
      : (props.titulo || 'Nueva venta');
  const subtitulo = props.mode === 'walkin' ? 'Sin cita: producto, servicio o lo que sea.' : props.subtitulo;

  const sugerencia = props.mode === 'cita' ? props.sugerencia ?? null : null;
  const sugerenciaEnTicket = !!sugerencia && lineas.some((l) => l.ref_id === sugerencia.id);
  const anadirSugerencia = () => {
    if (!sugerencia) return;
    setLineas((prev) => [...prev, {
      nombre: sugerencia.nombre,
      precio: centimosATexto(sugerencia.precio_cents),
      cantidad: '1',
      ref_id: sugerencia.id,
      tipo: 'producto',
    }]);
  };

  const ajustes = [
    descuentoCents > 0 ? `Descuento ${formatEUR(descuentoCents, { decimales: 'auto' })}` : '',
    propinaCents > 0 ? `Propina ${formatEUR(propinaCents, { decimales: 'auto' })}` : '',
    !usarBono && trAplicadoCents > 0 ? `Tarjeta regalo ${formatEUR(trAplicadoCents, { decimales: 'auto' })}` : '',
  ].filter(Boolean).join(' · ');

  // En una venta se puede poner a la persona aqui mismo; en una cita se pone en la cita.
  const importeDe = (producto: boolean) => lineasPayload.reduce((s, l) => s + ((l.tipo === 'producto') === producto ? l.precio_cents * l.cantidad : 0), 0);
  const fichasSinDueno = club && isWalkin && !clienta
    ? fichasDeVenta({ serviciosCents: importeDe(false), productosCents: importeDe(true), netoCents }, club.ajustes) : 0;
  const citaSinCliente = !!club && props.mode === 'cita' && citasDetalle.length > 0 && citasDetalle.every((c) => !c.clienteId);

  const cuerpo = intento ? <CuerpoAMedias intento={intento} metodo={TEXTO_METODO[metodo]} /> : (
    <>
      {/* En linea, quien lo aloja ya tiene su cabecera: solo se dice lo que se esta cobrando. */}
      {inline && subtitulo ? <div className="n-suave n-t13" style={{ marginBottom: 10 }}>{subtitulo}</div> : null}

      <Lista>
        {!usarBono && desgloseColapsable ? (
          <Fila
            titulo={`${filasCita.length} servicios`}
            valor={formatEUR(filasCita.reduce((s, c) => s + baseDeCita(c), 0))}
            accion={<Enlace neutro onClick={() => setDesgloseAbierto(!desgloseAbierto)}>{desgloseAbierto ? 'Ocultar' : 'Ver'}</Enlace>}
          />
        ) : null}

        {!usarBono ? filasVisibles.map((c) => {
          const base = baseDeCita(c);
          const corregida = basesPorCita[c.id] !== undefined && base !== c.precioCents;
          if (editandoCita === c.id) {
            return (
              <div key={c.id} className="n-fila">
                <span className="n-fila-principal"><span className="n-fila-titulo">{c.nombre}</span></span>
                <Entrada
                  importe autoFocus value={baseInput} aria-label={`Importe de ${c.nombre}`} style={{ width: 96 }}
                  onChange={(e) => setBaseInput(soloCifras(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') confirmarBase(c.id);
                    if (e.key === 'Escape') { e.stopPropagation(); setEditandoCita(null); }
                  }}
                />
                <Boton tipo="tinta" compacto onClick={() => confirmarBase(c.id)}>Vale</Boton>
              </div>
            );
          }
          return (
            <Fila
              key={c.id}
              titulo={c.nombre}
              detalle={corregida ? `Catálogo ${formatEUR(c.precioCents)}` : undefined}
              valor={formatEUR(base)}
              onPress={puedeEditarBase ? () => { setBaseInput(centimosATexto(base)); setEditandoCita(c.id); } : undefined}
            />
          );
        }) : null}

        {props.mode === 'cita' && !usarBono && filasCita.length === 0 ? (
          <Fila titulo="Por cobrar" detalle={detalleFallo ? 'No se ha podido cargar el desglose: el importe no se puede corregir aquí.' : undefined} valor={formatEUR(pendienteBaseCents)} />
        ) : null}

        {props.mode === 'presupuesto' ? <Fila titulo="Total del presupuesto" valor={formatEUR(pendienteBaseCents)} /> : null}

        {senalCents > 0 && !usarBono ? <Fila titulo="Señal ya pagada" detalle="Descontada del total" valor={`−${formatEUR(senalCents)}`} /> : null}

        {addonsCita.map((a, i) => (
          <Fila key={i} titulo={a.nombre} detalle="Extra" valor={formatEUR(Math.round(a.precio * 100))} />
        ))}

        {lineas.map((l, idx) => (
          <div key={idx} className="n-fila">
            <span className="n-fila-principal">
              <span className="n-fila-titulo">{l.nombre}</span>
              <span className="n-fila-detalle">{ETIQUETA_TIPO[l.tipo]}</span>
              {apartadoPorOtro(l) ? <span className="n-t13" role="status" style={{ display: 'block', color: 'var(--m-aviso)' }}>{apartadoPorOtro(l)}</span> : null}
            </span>
            <Entrada
              value={l.cantidad} inputMode="numeric" aria-label={`Cantidad de ${l.nombre}`} style={{ width: 46, height: 36, padding: '0 6px', textAlign: 'center' }}
              onChange={(e) => cambiarCantidad(idx, e.target.value)}
            />
            <Entrada
              importe value={l.precio} aria-label={`Precio de ${l.nombre}`} style={{ width: 80, height: 36 }}
              onChange={(e) => cambiarPrecioLinea(idx, e.target.value)}
            />
            <button type="button" className="n-hoja-cerrar" style={{ margin: 0 }} aria-label={`Quitar ${l.nombre}`} onClick={() => quitarLinea(idx)}>
              <Ionicons color="currentColor" name="close" size={18} />
            </button>
          </div>
        ))}

        {vales.enTicket}
      </Lista>

      {bonoDisponible ? (
        <div className="n-fila">
          <span className="n-fila-principal">
            <span className="n-fila-titulo">Usar bono</span>
            <span className="n-fila-detalle">Quedan {bonoDisponible.sesiones_disponibles} sesiones. El servicio no se cobra.</span>
          </span>
          <Interruptor etiqueta="Usar bono" activo={usarBono} onCambio={setUsarBono} />
        </div>
      ) : null}

      {sugerencia && !sugerenciaEnTicket ? (
        <Fila
          titulo={`Ofrécele ${sugerencia.nombre}`}
          detalle={formatEUR(sugerencia.precio_cents, { decimales: 'auto' })}
          accion={<Boton compacto onClick={anadirSugerencia}>Añadir</Boton>}
        />
      ) : null}

      {isWalkin ? null : vales.lista}
      {citaSinCliente ? (
        <p className="n-t13 n-suave" style={{ margin: '12px 0' }}>
          {voz('Esta cita no tiene clienta: sus fichas del club no serán de nadie. Ponla en la cita antes de cobrar.', 'Esta cita no tiene cliente: sus fichas del club no serán de nadie. Ponlo en la cita antes de cobrar.')}
        </p>
      ) : null}

      {isWalkin || props.mode === 'cita' ? (
        <div style={{ margin: '12px 0 4px' }}>
          <Boton ancho data-testid="abrir-selector-catalogo" onClick={() => setSelectorAbierto(true)} icono="add">
            {isWalkin && lineas.length === 0 ? 'Elegir servicio o producto' : 'Añadir servicio o producto'}
          </Boton>
        </div>
      ) : null}

      {avisoEscaner ? (
        <div style={{ marginTop: 10 }}>
          <Aviso tono="aviso" titulo={avisoEscaner} acciones={<Enlace neutro onClick={() => setAvisoEscaner('')}>Cerrar</Enlace>} />
        </div>
      ) : null}

      {isWalkin ? (
        <div style={{ marginTop: 16 }}>
          <div className="n-rejilla-2">
            <Campo etiqueta="Profesional">
              <Selector value={profesionalId} onChange={(e) => setProfesionalId(e.target.value)}>
                <option value="">Sin asignar</option>
                {profesionales.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </Selector>
            </Campo>
            <div className="n-campo">
              <span className="n-campo-etiqueta">{voz('Clienta', 'Cliente')}</span>
              <BuscaClienta valor={clienta} onCambio={setClienta} placeholder="Opcional" />
            </div>
          </div>
          {fichasSinDueno > 0 ? (
            <p className="n-t13 n-suave" style={{ margin: '-2px 0 8px' }}>
              {voz('Sin clienta', 'Sin cliente')}, {fichasSinDueno === 1 ? 'esta ficha' : `estas ${fichas(fichasSinDueno)}`} del club no son de nadie.
            </p>
          ) : null}
          {vales.lista}
        </div>
      ) : null}

      <div style={{ marginTop: 8 }}>
        {vales.porCodigo}
        {isWalkin || props.mode === 'cita' ? (
          <Pliegue titulo="Línea a mano">
            <div style={{ display: 'flex', gap: 8 }}>
              <Entrada
                value={lineaNombre} placeholder="Concepto" aria-label="Concepto de la línea" style={{ flex: 1, minWidth: 0 }}
                onChange={(e) => setLineaNombre(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') agregarLinea(); }}
              />
              <Entrada
                importe value={lineaPrecio} placeholder="€" aria-label="Precio de la línea" style={{ width: 80 }}
                onChange={(e) => setLineaPrecio(soloCifras(e.target.value))}
                onKeyDown={(e) => { if (e.key === 'Enter') agregarLinea(); }}
              />
              <Boton onClick={agregarLinea} aria-label="Añadir línea">Añadir</Boton>
            </div>
          </Pliegue>
        ) : null}

        <Pliegue titulo="Descuento, propina y tarjeta regalo" nota={ajustes || undefined}>
          <div className="n-rejilla-2">
            <Campo etiqueta={usarBono ? 'Descuento en lo demás' : 'Descuento'}>
              <div style={{ display: 'flex', gap: 6 }}>
                <Entrada
                  importe value={descuento} placeholder="0" aria-label="Descuento" style={{ minWidth: 0 }}
                  onChange={(e) => setDescuento(soloCifras(e.target.value))}
                />
                <Boton
                  tipo="secundario" style={{ width: 44, padding: 0, flexShrink: 0 }}
                  aria-label={descuentoTipo === 'eur' ? 'Descuento en euros. Cambiar a porcentaje' : 'Descuento en porcentaje. Cambiar a euros'}
                  onClick={() => setDescuentoTipo(descuentoTipo === 'eur' ? 'pct' : 'eur')}
                >
                  {descuentoTipo === 'eur' ? '€' : '%'}
                </Boton>
              </div>
            </Campo>
            <Campo etiqueta="Propina">
              <Entrada importe value={propina} placeholder="0" aria-label="Propina" onChange={(e) => setPropina(soloCifras(e.target.value))} />
            </Campo>
          </div>
          {!usarBono ? (
            <Campo etiqueta="Tarjeta regalo">
              <div style={{ display: 'flex', gap: 8 }}>
                <Entrada
                  value={trCodigo} placeholder="TR-XXXX-XXXX" aria-label="Código de tarjeta regalo" style={{ flex: 1, minWidth: 0 }}
                  onChange={(e) => setTrCodigo(e.target.value.toUpperCase())}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void buscarTarjetaRegalo(); } }}
                />
                <Boton onClick={buscarTarjetaRegalo} disabled={trBuscando || !trCodigo.trim()}>{trBuscando ? 'Buscando' : 'Buscar'}</Boton>
              </div>
            </Campo>
          ) : null}
          {!usarBono && trTarjeta ? (
            <div className="n-fila" style={{ borderBottom: 0 }}>
              <span className="n-fila-principal">
                <span className="n-fila-titulo">Usar saldo</span>
                <span className="n-fila-detalle">Tiene {formatEUR(trTarjeta.saldo_actual_cents)}</span>
              </span>
              <Interruptor etiqueta="Usar saldo de la tarjeta" activo={trUsarSaldo} onCambio={setTrUsarSaldo} />
            </div>
          ) : null}
        </Pliegue>
      </div>

      <p className="n-t12 n-pista" style={{ margin: '12px 0 0' }}>Comprobante, no factura. Queda en el libro de tickets encadenado.</p>
    </>
  );

  const sinNada = isWalkin && lineas.length === 0 && !soloVales;
  const textoBoton = enviando
    ? 'Registrando…'
    : sinNada ? 'Elige qué vas a cobrar'
      : soloVales ? 'Entregar el vale'
      : totalCents > 0 ? `Cobrar ${formatEUR(totalCents, { decimales: 'auto' })} ${TEXTO_METODO[metodo]}`
        : usarBono ? 'Registrar'
          : trAplicadoCents > 0 ? `Cobrar ${formatEUR(trAplicadoCents, { decimales: 'auto' })} de la tarjeta regalo`
            : vales.deDinero ? 'Terminar sin cobrar'
              : senalCents > 0 ? 'Terminar: la señal lo paga todo' : 'Registrar';

  const pie = intento ? (
    <PieAMedias intento={intento} metodo={TEXTO_METODO[metodo]} enviando={enviando} onSeguir={() => void mover(intento)} onSalir={() => { terminar(intento).catch(() => onClose(true)); }} />
  ) : qrEnlace ? (
    <div style={{ textAlign: 'center' }}>
      <div className="n-t13 n-suave" style={{ marginBottom: 10 }}>
        Escanea y paga {formatEUR(totalCents)} con Bizum, tarjeta o Apple y Google Pay. El cobro se apunta solo.
      </div>
      <div style={{ width: 190, height: 190, margin: '0 auto 12px', padding: 8, background: '#fff' }} dangerouslySetInnerHTML={{ __html: qrSvg }} />
      {error ? <div className="n-error-texto" style={{ marginBottom: 10 }}>{error}</div> : null}
      <div style={{ display: 'flex', gap: 8 }}>
        <Boton ancho onClick={copiarEnlace}>{qrCopiado ? 'Enlace copiado' : 'Copiar enlace'}</Boton>
        <Boton ancho tipo="tinta" onClick={() => onClose(true)}>Hecho</Boton>
      </div>
    </div>
  ) : (
    <div data-demo="cobro-metodo">
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <span className="n-suave">Total</span>
        <span className="n-num" style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-.022em' }}>{formatEUR(totalCents)}</span>
      </div>
      <Segmento
        ancho alto etiqueta="Método de pago" valor={metodo} onCambio={setMetodo}
        opciones={[
          ...METODOS.map(([valor, etiqueta]) => ({ valor, etiqueta })),
          ...(puedeMixto ? [{ valor: 'mixto' as CobroMetodo, etiqueta: 'Dividir' }] : []),
        ]}
      />
      {metodo === 'mixto' ? (
        <div className="n-rejilla-2" style={{ marginTop: 10 }}>
          <Campo etiqueta="En efectivo">
            <Entrada importe value={efectivoSplit} placeholder="0" onChange={(e) => setEfectivoSplit(soloCifras(e.target.value))} />
          </Campo>
          <Campo etiqueta="Con tarjeta">
            <div className="n-entrada importe n-num" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>{formatEUR(datafonoSplitCents)}</div>
          </Campo>
        </div>
      ) : null}
      {metodo === 'bizum' && totalCents > 0 ? <div className="n-t13 n-suave" style={{ marginTop: 8 }}>Pide {formatEUR(totalCents)} {local('al Bizum del salón.')}</div> : null}
      {soloVales ? <div className="n-t13 n-suave" style={{ marginTop: 8 }}>No hay nada que cobrar. Queda apuntado en el club, no en Caja.</div> : null}
      {error ? <div className="n-error-texto" role="alert" style={{ marginTop: 8 }}>{error}</div> : null}
      <div style={{ marginTop: 10 }}>
        <Boton tipo="principal" grande ancho onClick={confirmar} disabled={enviando || sinNada}>{textoBoton}</Boton>
      </div>
      {props.mode === 'cita' && props.citaIds.length === 1 ? (
        <div style={{ marginTop: 6, textAlign: 'center' }}>
          {/* Neutro a proposito: la pasarela depende de lo que tenga el salon. */}
          <Boton tipo="quieto" compacto onClick={generarQr} disabled={qrBusy || enviando}>
            {qrBusy ? 'Generando enlace…' : 'Cobrar con enlace de pago'}
          </Boton>
        </div>
      ) : null}
    </div>
  );

  // El selector va fuera: en modo inline la hoja vive en un contenedor con scroll y un modal ahi
  // dentro se recorta.
  const selector = selectorAbierto ? (
    <SelectorCatalogo
      items={catalogo}
      cargando={catalogoCargando}
      onElegir={elegirDelCatalogo}
      onCerrar={() => setSelectorAbierto(false)}
    />
  ) : null;

  if (inline) {
    return (
      <div data-demo="caja-cobrar">
        {cuerpo}
        <div style={{ marginTop: 14 }}>{pie}</div>
        {selector}
      </div>
    );
  }

  return (
    <>
      <Hoja
        titulo={titulo}
        detalle={subtitulo}
        alta
        onCerrar={cerrar}
        pie={pie}
        data-demo="caja-cobrar"
        data-demo-cerrar="caja-cobrar"
      >
        {cuerpo}
      </Hoja>
      {selector}
    </>
  );
}
