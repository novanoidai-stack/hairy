// Numeros: una lectura del negocio. Antes eran quince KPI en tarjetas y catorce secciones en fila; lo
// que hacia falta era contestar tres cosas: que ha pasado, por que y que hacer. Las cuentas estan en
// lib/informes/lecturaNegocio.ts. Comisiones y liquidaciones viven ahora en Equipo.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { format, parseISO, subMonths } from 'date-fns';
import { es } from 'date-fns/locale';
import { Ionicons } from '@expo/vector-icons';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { getUserProfile, canAccessInformes } from '@/lib/auth';
import { incluyePlan } from '@/lib/planes';
import { reportarError } from '@/lib/reportarError';
import { mensajeDeError } from '@/lib/errores';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { useAyudaIA } from '@/lib/hooks/useAyudaIA';
import { ejecutarAccion } from '@/lib/chispaOps';
import { CITA_STATUS, NEGOCIO_ID_FALLBACK } from '@/lib/constants';
import { esActiva } from '@/lib/citasMetrics';
import { todasLasFilas } from '@/lib/datos/todasLasFilas';
import { aCentimos, centimosATexto, formatEUR } from '@/lib/dinero';
import { regaloDe } from '@/lib/caja/resumenDia';
import { ocupacion, type CitaMes } from '@/lib/equipo/numeros';
import type { FilaBloqueo } from '@/lib/equipo/ausencias';
import type { FilaCierre, FilaHorario } from '@/lib/equipo/turnos';
import {
  accionesDelPeriodo, clientasEnRiesgo, conCobroDelLibro, huecoMedioMin, medir, periodoDe, reposoAprovechado, reservasSolas, serieAcumulada,
  type CitaInforme, type CobroInforme, type Periodos, type Rango, type TipoPeriodo,
} from '@/lib/informes/lecturaNegocio';
import {
  cohortesRetencion, embudoFidelizacion, frasesCohortes, frecuenciaRetorno, serieBaseFidelizada, type VisitaHistorica,
} from '@/lib/informes/retencionClientes';
import { manualInformes } from '@/lib/manuals/informes';
import { withClientDataGate } from '@/components/PrivacyGateOverlay';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { DemoSpotlight } from '@/components/ui/DemoSpotlight';
import { TarjetaAyudaIA } from '@/components/chispa/TarjetaAyudaIA.web';
import type { AccionEstado } from '@/components/chispa/BloqueRenderer.web';
import { VistaAgenda, VistaClientas, VistaIngresos, VistaResumen, type DatosNumeros } from '@/components/informes/VistasNumeros.web';
import { RegistrosLegales } from '@/components/informes/RegistrosLegales.web';
import { abrirInformePdf, descargarCitasCsv } from '@/components/informes/exportarInforme.web';
import {
  Aviso, Boton, Cabecera, Cargando, Campo, Entrada, Hoja, Pagina, Pestanas, Pliegue, Segmento, useBreve, Vacio,
} from '@/components/numeros/kit.web';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

type Vista = 'resumen' | 'ingresos' | 'agenda' | 'clientas' | 'registros';

type Linea = { cobro_id: string; tipo: string; ref_id: string | null; nombre: string | null; precio_cents: number; cantidad: number };
type Nombrado = { id: string; nombre: string };
type Servicio = Nombrado & { precio: number | null };
type Gasto = { importe_cents: number; fecha: string; categoria: string | null };
type Resena = { puntuacion: number; created_at: string };
type Historico = { cliente_id: string | null; inicio: string; servicio_id?: string | null };

type Crudo = {
  cobros: Array<CobroInforme & { id: string }>;
  citas: Array<CitaInforme & { ventanas_ocupadas?: string | null }>;
  lineas: Linea[];
  profesionales: Array<Nombrado & { activo: boolean }>;
  servicios: Servicio[];
  clientes: Nombrado[];
  gastos: Gasto[];
  resenas: Resena[];
  historico: Historico[];
  historicoRecortado: boolean;
  horarios: FilaHorario[];
  bloqueos: FilaBloqueo[];
  cierres: FilaCierre[];
  conCita: Set<string>;
  stockBajo: number;
  config: Record<string, unknown>;
};

const MESES_HISTORICO = 13;

