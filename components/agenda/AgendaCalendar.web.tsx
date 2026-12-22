// La agenda. Este fichero solo orquesta: los datos estan en hooks/useDatosAgenda, el
// calculo en lib/agenda y la vista en rejilla/, cabecera/, views/, dialogos/ y paneles/.
// Antes era una funcion de 7.358 lineas.
//
// COORDINACION CON EL FRENTE CITA: NewCitaModal, DetalleCitaModal, ReservaGrupoModal y
// SelectorCreacionAgenda se invocan con las mismas props de siempre.
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { DemoSpotlight } from '@/components/ui/DemoSpotlight';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { useDebounce } from '@/lib/hooks/useDebounce';
import { mensajeDeError } from '@/lib/errores';
import { CITA_STATUS } from '@/lib/constants';
import { cuentaComoConfirmada, esActiva, esCanceladaONoShow, esSinConfirmar48h } from '@/lib/citasMetrics';
import { incluyePlan } from '@/lib/planes';
import { analizarAgendaDia, ordenarPorPrioridad, prepararCitas, type ProblemaAgenda } from '@/lib/organizarAgenda';
import { snapshotDe, type PasoAgenda } from '@/lib/agendaUndo';
import { type EstrategiaRetraso } from '@/lib/retrasos';
import { CHISPA_CONFIG_GUIADA_EVENT, CHISPA_ORGANIZAR_EVENT, CHISPA_ORGANIZAR_FLAG } from '@/lib/chispaBloques';
import { clavesConfig } from '@/lib/datos/configuracionSalon';
import { usePaginaManualVista } from '@/lib/hooks/usePaginaManualVista';
import { manualAgenda } from '@/lib/manuals/agenda';
import { AvisoPrimeraVisita } from '@/components/manuals/AvisoPrimeraVisita.web';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { OnboardingCard } from '@/components/onboarding/OnboardingCard.web';
import OnboardingPanel from '@/components/onboarding/OnboardingPanel.web';
import AsistentePuestaEnMarcha from '@/components/onboarding/AsistentePuestaEnMarcha.web';
import { leerNegocioConfig } from '@/lib/datos/configuracionSalon';
import { cacheado } from '@/lib/datos/cacheado';
import { FRESCURA } from '@/lib/datos/queryClient';
import { vistaAlAbrir } from '@/lib/agenda/ajustes';
import { tonosEnUso, tonosPorServicio, type ColorAgenda } from '@/lib/agenda/colorCita';
import { colorGuardado, guardarColor, TonoCitas, type TonoDe } from './rejilla/tono.web';
import { citasSinLlegar, porConfirmarLocal } from '@/lib/agenda/colaDia';
import { COLUMNA_SIN_ASIGNAR, columnasDelDia, moverColumna } from '@/lib/agenda/columnas';
import { escalaDelDia } from '@/lib/agenda/escala';
import { cierreDe, horarioSalonDe, salonCerradoElDia, type Franja } from '@/lib/agenda/franjas';
import { contextoDelDia, rangoComun, type ContextoDia } from '@/lib/agenda/contextoDia';
import { hayFiltros, pasaFiltros, SIN_FILTROS, type FiltrosAgenda } from '@/lib/agenda/filtros';
import { contarFormas } from '@/lib/agenda/leyenda';
import { useModulo } from '@/lib/negocio/usePerfil';
import { clientaDentroPorCadena, estadoLlegada, usaCheckIn } from '@/lib/agenda/llegada';
import { usaCobros, type ModoForma } from '@/lib/agenda/formaCita';
import { alertasDeReposo, resumenOrganizar, usoDeReposos, usoGlobalDeReposos } from '@/lib/agenda/resumen';
import { claveDia, diasDeSemana, minutosEnDia, minutosAHora, mismoDia, moverPeriodo } from '@/lib/agenda/tiempo';
import { useAgendaStore } from './store/useAgendaStore';
import { useDatosAgenda } from './hooks/useDatosAgenda';
import { useMoverCita } from './hooks/useMoverCita';
import { useDeshacerAgenda } from './hooks/useDeshacerAgenda';
import { useAccionesCita } from './hooks/useAccionesCita';
import { useOnboardingAgenda } from './hooks/useOnboardingAgenda';
import { BarraAgenda, TiraSemana, type DensidadAgenda } from './cabecera/BarraAgenda.web';
import { TiraProfesionales } from './cabecera/TiraProfesionales.web';
import { Rejilla } from './rejilla/Rejilla.web';
import { RejillaSemana } from './rejilla/RejillaSemana.web';
import { SemanaEnLista } from './views/SemanaEnLista.web';
import { MonthView, ClienteHistorialModal } from './views/VistasSemanaMes.web';
import { DayListView } from './views/VistaDiaLista.web';
import { PanelCola } from './paneles/PanelCola.web';
import {
  DialogoCierreSalon,
  DialogoListaCitas,
  DialogoLlegada,
  DialogoMoverCita,
  DialogoRetrasoProfesional,
} from './dialogos/DialogosAgenda.web';
import { Flotante } from './ui/Flotante.web';
import { Trazo } from './ui/Trazo.web';
import { norm } from './ui/atomos.web';
import { DetalleCitaModal } from './modals/DetalleCitaModal.web';
import NewCitaModal from './modals/NewCitaModal.web';
import { ReservaGrupoModal } from './modals/ReservaGrupoModal.web';
import { SelectorCreacionAgenda } from './SelectorCreacionAgenda.web';
import OrganizarAgendaPanel from './OrganizarAgendaPanel.web';
import RetrasoEstrategiasModal from './RetrasoEstrategiasModal';
import './agenda.css';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

const PX_HORA: Record<DensidadAgenda, number> = { compacta: 64, normal: 96, amplia: 144 };
const CLAVE_DENSIDAD = 'agenda:densidad';
const claveVista = (negocioId: string) => `agenda:vista:${negocioId}`;

function leerLocal(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}
function guardarLocal(clave: string, valor: string) {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    /* sin persistencia si el navegador la bloquea */
  }
}

interface AvisoAgenda {
  texto: string;
  error?: boolean;
  deshacer?: boolean;
}

