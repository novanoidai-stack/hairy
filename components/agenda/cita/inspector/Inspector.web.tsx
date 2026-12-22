// Abrir una cita: un panel que no tapa la agenda, con una sola accion principal.
//
// Sustituye al detalle de 7.277 lineas. Lo que estaba a la vista de golpe (rail de
// seis secciones, tres modales encima y un pie con seis botones) se reparte asi:
// arriba quien, que y cuando; debajo lo unico que toca hacer ahora; a un gesto,
// mover, repetir, cancelar y no vino; plegado, todo lo demas. Lo que pide decidir
// se abre dentro del propio panel.
//
// Las cuentas y las reglas viven en lib/agenda; aqui solo se orquesta.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCalendarRefresh } from '@/lib/calendarContext';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { traerAlFoco } from '@/lib/demoScroll';
import { DemoSpotlight } from '@/components/ui/DemoSpotlight';
import { CITA_STATUS, LOCALE } from '@/lib/constants';
import {
  accionPrincipal,
  citaEditable,
  fmtEuros,
  gestosDeCita,
  primeraFase,
  type Gesto,
  type MarcaFase,
} from '@/lib/agenda/estadoCita';
import { esEslabonPosterior, idsParaEstado, idsParaNoVino, idsParaRestaurar } from '@/lib/agenda/cadenaOperaciones';
import {
  arrastreAlAlargar,
  desplazarAnidadas,
  excedeReposoAnfitrion,
  hhmm,
  marcasDesde,
  mezclarCambios,
  textoDuracion,
  tiemposDeCita,
  totalMin,
} from '@/lib/agenda/reglasCita';
import {
  anularCobro,
  aplicarEstado,
  cargarReconocimiento,
  cerrarTrasCobro,
  visitasDeCliente,
  comprobarColocacion,
  deshacerLlegada,
  guardarCambios,
  marcarLlegada,
  marcarNoVino,
  restaurarCitas,
  terminarCitas,
  type HuecoLiberado,
  type Reconocimiento,
} from '@/lib/agenda/operacionesCita';
import { fechaDentroDe, proponerProxima, type PropuestaProxima } from '@/lib/agenda/proximaVisita';
import { alergiaQueImporta } from '@/lib/agenda/presentacionCita';
import { AvisosAgendaPanel } from '../../AvisosAgendaPanel.web';
import { Alergia, Aviso, Boton, Forma, IconoAtras, IconoCerrar, IconoMas, PanelLateral } from '../controles.web';
import { useCitaViva, type PropsInspector } from './useCitaViva';
import {
  SeccionFicha,
  SeccionFormula,
  SeccionHistorial,
  SeccionDomicilio,
  SeccionNotas,
  SeccionPagos,
  SeccionProductos,
  SeccionServicios,
  type Borrador,
} from './secciones.web';
import {
  PaginaCancelar,
  PaginaCobro,
  PaginaEncadenar,
  PaginaHueco,
  PaginaMover,
  PaginaRetraso,
} from './paginas.web';
import { voz } from '@/lib/negocio/voz';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { enlaceWhatsapp } from '@/lib/clientes/mensajes';
import { useModulo } from '@/lib/negocio/usePerfil';
import { local } from '@/lib/negocio/local';

type Pagina =
  | { tipo: 'mover' }
  | { tipo: 'cancelar'; rechazar: boolean }
  | { tipo: 'hueco'; hueco: HuecoLiberado }
  | { tipo: 'no_vino' }
  | { tipo: 'anular' }
  | { tipo: 'retraso' }
  | { tipo: 'encadenar' }
  | { tipo: 'cobro' };

const TITULO_PAGINA: Record<Pagina['tipo'], string> = {
  mover: 'Mover cita',
  cancelar: 'Cancelar cita',
  hueco: 'Hueco libre',
  no_vino: 'No vino',
  anular: 'Anular cobro',
  retraso: 'Marcar retraso',
  encadenar: 'Añadir servicio',
  cobro: 'Cobrar',
};

const ETIQUETA_GESTO: Record<Gesto, string> = {
  mover: 'Mover',
  repetir: 'Repetir',
  cancelar: 'Cancelar',
  rechazar: 'Rechazar',
  confirmar: 'Confirmar sin señal',
  llegada: 'Ha llegado',
  no_vino: 'No vino',
  retraso: 'Retraso',
  encadenar: 'Añadir servicio',
  terminar: 'Terminar',
};

const ICONO_GESTO: Record<Gesto, string> = {
  mover: 'swap-horizontal-outline',
  repetir: 'repeat-outline',
  cancelar: 'close-circle-outline',
  rechazar: 'close-circle-outline',
  confirmar: 'checkmark-circle-outline',
  llegada: 'enter-outline',
  no_vino: 'person-remove-outline',
  retraso: 'time-outline',
  encadenar: 'add-circle-outline',
  terminar: 'checkmark-done-outline',
};