function etiquetaPeriodo(p: Periodos): string {
  const { desde, hasta } = p.completo;
  if (p.tipo === 'mes') return format(desde, 'MMMM yyyy', { locale: es });
  if (p.tipo === 'anio') return format(desde, 'yyyy');
  if (p.tipo === 'trimestre') return `${format(desde, 'MMMM', { locale: es })} a ${format(hasta, 'MMMM yyyy', { locale: es })}`;
  return `${format(desde, 'd MMM', { locale: es })} a ${format(hasta, 'd MMM yyyy', { locale: es })}`;
}

/** La cola de "frente a 704 €": a que se compara. */
function etiquetaAnterior(p: Periodos): string {
  const alturas = p.enCurso ? 'a estas alturas ' : '';
  if (p.tipo === 'mes') {
    const mes = format(p.anteriorCompleto.desde, 'MMMM', { locale: es });
    return p.enCurso ? `a estas alturas de ${mes}` : `en ${mes}`;
  }
  if (p.tipo === 'semana') return p.enCurso ? 'a estas alturas de la semana pasada' : 'la semana anterior';
  if (p.tipo === 'trimestre') return `${alturas}${p.enCurso ? 'del trimestre pasado' : 'el trimestre anterior'}`;
  if (p.tipo === 'anio') {
    const anio = format(p.anteriorCompleto.desde, 'yyyy');
    return p.enCurso ? `a estas alturas de ${anio}` : `en ${anio}`;
  }
  return 'los días anteriores';
}

const dentro = (iso: string | null | undefined, r: Rango) => {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return t >= r.desde.getTime() && t <= r.hasta.getTime();
};

const sumar = (m: Map<string, number>, clave: string, cents: number) => m.set(clave, (m.get(clave) ?? 0) + cents);

