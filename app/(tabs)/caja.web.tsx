// Caja: lo importante del dia arriba, cobrar en dos toques y el arqueo sin pensar.
//
// Antes era un apilado de tarjetas y una lista de 516 "pendientes" con cuatro botones de venta. Ahora
// la pantalla lee como el dia: cuanto llevas, que hay por cobrar ahora mismo y que se ha cobrado. Una
// fila abre el cobro; dentro, un boton dice "Cobrar 45 € en efectivo". Lo antiguo vive en una linea.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { format, parseISO, subDays } from 'date-fns';
import { es } from 'date-fns/locale';
import { supabase } from '@/lib/supabase';
import { getUserProfile, can } from '@/lib/auth';
import { incluyePlan } from '@/lib/planes';
import { IS_DEMO_MODE } from '@/lib/supabase';
import { withClientDataGate } from '@/components/PrivacyGateOverlay';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { todasLasFilas } from '@/lib/datos/todasLasFilas';
import { centimosATexto, contar, formatEUR } from '@/lib/dinero';
import { aCents, lineaDesplazamiento } from '@/lib/agenda/dineroCita';
import {
  aPendiente, clasificarPendientes, ESTADOS_COBRABLES, estaPorCobrar, SENAL_PAGADA,
  type CitaPendiente, type Concepto, type FilaCitaBD,
} from '@/lib/caja/pendientes';
import { comoSePago, porFormaDePago, resumenDia, variacionPct, type CobroDia } from '@/lib/caja/resumenDia';
import { elegirCandidatoUpsell, type ProductoUpsellCandidato } from '@/lib/upsellCandidato';
import { manualCaja } from '@/lib/manuals/caja';
import { CobroSheet } from '@/components/pos/CobroSheet';
import { SesionCajaPanel } from '@/components/pos/SesionCajaPanel.web';
import { PendientesHoja } from '@/components/pos/PendientesHoja.web';
import { CobroDetalleHoja, type CobroListado } from '@/components/pos/CobroDetalleHoja.web';
import { CierresCaja } from '@/components/pos/CierresCaja.web';
import { VentaBonoModal } from '@/components/pos/VentaBonoModal';
import { VentaTarjetaRegaloModal } from '@/components/pos/VentaTarjetaRegaloModal';
import { GastosSection } from '@/components/informes/GastosSection';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import {
  Aviso, Boton, Cabecera, Cargando, Cifra, Delta, Enlace, Fila, Lista, Pagina, Pestanas, Pliegue, Seccion, useBreve, Vacio,
} from '@/components/numeros/kit.web';
import { voz } from '@/lib/negocio/voz';
import { useModulo } from '@/lib/negocio/usePerfil';

type Vista = 'hoy' | 'gastos' | 'cierres' | 'presupuestos';

type Presupuesto = { id: string; numero: number | null; contacto_nombre: string | null; total_cents: number; cita_id?: string | null };

type CobroFila = CobroListado & ConCita & {
  cliente_id?: string | null;
  profesional_id?: string | null;
  sesion_caja_id?: string | null;
};

type CobroAbierto =
  | { tipo: 'citas'; citas: CitaPendiente[] }
  | { tipo: 'walkin' }
  | { tipo: 'presupuesto'; presupuesto: Presupuesto };

type Linea = { nombre: string; precio: string; cantidad: string; ref_id?: string; tipo?: 'servicio' | 'producto' | 'suplemento' };

// La cita trae sus pagos para saber que parte del cobro es una senal de otro dia.
const CAMPOS_DINERO = 'total_cents, propina_cents, descuento_cents, efectivo_cents, datafono_cents, online_cents, bizum_cents, metodo, tarjetas_regalo_movimientos(importe_cents), citas!cobros_cita_id_fkey(pagos(tipo, importe_cents, estado))';
// cobros no tiene clave ajena a clientes ni a profesionales: los nombres se piden aparte.
const CAMPOS_COBRO = `id, cobrado_at, cita_id, cliente_id, profesional_id, idempotency_key, sesion_caja_id, ${CAMPOS_DINERO}`;