function borradorDe(c: any): Borrador {
  return {
    clienteId: c.cliente_id ?? null,
    servicioId: c.servicio_id ?? null,
    profesionalId: c.profesional_id,
    tiempos: tiemposDeCita(c),
    notas: c.notas ?? '',
    formula: {
      producto: c.formula_producto ?? '',
      tono: c.formula_tono ?? '',
      tiempo: c.formula_tiempo_min != null ? String(c.formula_tiempo_min) : '',
      resultado: c.formula_resultado ?? '',
      notas: c.formula_notas ?? '',
    },
    domicilio: {
      activo: !!c.domicilio,
      direccion: c.domicilio_direccion ?? '',
      antes: Number(c.traslado_antes_min) || 0,
      despues: Number(c.traslado_despues_min) || 0,
      tarifa: Number(c.domicilio_tarifa) || 0,
    },
  };
}

const texto = (s: string) => s.trim() || null;

// Ir a una zona desde el recorrido guiado de la demo: abre lo que haga falta y
// enfoca. Vive aqui porque los ids de zona son los que manda demo.html.
const SECCION_DE_ZONA: Record<string, string> = {
  cliente: 'ficha',
  servicio: 'servicios',
  secuencia: 'servicios',
  'secuencia-activo': 'servicios',
  'secuencia-reposo': 'servicios',
  'secuencia-activo2': 'servicios',
  'hueco-reposo': 'servicios',
  formula: 'formula',
  productos: 'productos',
  pagos: 'pagos',
  historial: 'historial',
};