function InformesScreen() {
  const router = useRouter();
  const { isMobile } = useResponsive();
  const params = useLocalSearchParams<{ ver?: string }>();
  const [vista, setVista] = useState<Vista>(params.ver === 'registros' ? 'registros' : 'resumen');
  useEffect(() => { if (params.ver === 'registros') setVista('registros'); }, [params.ver]);

  const [tipo, setTipo] = useState<TipoPeriodo>('mes');
  const [pasos, setPasos] = useState(0);
  const [medida, setMedida] = useState<{ desde: string; hasta: string }>(() => {
    const hoy = new Date();
    return { desde: format(new Date(hoy.getFullYear(), hoy.getMonth(), 1), 'yyyy-MM-dd'), hasta: format(hoy, 'yyyy-MM-dd') };
  });

  const periodos = useMemo(() => periodoDe(tipo, pasos, new Date(), tipo === 'rango' ? {
    desde: parseISO(medida.desde),
    hasta: new Date(`${medida.hasta}T23:59:59`),
  } : undefined), [tipo, pasos, medida]);

  const [denegado, setDenegado] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [negocioId, setNegocioId] = useState('');
  const [conSenales, setConSenales] = useState(false);
  const [crudo, setCrudo] = useState<Crudo | null>(null);
  const [verManual, setVerManual] = useState(false);
  const [objetivo, setObjetivo] = useState<string | null>(null);
  const [guardandoObjetivo, setGuardandoObjetivo] = useState(false);
  const breve = useBreve();

  // Demo guiada: enfocar las descargas cuando la guia lo pide.
  const [demoExport, setDemoExport] = useState(false);
  const exportRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onDemo = (e: Event) => setDemoExport((e as CustomEvent).detail?.action === 'informes-export');
    window.addEventListener('mecha-demo', onDemo);
    return () => window.removeEventListener('mecha-demo', onDemo);
  }, []);

  // Cambiar de periodo deprisa lanza varias cargas: solo vale la ultima.
  const ultimaCarga = useRef(0);

  const cargar = useCallback(async (p: Periodos) => {
    const esta = ++ultimaCarga.current;
    setCargando(true);
    setError('');
    try {
      const perfil = await getUserProfile();
      if (!canAccessInformes(perfil)) { setDenegado(true); return; }
      const negocio = perfil?.negocio_id || NEGOCIO_ID_FALLBACK;
      setNegocioId(negocio);
      setConSenales(IS_DEMO_MODE || !!(perfil && incluyePlan(perfil, 'senales')));
      const conStock = IS_DEMO_MODE || !!(perfil && incluyePlan(perfil, 'inventario'));

      const desde = p.anteriorCompleto.desde.toISOString();
      const hasta = p.completo.hasta.toISOString();
      const ahora = new Date().toISOString();

      const [cobros, citas, historico, clientes, profs, srvs, gastos, resenas, futuras, bloqueos, cierres, stock, cfg] = await Promise.all([
        todasLasFilas<CobroInforme & { id: string }>((a, b) => supabase.from('cobros')
          .select('id, cobrado_at, total_cents, propina_cents, descuento_cents, efectivo_cents, datafono_cents, online_cents, bizum_cents, metodo, estado, profesional_id, cliente_id, cita_id, tarjetas_regalo_movimientos(importe_cents)')
          .eq('negocio_id', negocio).eq('estado', 'completado').gte('cobrado_at', desde).lte('cobrado_at', hasta)
          .order('cobrado_at').range(a, b) as unknown as PromiseLike<{ data: Array<CobroInforme & { id: string }> | null; error: unknown }>),
        todasLasFilas<Crudo['citas'][number]>((a, b) => supabase.from('citas')
          .select('id, inicio, fin, fin_activa, fin_espera, ventanas_ocupadas, estado, profesional_id, servicio_id, cliente_id, cobrada, canal, created_at, cancelado_por, motivo_cancelacion')
          .eq('negocio_id', negocio).gte('inicio', desde).lte('inicio', hasta)
          .order('inicio').range(a, b) as unknown as PromiseLike<{ data: Crudo['citas'] | null; error: unknown }>),
        todasLasFilas<Historico>((a, b) => supabase.from('citas')
          .select('cliente_id, inicio, servicio_id')
          .eq('negocio_id', negocio).eq('estado', CITA_STATUS.COMPLETADA).not('cliente_id', 'is', null)
          .gte('inicio', subMonths(new Date(), MESES_HISTORICO).toISOString())
          .order('inicio').range(a, b) as unknown as PromiseLike<{ data: Historico[] | null; error: unknown }>),
        todasLasFilas<Nombrado>((a, b) => supabase.from('clientes').select('id, nombre').eq('negocio_id', negocio).range(a, b) as unknown as PromiseLike<{ data: Nombrado[] | null; error: unknown }>),
        supabase.from('profesionales').select('id, nombre, activo').eq('negocio_id', negocio),
        supabase.from('servicios').select('id, nombre, precio').eq('negocio_id', negocio),
        supabase.from('gastos').select('importe_cents, fecha, categoria').eq('negocio_id', negocio).gte('fecha', desde).lte('fecha', hasta),
        supabase.from('resenas').select('puntuacion, created_at').eq('negocio_id', negocio).gte('created_at', p.visto.desde.toISOString()).lte('created_at', hasta),
        supabase.from('citas').select('cliente_id').eq('negocio_id', negocio).gt('inicio', ahora).in('estado', ['pendiente', 'confirmada']).not('cliente_id', 'is', null).limit(1000),
        supabase.from('bloqueos_profesional').select('profesional_id, tipo, inicio, fin, motivo').eq('negocio_id', negocio).lte('inicio', hasta).gte('fin', desde).limit(1000),
        supabase.from('cierres_negocio').select('fecha, motivo').eq('negocio_id', negocio),
        conStock ? supabase.rpc('productos_stock_bajo') : Promise.resolve({ data: null, error: null }),
        supabase.from('negocio_config').select('config').eq('negocio_id', negocio).maybeSingle(),
      ]);

      const fallo = cobros.error ?? citas.error ?? historico.error ?? clientes.error ?? profs.error ?? srvs.error ?? gastos.error;
      if (fallo) throw fallo;

      const ids = (profs.data ?? []).map((x) => x.id);
      const horarios = ids.length
        ? await supabase.from('horarios_profesional').select('profesional_id, dia_semana, hora_inicio, hora_fin, turno').in('profesional_id', ids)
        : { data: [] as FilaHorario[], error: null };

      // cobro_lineas no tiene negocio_id: se filtra por los cobros recien cargados, a tramos.
      const lineas: Linea[] = [];
      const idsCobros = cobros.filas.map((c) => c.id);
      const tramos: string[][] = [];
      for (let i = 0; i < idsCobros.length; i += 200) tramos.push(idsCobros.slice(i, i + 200));
      const respuestas = await Promise.all(tramos.map((t) => supabase
        .from('cobro_lineas').select('cobro_id, tipo, ref_id, nombre, precio_cents, cantidad').in('cobro_id', t)));
      respuestas.forEach((r) => { if (r.data) lineas.push(...(r.data as Linea[])); });
      if (esta !== ultimaCarga.current) return;

      setCrudo({
        cobros: cobros.filas,
        // El libro de cobros manda: citas.cobrada puede quedar en false con el cobro hecho.
        citas: conCobroDelLibro(citas.filas, cobros.filas),
        lineas,
        profesionales: (profs.data ?? []) as Crudo['profesionales'],
        servicios: (srvs.data ?? []) as Servicio[],
        clientes: clientes.filas,
        gastos: (gastos.data ?? []) as Gasto[],
        resenas: (resenas.data ?? []) as Resena[],
        historico: historico.filas,
        historicoRecortado: historico.recortado,
        horarios: (horarios.data ?? []) as FilaHorario[],
        bloqueos: (bloqueos.data ?? []) as unknown as FilaBloqueo[],
        cierres: (cierres.data ?? []) as FilaCierre[],
        conCita: new Set((futuras.data ?? []).map((c: { cliente_id: string }) => c.cliente_id)),
        stockBajo: Number((stock.data as { total?: number } | null)?.total ?? 0),
        config: ((cfg.data as { config?: Record<string, unknown> } | null)?.config) ?? {},
      });
    } catch (err) {
      reportarError(err, { origen: 'app', tipo: 'operativo' });
      if (esta === ultimaCarga.current) setError(mensajeDeError(err, 'No se han podido cargar los números. Vuelve a intentarlo.'));
    } finally {
      if (esta === ultimaCarga.current) setCargando(false);
    }
  }, []);

  useEffect(() => { void cargar(periodos); }, [cargar, periodos]);

  const datos = useMemo<DatosNumeros | null>(() => {
    if (!crudo) return null;
    const p = periodos;
    const precios = new Map(crudo.servicios.map((s) => [s.id, Math.round(Number(s.precio ?? 0) * 100)]));
    const precio = (id?: string | null) => (id ? precios.get(id) ?? 0 : 0);
    const nombres = (lista: Nombrado[]) => new Map(lista.map((x) => [x.id, x.nombre]));
    const nSrv = nombres(crudo.servicios);
    const nPro = nombres(crudo.profesionales);
    const nCli = nombres(crudo.clientes);

    const m = medir(p.visto, crudo.cobros, crudo.citas, precio);
    const mAnt = medir(p.anterior, crudo.cobros, crudo.citas, precio);

    const cobrosRango = (r: Rango) => crudo.cobros.filter((c) => dentro(c.cobrado_at, r));
    const citasRango = (r: Rango) => crudo.citas.filter((c) => dentro(c.inicio, r));
    const lineasDe = (r: Rango) => {
      const ids = new Set(cobrosRango(r).map((c) => c.id));
      return crudo.lineas.filter((l) => ids.has(l.cobro_id));
    };

    const porServicioDe = (r: Rango) => {
      const mapa = new Map<string, number>();
      for (const l of lineasDe(r)) {
        if (l.tipo !== 'servicio' || !l.ref_id) continue;
        sumar(mapa, l.ref_id, (l.precio_cents || 0) * (l.cantidad || 1));
      }
      return mapa;
    };
    const porProfesionalDe = (r: Rango) => {
      const mapa = new Map<string, number>();
      for (const c of cobrosRango(r)) {
        if (c.profesional_id) sumar(mapa, c.profesional_id, (c.total_cents ?? 0) - (c.propina_cents ?? 0));
      }
      return mapa;
    };

    const activos = crudo.profesionales.filter((x) => x.activo);
    const ocupacionDe = (r: Rango) => {
      let min = 0;
      let cita = 0;
      const porProf = activos.map((x) => {
        const o = ocupacion({
          profesionalId: x.id, desde: r.desde, hasta: r.hasta, horarios: crudo.horarios, bloqueos: crudo.bloqueos, cierres: crudo.cierres,
          citas: citasRango(r).filter((c) => c.profesional_id === x.id) as CitaMes[],
        });
        min += o.minutosHorario;
        cita += o.minutosCita;
        return { x, o };
      });
      return { pct: min > 0 ? Math.round((cita / min) * 100) : null, porProf };
    };
    const ocu = ocupacionDe(p.visto);
    const ocuAnt = ocupacionDe(p.anterior);
    const facturado = porProfesionalDe(p.visto);

    const gastosDe = (r: Rango) => crudo.gastos.filter((g) => dentro(g.fecha, r));
    const gastosPorCategoria = new Map<string, number>();
    gastosDe(p.visto).forEach((g) => sumar(gastosPorCategoria, g.categoria || 'otros', g.importe_cents || 0));

    const visitas: VisitaHistorica[] = crudo.historico
      .filter((h) => h.cliente_id)
      .map((h) => ({ clienteId: h.cliente_id as string, fecha: parseISO(h.inicio), servicioId: h.servicio_id ?? null }));
    const embudo = embudoFidelizacion(visitas, { desde: p.visto.desde, hasta: p.visto.hasta });
    const embudoAnt = embudoFidelizacion(visitas, { desde: p.anterior.desde, hasta: p.anterior.hasta });
    const frecuencia = frecuenciaRetorno(visitas);
    const cohortes = cohortesRetencion(visitas, { meses: 12, hasta: new Date(), offsets: 6 });
    const enRiesgo = clientasEnRiesgo(visitas, crudo.conCita, new Date());

    const porClienta = new Map<string, number>();
    const porMetodo = new Map<string, number>();
    const porDiaSemana = [0, 0, 0, 0, 0, 0, 0];
    for (const c of cobrosRango(p.visto)) {
      const neto = (c.total_cents ?? 0) - (c.propina_cents ?? 0);
      if (c.cliente_id) sumar(porClienta, c.cliente_id, neto);
      const regalo = regaloDe(c);
      if (regalo > 0) sumar(porMetodo, 'tarjeta_regalo', regalo);
      if (regalo !== neto) sumar(porMetodo, c.metodo ?? 'otros', neto - regalo);
      const dia = new Date(c.cobrado_at as string).getDay();
      porDiaSemana[(dia + 6) % 7] += neto;
    }

    let serviciosCents = 0;
    let productosCents = 0;
    for (const l of lineasDe(p.visto)) {
      const v = (l.precio_cents || 0) * (l.cantidad || 1);
      if (l.tipo === 'producto') productosCents += v; else serviciosCents += v;
    }

    const citasVistas = citasRango(p.visto);
    const mapa = [0, 1, 2, 3, 4].map(() => [0, 0, 0, 0, 0, 0, 0]);
    const ausenciasPorServicio = new Map<string, number>();
    const motivos = new Map<string, number>();
    const combos = new Map<string, number>();
    const mismoDia = new Map<string, string[]>();
    let canceladasCliente = 0;
    for (const c of citasVistas) {
      const fecha = new Date(c.inicio);
      if (c.estado === 'no_presentada' && c.servicio_id) sumar(ausenciasPorServicio, c.servicio_id, 1);
      if (c.estado === 'cancelada') {
        if (c.motivo_cancelacion) sumar(motivos, c.motivo_cancelacion, 1);
        if (c.cancelado_por === 'cliente') canceladasCliente += 1;
      }
      if (c.estado === 'cancelada' || c.estado === 'no_presentada') continue;
      const hora = fecha.getHours();
      const franja = hora < 11 ? 0 : hora < 13 ? 1 : hora < 15 ? 2 : hora < 17 ? 3 : 4;
      mapa[franja][(fecha.getDay() + 6) % 7] += 1;
      if (c.cliente_id && c.servicio_id) {
        const clave = `${c.cliente_id}|${format(fecha, 'yyyy-MM-dd')}`;
        mismoDia.set(clave, [...(mismoDia.get(clave) ?? []), c.servicio_id]);
      }
    }
    for (const ids of mismoDia.values()) {
      if (ids.length < 2) continue;
      sumar(combos, ids.map((id) => nSrv.get(id) ?? 'Servicio').sort().join(' + '), 1);
    }

    const gastosCents = gastosDe(p.visto).reduce((s, g) => s + (g.importe_cents || 0), 0);
    const reposo = reposoAprovechado(citasVistas);
    const valoraciones = crudo.resenas.filter((r) => dentro(r.created_at, p.visto));

    return {
      periodos: p,
      etiquetaAnterior: etiquetaAnterior(p),
      m,
      mAnt,
      serie: serieAcumulada(p, crudo.cobros),
      reservadoCents: crudo.citas
        .filter((c) => esActiva(c) && new Date(c.inicio).getTime() > p.visto.hasta.getTime() && dentro(c.inicio, p.completo))
        .reduce((s, c) => s + precio(c.servicio_id), 0),
      objetivoCents: typeof crudo.config.objetivoMensualCents === 'number' && crudo.config.objetivoMensualCents > 0 ? crudo.config.objetivoMensualCents : null,
      ocupacionPct: ocu.pct,
      ocupacionAntPct: ocuAnt.pct,
      ocupacionPorProf: ocu.porProf
        .map(({ x, o }) => ({
          id: x.id,
          nombre: x.nombre,
          pct: o.pct,
          eurosHoraCents: o.minutosCita > 0 && facturado.has(x.id) ? Math.round((facturado.get(x.id)! / o.minutosCita) * 60) : null,
        }))
        .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1)),
      gastosCents,
      gastosAntCents: gastosDe(p.anterior).reduce((s, g) => s + (g.importe_cents || 0), 0),
      gastosPorCategoria,
      nuevas: embudo.nuevos,
      nuevasAnt: embudoAnt.nuevos,
      porServicio: porServicioDe(p.visto),
      porServicioAnt: porServicioDe(p.anterior),
      porProfesional: facturado,
      porProfesionalAnt: porProfesionalDe(p.anterior),
      porClienta,
      porMetodo,
      serviciosCents,
      productosCents,
      porDiaSemana,
      mapa,
      ausenciasPorServicio,
      motivosCancelacion: Array.from(motivos.entries()).map(([motivo, veces]) => ({ motivo, veces })).sort((a, b) => b.veces - a.veces),
      canceladasCliente,
      reposoPct: reposo.pct,
      reposoMin: Math.round(reposo.totalMin),
      huecoMin: huecoMedioMin(citasVistas),
      reservas: reservasSolas(citasVistas),
      combos: Array.from(combos.entries()).map(([combo, veces]) => ({ combo, veces })).sort((a, b) => b.veces - a.veces).slice(0, 5),
      acciones: accionesDelPeriodo({
        medidas: m, gastosCents, enRiesgo: enRiesgo.length, stockBajo: crudo.stockBajo, nuevas: embudo.nuevos,
        pctVuelven: embudo.nuevos > 0 ? embudo.pctVuelven : null, conSenales,
        textoEuros: (c) => formatEUR(c, { decimales: 'nunca' }),
      }),
      nombreServicio: (id) => nSrv.get(id) ?? 'Servicio',
      nombreProfesional: (id) => nPro.get(id) ?? 'Sin asignar',
      nombreClienta: (id) => nCli.get(id) ?? voz('Clienta', 'Cliente'),
      baseFidelizada: serieBaseFidelizada(visitas, { meses: 12, hasta: new Date() }),
      embudo,
      frecuencia,
      cohortes,
      fraseCohortes: frasesCohortes(cohortes),
      enRiesgo,
      valoracion: valoraciones.length
        ? { media: Math.round((valoraciones.reduce((s, r) => s + r.puntuacion, 0) / valoraciones.length) * 10) / 10, total: valoraciones.length }
        : null,
      historicoRecortado: crudo.historicoRecortado,
      isMobile,
      ir: (destino) => router.push(destino as never),
    };
  }, [crudo, periodos, conSenales, isMobile, router]);

  // Lectura escrita: el resumen lo calcula esto mismo; el texto, Chispa. Se pide a mano porque gasta.
  const lecturaIA = useAyudaIA();
  const [accionIA, setAccionIA] = useState<AccionEstado>('pendiente');
  const pedirLectura = () => {
    if (!datos) return;
    setAccionIA('pendiente');
    const { m, mAnt, periodos: p } = datos;
    const comparativa = p.tipo === 'semana' ? 'semana' : 'mes';
    lecturaIA.analizar(`Necesito una lectura del periodo ${etiquetaPeriodo(p)}. Sigue este orden EXACTO:
1) Llama a mostrar_grafica con metrica "ingresos" desde "${format(p.visto.desde, 'yyyy-MM-dd')}" hasta "${format(p.visto.hasta, 'yyyy-MM-dd')}", y a mostrar_comparativa con metrica "ingresos" y periodo "${comparativa}".
2) En cuanto termines, tu SIGUIENTE respuesta (sin mas llamadas a tools) es el informe, interpretando estas cifras ya calculadas, sin inventar otras:
- Ingresos: ${(m.ingresosCents / 100).toFixed(2)} EUR, antes ${(mAnt.ingresosCents / 100).toFixed(2)} EUR.
- Citas hechas: ${m.citasHechas}, antes ${mAnt.citasHechas}. Ticket medio: ${((m.ticketMedioCents ?? 0) / 100).toFixed(2)} EUR.
- Ocupacion: ${datos.ocupacionPct ?? 'sin dato'} %. Ausencias: ${m.ausencias}. Canceladas: ${m.canceladas}.
- Reposo aprovechado: ${datos.reposoPct != null ? Math.round(datos.reposoPct) : 'sin dato'} %. Clientas nuevas: ${datos.nuevas}. Clientas en riesgo: ${datos.enRiesgo.length}.
FORMATO: titular corto en **negrita** con el veredicto, 3 a 5 vinetas empezando por "- " con la metrica clave en **negrita**, y una linea final con lo primero que atender.
NO uses sugerir_enlace. Tu ULTIMA respuesta SIEMPRE lleva el texto del informe.`);
  };
  const confirmarAccionIA = async () => {
    if (lecturaIA.estado.tipo !== 'listo') return;
    const bloque = lecturaIA.estado.bloques.find((b) => b.tipo === 'accion');
    if (!bloque || bloque.tipo !== 'accion') return;
    setAccionIA('aplicando');
    const perfil = await getUserProfile();
    const res = await ejecutarAccion(bloque.accion, perfil?.id || '');
    setAccionIA(res.ok ? 'aplicada' : 'pendiente');
  };

  // El objetivo vive en negocio_config como el resto de preferencias del salon: no es un dato legal
  // y no merece tabla. Se relee antes de escribir para no pisar lo que haya cambiado otra pantalla.
  const guardarObjetivo = async () => {
    const cents = aCentimos(objetivo ?? '') ?? 0;
    setGuardandoObjetivo(true);
    const { data, error: errLeer } = await supabase.from('negocio_config').select('config').eq('negocio_id', negocioId).maybeSingle();
    const config = { ...((data as { config?: Record<string, unknown> } | null)?.config ?? {}), objetivoMensualCents: cents > 0 ? cents : null };
    const { error: err } = errLeer ? { error: errLeer } : await supabase.from('negocio_config').upsert({ negocio_id: negocioId, config });
    setGuardandoObjetivo(false);
    if (err) { breve.mostrar(mensajeDeError(err, 'No se ha podido guardar el objetivo.'), { error: true }); return; }
    setObjetivo(null);
    setCrudo((c) => (c ? { ...c, config } : c));
    breve.mostrar(cents > 0 ? 'Objetivo guardado' : 'Objetivo quitado');
  };

  if (denegado) {
    return (
      <Pagina ancho="estrecho">
        <Cabecera titulo="Números" atras={{ etiqueta: local('Salón'), onPress: () => router.replace('/(tabs)/salon' as never) }} />
        <Vacio titulo="Solo dirección ve los números" />
      </Pagina>
    );
  }

  const analisis = (
    <Pliegue titulo="Leer el análisis escrito">
      <TarjetaAyudaIA
        titulo="Análisis del periodo"
        subtitulo="Lo que dicen estas cifras, en palabras"
        estado={lecturaIA.estado}
        onAnalizar={pedirLectura}
        botonLabel="Analizar periodo"
        mensajeVacio="No hay nada que destacar en este periodo."
        accionEstado={accionIA}
        onConfirmarAccion={confirmarAccionIA}
        onCancelarAccion={() => setAccionIA('cancelada')}
        isMobile={isMobile}
      />
    </Pliegue>
  );

  return (
    <Pagina>
      <DemoSpotlight targetRef={exportRef} active={demoExport} label="Descarga PDF · CSV" padding={8} radius={12} />
      <Cabecera
        titulo="Números"
        detalle={etiquetaPeriodo(periodos)}
        atras={{ etiqueta: local('Salón'), onPress: () => router.replace('/(tabs)/salon' as never) }}
        acciones={(
          <span ref={(el) => { exportRef.current = el; }} style={{ display: 'contents' }}>
            <Boton tipo="quieto" icono="help-circle-outline" aria-label="Manual de esta página" onClick={() => setVerManual(true)} />
            {crudo ? <Boton compacto onClick={() => descargarCitasCsv(crudo, etiquetaPeriodo(periodos))}>CSV</Boton> : null}
            {datos ? <Boton compacto onClick={() => abrirInformePdf(datos, etiquetaPeriodo(periodos))}>PDF</Boton> : null}
          </span>
        )}
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
        <Segmento<TipoPeriodo>
          etiqueta="Periodo"
          valor={tipo}
          onCambio={(v) => { setTipo(v); setPasos(0); }}
          opciones={[
            { valor: 'semana', etiqueta: 'Semana' },
            { valor: 'mes', etiqueta: 'Mes' },
            { valor: 'trimestre', etiqueta: 'Trimestre' },
            { valor: 'anio', etiqueta: 'Año' },
            { valor: 'rango', etiqueta: 'A medida' },
          ]}
        />
        {tipo !== 'rango' ? (
          <span style={{ display: 'inline-flex', gap: 2 }}>
            <button type="button" className="n-hoja-cerrar" style={{ margin: 0 }} aria-label="Periodo anterior" onClick={() => setPasos((n) => n - 1)}>
              <Ionicons color="currentColor" name="chevron-back" size={18} />
            </button>
            <button type="button" className="n-hoja-cerrar" style={{ margin: 0, opacity: pasos >= 0 ? 0.3 : 1 }} aria-label="Periodo siguiente" disabled={pasos >= 0} onClick={() => setPasos((n) => Math.min(0, n + 1))}>
              <Ionicons color="currentColor" name="chevron-forward" size={18} />
            </button>
          </span>
        ) : (
          <span style={{ display: 'inline-flex', gap: 8, alignItems: 'flex-end' }}>
            <Campo etiqueta="Desde"><Entrada type="date" value={medida.desde} onChange={(e) => e.target.value && setMedida((v) => ({ ...v, desde: e.target.value }))} style={{ height: 36 }} /></Campo>
            <Campo etiqueta="Hasta"><Entrada type="date" value={medida.hasta} onChange={(e) => e.target.value && setMedida((v) => ({ ...v, hasta: e.target.value }))} style={{ height: 36 }} /></Campo>
          </span>
        )}
      </div>

      <Pestanas<Vista>
        etiqueta="Secciones de Números"
        valor={vista}
        onCambio={setVista}
        opciones={[
          { valor: 'resumen', etiqueta: 'Resumen' },
          { valor: 'ingresos', etiqueta: 'Ingresos' },
          { valor: 'agenda', etiqueta: 'Agenda' },
          { valor: 'clientas', etiqueta: voz('Clientas', 'Clientes') },
          { valor: 'registros', etiqueta: 'Registros' },
        ]}
      />

      {error ? <div style={{ marginBottom: 16 }}><Aviso tono="error" titulo={error} acciones={<Boton compacto onClick={() => void cargar(periodos)}>Reintentar</Boton>} /></div> : null}

      {vista === 'registros' && crudo ? (
        <RegistrosLegales
          negocioId={negocioId}
          desde={periodos.visto.desde}
          hasta={periodos.visto.hasta}
          cobros={crudo.cobros.filter((c) => dentro(c.cobrado_at, periodos.visto))}
          clientes={crudo.clientes}
          profesionales={crudo.profesionales}
          isMobile={isMobile}
          onAjustes={() => router.push('/(tabs)/configuracion' as never)}
        />
      ) : null}

      {vista !== 'registros' ? (cargando && !datos ? <Cargando lineas={7} /> : datos ? (
        <div style={{ opacity: cargando ? 0.5 : 1, transition: 'opacity .15s' }}>
          {vista === 'resumen' ? (
            <VistaResumen d={datos} analisis={analisis} onObjetivo={() => setObjetivo(datos.objetivoCents ? centimosATexto(datos.objetivoCents) : '')} />
          ) : null}
          {vista === 'ingresos' ? <VistaIngresos d={datos} /> : null}
          {vista === 'agenda' ? <VistaAgenda d={datos} /> : null}
          {vista === 'clientas' ? <VistaClientas d={datos} /> : null}
        </div>
      ) : null) : null}

      {objetivo !== null ? (
        <Hoja
          titulo="Objetivo del mes"
          detalle="Cuánto quieres ingresar cada mes, sin propinas."
          onCerrar={() => setObjetivo(null)}
          pie={<Boton tipo="principal" grande ancho onClick={guardarObjetivo} disabled={guardandoObjetivo}>{guardandoObjetivo ? 'Guardando…' : 'Guardar'}</Boton>}
        >
          <Campo etiqueta="Objetivo" ayuda="Déjalo vacío para quitarlo.">
            <Entrada importe autoFocus value={objetivo} placeholder="6.000" onChange={(e) => setObjetivo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void guardarObjetivo(); }} />
          </Campo>
        </Hoja>
      ) : null}
      {verManual ? <ManualPanel content={manualInformes} isMobile={isMobile} onClose={() => setVerManual(false)} /> : null}
      {breve.nodo}
    </Pagina>
  );
}

export default withClientDataGate(InformesScreen, 'Informes');