type ConCita = {
  citas?: { pagos?: Array<{ tipo?: string | null; importe_cents?: number | null; estado?: string | null }> | null } | null;
};

const senalDe = (c: ConCita) => (c.citas?.pagos ?? [])
  .filter((p) => p.tipo === 'senal' && SENAL_PAGADA.includes(p.estado ?? ''))
  .reduce((s, p) => s + (p.importe_cents ?? 0), 0);

function descargarCSV(nombre: string, filas: Array<Array<string | number>>) {
  const csv = filas.map((r) => r.map((c) => {
    const s = String(c ?? '');
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(';')).join('\r\n');
  // Con BOM para que Excel respete los acentos.
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const decimal = (cents: number | null | undefined) => ((cents ?? 0) / 100).toFixed(2).replace('.', ',');

function detalleConcepto(c: Concepto, conDia = false): string {
  const hora = format(parseISO(c.inicio), conDia ? 'd MMM · H:mm' : 'H:mm', { locale: es });
  const que = c.items.length > 1 ? contar(c.items.length, 'servicio') : (c.items[0].servicioNombre || 'Servicio');
  const quien = c.items[0].profesionalNombre;
  return [hora, que, quien].filter(Boolean).join(' · ');
}

function CajaScreen() {
  const router = useRouter();
  const moduloPresupuestos = useModulo('presupuestos');
  const { isMobile } = useResponsive();
  const params = useLocalSearchParams<{ seccion?: string }>();
  const [vista, setVista] = useState<Vista>(params.seccion === 'gastos' ? 'gastos' : 'hoy');
  useEffect(() => { if (params.seccion === 'gastos') setVista('gastos'); }, [params.seccion]);

  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [gestor, setGestor] = useState(false);
  const [conPresupuestos, setConPresupuestos] = useState(false);
  const [citasHoy, setCitasHoy] = useState<CitaPendiente[]>([]);
  const [citasAntiguas, setCitasAntiguas] = useState<CitaPendiente[]>([]);
  const [cobrosHoy, setCobrosHoy] = useState<CobroFila[]>([]);
  const [ingresosComparables, setIngresosComparables] = useState<number | null>(null);
  const [presupuestos, setPresupuestos] = useState<Presupuesto[]>([]);
  const [productos, setProductos] = useState<ProductoUpsellCandidato[]>([]);

  const [cobro, setCobro] = useState<CobroAbierto | null>(null);
  const [lineasCita, setLineasCita] = useState<Linea[]>([]);
  const [eleccion, setEleccion] = useState<{ titulo: string; citas: CitaPendiente[]; preseleccion?: string[] } | null>(null);
  const [detalle, setDetalle] = useState<CobroListado | null>(null);
  const [verManual, setVerManual] = useState(false);
  const [ventaBono, setVentaBono] = useState(false);
  const [ventaTarjeta, setVentaTarjeta] = useState(false);
  const breve = useBreve();

  const cargar = useCallback(async () => {
    try {
      const perfil = await getUserProfile();
      if (!perfil?.negocio_id) { setCargando(false); return; }
      const negocio = perfil.negocio_id;
      setGestor(can(perfil, 'config.ver'));
      setConPresupuestos(IS_DEMO_MODE || incluyePlan(perfil, 'presupuestos'));

      const ahora = new Date();
      const inicioHoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
      const finHoy = new Date(inicioHoy.getTime() + 86400000);
      // Mismo dia de la semana pasada, hasta esta misma hora: comparar con el dia entero haria que
      // cada manana pareciese un desastre.
      const semanaPasada = subDays(inicioHoy, 7);
      const semanaPasadaAhora = subDays(ahora, 7);

      const pedirCitas = (desde: Date | null, hasta: Date) => todasLasFilas<FilaCitaBD>((a, b) => {
        const consulta = supabase
          .from('citas')
          .select('id, inicio, estado, cobrada, cliente_id, grupo_id, orden_en_grupo, clientes(nombre), profesionales(nombre), servicios(nombre, precio), pagos(tipo, importe_cents, estado), cobros!cobros_cita_id_fkey(estado)')
          .eq('negocio_id', negocio)
          .eq('cobrada', false)
          .in('estado', ESTADOS_COBRABLES)
          .lt('inicio', hasta.toISOString());
        return (desde ? consulta.gte('inicio', desde.toISOString()) : consulta)
          .order('inicio', { ascending: false })
          .range(a, b) as unknown as PromiseLike<{ data: FilaCitaBD[] | null; error: unknown }>;
      });

      // Primero el dia: es lo que se mira. Lo antiguo y el catalogo llegan despues sin hacer esperar.
      const [pendientes, hoy, previa, presup] = await Promise.all([
        pedirCitas(inicioHoy, finHoy),
        supabase.from('cobros').select(CAMPOS_COBRO)
          .eq('negocio_id', negocio).eq('estado', 'completado')
          .gte('cobrado_at', inicioHoy.toISOString())
          .order('cobrado_at', { ascending: false }),
        supabase.from('cobros').select(CAMPOS_DINERO)
          .eq('negocio_id', negocio).eq('estado', 'completado')
          .gte('cobrado_at', semanaPasada.toISOString())
          .lte('cobrado_at', semanaPasadaAhora.toISOString()),
        supabase.from('presupuestos').select('id, numero, contacto_nombre, total_cents, cita_id')
          .eq('negocio_id', negocio).eq('estado', 'aceptado').is('cobro_id', null)
          .order('created_at', { ascending: true }),
      ]);

      const fallo = pendientes.error ?? hoy.error ?? previa.error ?? presup.error;
      if (fallo) throw fallo;

      setCitasHoy(pendientes.filas.filter(estaPorCobrar).map(aPendiente));
      const filasHoy = (hoy.data ?? []) as unknown as CobroFila[];
      const idsCli = Array.from(new Set(filasHoy.map((c) => c.cliente_id).filter(Boolean))) as string[];
      const idsPro = Array.from(new Set(filasHoy.map((c) => c.profesional_id).filter(Boolean))) as string[];
      const [cli, pro] = await Promise.all([
        idsCli.length ? supabase.from('clientes').select('id, nombre').in('id', idsCli) : Promise.resolve({ data: [] as Array<{ id: string; nombre: string }> }),
        idsPro.length ? supabase.from('profesionales').select('id, nombre').in('id', idsPro) : Promise.resolve({ data: [] as Array<{ id: string; nombre: string }> }),
      ]);
      const nombreCli = new Map((cli.data ?? []).map((c) => [c.id, c.nombre]));
      const nombrePro = new Map((pro.data ?? []).map((c) => [c.id, c.nombre]));
      setCobrosHoy(filasHoy.map((c) => ({
        ...c,
        clienteNombre: c.cliente_id ? nombreCli.get(c.cliente_id) ?? null : null,
        profesionalNombre: c.profesional_id ? nombrePro.get(c.profesional_id) ?? null : null,
      })));
      const anteriores = (previa.data ?? []) as unknown as Array<CobroDia & ConCita>;
      setIngresosComparables(anteriores.length ? resumenDia(anteriores.map((c) => ({ ...c, senal_cents: senalDe(c) }))).cobradoHoyCents : null);
      // Si la cita del presupuesto ya se cobro, ofrecerlo aqui seria cobrarlo dos veces.
      const aceptados = (presup.data ?? []) as Presupuesto[];
      const idsCitas = aceptados.map((p) => p.cita_id).filter(Boolean) as string[];
      const cobradas = idsCitas.length
        ? await supabase.from('citas').select('id').in('id', idsCitas).eq('cobrada', true)
        : { data: [] as Array<{ id: string }> };
      const yaCobradas = new Set((cobradas.data ?? []).map((c) => c.id));
      setPresupuestos(aceptados.filter((p) => !p.cita_id || !yaCobradas.has(p.cita_id)));
      setErrorCarga('');
      setCargando(false);

      const [antiguas, prods] = await Promise.all([
        pedirCitas(null, inicioHoy),
        supabase.from('productos').select('id, nombre, precio_cents, categoria')
          .eq('negocio_id', negocio).eq('activo', true).order('nombre'),
      ]);
      if (antiguas.error) throw antiguas.error;
      setCitasAntiguas(antiguas.filas.filter(estaPorCobrar).map(aPendiente));
      setProductos((prods.data ?? []) as ProductoUpsellCandidato[]);
    } catch (err) {
      reportarError(err, { origen: 'app', tipo: 'operativo' });
      setErrorCarga(mensajeDeError(err, 'No se ha podido cargar la caja. Vuelve a intentarlo.'));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const dentro = (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [role="dialog"]');
      if (dentro || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === 'n' && gestor) { e.preventDefault(); setCobro({ tipo: 'walkin' }); }
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [gestor]);

  const pendientes = useMemo(() => clasificarPendientes([...citasHoy, ...citasAntiguas], new Date()), [citasHoy, citasAntiguas]);
  const dia = useMemo(() => resumenDia(cobrosHoy.map((c) => ({ ...c, senal_cents: senalDe(c) }))), [cobrosHoy]);
  const variacion = ingresosComparables != null ? variacionPct(dia.cobradoHoyCents, ingresosComparables) : null;

  // Los productos gastados en la cita entran como lineas del ticket para que se cobren con el servicio.
  const cobrarCitas = useCallback(async (lista: CitaPendiente[]) => {
    const ids = lista.map((c) => c.id);
    let lineas: Linea[] = [];
    try {
      const [productos, aDomicilio] = await Promise.all([
        supabase.from('cita_productos').select('producto_id, nombre, precio_cents, cantidad').in('cita_id', ids),
        // Lo que cuesta ir a domicilio se cobra aparte del servicio, como linea propia del ticket.
        supabase.from('citas').select('domicilio_tarifa').in('id', ids).eq('domicilio', true).not('domicilio_tarifa', 'is', null),
      ]);
      if (productos.error) throw productos.error;
      if (aDomicilio.error) throw aDomicilio.error;
      const desplazamientoCents = (aDomicilio.data ?? []).reduce((t: number, r: { domicilio_tarifa: number | string | null }) => t + aCents(r.domicilio_tarifa), 0);
      lineas = [
        ...(productos.data ?? []).map((r: { producto_id: string | null; nombre: string; precio_cents: number | null; cantidad: number | null }) => ({
          nombre: r.nombre,
          precio: centimosATexto(Number(r.precio_cents ?? 0)),
          cantidad: String(r.cantidad ?? 1),
          ref_id: r.producto_id ?? undefined,
        })),
        ...lineaDesplazamiento(desplazamientoCents),
      ];
    } catch (e) {
      // Se puede cobrar igual, pero quien cobra tiene que saber que falta algo en el ticket.
      reportarError(e, { origen: 'app', tipo: 'operativo' });
      breve.mostrar('No se han podido traer los productos ni el desplazamiento de la cita: añádelos a mano.');
    }
    setLineasCita(lineas);
    setEleccion(null);
    setCobro({ tipo: 'citas', citas: lista });
  }, []);

  const trasCobrar = async (texto: string) => {
    setCobro(null);
    setLineasCita([]);
    breve.mostrar(texto);
    await cargar();
  };

  const descargarDia = () => {
    const filas: Array<Array<string | number>> = [['Hora', voz('Clienta', 'Cliente'), 'Método', 'Total (€)', 'Efectivo (€)', 'Tarjeta (€)', 'Tarjeta regalo (€)', 'Propina (€)']];
    cobrosHoy.forEach((c) => {
      const pago = porFormaDePago(c);
      filas.push([
        format(parseISO(c.cobrado_at), 'HH:mm'), c.clienteNombre ?? '', comoSePago(c),
        decimal(c.total_cents), decimal(pago.efectivoCents), decimal(pago.tarjetaCents), decimal(pago.regaloCents), decimal(c.propina_cents),
      ]);
    });
    descargarCSV(`caja-cobros-${format(new Date(), 'yyyy-MM-dd')}.csv`, filas);
  };

  const hoyTexto = format(new Date(), "EEEE d 'de' MMMM", { locale: es });
  const unaCita = cobro?.tipo === 'citas' && cobro.citas.length === 1 ? cobro.citas[0] : null;
  const sugerencia = unaCita ? elegirCandidatoUpsell(unaCita.servicioNombre, productos) : null;
  const totalPendienteHoy = pendientes.totalHoyCents + presupuestos.reduce((s, p) => s + p.total_cents, 0);

  const filaConcepto = (c: Concepto, conDia = false, marca?: Record<string, string>) => (
    <Fila
      key={c.clave}
      titulo={c.clienteNombre || voz('Sin clienta', 'Sin cliente')}
      detalle={detalleConcepto(c, conDia)}
      importe
      valor={<>{formatEUR(c.pendienteCents, { decimales: 'auto' })}{c.senalCents > 0 ? <small>señal {formatEUR(c.senalCents, { decimales: 'auto' })}</small> : null}</>}
      onPress={() => void cobrarCitas(c.items)}
      accion={c.items.length > 1 ? (
        <Enlace neutro onClick={(e) => {
          e.stopPropagation();
          setEleccion({ titulo: c.clienteNombre || voz('Sin clienta', 'Sin cliente'), citas: c.items, preseleccion: c.items.map((i) => i.id) });
        }}>Elegir</Enlace>
      ) : undefined}
      {...marca}
    />
  );

  if (!cargando && !gestor) {
    return (
      <Pagina ancho="estrecho">
        <Cabecera titulo="Caja" />
        <Vacio titulo="La caja la lleva dirección">Puedes cobrar una cita desde su ficha en la agenda.</Vacio>
      </Pagina>
    );
  }

  return (
    <Pagina>
      <Cabecera
        titulo="Caja"
        detalle={hoyTexto}
        acciones={(
          <span data-demo="caja-venta" style={{ display: 'contents' }}>
            <Boton tipo="quieto" icono="help-circle-outline" aria-label="Manual de esta página" onClick={() => setVerManual(true)} />
            <Boton onClick={() => setVentaBono(true)}>Vender bono</Boton>
            <Boton onClick={() => setVentaTarjeta(true)}>Tarjeta regalo</Boton>
            <Boton tipo="principal" data-demo-abrir="caja-cobrar" onClick={() => setCobro({ tipo: 'walkin' })}>Nueva venta</Boton>
          </span>
        )}
      />

      <Pestanas<Vista>
        etiqueta="Secciones de Caja"
        valor={vista}
        onCambio={(v) => {
          if (v === 'presupuestos') { router.push('/(tabs)/presupuestos' as never); return; }
          setVista(v);
        }}
        opciones={[
          { valor: 'hoy', etiqueta: 'Hoy' },
          { valor: 'gastos', etiqueta: 'Gastos' },
          { valor: 'cierres', etiqueta: 'Cierres' },
          ...(conPresupuestos && moduloPresupuestos ? [{ valor: 'presupuestos' as Vista, etiqueta: 'Presupuestos' }] : []),
        ]}
      />

      {vista === 'gastos' ? <GastosSection /> : null}
      {vista === 'cierres' ? <CierresCaja /> : null}

      {vista === 'hoy' ? (cargando ? <Cargando /> : (
        <>
          {errorCarga ? <div style={{ marginBottom: 16 }}><Aviso tono="error" titulo={errorCarga} acciones={<Enlace onClick={() => void cargar()}>Reintentar</Enlace>} /></div> : null}

          <div className="n-dia" data-demo="caja-arqueo">
            <div>
              <Cifra
                grande
                etiqueta="Cobrado hoy"
                valor={formatEUR(dia.cobradoHoyCents)}
                nota={variacion != null
                  ? <>{Math.round(Math.abs(variacion)) === 0 ? 'Igual que' : <><Delta pct={variacion} /> frente a</>} {ingresosComparables != null && Math.round(Math.abs(variacion)) !== 0 ? `${formatEUR(ingresosComparables, { decimales: 'nunca' })} ` : ''}el {format(subDays(new Date(), 7), 'EEEE', { locale: es })} pasado a esta hora</>
                  : undefined}
              />
              {dia.cobros > 0 ? (
                <div className="n-dia-desglose">
                  {[
                    dia.efectivoCents ? <span key="e">Efectivo <b>{formatEUR(dia.efectivoCents, { decimales: 'auto' })}</b></span> : null,
                    dia.tarjetaCents ? <span key="t">Tarjeta <b>{formatEUR(dia.tarjetaCents, { decimales: 'auto' })}</b></span> : null,
                    dia.bizumCents ? <span key="b">Bizum <b>{formatEUR(dia.bizumCents, { decimales: 'auto' })}</b></span> : null,
                    dia.onlineCents ? <span key="o">Online <b>{formatEUR(dia.onlineCents, { decimales: 'auto' })}</b></span> : null,
                    dia.propinasCents ? <span key="p">Propinas <b>{formatEUR(dia.propinasCents, { decimales: 'auto' })}</b></span> : null,
                    dia.regaloCents ? <span key="r">Tarjeta regalo <b>{formatEUR(dia.regaloCents, { decimales: 'auto' })}</b></span> : null,
                    dia.senalesCents ? <span key="s">Señales de otros días <b>{formatEUR(dia.senalesCents, { decimales: 'auto' })}</b></span> : null,
                  ].filter(Boolean).flatMap((n, i) => (i ? [<span key={`s${i}`}> · </span>, n] : [n]))}
                </div>
              ) : null}
            </div>
            <Cifra
              derecha
              grande={totalPendienteHoy > 0}
              etiqueta="Por cobrar hoy"
              valor={formatEUR(totalPendienteHoy, { decimales: 'auto' })}
              nota={contar(pendientes.ahora.length + pendientes.luegoHoy.length + presupuestos.length, voz('clienta', 'cliente'))}
            />
          </div>

          <SesionCajaPanel
            cobrosHoy={dia.cobros}
            fueraDeArqueo={cobrosHoy.filter((c) => !c.sesion_caja_id).length}
            onCambio={() => void cargar()}
          />

          <Seccion titulo="Por cobrar">
            {pendientes.ahora.length === 0 && pendientes.luegoHoy.length === 0 && presupuestos.length === 0 && pendientes.anteriores.length === 0 ? (
              <Vacio>Nada por cobrar. Todo al día.</Vacio>
            ) : (
              <Lista>
                {pendientes.ahora.map((c, i) => filaConcepto(c, false, i === 0 ? { 'data-demo': 'caja-cobro' } : undefined))}
                {presupuestos.map((p) => (
                  <Fila
                    key={p.id}
                    titulo={p.contacto_nombre || 'Sin nombre'}
                    detalle={`Presupuesto P-${p.numero} aceptado`}
                    importe
                    valor={formatEUR(p.total_cents, { decimales: 'auto' })}
                    onPress={() => setCobro({ tipo: 'presupuesto', presupuesto: p })}
                  />
                ))}
                {pendientes.anteriores.length > 0 ? (
                  <Fila
                    titulo="De días anteriores"
                    detalle={contar(pendientes.citasAnteriores, 'cita sin cobrar', 'citas sin cobrar')}
                    importe
                    valor={formatEUR(pendientes.totalAnterioresCents, { decimales: 'auto' })}
                    flecha
                    onPress={() => setEleccion({
                      titulo: 'De días anteriores',
                      citas: pendientes.anteriores.flatMap((c) => c.items),
                    })}
                  />
                ) : null}
                {pendientes.luegoHoy.length > 0 ? (
                  <Pliegue
                    titulo="Más tarde hoy"
                    nota={`${contar(pendientes.luegoHoy.length, voz('clienta', 'cliente'))} · ${formatEUR(pendientes.luegoHoy.reduce((s, c) => s + c.pendienteCents, 0), { decimales: 'auto' })}`}
                  >
                    <Lista>{pendientes.luegoHoy.map((c) => filaConcepto(c))}</Lista>
                  </Pliegue>
                ) : null}
              </Lista>
            )}
          </Seccion>

          <Seccion
            titulo="Cobrado hoy"
            nota={dia.cobros > 0 ? contar(dia.cobros, 'cobro') : undefined}
            accion={dia.cobros > 0 ? <Enlace neutro onClick={descargarDia}>Descargar</Enlace> : undefined}
          >
            <div data-demo="caja-facturas">
              {cobrosHoy.length === 0 ? <Vacio>Aún no has cobrado nada hoy.</Vacio> : (
                <Lista>
                  {cobrosHoy.map((c) => (
                    <Fila
                      key={c.id}
                      inicio={<span className="n-fila-hora">{format(parseISO(c.cobrado_at), 'H:mm')}</span>}
                      titulo={c.clienteNombre || voz('Sin clienta', 'Sin cliente')}
                      detalle={[comoSePago(c), c.profesionalNombre].filter(Boolean).join(' · ')}
                      importe
                      valor={formatEUR(c.total_cents, { decimales: 'auto' })}
                      onPress={() => setDetalle(c)}
                    />
                  ))}
                </Lista>
              )}
            </div>
          </Seccion>
        </>
      )) : null}

      {cobro?.tipo === 'citas' ? (
        <CobroSheet
          mode="cita"
          citaIds={cobro.citas.map((c) => c.id)}
          pendienteCents={cobro.citas.reduce((s, c) => s + c.precioCents, 0) - cobro.citas.reduce((s, c) => s + c.senalCents, 0)}
          senalCents={cobro.citas.reduce((s, c) => s + c.senalCents, 0)}
          titulo={cobro.citas[0]?.clienteNombre || 'Cobrar'}
          subtitulo={cobro.citas.length > 1 ? contar(cobro.citas.length, 'servicio') : (cobro.citas[0]?.servicioNombre ?? undefined)}
          lineasIniciales={lineasCita.length ? lineasCita : undefined}
          sugerencia={sugerencia}
          onClose={(dudoso) => { setCobro(null); setLineasCita([]); if (dudoso) void cargar(); }}
          onSuccess={(ids, citas) => void trasCobrar(citas.length < cobro.citas.length ? 'Cobrado en parte. Lo que falta sigue por cobrar.'
            : ids.length > 1 ? `${ids.length} cobros registrados` : 'Cobro registrado')}
        />
      ) : null}
      {cobro?.tipo === 'walkin' ? (
        <CobroSheet mode="walkin" onClose={(dudoso) => { setCobro(null); if (dudoso) void cargar(); }} onSuccess={(ids) => void trasCobrar(ids.length > 0 ? 'Venta registrada' : 'Vale entregado')} />
      ) : null}
      {cobro?.tipo === 'presupuesto' ? (
        <CobroSheet
          mode="presupuesto"
          presupuestoId={cobro.presupuesto.id}
          pendienteCents={cobro.presupuesto.total_cents}
          titulo={`Presupuesto P-${cobro.presupuesto.numero}`}
          subtitulo={cobro.presupuesto.contacto_nombre || undefined}
          onClose={(dudoso) => { setCobro(null); if (dudoso) void cargar(); }}
          onSuccess={() => void trasCobrar('Presupuesto cobrado')}
        />
      ) : null}

      {eleccion ? (
        <PendientesHoja
          titulo={eleccion.titulo}
          citas={eleccion.citas}
          preseleccion={eleccion.preseleccion}
          onCerrar={() => setEleccion(null)}
          onCobrar={(ids) => void cobrarCitas(eleccion.citas.filter((c) => ids.includes(c.id)))}
        />
      ) : null}

      {detalle ? (
        <CobroDetalleHoja
          cobro={detalle}
          onCerrar={() => setDetalle(null)}
          onVerLibro={() => router.push('/(tabs)/informes?ver=registros' as never)}
          onCambio={(texto) => { setDetalle(null); breve.mostrar(texto); void cargar(); }}
        />
      ) : null}

      {verManual ? <ManualPanel content={manualCaja} isMobile={isMobile} onClose={() => setVerManual(false)} /> : null}
      {ventaBono ? (
        <VentaBonoModal
          onClose={() => setVentaBono(false)}
          onSuccess={() => { setVentaBono(false); breve.mostrar('Bono vendido'); void cargar(); }}
        />
      ) : null}
      {ventaTarjeta ? (
        <VentaTarjetaRegaloModal
          onClose={() => setVentaTarjeta(false)}
          onSuccess={() => { setVentaTarjeta(false); breve.mostrar('Tarjeta regalo vendida'); void cargar(); }}
        />
      ) : null}
      {breve.nodo}
    </Pagina>
  );
}

export default withClientDataGate(CajaScreen, 'Caja');