export function Inspector(props: PropsInspector) {
  const conColor = useModulo('color');
  const conDomicilio = useModulo('domicilio');
  const { onClose, allCitas, onDuplicate } = props;
  const v = useCitaViva(props);
  const { cita, fase, ahora, cliente, servicio, profesional, resumen, senal, extras } = v;
  const router = useRouter();
  const whatsapp = enlaceWhatsapp(cliente?.telefono, '');
  const { triggerRefresh } = useCalendarRefresh();

  const [pagina, setPagina] = useState<Pagina | null>(null);
  const [borrador, setBorrador] = useState<Borrador>(() => borradorDe(props.cita));
  const [base, setBase] = useState<Borrador>(borrador);
  const baseActual = useRef(base);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  // Tras cobrar: su proxima cita, o la propuesta para darsela ya.
  const [proxima, setProxima] = useState<{ yaTiene: string | null; propuesta: PropuestaProxima } | null>(null);
  const [motivoAnular, setMotivoAnular] = useState('');
  const [reconocimiento, setReconocimiento] = useState<Reconocimiento | null>(null);
  const [puerta, setPuerta] = useState<{ rechazos: string[]; avisos: string[]; etiqueta: string; seguir: () => void } | null>(null);
  const [arrastre, setArrastre] = useState<{ citas: number; minutos: number; seguir: (mover: boolean) => void } | null>(null);
  const [zonaDemo, setZonaDemo] = useState<string | null>(null);
  const raiz = useRef<HTMLDivElement | null>(null);
  const objetivoDemo = useRef<HTMLElement | null>(null);

  const hayCambios = useMemo(() => JSON.stringify(borrador) !== JSON.stringify(base), [borrador, base]);
  const editable = citaEditable(fase);
  const cambiar = useCallback((p: Partial<Borrador>) => setBorrador((b) => ({ ...b, ...p })), []);

  // La cita puede cambiar por debajo: ver `mezclarCambios`.
  useEffect(() => {
    const nueva = borradorDe(cita);
    const vieja = baseActual.current;
    if (JSON.stringify(nueva) === JSON.stringify(vieja)) return;
    baseActual.current = nueva;
    setBase(nueva);
    setBorrador((b) => mezclarCambios(b, vieja, nueva));
  }, [cita]);

  useEffect(() => {
    if (!cita.cliente_id) {
      setReconocimiento(null);
      return;
    }
    let vivo = true;
    cargarReconocimiento(cita.cliente_id)
      .then((r) => vivo && setReconocimiento(r))
      .catch((e) => reportarError(e, { origen: 'app', tipo: 'operativo' }));
    return () => {
      vivo = false;
    };
  }, [cita.cliente_id]);

  const ejecutar = useCallback(
    async (fn: () => Promise<void>, mensaje: string) => {
      setOcupado(true);
      setError('');
      try {
        await fn();
        triggerRefresh();
      } catch (e) {
        setError(mensajeDeError(e, mensaje));
      } finally {
        setOcupado(false);
      }
    },
    [triggerRefresh],
  );

  // Lo frecuente no espera a la red: se ve hecho al pulsar y se deshace si falla.
  const alInstante = useCallback(
    async (parche: Record<string, unknown>, fn: () => Promise<void>, mensaje: string) => {
      const antes = Object.fromEntries(Object.keys(parche).map((k) => [k, cita[k]]));
      v.parchear(parche);
      setError('');
      try {
        await fn();
        triggerRefresh();
      } catch (e) {
        v.parchear(antes);
        setError(mensajeDeError(e, mensaje));
      }
    },
    [cita, v, triggerRefresh],
  );

  const eslabonPosterior = esEslabonPosterior(cita, allCitas);
  const senalPendiente = senal.tipo === 'pendiente';
  const accionBruta = accionPrincipal(cita, {
    ahoraMs: ahora,
    totalCents: resumen ? resumen.totalCents : null,
    eslabonPosterior,
    senalPendiente,
  });
  // El enlace de señal solo lo puede leer el servidor (`cita_pago_enlaces` es de
  // service_role): sin el, con la señal sin pagar no hay nada que empujar.
  const accion = accionBruta?.tipo === 'enlace_senal' ? null : accionBruta;
  const gestos = gestosDeCita(cita, {
    ahoraMs: ahora,
    retrasosActivo: props.retrasosActivo,
    reservaEntrante: !!extras?.canal && extras.canal !== 'manual',
    senalPendiente,
  });

  const confirmar = () =>
    alInstante(
      { estado: CITA_STATUS.CONFIRMADA },
      () => aplicarEstado(idsParaEstado(cita, allCitas), CITA_STATUS.CONFIRMADA),
      'No se pudo confirmar la cita.',
    );

  const llegada = () => {
    const ahoraIso = new Date().toISOString();
    const primera = primeraFase<MarcaFase>(cita.cita_fases);
    return alInstante(
      {
        cita_fases: (cita.cita_fases ?? []).map((f: MarcaFase) => (f.id === primera?.id ? { ...f, iniciada_at: ahoraIso } : f)),
        ...(cita.estado === CITA_STATUS.PENDIENTE ? { estado: CITA_STATUS.CONFIRMADA } : {}),
      },
      async () => {
        await marcarLlegada(cita, idsParaEstado(cita, allCitas), ahoraIso);
      },
      'No se pudo marcar la llegada.',
    );
  };

  const terminar = () =>
    alInstante(
      { estado: CITA_STATUS.COMPLETADA },
      () => terminarCitas(idsParaEstado(cita, allCitas)),
      'No se pudo terminar la cita.',
    );

  const restaurar = async (forzar = false) => {
    setOcupado(true);
    setError('');
    setPuerta(null);
    try {
      // El hueco puede haberse llenado desde que se cancelo.
      const marcas = marcasDesde(new Date(cita.inicio), tiemposDeCita(cita));
      const r = await comprobarColocacion({
        citaId: cita.id,
        negocioId: v.negocioId,
        marcas,
        profesionalId: cita.profesional_id,
        nombreProf: profesional?.nombre ?? 'El profesional',
        modo: v.modo,
      });
      if (r.rechazos.length > 0 || (r.avisos.length > 0 && !forzar)) {
        setPuerta({ rechazos: r.rechazos, avisos: r.avisos, etiqueta: 'Restaurar igualmente', seguir: () => restaurar(true) });
        return;
      }
      await restaurarCitas(idsParaRestaurar(cita, allCitas), r.solapa);
      v.parchear({ estado: CITA_STATUS.PENDIENTE, oculta_en_calendario: false, cancelado_por: null, motivo_cancelacion: null });
      triggerRefresh();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo restaurar la cita.'));
    } finally {
      setOcupado(false);
    }
  };

  const hacerPrincipal = () => {
    if (!accion || ocupado) return;
    if (accion.tipo === 'confirmar') confirmar();
    else if (accion.tipo === 'llegada') llegada();
    else if (accion.tipo === 'cobrar') setPagina({ tipo: 'cobro' });
    else if (accion.tipo === 'terminar') terminar();
    else if (accion.tipo === 'restaurar') restaurar();
    else if (accion.tipo === 'proxima' && proxima?.propuesta.ritmo && !proxima.yaTiene) reservarProxima(proxima.propuesta.ritmo);
    else onDuplicate?.();
  };

  const hacerGesto = (g: Gesto) => {
    setMenu(false);
    if (g === 'mover') setPagina({ tipo: 'mover' });
    else if (g === 'repetir') onDuplicate?.();
    else if (g === 'cancelar') setPagina({ tipo: 'cancelar', rechazar: false });
    else if (g === 'rechazar') setPagina({ tipo: 'cancelar', rechazar: true });
    else if (g === 'no_vino') setPagina({ tipo: 'no_vino' });
    else if (g === 'retraso') setPagina({ tipo: 'retraso' });
    else if (g === 'encadenar') setPagina({ tipo: 'encadenar' });
    else if (g === 'terminar') terminar();
    else if (g === 'confirmar') confirmar();
    else if (g === 'llegada') llegada();
  };

  const guardar = async (o: { inicio: Date; profesionalId: string; forzar?: boolean; mover?: boolean }) => {
    setError('');
    setPuerta(null);
    setArrastre(null);
    setOcupado(true);
    try {
      const marcas = marcasDesde(o.inicio, borrador.tiempos);
      const inicioMovido = o.inicio.getTime() !== new Date(cita.inicio).getTime();
      const profMovido = o.profesionalId !== cita.profesional_id;
      const nombreProf = props.profesionales.find((p: any) => p.id === o.profesionalId)?.nombre ?? 'El profesional';
      const dom = borrador.domicilio;
      const traslado = dom.activo ? { antesMin: dom.antes, despuesMin: dom.despues } : null;
      // Alargar el trayecto (o marcar a domicilio) puede pisar la cita de antes o la de despues.
      const trasladoCrece =
        dom.activo && (dom.antes > (Number(cita.traslado_antes_min) || 0) || dom.despues > (Number(cita.traslado_despues_min) || 0));

      if (!inicioMovido && excedeReposoAnfitrion(cita.id, o.profesionalId, o.inicio, marcas.finActiva, v.delDia)) {
        setError('El tiempo de trabajo se sale del reposo de la cita en la que está encajada.');
        return;
      }

      let solapa = false;
      if (inicioMovido || profMovido || trasladoCrece) {
        const r = await comprobarColocacion({
          citaId: cita.id,
          negocioId: v.negocioId,
          marcas,
          profesionalId: o.profesionalId,
          nombreProf,
          modo: v.modo,
          horario: inicioMovido || profMovido,
          traslado,
        });
        if (r.rechazos.length > 0 || (r.avisos.length > 0 && !o.forzar)) {
          setPuerta({ rechazos: r.rechazos, avisos: r.avisos, etiqueta: 'Guardar igualmente', seguir: () => guardar({ ...o, forzar: true }) });
          return;
        }
        solapa = r.solapa;
      }

      const empuje = !inicioMovido ? arrastreAlAlargar(cita, marcas.fin, v.delDia, o.profesionalId) : null;
      if (empuje && o.mover === undefined) {
        setArrastre({
          citas: empuje.updates.length,
          minutos: empuje.minutos,
          seguir: (mover) => guardar({ ...o, mover }),
        });
        return;
      }
      if (empuje && o.mover === false) solapa = true;

      const anidadas = !inicioMovido ? desplazarAnidadas(cita, marcas.finActiva, v.delDia, o.profesionalId) : [];
      const alarga = marcas.finActiva.getTime() > new Date(cita.fin_activa ?? cita.fin).getTime();
      const f = borrador.formula;
      const minutosFormula = f.tiempo.trim() ? parseInt(f.tiempo, 10) : null;
      const cambios = {
        inicio: marcas.inicio.toISOString(),
        fin: marcas.fin.toISOString(),
        fin_activa: marcas.finActiva.toISOString(),
        fin_espera: marcas.finEspera.toISOString(),
        cliente_id: borrador.clienteId,
        servicio_id: borrador.servicioId,
        profesional_id: o.profesionalId,
        notas: texto(borrador.notas),
        formula_producto: texto(f.producto),
        formula_tono: texto(f.tono),
        formula_tiempo_min: minutosFormula != null && !Number.isNaN(minutosFormula) ? minutosFormula : null,
        formula_resultado: texto(f.resultado),
        formula_notas: texto(f.notas),
        // Solo viaja si el salon usa domicilios o esta cita ya lo era: una cita normal se guarda
        // exactamente como siempre. Sin domicilio no hay trayecto (lo exige la BD) ni direccion
        // que guardar: es un dato personal sin motivo para quedarse.
        ...(conDomicilio || cita.domicilio
          ? {
              domicilio: dom.activo,
              domicilio_direccion: dom.activo ? texto(dom.direccion) : null,
              traslado_antes_min: dom.activo ? dom.antes : 0,
              traslado_despues_min: dom.activo ? dom.despues : 0,
              // La BD solo admite tarifa en una cita a domicilio.
              domicilio_tarifa: dom.activo && dom.tarifa > 0 ? dom.tarifa : null,
            }
          : {}),
      };
      const fallos = await guardarCambios({
        citaId: cita.id,
        negocioId: v.negocioId,
        antes: { inicio: cita.inicio, fin: cita.fin, profesional_id: cita.profesional_id },
        cambios,
        forzada: solapa,
        antesDeGuardar: [...(alarga ? anidadas : []), ...(o.mover && empuje ? empuje.updates : [])],
        despuesDeGuardar: alarga ? [] : anidadas,
      });
      v.parchear(cambios);
      const nuevo = { ...borrador, profesionalId: o.profesionalId };
      baseActual.current = nuevo;
      setBorrador(nuevo);
      setBase(nuevo);
      setPagina(null);
      triggerRefresh();
      if (fallos > 0) setError(`La cita se guardó, pero ${fallos} citas que iban detrás no se pudieron mover. Revisa la agenda.`);
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo guardar la cita.'));
    } finally {
      setOcupado(false);
    }
  };

  const guardarBorrador = () => guardar({ inicio: new Date(cita.inicio), profesionalId: borrador.profesionalId });

  const onCobrada = (ids: string[]) => {
    setPagina(null);
    const esta = ids.includes(cita.id);
    if (esta) v.parchear({ cobrada: true });
    ejecutar(async () => {
      await cerrarTrasCobro(ids);
      await v.recargarExtras();
      if (esta) v.parchear({ estado: CITA_STATUS.COMPLETADA });
      const falta = v.citasCobro.length > ids.length;
      window.dispatchEvent(new CustomEvent('mecha-toast', { detail: { text: falta ? 'Cobrado en parte. Lo que falta sigue por cobrar.' : 'Cobro hecho.' } }));
    }, 'El cobro está hecho, pero la cita no se ha podido cerrar.');
  };

  // Volver a reservar: el mejor momento para dar la siguiente cita es mientras paga. Con la cita
  // cobrada (recien cobrada o abierta despues) se mira su ritmo y si ya tiene otra. No bloquea
  // nada y no es una pantalla mas: es una tarjeta en la vista normal, y "Dar la proxima cita"
  // va directa a la fecha de su ritmo. En grupos no, que cada cual tiene el suyo.
  const conProxima = fase === 'cobrada' && !!cita.cliente_id && !cita.grupo_id && !!props.onReservarProxima;
  useEffect(() => {
    if (!conProxima || !v.negocioId) return;
    let vigente = true;
    visitasDeCliente(v.negocioId, cita.cliente_id)
      .then((visitas) => {
        if (vigente) setProxima({ yaTiene: visitas.proxima, propuesta: proponerProxima(visitas.hechas) });
      })
      .catch((e) => reportarError(e, { origen: 'app', tipo: 'operativo' }));
    return () => {
      vigente = false;
    };
  }, [conProxima, v.negocioId, cita.cliente_id]);

  const reservarProxima = (semanas: number) => {
    props.onReservarProxima?.({
      clienteId: cita.cliente_id,
      servicioId: cita.servicio_id ?? null,
      profId: cita.profesional_id ?? null,
      fecha: fechaDentroDe(cita.inicio, semanas),
      hora: hhmm(cita.inicio),
    });
  };

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (menu) setMenu(false);
        else if (pagina) setPagina(null);
        else onClose();
        return;
      }
      if (e.key !== 'Enter' || pagina) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.closest('input, textarea, select, button, a') || t.isContentEditable)) return;
      hacerPrincipal();
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  });

  useEffect(() => {
    const alDemo = (e: Event) => {
      const a = (e as CustomEvent).detail?.action;
      if (typeof a !== 'string' || a.indexOf('detalle-') !== 0) return;
      const zona = a.slice('detalle-'.length);
      if (zona === 'cobrar') setPagina({ tipo: 'cobro' });
      setZonaDemo(zona);
    };
    window.addEventListener('mecha-demo', alDemo);
    return () => window.removeEventListener('mecha-demo', alDemo);
  }, []);

  useEffect(() => {
    if (!zonaDemo) return;
    let intentos = 0;
    let raf = 0;
    const buscar = () => {
      const r = raiz.current;
      const seccion = SECCION_DE_ZONA[zonaDemo];
      const boton = seccion ? r?.querySelector<HTMLButtonElement>(`[data-seccion="${seccion}"] > button[aria-expanded="false"]`) : null;
      boton?.click();
      const el =
        r?.querySelector<HTMLElement>(zonaDemo === 'cobrar' ? '[data-demo="cobro-metodo"]' : `[data-zona="${zonaDemo}"]`) ??
        (seccion ? r?.querySelector<HTMLElement>(`[data-seccion="${seccion}"]`) : null);
      if (el && el.getBoundingClientRect().height > 0) {
        objetivoDemo.current = el;
        traerAlFoco(el);
        return;
      }
      if (intentos++ < 240) raf = requestAnimationFrame(buscar);
    };
    buscar();
    return () => cancelAnimationFrame(raf);
  }, [zonaDemo]);

  const alergia = alergiaQueImporta(cliente?.alergias);
  const inicio = new Date(cita.inicio);
  const fechaLarga = inicio.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'short' });
  const fechaTxt = fechaLarga.charAt(0).toUpperCase() + fechaLarga.slice(1);
  const total = totalMin(tiemposDeCita(cita));
  const precio = resumen && !cita.cobrada ? fmtEuros(resumen.brutoCents) : null;
  const detalles = [
    reconocimiento?.nivel ? `${reconocimiento.nivel.nombre}${reconocimiento.nivel.visitas ? ` · ${reconocimiento.nivel.visitas} visitas` : ''}` : null,
    reconocimiento?.riesgo?.nivel === 'alto' ? 'Riesgo alto de no venir' : reconocimiento?.riesgo?.nivel === 'medio' ? 'Riesgo medio de no venir' : null,
    cita.serie_id ? 'Se repite' : null,
    cita.solape_forzado ? 'Encima de otra a propósito' : null,
  ].filter(Boolean);

  const visibles = gestos.slice(0, 4);
  const enMenu = gestos.slice(4);
  const comun = {
    v,
    props,
    borrador,
    cambiar,
    editable,
    onRefrescar: triggerRefresh,
  };

  const elementoPuerta = puerta && (
    <AvisosAgendaPanel rechazos={puerta.rechazos} avisos={puerta.avisos} etiquetaForzar={puerta.etiqueta} onCancelar={() => setPuerta(null)} onForzar={puerta.seguir} />
  );

  const cerrarPagina = () => {
    setPagina(null);
    setPuerta(null);
    setError('');
    triggerRefresh();
  };

  const titulo = pagina
    ? pagina.tipo === 'cancelar' && pagina.rechazar
      ? 'Rechazar reserva'
      : TITULO_PAGINA[pagina.tipo]
    : null;

  return (
    <PanelLateral etiqueta={`Cita de ${cliente?.nombre ?? voz('sin clienta', 'sin cliente')}`} onCerrar={onClose}>
      <DemoSpotlight targetRef={objetivoDemo} active={!!zonaDemo} padding={10} radius={14} />
      <div ref={raiz} style={{ display: 'contents' }}>
        <div className="ci-barra-sup" style={{ position: 'relative' }}>
          {pagina ? (
            <>
              <button type="button" className="ci-icono" style={{ marginLeft: -12 }} aria-label="Volver" onClick={() => { setPagina(null); setPuerta(null); }}>
                <IconoAtras />
              </button>
              <span className="ci-barra-sup-titulo">{titulo}</span>
            </>
          ) : (
            <>
              <span style={{ flex: 1 }} data-zona="estado"><Forma fase={fase} /></span>
              <button type="button" className="ci-icono" aria-label="Más acciones" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
                <IconoMas />
              </button>
            </>
          )}
          <button type="button" className="ci-icono" aria-label="Cerrar" onClick={onClose}><IconoCerrar /></button>
          {menu && !pagina && (
            <div className="ci-menu" role="menu">
              {enMenu.map((g) => (
                <button key={g} type="button" role="menuitem" onClick={() => hacerGesto(g)}>{ETIQUETA_GESTO[g]}</button>
              ))}
              {editable && !gestos.includes('mover') && (
                <button type="button" role="menuitem" onClick={() => hacerGesto('mover')}>Mover</button>
              )}
              {editable && !gestos.includes('encadenar') && (
                <button type="button" role="menuitem" onClick={() => hacerGesto('encadenar')}>Añadir servicio</button>
              )}
              {!gestos.includes('repetir') && onDuplicate && (
                <button type="button" role="menuitem" onClick={() => hacerGesto('repetir')}>Repetir</button>
              )}
              {fase === 'en_salon' && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    ejecutar(async () => {
                      await deshacerLlegada(cita.id);
                      v.parchear({ cita_fases: (cita.cita_fases ?? []).map((x: any) => ({ ...x, iniciada_at: x.tipo === 'activa' ? null : x.iniciada_at, cerrada_at: x.tipo === 'activa' ? null : x.cerrada_at })) });
                    }, 'No se pudo deshacer la llegada.');
                  }}
                >
                  Deshacer llegada
                </button>
              )}
              {cita.cobrada && (
                <button type="button" role="menuitem" onClick={() => { setMenu(false); setPagina({ tipo: 'anular' }); }}>Anular cobro</button>
              )}
              {editable && (
                <>
                  <hr />
                  <span className="ci-menu-et">Cambiar estado</span>
                  {[
                    [CITA_STATUS.PENDIENTE, 'Sin confirmar'],
                    [CITA_STATUS.CONFIRMADA, 'Confirmada'],
                    [CITA_STATUS.COMPLETADA, 'Terminada'],
                  ].map(([estado, etiqueta]) => (
                    <button
                      key={estado}
                      type="button"
                      role="menuitem"
                      disabled={cita.estado === estado}
                      onClick={() => {
                        setMenu(false);
                        ejecutar(async () => {
                          await aplicarEstado(idsParaEstado(cita, allCitas), estado);
                          v.parchear({ estado });
                        }, 'No se pudo cambiar el estado.');
                      }}
                    >
                      {etiqueta}{cita.estado === estado ? ' ✓' : ''}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>

        <div className="ci-cuerpo">
          {pagina ? (
            <>
              {pagina.tipo === 'mover' && (
                <PaginaMover
                  v={v}
                  props={props}
                  tiempos={borrador.tiempos}
                  profesionalId={borrador.profesionalId}
                  ocupado={ocupado}
                  puerta={elementoPuerta}
                  onMover={(ini, prof) => guardar({ inicio: ini, profesionalId: prof })}
                />
              )}
              {pagina.tipo === 'cancelar' && (
                <PaginaCancelar
                  v={v}
                  props={props}
                  rechazar={pagina.rechazar}
                  onVolver={() => setPagina(null)}
                  onHecho={cerrarPagina}
                  onHueco={(hueco) => {
                    triggerRefresh();
                    setPagina({ tipo: 'hueco', hueco });
                  }}
                />
              )}
              {pagina.tipo === 'hueco' && <PaginaHueco v={v} props={props} hueco={pagina.hueco} onHecho={cerrarPagina} />}
              {pagina.tipo === 'retraso' && <PaginaRetraso v={v} props={props} onHecho={cerrarPagina} />}
              {pagina.tipo === 'encadenar' && <PaginaEncadenar v={v} props={props} onHecho={cerrarPagina} />}
              {pagina.tipo === 'cobro' && <PaginaCobro v={v} onCobrada={onCobrada} onVolver={cerrarPagina} />}
              {pagina.tipo === 'no_vino' && (
                <>
                  <p className="ci-pagina-texto">
                    Queda anotado en su ficha, y cuenta para el riesgo de no venir.
                    {senal.tipo === 'retenida' ? local` Si tu salón captura las fianzas solo, se cobrarán ${fmtEuros(senal.cents)}.` : ''}
                  </p>
                  <div className="ci-puerta-botones">
                    <Boton onClick={() => setPagina(null)} disabled={ocupado}>Volver</Boton>
                    <Boton
                      variante="peligro"
                      cargando={ocupado}
                      onClick={() =>
                        ejecutar(async () => {
                          await marcarNoVino(cita.id, idsParaNoVino(cita, allCitas));
                          v.parchear({ estado: CITA_STATUS.NO_PRESENTADA });
                          await v.recargarExtras();
                          setPagina(null);
                        }, 'No se pudo marcar que no vino.')
                      }
                    >
                      Marcar que no vino
                    </Boton>
                  </div>
                </>
              )}
              {pagina.tipo === 'anular' && (
                <>
                  <p className="ci-pagina-texto">El motivo queda registrado y la cita vuelve a estar sin cobrar.</p>
                  <label>
                    <span className="ci-et">Motivo</span>
                    <textarea className="ci-campo" rows={3} autoFocus value={motivoAnular} onChange={(e) => setMotivoAnular(e.target.value)} />
                  </label>
                  <div className="ci-puerta-botones" style={{ marginTop: 16 }}>
                    <Boton onClick={() => setPagina(null)} disabled={ocupado}>Volver</Boton>
                    <Boton
                      variante="peligro"
                      cargando={ocupado}
                      disabled={motivoAnular.trim().length < 3}
                      onClick={() =>
                        ejecutar(async () => {
                          await anularCobro(cita.id, motivoAnular.trim());
                          v.parchear({ cobrada: false, cobro_id: null });
                          await v.recargarExtras();
                          setPagina(null);
                        }, 'No se pudo anular el cobro.')
                      }
                    >
                      Anular cobro
                    </Boton>
                  </div>
                </>
              )}
              {error && <Aviso tono="error">{error}</Aviso>}
            </>
          ) : (
            <>
              {alergia && (
                <Alergia texto={alergia} />
              )}
              <h2 className="ci-titulo">{cliente?.nombre ?? voz('Sin clienta', 'Sin cliente')}</h2>
              <p className="ci-sub">{servicio?.nombre ?? 'Sin servicio'}</p>
              {/* Lo que mas se hace con una cita delante es hablar con esa persona. */}
              {cliente ? (
                <div className="ci-contacto">
                  {cliente.telefono ? <a href={`tel:${cliente.telefono}`}><Ionicons name="call-outline" size={17} color="currentColor" />Llamar</a> : null}
                  {whatsapp ? <a href={whatsapp} target="_blank" rel="noopener noreferrer"><Ionicons name="logo-whatsapp" size={17} color="currentColor" />WhatsApp</a> : null}
                  <button type="button" onClick={() => router.push(`/(tabs)/clientes?clienteId=${cliente.id}` as never)}><Ionicons name="person-outline" size={17} color="currentColor" />Ver ficha</button>
                </div>
              ) : null}
              <p className="ci-meta" style={{ marginTop: 6 }}>
                {fechaTxt} · {hhmm(cita.inicio)}–{hhmm(cita.fin)} · {textoDuracion(total)}
              </p>
              <p className="ci-meta">{[profesional?.nombre ?? 'Sin asignar', precio].filter(Boolean).join(' · ')}</p>
              {detalles.length > 0 && <p className="ci-nota" style={{ marginTop: 6 }}>{detalles.join(' · ')}</p>}
              {senalPendiente && senal.tipo === 'pendiente' && (
                <Aviso tono="aviso">Esperando la señal de {fmtEuros(senal.cents)}.</Aviso>
              )}

              {proxima && <TarjetaProxima {...proxima} inicio={cita.inicio} onElegir={reservarProxima} />}

              <div className="ci-acciones" style={{ marginTop: 16 }}>
                {accion && (
                  <Boton variante="principal" cargando={ocupado} onClick={hacerPrincipal}>{accion.etiqueta}</Boton>
                )}
                {visibles.length > 0 && (
                  <div className="ci-gestos">
                    {visibles.map((g) => (
                      <button
                        key={g}
                        type="button"
                        className={`ci-gesto${g === 'cancelar' || g === 'rechazar' ? ' ci-gesto--peligro' : ''}`}
                        onClick={() => hacerGesto(g)}
                      >
                        <Ionicons name={ICONO_GESTO[g] as never} size={18} color="currentColor" />
                        {ETIQUETA_GESTO[g]}
                      </button>
                    ))}
                  </div>
                )}
                {elementoPuerta}
                {error && <Aviso tono="error">{error}</Aviso>}
              </div>

              <SeccionServicios {...comun} abierta={fase === 'en_salon'} />
              {/* Sin domicilios en el negocio no se ofrece; una cita que ya lo era si se ve. */}
              {conDomicilio || base.domicilio.activo ? <SeccionDomicilio {...comun} /> : null}
              <SeccionNotas {...comun} />
              <SeccionFicha {...comun} />
              {/* Sin color en el negocio no se ofrece; una formula ya escrita en esta cita si se ve. */}
              {conColor || borrador.formula.producto || borrador.formula.tono ? <SeccionFormula {...comun} /> : null}
              <SeccionProductos {...comun} />
              <SeccionPagos {...comun} onAnular={() => setPagina({ tipo: 'anular' })} />
              <SeccionHistorial {...comun} />
            </>
          )}
        </div>

        {hayCambios && !pagina && (
          <div className="ci-pie">
            {arrastre ? (
              <div>
                <p className="ci-aviso ci-aviso--aviso" style={{ paddingTop: 0 }}>
                  Alargar {arrastre.minutos} min pisa {arrastre.citas === 1 ? 'la cita siguiente' : `las ${arrastre.citas} citas siguientes`}.
                </p>
                <div className="ci-puerta-botones">
                  <Boton onClick={() => setArrastre(null)}>Volver</Boton>
                  {v.modo === 'siempre' && <Boton variante="peligro" onClick={() => arrastre.seguir(false)}>Dejarla encima</Boton>}
                  <Boton variante="principal" cargando={ocupado} onClick={() => arrastre.seguir(true)}>Desplazar y guardar</Boton>
                </div>
              </div>
            ) : (
              <>
                <Boton disabled={ocupado} onClick={() => { setBorrador(base); setError(''); setPuerta(null); }}>Descartar</Boton>
                <Boton variante="principal" cargando={ocupado} onClick={guardarBorrador}>Guardar cambios</Boton>
              </>
            )}
          </div>
        )}
      </div>
    </PanelLateral>
  );
}

const SEMANAS = (n: number) => (n === 1 ? '1 semana' : `${n} semanas`);

function TarjetaProxima({
  yaTiene,
  propuesta,
  inicio,
  onElegir,
}: {
  yaTiene: string | null;
  propuesta: PropuestaProxima;
  inicio: string;
  onElegir: (semanas: number) => void;
}) {
  const dia = (d: Date) => d.toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' });
  if (yaTiene) {
    return (
      <p className="ci-nota ci-proxima" style={{ marginTop: 12 }}>
        Ya tiene la próxima: {dia(new Date(yaTiene))} a las {hhmm(yaTiene)}.
      </p>
    );
  }
  const { ritmo, opciones } = propuesta;
  return (
    <div className="ci-proxima" data-zona="proxima" style={{ marginTop: 12 }}>
      <p className="ci-et">Próxima cita</p>
      <p className="ci-nota" style={{ marginBottom: 8 }}>
        {ritmo ? `Suele venir cada ${ritmo === 1 ? 'semana' : SEMANAS(ritmo)}.` : '¿Le das ya la siguiente?'}
      </p>
      <div className="ci-chips">
        {opciones.map((n) => (
          <button
            key={n}
            type="button"
            className={`ci-chip${n === ritmo ? ' ci-chip--activo' : ''}`}
            title={n === ritmo ? 'Su ritmo de visitas' : undefined}
            onClick={() => onElegir(n)}
          >
            En {SEMANAS(n)} · {dia(fechaDentroDe(inicio, n))}
          </button>
        ))}
      </div>
    </div>
  );
}
