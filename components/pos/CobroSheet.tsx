import { useEffect, useMemo, useState, useRef } from 'react';
import qrcode from 'qrcode-generator';
import { supabase } from '@/lib/supabase';
import { getUserProfile } from '@/lib/auth';
import { identidadActiva } from '@/lib/identidadActiva';
import { mensajeDeError } from '@/lib/errores';
import { useLectorCodigoBarras } from '@/lib/hooks/useLectorCodigoBarras';
import { calcularTicket, repartoMixto } from '@/lib/caja/ticket';
import { centimosATexto, formatEUR } from '@/lib/dinero';
import { Ionicons } from '@expo/vector-icons';
import {
  Aviso, Boton, Campo, Enlace, Entrada, Fila, Hoja, Interruptor, Lista, Pliegue, Segmento, Selector,
} from '@/components/numeros/kit.web';
import { SelectorCatalogo, type ItemCatalogo, type TipoCatalogo } from './SelectorCatalogo';

export type CobroMetodo = 'efectivo' | 'datafono' | 'bizum' | 'mixto';

interface CobroSheetCitaProps {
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
  onClose: () => void;
  onSuccess: (cobroIds: string[]) => void;
}

interface CobroSheetWalkinProps {
  mode: 'walkin';
  // Cobro sin cita (venta suelta): lineas libres, sin catalogo de producto
  // (disciplina "sin inventario todavia" del dossier).
  onClose: () => void;
  onSuccess: (cobroIds: string[]) => void;
}

interface CobroSheetPresupuestoProps {
  mode: 'presupuesto';
  // Cobro de un presupuesto aceptado: las lineas salen del propio presupuesto
  // (RPC crear_cobro_desde_presupuesto). pendienteCents = total del presupuesto.
  presupuestoId: string;
  pendienteCents: number;
  titulo?: string;
  subtitulo?: string;
  subtituloColor?: string;
  onClose: () => void;
  onSuccess: (cobroIds: string[]) => void;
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
}

// Una relacion de Supabase llega como objeto o como array segun la cardinalidad
// que infiera PostgREST. Se normaliza en un sitio en vez de en cada uso.
const relacionUnica = <X,>(v: X | X[] | null | undefined): X | null =>
  Array.isArray(v) ? (v[0] ?? null) : (v ?? null);

const SENAL_PAGADA = ['completado', 'pagado', 'succeeded', 'paid'];