export default function AgendaCalendar() {
  const { isMobile, width: anchoVentana } = useResponsive();
  const router = useRouter();
  const raizRef = useRef<HTMLDivElement>(null);

  const [fecha, setFecha] = useState(() => {
    const h = new Date();
    return new Date(h.getFullYear(), h.getMonth(), h.getDate());
  });
  const vista = useAgendaStore((s) => s.vista);
  const setVistaStore = useAgendaStore((s) => s.setVista);
  const foco = useAgendaStore((s) => s.profesionalFiltrado);
  const setFoco = useAgendaStore((s) => s.setProfesionalFiltrado);

  const [verCanceladas, setVerCanceladas] = useState(false);
  const datos = useDatosAgenda(fecha, verCanceladas);
  const {
    cargando,
    errorCarga,
    negocioId,
    perfil,
    citas,
    setCitas,
    profesionales,
    guardarOrden,
    servicios,
    categorias,
    clientes,
    bloqueos,
    horarios,
    horariosProf,
    cierres,
    propuestaPorCitaId,
    ajustes,
    config,
    triggerRefresh,
    qc,
  } = datos;

  const [densidad, setDensidadEstado] = useState<DensidadAgenda>(() => {
    const v = leerLocal(CLAVE_DENSIDAD);
    return v === 'compacta' || v === 'amplia' ? v : 'normal';
  });
  const setDensidad = useCallback((d: DensidadAgenda) => {
    setDensidadEstado(d);
    guardarLocal(CLAVE_DENSIDAD, d);
  }, []);
  const [colorear, setColorearEstado] = useState<ColorAgenda>(colorGuardado);
  const setColorear = useCallback((c: ColorAgenda) => {
    setColorearEstado(c);
    guardarColor(c);
  }, []);
  const [listaDia, setListaDia] = useState(false);

  // Paneles y dialogos.
  const [filtros, setFiltros] = useState<FiltrosAgenda>(SIN_FILTROS);
  const [busqueda, setBusqueda] = useState('');
  const busquedaDiferida = useDeferredValue(useDebounce(busqueda, 200));
  const [colaAbierta, setColaAbierta] = useState(false);
  const [showNewCita, setShowNewCita] = useState(false);
  const [newCitaPrefill, setNewCitaPrefill] = useState<any>(null);
  const [slotElegido, setSlotElegido] = useState<{ hora: string; profId: string; reposoContext?: any } | null>(null);
  const [showEditCita, setShowEditCita] = useState(false);
  const [selectedCitaEdit, setSelectedCitaEdit] = useState<any>(null);
  const [showReservaGrupo, setShowReservaGrupo] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [showCierre, setShowCierre] = useState(false);
  const [cierreCargando, setCierreCargando] = useState(false);
  const [showOrganizar, setShowOrganizar] = useState(false);
  const [citaLlegada, setCitaLlegada] = useState<any>(null);
  const [profRetraso, setProfRetraso] = useState<any>(null);
  const [retraso, setRetraso] = useState<{ minutos: number; estrategias: EstrategiaRetraso[]; profNombre: string } | null>(null);
  const [aplicandoRetraso, setAplicandoRetraso] = useState(false);
  const [historial, setHistorial] = useState<any>(null);
  const [listaCitas, setListaCitas] = useState<{ titulo: string; citas: any[] } | null>(null);
  const [menuCita, setMenuCita] = useState<{ cita: any; punto: { x: number; y: number } } | null>(null);
  const [menuProf, setMenuProf] = useState<{ prof: any; boton: HTMLElement } | null>(null);
  const [menuPuesta, setMenuPuesta] = useState(false);
  const [columnaVisible, setColumnaVisible] = useState<string | null>(null);
  const botonPuesta = useRef<HTMLButtonElement>(null);
  const [demoFocus, setDemoFocus] = useState<string | null>(null);
  const notifRef = useRef<HTMLElement | null>(null);

  // Organizar y Enseñamelo.
  const [ensenar, setEnsenar] = useState(false);
  const [problemaEnfocado, setProblemaEnfocado] = useState<string | null>(null);
  const [pasosPlan, setPasosPlan] = useState<ProblemaAgenda[]>([]);

  // Avisos.
  const [aviso, setAviso] = useState<AvisoAgenda | null>(null);
  const avisoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avisar = useCallback((texto: string, op: { error?: boolean; deshacer?: boolean } = {}) => {
    if (avisoTimer.current) clearTimeout(avisoTimer.current);
    setAviso({ texto, ...op });
    avisoTimer.current = setTimeout(() => setAviso(null), op.deshacer ? 6000 : 4000);
  }, []);

  useEffect(() => {
    const onToast = (e: Event) => {
      const d = (e as CustomEvent<{ text: string; error?: boolean }>).detail;
      if (d?.text) avisar(d.text, { error: d.error });
    };
    window.addEventListener('mecha-toast', onToast);
    return () => window.removeEventListener('mecha-toast', onToast);
  }, [avisar]);

  // Vista al abrir: la que eligio esta persona en este dispositivo o, si no, la del salon.
  const vistaLista = useRef(false);
  useEffect(() => {
    if (cargando || vistaLista.current) return;
    vistaLista.current = true;
    setVistaStore(vistaAlAbrir(leerLocal(claveVista(negocioId)), ajustes));
  }, [ajustes, cargando, negocioId, setVistaStore]);
  const setVista = useCallback(
    (v: 'day' | 'week' | 'month') => {
      setVistaStore(v);
      guardarLocal(claveVista(negocioId), v);
    },
    [negocioId, setVistaStore],
  );

  // Mapas.
  const servicioMap = useMemo(() => new Map(servicios.map((s: any) => [s.id, s])), [servicios]);
  const clienteMap = useMemo(() => new Map(clientes.map((c: any) => [c.id, c])), [clientes]);
  const profesionalMap = useMemo(() => new Map(profesionales.map((p: any) => [p.id, p])), [profesionales]);
  const tonos = useMemo(() => tonosPorServicio(servicios, categorias), [servicios, categorias]);
  const tonoDe = useCallback<TonoDe>((c) => {
    if (colorear === 'ninguno') return null;
    if (colorear === 'profesional') return profesionalMap.get(c.profesional_id ?? '')?.color ?? null;
    return tonos.get(c.servicio_id ?? '')?.color ?? null;
  }, [colorear, profesionalMap, tonos]);

  // El dia. Un solo calculo para cualquier fecha: la semana usa el mismo con sus siete.
  const entradaDia = useMemo(
    () => ({ citas, horarios, horariosProf: horariosProf as any[], cierres, bloqueos, mostrarFueraDeHorario: ajustes.mostrarFueraDeHorario }),
    [ajustes.mostrarFueraDeHorario, bloqueos, cierres, citas, horarios, horariosProf],
  );
  const ctxFecha = useMemo(() => contextoDelDia(fecha, entradaDia), [entradaDia, fecha]);
  const { citasDia, horarioSalon, cierre, cerrado: cerradoHoy, rango } = ctxFecha;

  const { columnas, ausentes } = useMemo(() => {
    const r = columnasDelDia({ dia: fecha, rango, profesionales, foco, citasDelDia: citasDia, bloqueos });
    const cols: any[] = r.haySinAsignar && foco === 'todos'
      ? [...r.columnas, { id: COLUMNA_SIN_ASIGNAR, nombre: 'Sin asignar', activo: true }]
      : r.columnas;
    return { columnas: cols, ausentes: r.ausentes };
  }, [bloqueos, citasDia, fecha, foco, profesionales, rango]);

  const franjasPorProf = useMemo(() => {
    const m = new Map<string, Franja[]>();
    for (const p of columnas) m.set(p.id, ctxFecha.franjasDe(p.id));
    return m;
  }, [columnas, ctxFecha]);

  const escala = useMemo(() => {
    const ocupados: [number, number][] = citasDia.map((c: any) => [minutosEnDia(c.inicio, fecha), minutosEnDia(c.fin, fecha)]);
    for (const lista of franjasPorProf.values()) {
      for (const f of lista) if (f.real) ocupados.push([f.iniMin, f.finMin]);
    }
    const ahora = new Date();
    return escalaDelDia({
      rango,
      pxHora: PX_HORA[densidad],
      compactar: ajustes.compactarVacias,
      ocupados,
      ahoraMin: mismoDia(ahora, fecha) ? ahora.getHours() * 60 : null,
    });
  }, [ajustes.compactarVacias, citasDia, densidad, fecha, franjasPorProf, rango]);

  const noCoinciden = useMemo(() => {
    if (!hayFiltros(filtros)) return new Set<string>();
    return new Set<string>(citas.filter((c: any) => !pasaFiltros(c, filtros)).map((c: any) => c.id));
  }, [citas, filtros]);

  // La semana: siete dias con las mismas horas, para poder compararlos de un vistazo.
  const semana = useMemo(() => {
    if (vista !== 'week') return null;
    const fechas = diasDeSemana(fecha, ajustes.primerDiaSemana);
    const rangoSemana = rangoComun(fechas.map((d) => contextoDelDia(d, entradaDia)));
    const dias = fechas.map((d) => contextoDelDia(d, entradaDia, rangoSemana));
    // Una calle por persona, en el mismo orden todos los dias. Quien falta toda la semana
    // no ocupa sitio; quien falta un dia deja su calle en gris.
    const presentes = new Set<string>();
    let sinAsignar = false;
    for (const x of dias) {
      const r = columnasDelDia({ dia: x.dia, rango: x.rango, profesionales, foco, citasDelDia: x.citasDia, bloqueos });
      r.columnas.forEach((p: any) => presentes.add(p.id));
      sinAsignar = sinAsignar || r.haySinAsignar;
    }
    const carriles: any[] = profesionales.filter((p: any) => presentes.has(p.id));
    if (sinAsignar && foco === 'todos') carriles.push({ id: COLUMNA_SIN_ASIGNAR, nombre: 'Sin asignar', activo: true });
    return { dias, rango: rangoSemana, carriles };
  }, [ajustes.primerDiaSemana, bloqueos, entradaDia, fecha, foco, profesionales, vista]);

  // El dia en el que cae una cita. En la semana lleva sus horas: las franjas tienen que ser
  // las que se ven pintadas.
  const contextoDe = useMemo(() => {
    const hechos = new Map<string, ContextoDia<any>>();
    const rangoFijo = semana?.rango;
    return (dia: Date) => {
      const clave = claveDia(dia);
      let x = hechos.get(clave);
      if (!x) {
        x = contextoDelDia(dia, entradaDia, rangoFijo);
        hechos.set(clave, x);
      }
      return x;
    };
  }, [entradaDia, semana?.rango]);

  const registrarHistorial = useCallback(
    async (citaId: string, negocio: string, cambios: { campo: string; anterior: string; nuevo: string }[], motivo?: string) => {
      const rows = cambios.map((c) => ({
        cita_id: citaId,
        negocio_id: negocio,
        campo: c.campo,
        valor_anterior: c.anterior,
        valor_nuevo: c.nuevo,
        motivo: motivo || null,
      }));
      if (rows.length > 0) await supabase.from('citas_historial').insert(rows);
    },
    [],
  );

  const hayCapaEncima =
    showNewCita ||
    showEditCita ||
    showManual ||
    showOrganizar ||
    showCierre ||
    showReservaGrupo ||
    !!slotElegido ||
    !!citaLlegada ||
    !!profRetraso ||
    !!retraso ||
    !!historial ||
    !!listaCitas;

  const pasos = useDeshacerAgenda({ negocioId, setCitas, registrarHistorial, avisar, bloqueado: hayCapaEncima });
  const onPaso = pasos.registrar;

  const mover = useMoverCita({
    contextoDe,
    citas,
    solapamiento: ajustes.solapamiento,
    clienteMap,
    negocioId,
    setCitas,
    registrarHistorial,
    onPaso,
    avisar,
    refrescar: triggerRefresh,
  });

  const acciones = useAccionesCita({ citas, negocioId, setCitas, registrarHistorial, avisar, refrescar: triggerRefresh });

  const puesta = useOnboardingAgenda(negocioId, perfil);
  const paginaManual = usePaginaManualVista('agenda');
  const [bienvenidaVista, setBienvenidaVista] = useState<boolean | null>(null);
  useEffect(() => {
    if (!puesta.elegible || !negocioId) return;
    let vivo = true;
    cacheado(qc, clavesConfig.negocioConfig(negocioId), () => leerNegocioConfig(negocioId), FRESCURA.referencia).then(({ data }: any) => {
      if (vivo) setBienvenidaVista((data as Record<string, unknown>)?.bienvenidaVista === true);
    });
    return () => {
      vivo = false;
    };
  }, [negocioId, puesta.elegible, qc]);

  // Enlaces profundos.
  const params = useLocalSearchParams<{ onboarding?: string; cita?: string; fecha?: string; orgnow?: string; organizar?: string }>();
  const ahoraOverrideMs = useMemo(() => {
    if (!params?.orgnow) return undefined;
    const t = new Date(params.orgnow).getTime();
    return Number.isNaN(t) ? undefined : t;
  }, [params?.orgnow]);

  useEffect(() => {
    if (params?.onboarding === '1' && puesta.elegible) puesta.setAbierto(true);
  }, [params?.onboarding, puesta.elegible]);

  // Desde un aviso de la campana: abre directamente lo que propone, sin buscar el boton.
  useEffect(() => {
    if (params?.organizar !== '1') return;
    setShowOrganizar(true);
    router.setParams({ organizar: undefined } as any);
  }, [params?.organizar, router]);

  const citaConsumida = useRef<string | null>(null);
  useEffect(() => {
    const id = params?.cita as string | undefined;
    if (!id || citas.length === 0 || citaConsumida.current === id) return;
    const c = citas.find((x: any) => x.id === id);
    if (!c) return;
    citaConsumida.current = id;
    const d = new Date(c.inicio);
    setFecha(new Date(d.getFullYear(), d.getMonth(), d.getDate()));
    setVistaStore('day');
    setSelectedCitaEdit(c);
    setShowEditCita(true);
  }, [params?.cita, citas, setVistaStore]);

  const fechaConsumida = useRef<string | null>(null);
  useEffect(() => {
    const f = params?.fecha as string | undefined;
    if (!f || fechaConsumida.current === f) return;
    fechaConsumida.current = f;
    const d = new Date(`${f}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      setFecha(d);
      setVistaStore('day');
    }
  }, [params?.fecha, setVistaStore]);

  // Demo: si hoy el salon cierra, abre en el proximo dia que trabaja. El escaparate no
  // puede empezar en una pantalla vacia. En un salon de verdad "hoy" es siempre hoy.
  const saltoDemo = useRef(false);
  useEffect(() => {
    if (!IS_DEMO_MODE || saltoDemo.current || horarios.length === 0) return;
    saltoDemo.current = true;
    const hoy = new Date();
    const cerrado = (d: Date) => salonCerradoElDia(horarioSalonDe(horarios, d), cierreDe(cierres, d));
    if (!cerrado(hoy)) return;
    for (let i = 1; i <= 14; i++) {
      const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + i);
      if (!cerrado(d)) {
        setFecha(d);
        return;
      }
    }
  }, [horarios, cierres]);

  // Puente chat -> panel: "optimiza mi agenda" en Chispa abre el organizador.
  useEffect(() => {
    (window as unknown as Record<string, boolean>)[CHISPA_ORGANIZAR_FLAG] = true;
    const abrir = () => setShowOrganizar(true);
    window.addEventListener(CHISPA_ORGANIZAR_EVENT, abrir);
    return () => {
      (window as unknown as Record<string, boolean>)[CHISPA_ORGANIZAR_FLAG] = false;
      window.removeEventListener(CHISPA_ORGANIZAR_EVENT, abrir);
    };
  }, []);

  // Eventos de la guia de demo y de la lista de espera. Refs: el listener se registra una
  // vez y capturaria datos viejos.
  const citasRef = useRef(citas);
  citasRef.current = citas;
  const profesionalesRef = useRef(profesionales);
  profesionalesRef.current = profesionales;
  const clientesRef = useRef(clientes);
  clientesRef.current = clientes;
  const serviciosRef = useRef(servicios);
  serviciosRef.current = servicios;

  useEffect(() => {
    // Sin una cita con reposo y formula, los pasos del recorrido salian vacios.
    const citaDeEjemplo = (): any => {
      const pool = citasRef.current || [];
      const prof = (profesionalesRef.current || []).find((p: any) => p.activo !== false);
      const cliente = (clientesRef.current || [])[0];
      const srvs = serviciosRef.current || [];
      const srv = srvs.find((s: any) => (s.duracion_espera_min || 0) > 0) || srvs[0];
      if (!prof || !cliente || !srv) return pool.find((c: any) => c.estado === CITA_STATUS.CONFIRMADA) || pool[0] || null;
      const inicio = new Date();
      inicio.setHours(11, 0, 0, 0);
      const finActiva = new Date(inicio.getTime() + 40 * 60000);
      const finEspera = new Date(finActiva.getTime() + 35 * 60000);
      return {
        id: 'demo-ejemplo-cita',
        inicio: inicio.toISOString(),
        fin_activa: finActiva.toISOString(),
        fin_espera: finEspera.toISOString(),
        fin: new Date(finEspera.getTime() + 20 * 60000).toISOString(),
        estado: CITA_STATUS.CONFIRMADA,
        profesional_id: prof.id,
        servicio_id: srv.id,
        cliente_id: cliente.id,
        confirmada_cliente: true,
        confirmada_at: new Date().toISOString(),
        notas: '',
        formula_producto: 'Wella Koleston Perfect 7/0',
        formula_tono: 'Rubio medio + oxidante 9% (30 vol)',
        formula_tiempo_min: 35,
        formula_resultado: 'Cobertura completa de canas, tono uniforme',
        formula_notas: 'Cuero cabelludo sensible: vigilar el tiempo de exposicion',
        oculta_en_calendario: false,
        grupo_id: null,
        orden_en_grupo: null,
      };
    };

    const onNuevaCita = (e: Event) => {
      const d = (e as CustomEvent).detail;
      setNewCitaPrefill({ clienteId: d.clienteId, servicioId: d.servicioId, notas: d.notas, profId: d.profId, waitlistId: d.waitlistId });
      setShowNewCita(true);
    };
    window.addEventListener('agenda-nueva-cita', onNuevaCita);

    const onDemo = (e: Event) => {
      const action = (e as CustomEvent).detail?.action;
      if (action === 'cita-detalle' || (typeof action === 'string' && action.indexOf('detalle-') === 0)) {
        setShowNewCita(false);
        setDemoFocus(null);
        if (action === 'cita-detalle') {
          const pool = citasRef.current || [];
          const conReposo = (c: any) => c.fin_activa && c.fin_espera && +new Date(c.fin_espera) > +new Date(c.fin_activa);
          const conFormula = (c: any) => c.formula_producto || c.formula_tono || c.formula_resultado;
          const hoy = new Date().toDateString();
          const esDeHoy = (c: any) => c?.inicio && new Date(c.inicio).toDateString() === hoy;
          const mejor = (f: (c: any) => boolean) => pool.find((c: any) => esDeHoy(c) && f(c)) || pool.find(f);
          const pick = mejor((c: any) => conReposo(c) && conFormula(c)) || mejor(conReposo) || mejor(conFormula) || citaDeEjemplo();
          if (pick) {
            setSelectedCitaEdit(pick);
            setShowEditCita(true);
          }
        }
      } else if (action === 'nueva-cita' || (typeof action === 'string' && action.indexOf('cita-') === 0)) {
        setShowEditCita(false);
        setDemoFocus(null);
        if (action === 'nueva-cita') setNewCitaPrefill(null);
        setShowNewCita(true);
      } else if (action === 'notificaciones') {
        setShowNewCita(false);
        setShowEditCita(false);
        setDemoFocus('avisos');
      } else if (action === 'cerrar') {
        setShowNewCita(false);
        setShowEditCita(false);
        setSelectedCitaEdit(null);
        setNewCitaPrefill(null);
        setDemoFocus(null);
      }
    };
    window.addEventListener('mecha-demo', onDemo);
    return () => {
      window.removeEventListener('mecha-demo', onDemo);
      window.removeEventListener('agenda-nueva-cita', onNuevaCita);
    };
  }, []);

  // Problemas del dia visible: alimentan el contador de Organizar y el resalte.
  const problemas = useMemo<ProblemaAgenda[]>(() => {
    if (profesionales.length === 0 || citas.length === 0) return [];
    try {
      return ordenarPorPrioridad(
        analizarAgendaDia(prepararCitas(citas as any, clientes as any, servicios as any), profesionales, {
          ahoraMs: ahoraOverrideMs,
          diaMs: fecha.getTime(),
          sinRetrasos: !usaCheckIn(citas, Date.now()),
          bloqueos,
          horarios,
          // Sin esto el boton y el panel contaban cosas distintas un dia de fiesta.
          cierres,
          horariosProfesional: horariosProf as any,
          maxAdelantoMin: config.limites.maxAdelantoMin,
          umbralHuecoMin: config.limites.umbralHuecoMin,
          margenReaccionMin: config.limites.margenReaccionMin,
        }),
      );
    } catch (e) {
      console.warn('[organizador] fallo el analisis:', e);
      return [];
    }
  }, [ahoraOverrideMs, bloqueos, cierres, citas, clientes, config.limites, fecha, horarios, horariosProf, profesionales, servicios]);

  const resumenProblemas = useMemo(() => resumenOrganizar(problemas), [problemas]);

  const zonas = useMemo(() => {
    if (pasosPlan.length > 0) return [pasosPlan.find((x) => x.id === problemaEnfocado) ?? pasosPlan[0]];
    if (!ensenar && !problemaEnfocado) return [];
    const p = problemaEnfocado ? problemas.find((x) => x.id === problemaEnfocado) : null;
    if (p) return [p];
    return ensenar && problemas.length > 0 ? [problemas[0]] : [];
  }, [ensenar, pasosPlan, problemaEnfocado, problemas]);

  const enfocarProblema = useCallback(
    (lista: ProblemaAgenda[], i: number) => {
      const p = lista[i];
      if (!p) return;
      setProblemaEnfocado(p.id);
      if (foco !== 'todos' && foco !== p.zona.profesionalId) setFoco(p.zona.profesionalId);
    },
    [foco, setFoco],
  );

  // Lleva la vista a la zona enfocada. Se reintenta por frame: la columna puede no estar
  // montada todavia si acaba de cambiar el foco.
  useEffect(() => {
    if (!problemaEnfocado) return;
    let raf = 0;
    let nodo: HTMLElement | null = null;
    let quitar: ReturnType<typeof setTimeout> | undefined;
    const limite = Date.now() + 2000;
    const intentar = () => {
      const n = document.querySelector(`[data-mecha-zona="${problemaEnfocado}"]`) as HTMLElement | null;
      if (!n) {
        if (Date.now() < limite) raf = requestAnimationFrame(intentar);
        return;
      }
      n.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
      n.classList.add('ag-zona-foco');
      nodo = n;
      quitar = setTimeout(() => n.classList.remove('ag-zona-foco'), 5000);
    };
    raf = requestAnimationFrame(intentar);
    return () => {
      cancelAnimationFrame(raf);
      if (quitar) clearTimeout(quitar);
      nodo?.classList.remove('ag-zona-foco');
    };
  }, [problemaEnfocado, foco, zonas]);

  // Cascadas del organizador y del retraso: un solo paso de deshacer.
  const aplicarUpdates = useCallback(
    (updates: { id: string; inicio: string; fin: string; fin_activa?: string; fin_espera?: string; profesional_id?: string }[]) => {
      const paso: PasoAgenda = [];
      for (const u of updates) {
        const orig = citasRef.current.find((c: any) => c.id === u.id);
        if (!orig) continue;
        paso.push({
          citaId: u.id,
          antes: snapshotDe(orig),
          despues: snapshotDe({
            inicio: u.inicio,
            fin: u.fin,
            fin_activa: u.fin_activa ?? orig.fin_activa,
            fin_espera: u.fin_espera ?? orig.fin_espera,
            profesional_id: u.profesional_id ?? orig.profesional_id,
          }),
        });
      }
      if (paso.length > 0) onPaso(paso);
      setCitas((prev: any[]) =>
        prev.map((c) => {
          const u = updates.find((x) => x.id === c.id);
          return u
            ? {
                ...c,
                inicio: u.inicio,
                fin: u.fin,
                fin_activa: u.fin_activa ?? c.fin_activa,
                fin_espera: u.fin_espera ?? c.fin_espera,
                profesional_id: u.profesional_id ?? c.profesional_id,
              }
            : c;
        }),
      );
    },
    [onPaso, setCitas],
  );

  // Navegacion.
  const irA = useCallback((d: Date) => setFecha(new Date(d.getFullYear(), d.getMonth(), d.getDate())), []);
  const irHoy = useCallback(() => {
    irA(new Date());
    setVista('day');
  }, [irA, setVista]);
  const moverFecha = useCallback((dir: -1 | 1) => setFecha((f) => moverPeriodo(f, vista, dir)), [vista]);
  // Movil, semana y mes: deslizar a los lados cambia de periodo, como la tira del dia. En el dia
  // no: alli deslizar mueve entre profesionales.
  const toque = useRef<{ x: number; y: number } | null>(null);
  const deslizar = useMemo(() => ({
    inicio: (e: React.TouchEvent) => {
      const t = e.touches[0];
      toque.current = isMobile && vista !== 'day' && t ? { x: t.clientX, y: t.clientY } : null;
    },
    fin: (e: React.TouchEvent) => {
      const a = toque.current;
      const t = e.changedTouches[0];
      toque.current = null;
      if (!a || !t) return;
      const dx = t.clientX - a.x;
      if (Math.abs(dx) < 70 || Math.abs(dx) < 2 * Math.abs(t.clientY - a.y)) return;
      moverFecha(dx < 0 ? 1 : -1);
    },
  }), [isMobile, moverFecha, vista]);
  const abrirCita = useCallback((c: any) => {
    setSelectedCitaEdit(c);
    setShowEditCita(true);
  }, []);
  const nuevaCita = useCallback(() => {
    setNewCitaPrefill(null);
    setShowNewCita(true);
  }, []);
  const verDia = useCallback(
    (d: Date) => {
      irA(d);
      setVistaStore('day');
    },
    [irA, setVistaStore],
  );

  // Crear desde un hueco. En un reposo solo cabe otra cita: en el resto se puede elegir.
  const crearEnHueco = useCallback((d: { hora: string; profId: string; dia?: Date; reposoContext?: any }) => {
    // Desde la semana: la cita se crea en el dia pulsado, no en el que estuviera elegido.
    if (d.dia) irA(d.dia);
    if (d.reposoContext) {
      setNewCitaPrefill({ hora: d.hora, profId: d.profId, reposoContext: d.reposoContext });
      setShowNewCita(true);
      return;
    }
    setSlotElegido({ hora: d.hora, profId: d.profId });
  }, [irA]);

  const soltarEspera = useCallback((d: any, profId: string, hora: string, dia?: Date) => {
    if (dia) irA(dia);
    setNewCitaPrefill({ clienteId: d.clienteId, servicioId: d.servicioId, notas: d.notas, waitlistId: d.waitlistId, profId, hora });
    setShowNewCita(true);
  }, [irA]);

  const alternarEnsenar = useCallback(() => {
    if (ensenar) {
      setEnsenar(false);
      setProblemaEnfocado(null);
      return;
    }
    setEnsenar(true);
    enfocarProblema(problemas, 0);
  }, [enfocarProblema, ensenar, problemas]);

  // Atajos. No disparan escribiendo ni con algo abierto encima.
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (['input', 'textarea', 'select'].includes(el.tagName?.toLowerCase()) || el.isContentEditable)) return;
      if (hayCapaEncima) return;
      switch (e.key.toLowerCase()) {
        case 'n':
          nuevaCita();
          break;
        case 't':
          irHoy();
          break;
        case 'd':
          setVista('day');
          break;
        case 's':
          setVista('week');
          break;
        case 'm':
          setVista('month');
          break;
        case 'arrowleft':
          moverFecha(-1);
          break;
        case 'arrowright':
          moverFecha(1);
          break;
        case 'escape':
          if (colaAbierta) setColaAbierta(false);
          else if (foco !== 'todos') setFoco('todos');
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [colaAbierta, foco, hayCapaEncima, irHoy, moverFecha, nuevaCita, setFoco, setVista]);

  // Movil: la tira sabe a quien se esta mirando aunque se llegue deslizando la agenda.
  useEffect(() => {
    if (!isMobile || vista !== 'day' || listaDia) return;
    const l = raizRef.current?.querySelector<HTMLElement>('.ag-lienzo');
    if (!l) return;
    const alMover = () => {
      const col = l.querySelector<HTMLElement>('.ag-col');
      if (!col || col.offsetWidth === 0) return;
      setColumnaVisible(columnas[Math.round(l.scrollLeft / col.offsetWidth)]?.id ?? null);
    };
    alMover();
    l.addEventListener('scroll', alMover, { passive: true });
    return () => l.removeEventListener('scroll', alMover);
  }, [columnas, fecha, isMobile, listaDia, vista, cargando]);

  // Resumen, cola y busqueda.
  const ahoraMs = Date.now();
  // Como trabaja este salon: sale de lo que ha hecho, no de un ajuste que nadie miraria.
  const conCheckIn = useMemo(() => usaCheckIn(citas, Date.now()), [citas]);
  const conCobros = useMemo(() => usaCobros(citas, Date.now()), [citas]);
  const modoForma = useMemo<ModoForma>(() => ({ porHora: !conCheckIn, sinCobros: !conCobros }), [conCheckIn, conCobros]);
  // La leyenda explica solo lo que este negocio usa, y en la vista de dia cuenta lo que se ve.
  const conFases = useModulo('fases');
  const conDomicilio = useModulo('domicilio');
  const leyenda = useMemo(() => ({ ...modoForma, fases: conFases, domicilio: conDomicilio }), [modoForma, conFases, conDomicilio]);
  const cuentaFormas = vista === 'day'
    ? contarFormas(citasDia.filter((c: any) => foco === 'todos' || c.profesional_id === foco), ahoraMs, modoForma)
    : null;
  const cfgLlegada = useMemo(
    () => ({ retrasoGraceMin: ajustes.retrasoGraceMin, noShowGraceMin: ajustes.noShowGraceMin, contadorRetraso: ajustes.contadorRetraso, conCheckIn }),
    [ajustes.contadorRetraso, ajustes.noShowGraceMin, ajustes.retrasoGraceMin, conCheckIn],
  );
  const hoyCitas = useMemo(() => citas.filter((c: any) => mismoDia(new Date(c.inicio), new Date())), [citas]);
  const sinLlegar = useMemo(() => citasSinLlegar(hoyCitas, Date.now(), cfgLlegada), [cfgLlegada, hoyCitas]);
  const porConfirmar = useMemo(() => porConfirmarLocal(citas, Date.now(), config?.confirmacionModo), [citas, config?.confirmacionModo]);
  const colaCuenta = porConfirmar.length + sinLlegar.length;

  const alertasReposo = useMemo(
    () => (ajustes.alertaReposo ? alertasDeReposo(citasDia, ajustes.alertaReposoUmbral) : new Map()),
    [ajustes.alertaReposo, ajustes.alertaReposoUmbral, citasDia],
  );

  const diasConCitas = useMemo(() => new Set<string>(citas.map((c: any) => claveDia(new Date(c.inicio)))), [citas]);
  const usoReposos = useMemo(() => usoDeReposos(citasDia), [citasDia]);

  const resumen = useMemo(() => {
    const activas = citasDia.filter(esActiva);
    const confirmadas = citasDia.filter(cuentaComoConfirmada);
    const sinConfirmar = citas.filter((c: any) => esSinConfirmar48h(c, ahoraMs));
    const delMes = citas.filter((c: any) => {
      const d = new Date(c.inicio);
      return d.getMonth() === fecha.getMonth() && d.getFullYear() === fecha.getFullYear();
    });
    const perdidas = delMes.filter(esCanceladaONoShow);
    const reposo = usoGlobalDeReposos(usoReposos);
    const fila = (id: string, texto: string, lista: any[], valor?: string) => ({
      id,
      texto,
      valor: valor ?? String(lista.length),
      onPulsar: () => setListaCitas({ titulo: texto, citas: lista }),
    });
    return [
      fila('dia', 'Citas de este día', activas),
      fila('confirmadas', 'Confirmadas', confirmadas, `${confirmadas.length} de ${activas.length}`),
      fila('sin', 'Sin confirmar en 48 h', sinConfirmar),
      fila('mes', 'Citas de este mes', delMes),
      fila('perdidas', 'Canceladas y no vinieron', perdidas),
      ...(reposo
        ? [{ id: 'reposo', texto: 'Reposo aprovechado', valor: `${Math.round(reposo.usadoMin)} de ${Math.round(reposo.totalMin)} min` }]
        : []),
    ];
    // ahoraMs se recalcula en cada render y no debe tirar de esto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [citas, citasDia, fecha, usoReposos]);

  const resultados = useMemo(() => {
    if (!busquedaDiferida || busquedaDiferida.length < 2) return [];
    const q = norm(busquedaDiferida);
    const digitos = busquedaDiferida.replace(/\s+/g, '');
    return citas
      .filter((c: any) => {
        const cli: any = clienteMap.get(c.cliente_id);
        const srv: any = servicioMap.get(c.servicio_id);
        return (
          norm(cli?.nombre || '').includes(q) ||
          (cli?.telefono || '').replace(/\s+/g, '').includes(digitos) ||
          norm(srv?.nombre || '').includes(q)
        );
      })
      .slice(0, 8);
  }, [busquedaDiferida, citas, clienteMap, servicioMap]);

  const cerrarSalon = async () => {
    setCierreCargando(true);
    const confirmadas = citasDia.filter((c: any) => c.estado === CITA_STATUS.CONFIRMADA);
    for (const c of confirmadas) {
      const { error } = await supabase.from('citas').update({ estado: CITA_STATUS.CANCELADA }).eq('id', c.id);
      if (error) {
        avisar(mensajeDeError(error), { error: true });
        continue;
      }
      await registrarHistorial(c.id, negocioId, [{ campo: 'estado', anterior: CITA_STATUS.CONFIRMADA, nuevo: CITA_STATUS.CANCELADA }], 'Cierre inesperado del salon');
    }
    const ids = new Set(confirmadas.map((c: any) => c.id));
    setCitas((prev) => prev.map((c) => (ids.has(c.id) ? { ...c, estado: CITA_STATUS.CANCELADA } : c)));
    setCierreCargando(false);
    setShowCierre(false);
  };

  // Movil: una persona por pantalla, entera, y se desliza a la siguiente. Antes asomaba un trozo
  // cortado de la siguiente columna y parecia un fallo; con dos a la vez los nombres no cabian
  // y no se sabia que columna era de quien. Quien se mira lo dice la tira de arriba.
  const anchoColMovil = Math.max(180, anchoVentana - 44);
  const colMinPx = isMobile ? (columnas.length > 1 ? anchoColMovil : 0) : 168;
  const gutterPx = isMobile ? 44 : 52;
  const compacta = anchoVentana < 1120;
  const conListaEspera = !perfil || IS_DEMO_MODE || incluyePlan(perfil, 'lista_espera');
  const focoProf = foco !== 'todos' ? profesionalMap.get(foco) : null;
  const diaCerrado: { titulo: string; detalle: string; accion?: { texto: string; hacer: () => void } } | null = cerradoHoy
    ? { titulo: 'Cerrado', detalle: cierre?.motivo || local('El salón no abre este día') }
    : columnas.length === 0 && !cargando
      ? { titulo: profesionales.length === 0 ? 'Empieza por tu equipo' : 'Nadie trabaja hoy', detalle: profesionales.length === 0 ? 'Cada persona de tu equipo es una columna de la agenda.' : 'Todo el equipo está de vacaciones.',
          accion: profesionales.length === 0 ? { texto: 'Añadir a la primera persona', hacer: () => router.push('/(tabs)/equipo?alta=1' as never) } : undefined }
      : null;

  const navegador = zonas.length > 0 || ensenar;
  const listaNav = pasosPlan.length > 0 ? pasosPlan : problemas;
  const idxNav = problemaEnfocado ? listaNav.findIndex((x) => x.id === problemaEnfocado) : -1;
  const enfocado = idxNav >= 0 ? listaNav[idxNav] : zonas[0];

  const cambiarOrden = (id: string, dir: -1 | 1) => guardarOrden(moverColumna(profesionales.map((p: any) => p.id), id, dir));

  // Movil: a quien se mira. En el dia salta a su columna; en semana y mes, filtra.
  const equipoDia = useMemo(
    () => columnasDelDia({ dia: fecha, rango, profesionales, foco: 'todos', citasDelDia: citasDia, bloqueos }),
    [bloqueos, citasDia, fecha, profesionales, rango],
  );
  const filtraPorTira = vista !== 'day' || foco !== 'todos' || listaDia;
  const conTira = isMobile && vista !== 'month' ? equipoDia.columnas.length > 1 : isMobile && profesionales.length > 1;
  const irAProfesional = (id: string) => {
    if (filtraPorTira) {
      setFoco(id);
      return;
    }
    const l = raizRef.current?.querySelector<HTMLElement>('.ag-lienzo');
    const c = l?.querySelector<HTMLElement>(`.ag-col[data-prof="${id}"]`);
    if (!l || !c) return;
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    l.scrollTo({ left: c.offsetLeft - gutterPx, behavior: quieto ? 'auto' : 'smooth' });
  };

  return (
    <TonoCitas value={tonoDe}>
    {/* data-inspector reserva el sitio del inspector del frente Cita, que es un panel fijo:
        abrir una cita encoge la rejilla en vez de taparle las columnas de la derecha. */}
    <div className="ag-raiz" ref={raizRef} data-inspector={showEditCita && !isMobile ? 'si' : 'no'} data-tira={conTira ? 'si' : 'no'}>
      <BarraAgenda
        esMovil={isMobile}
        compacta={compacta}
        fecha={fecha}
        vista={vista}
        primerDia={ajustes.primerDiaSemana}
        diasConCitas={diasConCitas}
        resumen={resumen}
        leyenda={leyenda}
        cuentaFormas={cuentaFormas}
        focoNombre={(focoProf as any)?.nombre ?? null}
        focoFoto={(focoProf as any)?.foto_perfil}
        filtros={filtros}
        servicios={servicios}
        profesionales={profesionales.filter((p: any) => p.activo !== false)}
        foco={foco}
        busqueda={busqueda}
        resultados={resultados}
        clienteMap={clienteMap}
        verCanceladas={verCanceladas}
        densidad={densidad}
        colorear={colorear}
        colores={colorear === 'servicio' && vista === 'day' ? tonosEnUso(citasDia, tonos) : []}
        listaDia={listaDia}
        colaCuenta={colaCuenta}
        colaAbierta={colaAbierta}
        problemas={resumenProblemas}
        ensenando={ensenar}
        ausentes={vista === 'day' ? ausentes.map((a: any) => a.nombre) : []}
        onboarding={
          puesta.pendiente ? (
            <button ref={botonPuesta} type="button" className="ag-boton" aria-expanded={menuPuesta} onClick={() => setMenuPuesta((v) => !v)}>
              Puesta en marcha <small>{puesta.completados} de {puesta.considerados}</small>
            </button>
          ) : null
        }
        onFecha={(d) => {
          irA(d);
        }}
        onMover={moverFecha}
        onHoy={irHoy}
        onVista={setVista}
        onLista={() => router.push('/(tabs)/citas' as never)}
        onQuitarFoco={() => setFoco('todos')}
        onFoco={setFoco}
        onFiltros={setFiltros}
        onBusqueda={setBusqueda}
        onResultado={(c) => {
          verDia(new Date(c.inicio));
          setBusqueda('');
        }}
        onVerCanceladas={setVerCanceladas}
        onDensidad={setDensidad}
        onColorear={setColorear}
        onListaDia={setListaDia}
        onCola={() => setColaAbierta((v) => !v)}
        onOrganizar={() => setShowOrganizar(true)}
        onEnsenar={alternarEnsenar}
        onNuevaCita={nuevaCita}
        onGrupo={() => setShowReservaGrupo(true)}
        onBloquear={() => {
          const ahora = new Date();
          const paso = ajustes.pasoMin;
          const min = Math.ceil((ahora.getHours() * 60 + ahora.getMinutes()) / paso) * paso;
          const hora = mismoDia(ahora, fecha) && min >= rango.iniMin && min < rango.finMin ? min : rango.iniMin;
          const prof = columnas.find((c) => c.id !== COLUMNA_SIN_ASIGNAR);
          if (prof) setSlotElegido({ hora: minutosAHora(hora), profId: prof.id });
        }}
        onCerrarSalon={() => setShowCierre(true)}
        onManual={() => setShowManual(true)}
      />

      {isMobile && vista === 'day' ? <TiraSemana fecha={fecha} primerDia={ajustes.primerDiaSemana} onElegir={irA} /> : null}

      {conTira ? (
        <TiraProfesionales
          profesionales={vista === 'month' ? profesionales.filter((p: any) => p.activo !== false) : equipoDia.columnas}
          ausentes={vista === 'day' ? equipoDia.ausentes : []}
          activoId={filtraPorTira ? (foco === 'todos' ? null : foco) : columnaVisible}
          conTodos={filtraPorTira}
          onElegir={irAProfesional}
          onTodos={() => setFoco('todos')}
          onMenu={
            vista === 'day' && !listaDia
              ? (boton) => {
                  const prof = columnas.find((c) => c.id === (foco !== 'todos' ? foco : columnaVisible));
                  if (prof && prof.id !== COLUMNA_SIN_ASIGNAR) setMenuProf({ prof, boton });
                }
              : undefined
          }
          aviso={vista === 'day' && columnaVisible && alertasReposo.get(columnaVisible) ? `${alertasReposo.get(columnaVisible)?.clientas} en reposo` : null}
        />
      ) : null}

      {!paginaManual.loading && !paginaManual.visto ? (
        <AvisoPrimeraVisita
          content={manualAgenda}
          isMobile={isMobile}
          onVerManual={() => {
            paginaManual.marcarVisto();
            setShowManual(true);
          }}
          onCerrar={paginaManual.marcarVisto}
        />
      ) : null}

      <div className="ag-cuerpo-vista" onTouchStart={deslizar.inicio} onTouchEnd={deslizar.fin}>
        {cargando ? (
          <div className="ag-esqueleto">Cargando la agenda…</div>
        ) : errorCarga && citas.length === 0 ? (
          <div className="ag-esqueleto" style={{ textAlign: 'center' }}>
            <div>
              No se ha podido cargar la agenda.
              <br />
              <button type="button" className="ag-enlace" onClick={triggerRefresh}>Volver a intentarlo</button>
            </div>
          </div>
        ) : vista === 'day' ? (
          listaDia && isMobile ? (
            <DayListView
              citas={citasDia.filter((c: any) => (foco === 'todos' || c.profesional_id === foco) && pasaFiltros(c, filtros))}
              rango={rango}
              dia={fecha}
              profesionalId={columnas[0]?.id ?? ''}
              clienteMap={clienteMap}
              servicioMap={servicioMap}
              profesionalMap={profesionalMap}
              modoForma={modoForma}
              onAbrir={abrirCita}
              onHueco={crearEnHueco}
            />
          ) : (
            <Rejilla
              dia={fecha}
              columnas={columnas}
              citasDia={citasDia}
              citasTodas={citas}
              noCoinciden={noCoinciden}
              franjasPorProf={franjasPorProf}
              escala={escala}
              pasoMin={ajustes.pasoMin}
              colMinPx={colMinPx}
              unaColumnaPorPantalla={isMobile && columnas.length > 1}
              gutterPx={gutterPx}
              solapamiento={ajustes.solapamiento}
              cfgLlegada={cfgLlegada}
              modoForma={modoForma}
              clienteMap={clienteMap}
              servicioMap={servicioMap}
              seleccionadaId={showEditCita ? selectedCitaEdit?.id ?? null : null}
              zonas={zonas}
              propuestaPorCitaId={propuestaPorCitaId}
              alertasReposo={alertasReposo}
              diaCerrado={diaCerrado}
              arrancarArriba={IS_DEMO_MODE}
              raizRef={raizRef}
              previsualizar={mover.previsualizar}
              soltar={mover.soltar}
              previsualizarEstirado={mover.previsualizarEstirado}
              estirar={mover.estirar}
              onAbrir={abrirCita}
              onMenuCita={(cita, punto) => setMenuCita({ cita, punto })}
              onHueco={crearEnHueco}
              onPreguntaNoVino={setCitaLlegada}
              onFoco={(id) => setFoco(foco === id ? 'todos' : id)}
              onMenuProf={(prof, boton) => setMenuProf({ prof, boton })}
              onSoltarEspera={soltarEspera}
            />
          )
        ) : vista === 'week' && semana && isMobile && foco === 'todos' ? (
          <SemanaEnLista
            dias={semana.dias}
            foco={foco}
            filtros={filtros}
            clienteMap={clienteMap}
            servicioMap={servicioMap}
            profesionalMap={profesionalMap}
            modoForma={modoForma}
            onAbrir={abrirCita}
            onElegirDia={verDia}
          />
        ) : vista === 'week' && semana ? (
          <RejillaSemana
            dias={semana.dias}
            carriles={semana.carriles}
            rango={semana.rango}
            pxHoraMin={Math.round(PX_HORA[densidad] * 0.66)}
            pasoMin={ajustes.pasoMin}
            gutterPx={isMobile ? 26 : 52}
            esMovil={isMobile}
            solapamiento={ajustes.solapamiento}
            cfgLlegada={cfgLlegada}
            modoForma={modoForma}
            noCoinciden={noCoinciden}
            clienteMap={clienteMap}
            servicioMap={servicioMap}
            citasTodas={citas}
            seleccionadaId={showEditCita ? selectedCitaEdit?.id ?? null : null}
            propuestaPorCitaId={propuestaPorCitaId}
            raizRef={raizRef}
            previsualizar={mover.previsualizar}
            soltar={mover.soltar}
            previsualizarEstirado={mover.previsualizarEstirado}
            estirar={mover.estirar}
            onAbrir={abrirCita}
            onMenuCita={(cita, punto) => setMenuCita({ cita, punto })}
            onHueco={crearEnHueco}
            onPreguntaNoVino={setCitaLlegada}
            onSoltarEspera={soltarEspera}
            onElegirDia={verDia}
            onFoco={(id) => setFoco(foco === id ? 'todos' : id)}
          />
        ) : (
          <MonthView
            entrada={entradaDia}
            bloqueos={bloqueos}
            clientes={clientes}
            profesionales={profesionales}
            fecha={fecha}
            primerDia={ajustes.primerDiaSemana}
            filtros={filtros}
            foco={foco}
            onElegirDia={verDia}
          />
        )}

        {colaAbierta ? (
          <PanelCola
            negocioId={negocioId}
            porConfirmarLocal={porConfirmar}
            sinLlegar={sinLlegar}
            clienteMap={clienteMap}
            servicioMap={servicioMap}
            profesionales={profesionales}
            servicios={servicios}
            conListaEspera={conListaEspera}
            refresco={citas.length}
            onConfirmar={(c) => acciones.confirmar(citas.find((x: any) => x.id === c.id) ?? { id: c.id, inicio: c.inicio })}
            onVerCita={(id, inicio) => {
              const c = citas.find((x: any) => x.id === id);
              verDia(new Date(inicio));
              if (c) abrirCita(c);
            }}
            onLlegada={setCitaLlegada}
            onHaLlegado={(c) => void acciones.haLlegado(c)}
            onAgendar={(d) => {
              setNewCitaPrefill(d);
              setShowNewCita(true);
            }}
            onCobrar={() => router.push('/(tabs)/caja' as never)}
            onCerrar={() => setColaAbierta(false)}
          />
        ) : null}

        {isMobile && !colaAbierta ? (
          <button type="button" className="ag-fab" aria-label="Nueva cita" onClick={nuevaCita}>
            <Trazo nombre="mas" size={24} grosor={2} />
          </button>
        ) : null}

        {navegador ? (
          <div className="ag-navegador">
            {listaNav.length === 0 ? (
              <div className="ag-navegador-texto"><strong>Este día está en orden</strong></div>
            ) : (
              <>
                <button type="button" className="ag-boton ag-boton-icono" aria-label="Anterior" disabled={listaNav.length < 2} onClick={() => enfocarProblema(listaNav, (idxNav - 1 + listaNav.length) % listaNav.length)}>
                  <Trazo nombre="izquierda" />
                </button>
                <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--m-tinta-2)', flexShrink: 0 }}>{Math.max(idxNav, 0) + 1} de {listaNav.length}</span>
                <button type="button" className="ag-boton ag-boton-icono" aria-label="Siguiente" disabled={listaNav.length < 2} onClick={() => enfocarProblema(listaNav, (idxNav + 1) % listaNav.length)}>
                  <Trazo nombre="derecha" />
                </button>
                <div className="ag-navegador-texto">
                  <strong>{enfocado?.accionCorta}</strong>
                  <span>{enfocado ? `${enfocado.profesionalNombre} · ${enfocado.titulo}` : ''}</span>
                </div>
                {pasosPlan.length > 0 || !enfocado || enfocado.estrategias.length > 0 ? (
                  <button
                    type="button"
                    className="ag-mini"
                    data-principal="si"
                    onClick={() => {
                      setProblemaEnfocado(null);
                      setPasosPlan([]);
                      setShowOrganizar(true);
                    }}
                  >
                    Arreglar
                  </button>
                ) : null}
              </>
            )}
            <button
              type="button"
              className="ag-boton ag-boton-icono"
              aria-label="Dejar de resaltar"
              onClick={() => {
                setEnsenar(false);
                setProblemaEnfocado(null);
                setPasosPlan([]);
              }}
            >
              <Trazo nombre="cerrar" size={16} />
            </button>
          </div>
        ) : null}

        {aviso ? (
          <div className="ag-aviso" role="status" data-error={aviso.error ? 'si' : 'no'}>
            <span>{aviso.texto}</span>
            {aviso.deshacer ? (
              <button
                type="button"
                onClick={() => {
                  setAviso(null);
                  void pasos.deshacer();
                }}
              >
                Deshacer
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <Flotante abierto={!!menuCita} ancla={menuCita?.punto ?? null} ancho={220} onCerrar={() => setMenuCita(null)} etiqueta="Acciones de la cita">
        {menuCita ? (
          <>
            <button type="button" className="ag-opcion" onClick={() => { abrirCita(menuCita.cita); setMenuCita(null); }}>Abrir</button>
            <button type="button" className="ag-opcion" onClick={() => { setCitaLlegada(menuCita.cita); setMenuCita(null); }}>Llegada…</button>
            <button
              type="button"
              className="ag-opcion"
              onClick={() => {
                const cli = clienteMap.get(menuCita.cita.cliente_id);
                if (cli) setHistorial(cli);
                setMenuCita(null);
              }}
            >
              {voz('Historial de la clienta', 'Historial del cliente')}
            </button>
          </>
        ) : null}
      </Flotante>

      <Flotante abierto={!!menuProf} ancla={menuProf?.boton ?? null} alinear="derecha" ancho={240} onCerrar={() => setMenuProf(null)} etiqueta="Opciones de la columna">
        {menuProf ? (
          <>
            <button type="button" className="ag-opcion" onClick={() => { setFoco(foco === menuProf.prof.id ? 'todos' : menuProf.prof.id); setMenuProf(null); }}>
              {foco === menuProf.prof.id ? 'Ver a todo el equipo' : `Ver solo a ${menuProf.prof.nombre.split(' ')[0]}`}
            </button>
            {config.recolocarRetraso ? (
              <button type="button" className="ag-opcion" onClick={() => { setProfRetraso(menuProf.prof); setMenuProf(null); }}>Va con retraso…</button>
            ) : null}
            <button type="button" className="ag-opcion" onClick={() => { cambiarOrden(menuProf.prof.id, -1); setMenuProf(null); }}>Mover a la izquierda</button>
            <button type="button" className="ag-opcion" onClick={() => { cambiarOrden(menuProf.prof.id, 1); setMenuProf(null); }}>Mover a la derecha</button>
            {usoReposos[menuProf.prof.id] ? (
              <>
                <div className="ag-separador" />
                <div className="ag-vacio" style={{ padding: '6px 10px' }}>
                  Reposo aprovechado: {Math.round(usoReposos[menuProf.prof.id].usadoMin)} de {Math.round(usoReposos[menuProf.prof.id].totalMin)} min
                </div>
              </>
            ) : null}
          </>
        ) : null}
      </Flotante>

      <Flotante abierto={menuPuesta} ancla={botonPuesta.current} alinear="derecha" ancho={340} onCerrar={() => setMenuPuesta(false)} etiqueta="Puesta en marcha">
        <OnboardingCard
          coreCompletados={puesta.onboarding.coreCompletados}
          coreTotal={puesta.onboarding.coreTotal}
          coreDone={puesta.onboarding.coreDone}
          completados={puesta.completados}
          total={puesta.considerados}
          isMobile={isMobile}
          onOpen={() => {
            setMenuPuesta(false);
            puesta.onboarding.refresh();
            puesta.setAbierto(true);
          }}
          onHide={() => {
            setMenuPuesta(false);
            puesta.ocultar();
          }}
          onAbrirChispa={() => window.dispatchEvent(new CustomEvent(CHISPA_CONFIG_GUIADA_EVENT))}
        />
      </Flotante>

      <SelectorCreacionAgenda
        abierto={!!slotElegido}
        hora={slotElegido?.hora ?? ''}
        profesionalId={slotElegido?.profId ?? ''}
        profesionalNombre={(profesionales as any[]).find((p) => p.id === slotElegido?.profId)?.nombre || 'Profesional'}
        fecha={fecha}
        negocioId={negocioId}
        onCerrar={() => setSlotElegido(null)}
        onElegirCita={() => {
          setNewCitaPrefill({ hora: slotElegido?.hora, profId: slotElegido?.profId, reposoContext: slotElegido?.reposoContext });
          setSlotElegido(null);
          setShowNewCita(true);
        }}
        onBloqueoCreado={() => {
          qc.invalidateQueries({ queryKey: clavesConfig.bloqueos(negocioId) });
          triggerRefresh();
        }}
      />

      {showNewCita ? (
        <NewCitaModal
          negocioIdIni={negocioId}
          userIdIni={perfil?.id ?? null}
          clientesIni={clientes}
          serviciosIni={servicios}
          profesionalesIni={profesionales}
          categoriasIni={categorias}
          horariosProfIni={horariosProf}
          cierresIni={cierres}
          onClose={() => {
            setShowNewCita(false);
            setNewCitaPrefill(null);
          }}
          onSaved={(nueva: any) => {
            if (nueva) setCitas((prev) => [...prev, nueva]);
            setShowNewCita(false);
            setNewCitaPrefill(null);
          }}
          selectedDate={fecha}
          prefillHora={newCitaPrefill?.hora}
          prefillProf={newCitaPrefill?.profId}
          prefillClienteId={newCitaPrefill?.clienteId}
          prefillServicioId={newCitaPrefill?.servicioId}
          prefillNotas={newCitaPrefill?.notas}
          prefillWaitlistId={newCitaPrefill?.waitlistId}
          prefillReposoContext={newCitaPrefill?.reposoContext}
          prefillDomicilio={newCitaPrefill?.domicilio ?? null}
        />
      ) : null}

      {showReservaGrupo ? (
        <ReservaGrupoModal
          negocioId={negocioId}
          profesionales={profesionales}
          servicios={servicios}
          clientes={clientes}
          selectedDate={fecha}
          onClose={() => setShowReservaGrupo(false)}
          onSaved={() => setShowReservaGrupo(false)}
        />
      ) : null}

      {showEditCita && selectedCitaEdit ? (
        <DetalleCitaModal
          // key por cita: al saltar a otro eslabon el modal se monta de nuevo.
          key={selectedCitaEdit.id}
          onAbrirCita={(c: any) => setSelectedCitaEdit(c)}
          bloqueos={bloqueos}
          onDuplicate={() => {
            setShowEditCita(false);
            setNewCitaPrefill({
              clienteId: selectedCitaEdit.cliente_id,
              servicioId: selectedCitaEdit.servicio_id,
              profId: selectedCitaEdit.profesional_id,
              notas: selectedCitaEdit.notas || '',
              // Repetir una cita a domicilio es volver a la misma casa: direccion, trayecto y tarifa.
              domicilio: selectedCitaEdit.domicilio
                ? {
                    direccion: selectedCitaEdit.domicilio_direccion ?? '',
                    antesMin: Number(selectedCitaEdit.traslado_antes_min) || 0,
                    despuesMin: Number(selectedCitaEdit.traslado_despues_min) || 0,
                    tarifa: Number(selectedCitaEdit.domicilio_tarifa) || 0,
                  }
                : null,
            });
            setShowNewCita(true);
          }}
          onReservarProxima={(d) => {
            setShowEditCita(false);
            router.replace('/(tabs)/' as never);
            citaConsumida.current = null;
            irA(d.fecha);
            setNewCitaPrefill({ clienteId: d.clienteId, servicioId: d.servicioId, profId: d.profId, hora: d.hora });
            setShowNewCita(true);
          }}
          onClose={() => {
            setShowEditCita(false);
            router.replace('/(tabs)/' as never);
            citaConsumida.current = null;
          }}
          onSaved={(campos: any) => {
            setCitas((prev) => prev.map((c) => (c.id === selectedCitaEdit.id ? { ...c, ...campos } : c)));
            setShowEditCita(false);
            router.replace('/(tabs)/' as never);
            citaConsumida.current = null;
          }}
          cita={selectedCitaEdit}
          retrasosActivo={config.recolocarRetraso}
          avisarRetrasoActivo={config.avisarRetraso}
          servicios={servicios}
          categorias={categorias}
          clientes={clientes}
          profesionales={profesionales}
          citasHoy={citasDia}
          allCitas={citas}
        />
      ) : null}

      {showOrganizar ? (
        <OrganizarAgendaPanel
          citas={citas}
          profesionales={profesionales}
          clientes={clientes}
          servicios={servicios}
          bloqueos={bloqueos}
          horarios={horarios}
          horariosProfesional={horariosProf as any}
          cierres={cierres}
          limites={config.limites}
          negocioId={negocioId}
          isMobile={isMobile}
          fechaVista={fecha}
          sinRetrasos={!usaCheckIn(citas, Date.now())}
          onEnsenar={(p) => {
            setShowOrganizar(false);
            setEnsenar(false);
            setPasosPlan([]);
            enfocarProblema(problemas, problemas.findIndex((x) => x.id === p.id));
          }}
          onEnsenarPlan={(lista, i) => {
            setShowOrganizar(false);
            setEnsenar(false);
            setPasosPlan(lista);
            enfocarProblema(lista, i);
          }}
          onClose={() => setShowOrganizar(false)}
          onAplicado={aplicarUpdates}
        />
      ) : null}

      {showManual ? <ManualPanel content={manualAgenda} isMobile={isMobile} onClose={() => setShowManual(false)} /> : null}

      <DemoSpotlight targetRef={notifRef} active={demoFocus === 'avisos'} label="Avisos" padding={8} radius={16} />

      {puesta.elegible && bienvenidaVista === false && puesta.onboarding.ready && !puesta.onboarding.coreDone ? (
        <AsistentePuestaEnMarcha
          isMobile={isMobile}
          negocioId={negocioId}
          nombre={perfil?.nombre ?? ''}
          nombreSalon={perfil?.nombre_negocio ?? ''}
          trialEndsAt={perfil?.trial_ends_at ?? null}
          onCerrar={(abrirChecklist) => {
            setBienvenidaVista(true);
            if (abrirChecklist) {
              puesta.setAbierto(true);
              puesta.onboarding.refresh();
            }
          }}
        />
      ) : null}
      {puesta.abierto ? (
        <OnboardingPanel
          isMobile={isMobile}
          done={puesta.onboarding.done}
          coreCompletados={puesta.onboarding.coreCompletados}
          coreTotal={puesta.onboarding.coreTotal}
          skipped={puesta.omitidos}
          onSkip={puesta.omitir}
          onUnskip={puesta.recuperar}
          onNavigate={(step) => {
            puesta.setAbierto(false);
            router.push({ pathname: step.pathname, params: step.params } as any);
          }}
          onClose={() => puesta.setAbierto(false)}
        />
      ) : null}

      {historial ? (
        <ClienteHistorialModal cliente={historial} onClose={() => setHistorial(null)} citas={citas} servicioMap={servicioMap} profesionalMap={profesionalMap} />
      ) : null}

      {mover.dialogo ? (
        <DialogoMoverCita dialogo={mover.dialogo} aplicando={mover.aplicando} onAceptar={mover.aceptarDialogo} onCerrar={mover.cerrarDialogo} />
      ) : null}

      {showCierre ? (
        <DialogoCierreSalon
          dia={fecha}
          citas={citasDia.filter((c: any) => c.estado === CITA_STATUS.CONFIRMADA)}
          clienteMap={clienteMap}
          servicioMap={servicioMap}
          cargando={cierreCargando}
          onCancelar={() => setShowCierre(false)}
          onConfirmar={cerrarSalon}
        />
      ) : null}

      {citaLlegada ? (
        <DialogoLlegada
          cita={citaLlegada}
          nombre={(clienteMap.get(citaLlegada.cliente_id) as any)?.nombre}
          servicio={(servicioMap.get(citaLlegada.servicio_id) as any)?.nombre}
          minutos={estadoLlegada(citaLlegada, Date.now(), cfgLlegada, { clientaDentro: clientaDentroPorCadena(citaLlegada, citasDia) }).minutos}
          onCerrar={() => setCitaLlegada(null)}
          onHaLlegado={() =>
            acciones.haLlegado(citaLlegada).then((ok) => {
              if (ok) setCitaLlegada(null);
            })
          }
          onNoVino={() =>
            acciones.noVino(citaLlegada).then((ok) => {
              if (ok) {
                setCitaLlegada(null);
                avisar('Marcada como no vino');
              }
            })
          }
          onEsperar={(minutos: number) => {
            mover.soltar(citaLlegada, citaLlegada.profesional_id, new Date(citaLlegada.inicio).getTime() + minutos * 60000);
            setCitaLlegada(null);
          }}
        />
      ) : null}

      {profRetraso ? (
        <DialogoRetrasoProfesional
          prof={profRetraso}
          citas={citasDia}
          clienteMap={clienteMap}
          onCerrar={() => setProfRetraso(null)}
          onEstrategias={(minutos: number, estrategias: EstrategiaRetraso[]) => {
            setRetraso({ minutos, estrategias, profNombre: profRetraso.nombre });
            setProfRetraso(null);
          }}
        />
      ) : null}

      {retraso ? (
        <RetrasoEstrategiasModal
          estrategias={retraso.estrategias}
          minutos={retraso.minutos}
          profesionalNombre={retraso.profNombre}
          avisarDisponible={false}
          enviando={aplicandoRetraso}
          onConfirmar={async (estrategia: EstrategiaRetraso) => {
            setAplicandoRetraso(true);
            try {
              for (const u of estrategia.updates) {
                const payload: any = { inicio: u.inicio, fin: u.fin };
                if (u.fin_activa) payload.fin_activa = u.fin_activa;
                if (u.fin_espera) payload.fin_espera = u.fin_espera;
                if (u.profesional_id) payload.profesional_id = u.profesional_id;
                const { error } = await supabase.from('citas').update(payload).eq('id', u.id);
                if (error) {
                  avisar(mensajeDeError(error), { error: true });
                  return;
                }
              }
              aplicarUpdates(estrategia.updates as any);
              setRetraso(null);
            } finally {
              setAplicandoRetraso(false);
            }
          }}
          onCancelar={() => setRetraso(null)}
        />
      ) : null}

      {listaCitas ? (
        <DialogoListaCitas
          titulo={listaCitas.titulo}
          citas={listaCitas.citas}
          clienteMap={clienteMap}
          servicioMap={servicioMap}
          onAbrir={(c: any) => {
            setListaCitas(null);
            verDia(new Date(c.inicio));
            abrirCita(c);
          }}
          onCerrar={() => setListaCitas(null)}
        />
      ) : null}
    </div>
    </TonoCitas>
  );
}