// Motor de cobro unico (POS-0/1/1.5): usado desde la ficha de cita, desde Caja
// (cobro de pendientes) y desde el cobro rapido/walk-in de Caja. El caso "cita"
// llama a `crear_cobro_desde_cita` (descuenta señal, valida negocio/estado); el
// caso "walkin" llama a `crear_cobro_walkin` (lineas libres, sin cita).
export function CobroSheet(props: CobroSheetProps) {
  const { onClose, onSuccess } = props;
  const isWalkin = props.mode === 'walkin';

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

  // --- Tarjeta Regalo ---
  const [trCodigo, setTrCodigo] = useState('');
  const [trBuscando, setTrBuscando] = useState(false);
  interface TarjetaRegaloInfo { id: string; saldo_actual_cents: number; codigo: string }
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
        .select('id, saldo_actual_cents, codigo')
        .eq('negocio_id', profile.negocio_id)
        .eq('codigo', trCodigo.trim().toUpperCase())
        .single();
      if (dbErr || !data) { setError('Tarjeta no encontrada'); setTrTarjeta(null); return; }
      if ((data as TarjetaRegaloInfo).saldo_actual_cents <= 0) { setError('Tarjeta sin saldo'); setTrTarjeta(null); return; }
      setTrTarjeta(data as TarjetaRegaloInfo);
      setTrUsarSaldo(true);
    } catch {
      setError('Error al buscar tarjeta');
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
  const [clienteId, setClienteId] = useState('');
  const [clientes, setClientes] = useState<Array<{ id: string; nombre: string }>>([]);

  // Los productos siguen aparte del catalogo unificado porque el lector de
  // codigo de barras necesita `codigo_barras`, que solo tienen ellos.
  const [productos, setProductos] = useState<Array<{ id: string; nombre: string; categoria: string; precio: number; codigo_barras?: string | null }>>([]);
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
      // Solo hace falta en la venta suelta: en el cobro de una cita el cliente
      // ya viene dado por la propia cita.
      if (props.mode === 'walkin') {
        const { data: clis } = await supabase
          .from('clientes')
          .select('id, nombre')
          .eq('negocio_id', profile.negocio_id)
          .order('nombre')
          .limit(500);
        setClientes(clis ?? []);
      }
      // Las tres patas del catalogo, en paralelo. Los add-ons se piden TODOS los
      // del salon (no los de un servicio concreto): aqui se venden sueltos, asi
      // que el cargador por servicio del contrato 1 no aplica a esta consulta.
      const [prodsRes, srvsRes, addsRes] = await Promise.all([
        supabase
          .from('productos')
          .select('id, nombre, categoria, precio_cents, codigo_barras')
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

  const aEntero = (s: string) => Math.max(0, parseFloat((s || '0').replace(',', '.')) || 0);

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
        .select('id, servicios(nombre, precio), pagos(tipo, importe_cents, estado)')
        .in('id', props.citaIds);
      if (dbErr || !data) { setDetalleFallo(true); return; }
      type FilaCita = {
        id: string;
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
  const [addonsCita, setAddonsCita] = useState<Array<{ nombre: string; precio: number }>>([]);
  useEffect(() => {
    if (props.mode !== 'cita') return;
    (async () => {
      try {
        const { data } = await supabase
          .from('cita_addons')
          .select('service_addons(nombre, precio)')
          .in('cita_id', props.citaIds);
        setAddonsCita(
          (data ?? [])
            .map((ca: any) => ca.service_addons)
            .filter(Boolean),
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
      copia[i] = { ...copia[i], cantidad: String((parseInt(copia[i].cantidad, 10) || 1) + 1) };
      return copia;
    });
    setSelectorAbierto(false);
  };

  // Linea suelta escrita a mano: sigue existiendo para lo que no esta en el
  // catalogo (un arreglo puntual, una consulta). Sin ref_id y por tanto sin
  // atribucion en Informes, que es justo lo que evita el selector.
  const agregarLinea = () => {
    const precio = aEntero(lineaPrecio);
    if (!lineaNombre.trim() || precio <= 0) return;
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
        copia[i] = { ...copia[i], cantidad: String((parseInt(copia[i].cantidad, 10) || 1) + 1) };
        return copia;
      });
    },
    onLecturaMala: () => setAvisoEscaner('No se ha leído bien el código. Vuelve a pasarlo.'),
  });

  const quitarLinea = (idx: number) => setLineas((prev) => prev.filter((_, i) => i !== idx));
  const cambiarCantidad = (idx: number, cantidad: string) => {
    setLineas((prev) => prev.map((l, i) => (i === idx ? { ...l, cantidad } : l)));
  };
  // El precio de CUALQUIER linea se corrige antes de cobrar, venga del catalogo
  // o escrita a mano (peticion 2 de Jose, la parte que faltaba).
  const cambiarPrecioLinea = (idx: number, precio: string) => {
    setLineas((prev) => prev.map((l, i) => (i === idx ? { ...l, precio: precio.replace(/[^0-9.,]/g, '') } : l)));
  };

  const lineasBaseCents = lineas.reduce(
    (s, l) => s + Math.round(aEntero(l.precio) * 100) * Math.max(1, parseInt(l.cantidad || '1', 10)),
    0
  );

  const pendienteBaseCents = 'pendienteCents' in props ? props.pendienteCents : 0;
  const senalCents = props.mode === 'cita' ? (props.senalCents ?? 0) : 0;

  // Filas de servicio del ticket. Si el desglose no llega (fallo de red) y solo
  // hay una cita, se sintetiza con lo que ya dio el caller: asi no se pierde la
  // correccion de importe que ya existia para el caso de una cita.
  const filasCita: CitaCobrable[] = citasDetalle.length > 0
    ? citasDetalle
    : (props.mode === 'cita' && props.citaIds.length === 1
        ? [{ id: props.citaIds[0], nombre: props.subtitulo || 'Servicio', precioCents: pendienteBaseCents + senalCents, senalCents }]
        : []);

  const baseDeCita = (c: CitaCobrable) => basesPorCita[c.id] ?? c.precioCents;
  // El agregado que dio el caller manda mientras nadie corrija nada: asi el
  // numero en pantalla no baila por recalcularlo aqui de otra forma. Cada
  // correccion lo mueve exactamente su diferencia con el catalogo.
  const ajusteBaseCents = filasCita.reduce((s, c) => s + (baseDeCita(c) - c.precioCents), 0);
  const baseEfectivaCents = Math.max(0, pendienteBaseCents + ajusteBaseCents);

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
      else copia[citaId] = Math.round(aEntero(baseInput) * 100);
      return copia;
    });
    setEditandoCita(null);
  };

  const propinaCents = Math.round(aEntero(propina) * 100);
  const {
    pendienteCents,
    descuentoCents,
    tarjetaAplicadaCents: trAplicadoCents,
    totalCents,
  } = calcularTicket({
    baseCents: baseEfectivaCents,
    addonsCents,
    lineasCents: lineasBaseCents,
    descuento: aEntero(descuento),
    descuentoTipo,
    propinaCents,
    usarBono,
    saldoTarjetaCents: trUsarSaldo && trTarjeta ? trTarjeta.saldo_actual_cents : 0,
  });
  // Split efectivo+datafono (solo cobro de 1 cita). El datafono es el resto: siempre cuadra.
  const puedeMixto = props.mode === 'cita' && props.citaIds.length === 1;
  const { efectivoCents: efectivoSplitCents, datafonoCents: datafonoSplitCents } =
    repartoMixto(totalCents, Math.round(aEntero(efectivoSplit) * 100));

  // Tras completar un cobro, si se uso tarjeta regalo, descontar saldo y registrar movimiento.
  const aplicarTarjetaRegalo = async (cobroId: string) => {
    if (!trUsarSaldo || !trTarjeta || trAplicadoCents <= 0) return;
    // El servidor bloquea la tarjeta y hace saldo + movimiento en una sola
    // transacción. Dos escrituras independientes dejaban la caja incoherente
    // si una fallaba o si dos pestañas consumían el mismo saldo a la vez.
    // Ya NO hay camino alternativo: hubo un fallback que, si la RPC no existia
    // (PGRST202), volvia a las dos escrituras sueltas. Su premisa era falsa --la
    // RPC no faltaba por un desfase de migraciones, faltaba porque las TABLAS
    // nunca se aplicaron-- y desde 20260908204751 no puede darse: la RPC existe y
    // esas tablas no tienen politicas de escritura, asi que el cliente no puede
    // tocarlas ni queriendo.
    const { error } = await supabase.rpc('aplicar_tarjeta_regalo_a_cobro', {
      p_tarjeta_id: trTarjeta.id,
      p_cobro_id: cobroId,
      p_importe_cents: trAplicadoCents,
    });
    if (error) throw error;
  };

  const enviandoRef = useRef(false);

  // Sin pantalla de exito: cobrar es lo frecuente y esa pantalla era un tercer toque. Quien abre la
  // hoja confirma con su propio aviso.
  const terminar = (ids: string[]) => {
    recordarMetodo(metodo);
    onSuccess(ids);
  };

  const confirmar = async () => {
    if (enviandoRef.current) return;
    if (isWalkin && lineas.length === 0) { setError('Añade al menos una línea.'); return; }
    if (totalCents <= 0 && !usarBono && trAplicadoCents <= 0) { setError('El total debe ser mayor que 0.'); return; }
    setError('');
    enviandoRef.current = true;
    setEnviando(true);
    try {
      if (props.mode === 'walkin') {
        const lineasPayload = lineas.map((l) => ({
          nombre: l.nombre,
          precio_cents: Math.round(aEntero(l.precio) * 100),
          cantidad: Math.max(1, parseInt(l.cantidad || '1', 10)),
          ref_id: l.ref_id,
          tipo: l.tipo,
        }));
        const { data, error: rpcErr } = await supabase.rpc('crear_cobro_walkin', {
          p_lineas: lineasPayload,
          p_metodo: metodo,
          p_propina_cents: propinaCents,
          p_descuento_cents: descuentoCents,
          p_profesional_id: profesionalId || null,
          p_cliente_id: clienteId || null,
        });
        if (rpcErr) throw rpcErr;
        const cobroId = data as string;
        await aplicarTarjetaRegalo(cobroId);
        terminar([cobroId]);
      } else if (props.mode === 'presupuesto') {
        const { data, error: rpcErr } = await supabase.rpc('crear_cobro_desde_presupuesto', {
          p_presupuesto_id: props.presupuestoId,
          p_metodo: metodo,
          p_propina_cents: propinaCents,
          p_descuento_cents: descuentoCents,
        });
        if (rpcErr) throw rpcErr;
        const cobroId = data as string;
        await aplicarTarjetaRegalo(cobroId);
        terminar([cobroId]);
      } else {
        if (usarBono && bonoDisponible && props.citaIds.length === 1) {
          // Productos extra del ticket: el bono cubre la cita, pero los
          // productos (y su descuento) se cobran a parte dentro del mismo cobro.
          const lineasExtraBono = lineas.map((l) => ({
            nombre: l.nombre,
            precio_cents: Math.round(aEntero(l.precio) * 100),
            cantidad: Math.max(1, parseInt(l.cantidad || '1', 10)),
            ref_id: l.ref_id,
            tipo: l.tipo,
          }));
          const { data, error: rpcErr } = await supabase.rpc('consumir_bono_cita', {
            p_cita_id: props.citaIds[0],
            p_bono_id: bonoDisponible.id,
            p_propina_cents: propinaCents,
            p_lineas_extra: lineasExtraBono,
            p_descuento_cents: descuentoCents,
            p_metodo: metodo === 'mixto' ? 'efectivo' : metodo,
          });
          if (rpcErr) throw rpcErr;
          terminar([data as string]);
        } else {
          // Productos extra del ticket: se adjuntan al PRIMER cobro del lote
          // para no duplicarlos en cada cita. Antes solo se enviaban con 1 cita
          // (p_lineas_extra = [] en multi-cita), lo que hacía imposible cobrar
          // "varias citas + productos" en un solo ticket desde Caja.
          const lineasExtra = lineas.map((l) => ({
            nombre: l.nombre,
            precio_cents: Math.round(aEntero(l.precio) * 100),
            cantidad: Math.max(1, parseInt(l.cantidad || '1', 10)),
            ref_id: l.ref_id,
            tipo: l.tipo,
          }));
          const resultados = await Promise.all(
            props.citaIds.map((id, idx) =>
              supabase.rpc('crear_cobro_desde_cita', {
                p_cita_id: id,
                p_metodo: metodo,
                p_propina_cents: idx === 0 ? propinaCents : 0,
                p_descuento_cents: idx === 0 ? descuentoCents : 0,
                p_lineas_extra: idx === 0 ? lineasExtra : [],
                // Importe corregido a mano, POR CITA: el RPC espera la base del
                // servicio (bruta de señal) porque el descuenta la señal solo.
                // Sin correccion no se manda y el servidor usa su catalogo.
                ...(basesPorCita[id] !== undefined ? { p_base_cents: basesPorCita[id] } : {}),
                ...(metodo === 'mixto'
                  ? { p_efectivo_cents: efectivoSplitCents, p_datafono_cents: datafonoSplitCents }
                  : {}),
              })
            )
          );
          const fallidos = resultados.filter((r) => r.error);
          const cobroIds = resultados.filter((r) => !r.error && r.data).map((r) => r.data as string);
          if (fallidos.length > 0) {
            throw fallidos.length === props.citaIds.length
              ? fallidos[0].error
              : new Error(`${fallidos.length} de ${props.citaIds.length} cobros fallaron (${cobroIds.length} completados).`);
          }
          // Aplicar tarjeta regalo al primer cobro (si hay multiples citas)
          if (cobroIds.length > 0) await aplicarTarjetaRegalo(cobroIds[0]);
          terminar(cobroIds);
        }
      }
    } catch (err: any) {
      setError(mensajeDeError(err, 'No se pudo registrar el cobro. No se ha cobrado nada: inténtalo otra vez.'));
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  const qrBusyRef = useRef(false);

  const generarQr = async () => {
    if (qrBusyRef.current) return;
    if (props.mode !== 'cita' || props.citaIds.length !== 1) return;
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
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.mechaa.es';
      const appBase = typeof window !== 'undefined' && window.location.pathname.startsWith('/app') ? '/app' : '';
      setQrEnlace(`${origin}${appBase}/pagar/${token}`);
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
      : 'Nueva venta';
  const subtitulo = props.mode === 'walkin' ? 'Sin cita: producto, servicio o lo que sea.' : props.subtitulo;
  const inline = (props as { inline?: boolean }).inline === true;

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
    trAplicadoCents > 0 ? `Tarjeta regalo ${formatEUR(trAplicadoCents, { decimales: 'auto' })}` : '',
  ].filter(Boolean).join(' · ');

  const cuerpo = (
    <>
      {inline ? (
        <div style={{ marginBottom: 10 }}>
          <div className="n-t17">{titulo}</div>
          {subtitulo ? <div className="n-suave n-t13">{subtitulo}</div> : null}
        </div>
      ) : null}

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
                  onChange={(e) => setBaseInput(e.target.value.replace(/[^0-9.,]/g, ''))}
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
              <Ionicons name="close" size={18} />
            </button>
          </div>
        ))}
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
            <Campo etiqueta="Clienta">
              <Selector value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
                <option value="">Sin clienta</option>
                {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </Selector>
            </Campo>
          </div>
        </div>
      ) : null}

      <div style={{ marginTop: 8 }}>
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
                onChange={(e) => setLineaPrecio(e.target.value)}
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
                  onChange={(e) => setDescuento(e.target.value.replace(/[^0-9.,]/g, ''))}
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
              <Entrada importe value={propina} placeholder="0" aria-label="Propina" onChange={(e) => setPropina(e.target.value)} />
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

  const sinNada = isWalkin && lineas.length === 0;
  const textoBoton = enviando
    ? 'Registrando…'
    : sinNada ? 'Elige qué vas a cobrar'
      : totalCents > 0 ? `Cobrar ${formatEUR(totalCents, { decimales: 'auto' })} ${TEXTO_METODO[metodo]}` : 'Registrar';

  const pie = qrEnlace ? (
    <div style={{ textAlign: 'center' }}>
      <div className="n-t13 n-suave" style={{ marginBottom: 10 }}>
        Escanea y paga {formatEUR(totalCents)} con Bizum, tarjeta o Apple y Google Pay. El cobro se apunta solo.
      </div>
      <div style={{ width: 190, height: 190, margin: '0 auto 12px', padding: 8, background: '#fff' }} dangerouslySetInnerHTML={{ __html: qrSvg }} />
      {error ? <div className="n-error-texto" style={{ marginBottom: 10 }}>{error}</div> : null}
      <div style={{ display: 'flex', gap: 8 }}>
        <Boton ancho onClick={copiarEnlace}>{qrCopiado ? 'Enlace copiado' : 'Copiar enlace'}</Boton>
        <Boton ancho tipo="tinta" onClick={onClose}>Hecho</Boton>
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
            <Entrada importe value={efectivoSplit} placeholder="0" onChange={(e) => setEfectivoSplit(e.target.value.replace(/[^0-9.,]/g, ''))} />
          </Campo>
          <Campo etiqueta="Con tarjeta">
            <div className="n-entrada importe n-num" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>{formatEUR(datafonoSplitCents)}</div>
          </Campo>
        </div>
      ) : null}
      {metodo === 'bizum' ? <div className="n-t13 n-suave" style={{ marginTop: 8 }}>Pide {formatEUR(totalCents)} al Bizum del salón.</div> : null}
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
        onCerrar={() => { if (!enviando) onClose(); }}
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
