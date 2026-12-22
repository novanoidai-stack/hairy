// Crear: se pulsa un hueco y se escribe. Tres gestos para una cita normal: quien,
// que e Intro. Cuando y con quien ya vienen del hueco. Lo raro, plegado.
//
// Sustituye al modal de 4.819 lineas, que pasaba por un paso previo («¿qué pones
// aquí?») y enseñaba de golpe clienta, catalogo entero, rejilla de horas y extras.
// Las reglas viven en lib/agenda; aqui solo se compone.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { getUserProfile } from '@/lib/auth';
import { useCalendarRefresh } from '@/lib/calendarContext';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { cacheado } from '@/lib/datos/cacheado';
import { FRESCURA } from '@/lib/datos/queryClient';
import { cargarAddonsAplicables } from '@/lib/datos/addons';
import {
  clavesConfig,
  leerNegocioConfig,
  listarDuracionesProfesional,
  listarOverridesServicio,
  listarRecursos,
} from '@/lib/datos/configuracionSalon';
import { avisoDeRecurso, type Recurso } from '@/lib/recursos';
import { senalStaffCents } from '@/lib/senalStaff';
import { HORARIO_APERTURA, HORARIO_CIERRE, INTERVALO_MINUTOS, LOCALE } from '@/lib/constants';
import type { DuracionAprendida } from '@/lib/retrasos';
import { fmtEuros } from '@/lib/agenda/estadoCita';
import { encajeEnReposo, horaLibreMasCercana, horasDisponibles, horasSugeridas } from '@/lib/agenda/disponibilidad';
import {
  avisoDeCierre,
  chequearCandidata,
  claveDia,
  esServicioQuimico,
  fechaConHora,
  hhmm,
  marcasDesde,
  precioEfectivo,
  textoDuracion,
  tiemposEfectivos,
  totalMin,
  type Tiempos,
} from '@/lib/agenda/reglasCita';
import { modoSolapamiento } from '@/lib/agenda/solapamiento';
import { colocarJuntoAlHueco, type Punto } from '@/lib/agenda/presentacionCita';
import { punteroReciente } from '@/lib/agenda/ultimoPuntero';
import { cargarDia, TRASLADO_MAX_MIN, ultimoDomicilio, type DiaProfesional } from '@/lib/agenda/operacionesCita';
import { codigoPostalDe, defectosDomicilio, leerZonas, noVanADomicilio, reglasEquipo } from '@/lib/portal/domicilio';
import { useModulo } from '@/lib/negocio/usePerfil';
import {
  cargarDetalleClienta,
  cargarDuracionAprendida,
  cargarRecientes,
  crearCitas,
  crearClienta,
  crearServicioPuntual,
  sugerirPorFoto,
  tienePruebaNegativa,
  type DetalleClienta,
  type DomicilioNuevo,
} from '@/lib/agenda/operacionesCompositor';
import { AvisosAgendaPanel } from '../../AvisosAgendaPanel.web';
import { ReservaGrupoModal } from '../../modals/ReservaGrupoModal.web';
import { altoBarra, ANCHO_INSPECTOR, Aviso, Boton, CampoEuros, IconoCerrar, Interruptor, PanelLateral, Pasos } from '../controles.web';
import { CampoClienta, CampoServicio, type ServicioOfrecido } from './campos.web';
import { FormBloqueo } from './FormBloqueo.web';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

interface Linea {
  clave: number;
  servicioId: string;
  profesionalId: string;
  addons: string[];
  /** Minutos fijados a mano. Sin esto valen los del profesional. */
  tiempos?: Tiempos | null;
}

const dosCifras = (n: number) => String(n).padStart(2, '0');
const VENTANA_SALON = {
  hora_inicio: `${dosCifras(HORARIO_APERTURA.horas)}:${dosCifras(HORARIO_APERTURA.minutos)}`,
  hora_fin: `${dosCifras(HORARIO_CIERRE.horas)}:${dosCifras(HORARIO_CIERRE.minutos)}`,
};
const ANCHO = 400;

let siguienteClave = 1;

export function Compositor(p: any) {
  const {
    onClose,
    onSaved,
    selectedDate,
    prefillHora,
    prefillProf,
    prefillClienteId,
    prefillServicioId,
    prefillNotas,
    prefillWaitlistId,
    prefillReposoContext,
    prefillDomicilio,
    negocioIdIni,
    userIdIni,
    clientesIni,
    serviciosIni,
    profesionalesIni,
    categoriasIni,
    horariosProfIni,
    cierresIni,
  } = p;
  const { triggerRefresh } = useCalendarRefresh();
  const { isMobile } = useResponsive();
  const qc = useQueryClient();

  const [negocioId, setNegocioId] = useState<string>(negocioIdIni || '');
  const [userId, setUserId] = useState<string | null>(userIdIni ?? null);
  const [clientes, setClientes] = useState<any[]>(() => clientesIni ?? []);
  const [servicios, setServicios] = useState<any[]>(() => (serviciosIni ?? []).filter((s: any) => s.activo !== false));
  const profesionales = useMemo(() => (profesionalesIni ?? []).filter((x: any) => x?.activo !== false), [profesionalesIni]);
  const categorias = categoriasIni ?? [];

  const [pestana, setPestana] = useState<'cita' | 'bloqueo'>('cita');
  const [fecha, setFecha] = useState<Date>(() => selectedDate ?? new Date());
  const [hora, setHora] = useState<string>(prefillHora ?? '');
  const [profesionalId, setProfesionalId] = useState<string>(prefillProf ?? '');
  const [clienteId, setClienteId] = useState<string>(prefillClienteId ?? '');
  const [sinClienta, setSinClienta] = useState(false);
  const [lineas, setLineas] = useState<Linea[]>(() =>
    prefillServicioId
      ? [{ clave: siguienteClave++, servicioId: prefillServicioId, profesionalId: prefillProf ?? '', addons: [] }]
      : [],
  );
  const [anadiendo, setAnadiendo] = useState(false);
  // Por telefono muchas veces se dice antes el que que el quien: el servicio se puede abrir primero.
  const [servicioAntes, setServicioAntes] = useState(false);
  const [verCuando, setVerCuando] = useState(!prefillHora || !prefillProf);
  const [mas, setMas] = useState(false);
  const [nota, setNota] = useState<string>(prefillNotas ?? '');
  const [repetir, setRepetir] = useState(false);
  const [cadaSemanas, setCadaSemanas] = useState(4);
  const [veces, setVeces] = useState(4);
  const [senalCents, setSenalCents] = useState(0);
  const [pedirSenal, setPedirSenal] = useState(true);
  const [pedirAlergia, setPedirAlergia] = useState(true);
  const [sinPrueba, setSinPrueba] = useState(false);
  const [detalle, setDetalle] = useState<DetalleClienta | null>(null);
  const [recientes, setRecientes] = useState<string[]>([]);
  const [aprendida, setAprendida] = useState<DuracionAprendida | null>(null);
  const [extrasPorServicio, setExtrasPorServicio] = useState<Record<string, any[]>>({});
  const [dia, setDia] = useState<DiaProfesional | null>(null);
  const [overrides, setOverrides] = useState<any[]>([]);
  const [ajustes, setAjustes] = useState<any[]>([]);
  const [recursos, setRecursos] = useState<Recurso[]>([]);
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  // A domicilio. «Repetir» trae el de la cita de origen: es casi siempre la misma casa.
  const [dom, setDom] = useState<DomicilioNuevo & { activo: boolean }>(() =>
    prefillDomicilio
      ? { activo: true, direccion: prefillDomicilio.direccion ?? '', antesMin: prefillDomicilio.antesMin ?? 0, despuesMin: prefillDomicilio.despuesMin ?? 0, tarifa: prefillDomicilio.tarifa ?? 0 }
      : { activo: false, direccion: '', antesMin: 0, despuesMin: 0, tarifa: 0 },
  );
  const [buscandoDom, setBuscandoDom] = useState(false);
  const conDomicilio = useModulo('domicilio');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [puerta, setPuerta] = useState<{ rechazos: string[]; avisos: string[] } | null>(null);
  const [grupo, setGrupo] = useState(false);
  const [foto, setFoto] = useState<'' | 'analizando'>('');
  const [mensajeFoto, setMensajeFoto] = useState('');
  const [punto, setPunto] = useState<Punto | null>(() => punteroReciente());
  const [alto, setAlto] = useState(420);
  const [zonaDemo, setZonaDemo] = useState<string | null>(null);
  const caja = useRef<HTMLDivElement | null>(null);
  const botonCrear = useRef<HTMLButtonElement | null>(null);
  const ficheroFoto = useRef<HTMLInputElement | null>(null);

  const clienta = clientes.find((c) => c.id === clienteId) ?? null;
  const modo = modoSolapamiento(config);
  const ponerDom = (cambio: Partial<DomicilioNuevo>) => setDom((d) => ({ ...d, ...cambio }));
  // Al marcarla se propone lo del salon (Ajustes) y, si esa persona ya tuvo una cita a domicilio,
  // su direccion y su trayecto.
  const marcarDomicilio = async (activo: boolean) => {
    if (!activo) {
      setDom((d) => ({ ...d, activo: false }));
      return;
    }
    const def = defectosDomicilio(config);
    setDom((d) => ({ ...d, activo: true, antesMin: d.antesMin || def.ida, despuesMin: d.despuesMin || def.vuelta, tarifa: d.tarifa || def.tarifa }));
    if (dom.direccion.trim() || !clienteId) return;
    setBuscandoDom(true);
    try {
      const previo = await ultimoDomicilio(clienteId);
      if (previo) setDom((d) => ({ ...d, direccion: d.direccion || previo.direccion, antesMin: previo.antesMin || d.antesMin, despuesMin: previo.despuesMin || d.despuesMin }));
    } catch (e) {
      reportarError(e, { origen: 'app', tipo: 'operativo' });
    } finally {
      setBuscandoDom(false);
    }
  };
  // Zonas con otro precio (Ajustes > A domicilio): si la direccion lleva un codigo postal de una zona,
  // se proponen su precio y su trayecto. Lo que se toque a mano ya no se pisa; «Repetir» trae lo de la
  // cita de origen y tampoco se pisa.
  const zonasDom = useMemo(() => leerZonas(config?.domicilioZonas, defectosDomicilio(config)), [config]);
  const cpDom = dom.activo ? codigoPostalDe(dom.direccion) : null;
  const zonaDom = cpDom ? zonasDom.find((z) => z.codigos.includes(cpDom)) ?? null : null;
  const viajeAMano = useRef(Boolean(prefillDomicilio));
  const zonaAplicada = useRef(false);
  const claveZona = zonaDom ? `${zonaDom.ida}|${zonaDom.vuelta}|${zonaDom.tarifa}` : '';
  useEffect(() => {
    if (viajeAMano.current) return;
    if (zonaDom) {
      zonaAplicada.current = true;
      setDom((d) => ({ ...d, antesMin: zonaDom.ida, despuesMin: zonaDom.vuelta, tarifa: zonaDom.tarifa }));
    } else if (zonaAplicada.current) {
      // Se ha cambiado a un codigo postal sin zona: vuelve lo general.
      zonaAplicada.current = false;
      const def = defectosDomicilio(config);
      setDom((d) => ({ ...d, antesMin: def.ida, despuesMin: def.vuelta, tarifa: def.tarifa }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveZona]);
  const claveFecha = claveDia(fecha);
  const servicioDe = useCallback((id: string) => servicios.find((s) => s.id === id), [servicios]);

  // Pulsar otro hueco con el compositor abierto no empieza de cero: lo ya escrito
  // se queda y solo cambia cuando y con quien, porque la agenda sigue viva detras.
  useEffect(() => {
    if (prefillHora) setHora(prefillHora);
    if (prefillProf) setProfesionalId(prefillProf);
    const ahora = punteroReciente();
    if (ahora) setPunto(ahora);
  }, [prefillHora, prefillProf]);

  useEffect(() => {
    if (selectedDate) setFecha(selectedDate);
  }, [selectedDate]);

  // Lo que no llega por props, solo si alguien monta esto sin la agenda.
  useEffect(() => {
    if (negocioId) return;
    getUserProfile()
      .then((perfil) => {
        setNegocioId(perfil?.negocio_id ?? '');
        if (perfil?.id) setUserId(perfil.id);
      })
      .catch((e) => reportarError(e, { origen: 'app', tipo: 'operativo' }));
  }, [negocioId]);

  useEffect(() => {
    if (!negocioId) return;
    let vivo = true;
    const ref = <T,>(clave: readonly unknown[], fn: () => Promise<T>) => cacheado(qc, clave, fn, FRESCURA.referencia);
    Promise.all([
      ref(clavesConfig.negocioConfig(negocioId), () => leerNegocioConfig(negocioId)),
      ref(clavesConfig.overridesServicio(negocioId), () => listarOverridesServicio(negocioId)),
      ref(clavesConfig.duraciones(negocioId), () => listarDuracionesProfesional(negocioId)),
      ref(clavesConfig.recursos(negocioId), () => listarRecursos(negocioId)),
      cargarRecientes(negocioId),
    ]).then(([cfg, ov, du, re, reci]) => {
      if (!vivo) return;
      setConfig(cfg.data as Record<string, unknown>);
      setOverrides((ov.data ?? []) as any[]);
      setAjustes((du.data ?? []) as any[]);
      setRecursos((re.data ?? []) as Recurso[]);
      setRecientes(reci);
    });
    return () => {
      vivo = false;
    };
  }, [negocioId, qc]);

  useEffect(() => {
    if (!negocioId) return;
    let vivo = true;
    setDia(null);
    cargarDia(negocioId, new Date(`${claveFecha}T12:00:00`))
      .then((d) => vivo && setDia(d))
      .catch((e) => {
        reportarError(e, { origen: 'app', tipo: 'operativo' });
        if (vivo) setDia({ citas: [], bloqueos: [] });
      });
    return () => {
      vivo = false;
    };
  }, [negocioId, claveFecha]);

  useEffect(() => {
    setDetalle(null);
    if (!negocioId || !clienteId) return;
    let vivo = true;
    cargarDetalleClienta(negocioId, clienteId)
      .then((d) => {
        if (!vivo) return;
        setDetalle(d);
        // Sin hueco elegido, lo natural es su profesional de siempre.
        if (d.profesional_habitual_id) setProfesionalId((x) => x || (d.profesional_habitual_id as string));
      })
      .catch((e) => reportarError(e, { origen: 'app', tipo: 'operativo' }));
    return () => {
      vivo = false;
    };
  }, [negocioId, clienteId]);

  const primera = lineas[0] ?? null;
  const profPrimera = primera?.profesionalId || profesionalId;

  const tiemposDe = useCallback(
    (l: Pick<Linea, 'servicioId' | 'profesionalId' | 'tiempos'>): Tiempos => {
      if (l.tiempos) return l.tiempos;
      const prof = l.profesionalId || profesionalId;
      return tiemposEfectivos(
        servicioDe(l.servicioId),
        overrides.find((o) => o.professional_id === prof && o.service_id === l.servicioId),
        ajustes.find((a) => a.profesional_id === prof && a.servicio_id === l.servicioId),
      );
    },
    [servicioDe, overrides, ajustes, profesionalId],
  );

  // Cada servicio empieza cuando acaba el anterior: una cadena es una sola visita.
  const planLineas = useMemo(() => {
    if (!hora) return [];
    let cursor = fechaConHora(new Date(`${claveFecha}T12:00:00`), hora);
    return lineas.map((l) => {
      const marcas = marcasDesde(cursor, tiemposDe(l));
      cursor = marcas.fin;
      return { linea: l, marcas };
    });
  }, [lineas, hora, claveFecha, tiemposDe]);

  const tiemposPrimera = primera ? tiemposDe(primera) : { activo: 30, espera: 0, activo2: 0 };
  const marcasPrimera = planLineas[0]?.marcas ?? null;

  const claveServicios = lineas.map((l) => l.servicioId).join(',');
  useEffect(() => {
    if (!negocioId) return;
    for (const id of claveServicios.split(',').filter(Boolean)) {
      if (extrasPorServicio[id]) continue;
      cargarAddonsAplicables(negocioId, id)
        .then((filas) => setExtrasPorServicio((m) => ({ ...m, [id]: filas })))
        .catch((e) => reportarError(e, { origen: 'app', tipo: 'operativo' }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [negocioId, claveServicios]);

  useEffect(() => {
    setAprendida(null);
    setSenalCents(0);
    setSinPrueba(false);
    if (!negocioId || !clienteId || !primera?.servicioId) return;
    let vivo = true;
    const srv = servicioDe(primera.servicioId);
    const catalogo = (srv?.duracion_activa_min || 0) + (srv?.duracion_espera_min || 0) + (srv?.duracion_activa_extra_min || 0);
    const categoria = categorias.find((c: any) => c.id === srv?.categoria_id)?.nombre ?? srv?.categoria;
    (async () => {
      const [a, s, prueba] = await Promise.all([
        cargarDuracionAprendida(negocioId, clienteId, primera.servicioId, catalogo),
        senalStaffCents(negocioId, clienteId, primera.servicioId),
        esServicioQuimico(srv?.nombre, categoria) ? tienePruebaNegativa(negocioId, clienteId) : Promise.resolve(true),
      ]);
      if (!vivo) return;
      setAprendida(a);
      setSenalCents(s);
      setSinPrueba(!prueba);
    })().catch((e) => reportarError(e, { origen: 'app', tipo: 'operativo' }));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [negocioId, clienteId, primera?.servicioId]);

  const franjas = useMemo(
    () =>
      ((horariosProfIni ?? []) as any[])
        .filter((h) => h.profesional_id === profPrimera && h.dia_semana === fecha.getDay())
        .map((h) => ({ hora_inicio: h.hora_inicio, hora_fin: h.hora_fin, turno: h.turno })),
    [horariosProfIni, profPrimera, fecha],
  );

  const disponibles = useMemo(() => {
    if (!dia || !profPrimera) return null;
    const r = horasDisponibles({
      dia: new Date(`${claveFecha}T12:00:00`),
      profesionalId: profPrimera,
      franjas,
      ventanaSalon: VENTANA_SALON,
      tiempos: tiemposPrimera,
      citas: dia.citas,
      bloqueos: dia.bloqueos,
      intervaloMin: INTERVALO_MINUTOS,
      modo,
    });
    // Los trayectos no los ve horasDisponibles: ni el de esta cita si va a domicilio ni el de otra
    // que ya vaya. Se pasa cada hora por la misma regla que avisa al elegirla, para no ofrecer
    // una hora que luego diga que no. A domicilio tampoco vale el reposo de otra cita: el
    // profesional no esta en el salon.
    const conTrayecto = dom.activo || dia.citas.some((c) => Number(c.traslado_antes_min) > 0 || Number(c.traslado_despues_min) > 0);
    if (!conTrayecto) return r;
    const traslado = dom.activo ? { antesMin: dom.antesMin, despuesMin: lineas.length <= 1 ? dom.despuesMin : 0 } : null;
    const base = new Date(`${claveFecha}T12:00:00`);
    const horas = r.horas.filter((h) => {
      const o = chequearCandidata(marcasDesde(fechaConHora(base, h.hora), tiemposPrimera), {
        nombreProf: '',
        modo,
        profesionalId: profPrimera,
        bloqueos: dia.bloqueos,
        citas: dia.citas,
        traslado,
      });
      return o.ocupacion === 'libre' || (o.ocupacion === 'reposo' && !dom.activo);
    });
    return { ...r, horas };
  }, [dia, profPrimera, franjas, tiemposPrimera, claveFecha, modo, dom.activo, dom.antesMin, dom.despuesMin, lineas.length]);

  // Para hoy no se sugiere lo que ya paso. A mano sigue pudiendo escribirse: a veces se
  // apunta despues una cita que ya se hizo.
  const desdeHora = claveFecha === claveDia(new Date()) ? hhmm(new Date()) : null;

  const elegirHora = (h: string) => {
    setHora(h);
    if (profesionalId) setVerCuando(false);
    requestAnimationFrame(() => botonCrear.current?.focus());
  };

  const nombreProf = (id: string) => profesionales.find((x: any) => x.id === id)?.nombre ?? 'El profesional';

  // Donde trabaja cada uno y que no se hace en casa (Ajustes > A domicilio). En la agenda manda el
  // salon: se avisa, no se prohibe.
  const reglas = useMemo(() => reglasEquipo(config, conDomicilio), [config, conDomicilio]);
  const avisoDomicilio = useMemo(() => {
    if (!profPrimera) return null;
    const primero = nombreProf(profPrimera).split(' ')[0];
    const donde = reglas.donde(profPrimera);
    if (dom.activo && donde === 'salon') return `${primero} no va a domicilio.`;
    if (!dom.activo && donde === 'domicilio') return `${primero} solo va a domicilio.`;
    if (!dom.activo) return null;
    const fuera = noVanADomicilio(lineas.map((l) => l.servicioId), reglas.sinDomicilio);
    if (fuera.length === 0) return null;
    const nombres = fuera.map((id) => servicioDe(id)?.nombre ?? 'Ese servicio');
    return nombres.length === 1 ? `${nombres[0]} no se hace a domicilio.` : `${nombres.join(', ')} no se hacen a domicilio.`;
    // nombreProf y servicioDe leen de profesionales y servicios, que ya van en las dependencias.
  }, [profPrimera, reglas, dom.activo, lineas, profesionales, servicioDe]);

  // Quien solo va a domicilio: la cita nace a domicilio. Una vez por persona elegida, para que se
  // pueda quitar (y entonces sale el aviso).
  const domPorQuien = useRef<string | null>(null);
  useEffect(() => {
    if (!profPrimera || domPorQuien.current === profPrimera || !config) return;
    domPorQuien.current = profPrimera;
    if (reglas.donde(profPrimera) === 'domicilio' && !dom.activo) void marcarDomicilio(true);
    // Solo al cambiar de persona: marcarDomicilio y dom.activo no deben volver a dispararlo.
  }, [profPrimera, reglas, config]);
  const cierre = useMemo(
    () => ((cierresIni ?? []) as any[]).find((c) => c.fecha === claveFecha) ?? null,
    [cierresIni, claveFecha],
  );

  // Antes de pulsar nada: si esa hora no se puede, se dice ya y se ofrece la mas cercana.
  const chequeo = useMemo(() => {
    if (!marcasPrimera || !dia || !profPrimera) return null;
    return chequearCandidata(marcasPrimera, {
      nombreProf: nombreProf(profPrimera),
      modo,
      profesionalId: profPrimera,
      bloqueos: dia.bloqueos,
      citas: dia.citas,
      // La vuelta solo cuenta aqui si no hay mas servicios detras.
      traslado: dom.activo ? { antesMin: dom.antesMin, despuesMin: lineas.length <= 1 ? dom.despuesMin : 0 } : null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marcasPrimera?.inicio.getTime(), marcasPrimera?.fin.getTime(), dia, profPrimera, modo, dom.activo, dom.antesMin, dom.despuesMin, lineas.length]);
  const alternativa = chequeo && chequeo.ocupacion === 'encima' && disponibles ? horaLibreMasCercana(disponibles.horas, hora) : null;

  const avisoRecurso = useMemo(() => {
    if (!marcasPrimera || !primera || !dia) return null;
    const srv = servicioDe(primera.servicioId);
    if (!srv?.recurso_tipo) return null;
    return avisoDeRecurso(
      {
        id: 'candidata',
        inicio: marcasPrimera.inicio.toISOString(),
        fin: marcasPrimera.fin.toISOString(),
        fin_activa: marcasPrimera.finActiva.toISOString(),
        fin_espera: marcasPrimera.finEspera.toISOString(),
        estado: 'pendiente',
        recurso_tipo: srv.recurso_tipo,
        recurso_fase: srv.recurso_fase ?? 'final',
      },
      dia.citas.map((c) => {
        const s = servicioDe(c.servicio_id ?? '');
        return { ...c, recurso_tipo: s?.recurso_tipo ?? null, recurso_fase: s?.recurso_fase ?? 'final' } as any;
      }),
      recursos,
    );
  }, [marcasPrimera, primera, dia, servicioDe, recursos]);

  const reposo = prefillReposoContext ?? null;
  const encaje = reposo ? encajeEnReposo(reposo, marcasPrimera?.inicio ?? null, totalMin(tiemposPrimera)) : null;

  const ofrecidos = useMemo<ServicioOfrecido[]>(() => {
    const prof = anadiendo ? lineas[lineas.length - 1]?.profesionalId || profesionalId : profesionalId;
    return [...servicios]
      .filter((s) => overrides.find((o) => o.professional_id === prof && o.service_id === s.id)?.activo !== false)
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), LOCALE))
      .map((s) => {
        const ov = overrides.find((o) => o.professional_id === prof && o.service_id === s.id);
        const minutos = totalMin(tiemposEfectivos(s, ov, ajustes.find((a) => a.profesional_id === prof && a.servicio_id === s.id)));
        return {
          id: s.id,
          nombre: s.nombre,
          categoria_id: s.categoria_id,
          minutos,
          precioCents: Math.round(precioEfectivo(s, ov) * 100),
          cabeEnReposo: reposo ? minutos <= reposo.duracionReposoMin : false,
        };
      });
  }, [servicios, overrides, ajustes, profesionalId, reposo, anadiendo, lineas]);

  const cambiarLinea = (clave: number, cambio: Partial<Linea>) =>
    setLineas((ls) => ls.map((l) => (l.clave === clave ? { ...l, ...cambio } : l)));

  const elegirServicio = (id: string) => {
    setLineas((ls) => [
      ...ls,
      { clave: siguienteClave++, servicioId: id, profesionalId: ls[ls.length - 1]?.profesionalId || profesionalId, addons: [] },
    ]);
    setAnadiendo(false);
    if (!hora) setVerCuando(true);
    const faltaQuien = !clienteId && !sinClienta;
    requestAnimationFrame(() => {
      if (faltaQuien) caja.current?.querySelector<HTMLInputElement>('[data-zona="cliente"] input')?.focus();
      else botonCrear.current?.focus();
    });
  };

  const crearPuntual = async (nombre: string, precio: number, minutos: number) => {
    const s = await crearServicioPuntual(negocioId, nombre, precio, minutos);
    setServicios((l) => [...l, s]);
    elegirServicio(s.id);
  };

  const crearLaClienta = async (nombre: string, telefono: string) => {
    const c = await crearClienta(negocioId, nombre, telefono);
    setClientes((l) => [...l, c]);
    setClienteId(c.id);
  };

  const faltante = !clienteId && !sinClienta
    ? voz('Elige clienta', 'Elige cliente')
    : lineas.length === 0
      ? 'Elige servicio'
      : !profesionalId
        ? 'Elige profesional'
        : !hora
          ? 'Elige hora'
          : null;
  const totalCitas = repetir && lineas.length === 1 ? veces : lineas.length;
  const tarifaCents = dom.activo ? Math.round(dom.tarifa * 100) : 0;
  const totalPrecio = tarifaCents + lineas.reduce((s, l) => {
    const ov = overrides.find((o) => o.professional_id === (l.profesionalId || profesionalId) && o.service_id === l.servicioId);
    return s + Math.round(precioEfectivo(servicioDe(l.servicioId), ov) * 100);
  }, 0) + lineas.reduce(
    (s, l) => s + l.addons.reduce((t, a) => t + Math.round(Number(extrasPorServicio[l.servicioId]?.find((x) => x.id === a)?.precio ?? 0) * 100), 0),
    0,
  );
  const totalMinutos = lineas.reduce((s, l) => s + totalMin(tiemposDe(l)), 0);
  const finTotal = planLineas[planLineas.length - 1]?.marcas.fin ?? null;
  const etiquetaCrear = totalCitas > 1 ? `Crear ${totalCitas} citas` : 'Crear cita';

  const guardar = async (forzar = false) => {
    if (faltante || guardando) return;
    setGuardando(true);
    setError('');
    setPuerta(null);
    try {
      const r = await crearCitas({
        negocioId,
        userId,
        clienteId: clienteId || null,
        nota,
        modo,
        lineas: planLineas.map(({ linea, marcas }) => ({
          profesionalId: linea.profesionalId || profesionalId,
          servicioId: linea.servicioId,
          marcas,
          addons: linea.addons,
          nombreProf: nombreProf(linea.profesionalId || profesionalId),
        })),
        senalEuros: senalCents > 0 && pedirSenal ? senalCents / 100 : null,
        repetir: repetir ? { cadaSemanas, veces } : null,
        alergia48h: sinPrueba && pedirAlergia,
        listaEsperaId: prefillWaitlistId ?? null,
        forzar,
        domicilio: dom.activo
          ? { direccion: dom.direccion, antesMin: dom.antesMin, despuesMin: dom.despuesMin, tarifa: dom.tarifa }
          : null,
      });
      if (!r.creadas) {
        setPuerta({ rechazos: r.rechazos, avisos: r.avisos });
        return;
      }
      if (r.advertencia) {
        window.dispatchEvent(new CustomEvent('mecha-toast', { detail: { text: r.advertencia } }));
      }
      triggerRefresh();
      onSaved?.(r.creadas[0] ?? null);
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo crear la cita.'));
    } finally {
      setGuardando(false);
    }
  };

  const alFoto = async (ficheros: FileList | null) => {
    const f = ficheros?.[0];
    if (!f || !clienteId) return;
    setFoto('analizando');
    setMensajeFoto('');
    try {
      const r = await sugerirPorFoto(negocioId, clienteId, f, servicios);
      if (r.servicioId && servicioDe(r.servicioId)) {
        elegirServicio(r.servicioId);
        setMensajeFoto(r.razon);
      } else setMensajeFoto('No se ha encontrado un servicio para esa foto.');
    } catch (e) {
      setMensajeFoto(mensajeDeError(e, 'No se pudo analizar la foto.'));
    } finally {
      setFoto('');
      if (ficheroFoto.current) ficheroFoto.current.value = '';
    }
  };

  const bloqueoCreado = () => {
    qc.invalidateQueries({ queryKey: clavesConfig.bloqueos(negocioId) });
    triggerRefresh();
    onClose?.();
  };

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !grupo) onClose?.();
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [onClose, grupo]);

  // Pulsar fuera cierra si no hay nada escrito. Con algo a medias se queda: la agenda
  // sigue viva detras para mirar huecos, y pulsar otro hueco mueve la cita.
  const vacio = pestana === 'cita' && !clienteId && !sinClienta && lineas.length === 0 && !nota.trim();
  useEffect(() => {
    if (!vacio || isMobile) return;
    const alPulsar = (e: PointerEvent) => {
      if (caja.current?.contains(e.target as Node)) return;
      onClose?.();
    };
    window.addEventListener('pointerdown', alPulsar, true);
    return () => window.removeEventListener('pointerdown', alPulsar, true);
  }, [vacio, isMobile, onClose]);

  // Viniendo de «Repetir» ya esta todo menos cuando: el foco va a la hora.
  useEffect(() => {
    if (clienteId && lineas.length > 0 && !hora) {
      caja.current?.querySelector<HTMLInputElement>('input[aria-label="Hora"]')?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recorrido guiado de la demo: rellena con ejemplos y enfoca la zona que explica.
  useEffect(() => {
    const alDemo = (e: Event) => {
      const a = (e as CustomEvent).detail?.action;
      if (typeof a !== 'string' || a.indexOf('cita-') !== 0 || a === 'cita-detalle') return;
      const c = clientes.find((x) => x.alergias || x.notas) ?? clientes[0];
      const s = servicios.reduce((m, x) => (!m || Number(x.precio ?? 0) > Number(m.precio ?? 0) ? x : m), null as any);
      if (c) setClienteId((x) => x || c.id);
      if (s) setLineas((l) => (l.length ? l : [{ clave: siguienteClave++, servicioId: s.id, profesionalId: profesionales[0]?.id ?? '', addons: [] }]));
      if (profesionales[0]) setProfesionalId((x) => x || profesionales[0].id);
      if (a === 'cita-hora' || a === 'cita-reposo') setVerCuando(true);
      if (a === 'cita-addons' || a === 'cita-encadenar') setMas(true);
      setZonaDemo(a.slice('cita-'.length));
    };
    window.addEventListener('mecha-demo', alDemo);
    return () => window.removeEventListener('mecha-demo', alDemo);
  }, [clientes, servicios, profesionales]);

  useEffect(() => {
    if (!zonaDemo) return;
    caja.current?.querySelector(`[data-zona="${zonaDemo}"]`)?.scrollIntoView({ block: 'center' });
  }, [zonaDemo, mas, verCuando]);

  // El alto cambia al elegir: se reubica para que el panel entero siga a la vista.
  useLayoutEffect(() => {
    if (isMobile || !caja.current) return;
    const el = caja.current;
    const medir = () => setAlto(el.getBoundingClientRect().height);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isMobile, pestana]);

  const lienzo = {
    ancho: typeof window !== 'undefined' ? window.innerWidth : 1280,
    alto: typeof window !== 'undefined' ? window.innerHeight : 800,
    arriba: altoBarra(),
    derecha: typeof document !== 'undefined' && document.documentElement.style.getPropertyValue('--m-inspector-ancho') ? ANCHO_INSPECTOR : 0,
  };
  const sitio = colocarJuntoAlHueco(punto, { ancho: ANCHO, alto }, lienzo);
  const diaTxt = fecha.toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' });
  const diaCap = diaTxt.charAt(0).toUpperCase() + diaTxt.slice(1);

  const cuerpoCita = (
    <>
      {reposo && (
        <div style={{ padding: '4px 0 10px' }}>
          <p className="ci-nota">
            En el reposo de {reposo.hostClienteNombre}: {hhmm(reposo.reposoInicio)}–{hhmm(reposo.reposoFin)}, {textoDuracion(reposo.duracionReposoMin)} libres.
          </p>
          {modo === 'nunca' && <Aviso tono="error">{local('Tu salón no permite citas dentro de un reposo.')}</Aviso>}
          <div className="ci-chips" style={{ marginTop: 6 }}>
            <button type="button" className={`ci-chip${hora === hhmm(reposo.reposoInicio) ? ' ci-chip--activo' : ''}`} onClick={() => setHora(hhmm(reposo.reposoInicio))}>
              Al principio
            </button>
            <button
              type="button"
              className="ci-chip"
              onClick={() => setHora(hhmm(new Date(new Date(reposo.reposoInicio).getTime() + (reposo.duracionReposoMin / 2) * 60000)))}
            >
              En el medio
            </button>
          </div>
          {primera && encaje && (
            <>
              <div className={`ci-medidor${encaje.sobraMin > 0 ? ' ci-medidor--pasa' : ''}`}><span style={{ width: `${encaje.porcentaje}%` }} /></div>
              <p className="ci-nota" style={{ marginTop: 4 }}>
                {encaje.sobraMin > 0
                  ? `Se pasa ${textoDuracion(encaje.sobraMin)} del reposo.`
                  : `Cabe. Quedan ${textoDuracion(encaje.libreMin)} libres.`}
              </p>
            </>
          )}
        </div>
      )}

      <button type="button" className="ci-contexto" aria-expanded={verCuando} data-zona="hora" onClick={() => setVerCuando((x) => !x)}>
        <span className="ci-contexto-valor">{diaCap}{hora ? ` · ${hora}` : ''}{profesionalId ? ` · ${nombreProf(profesionalId).split(' ')[0]}` : ''}</span>
        <span className="ci-enlace">{verCuando ? 'Listo' : !profesionalId ? 'Elegir con quién' : hora ? 'Cambiar' : 'Elegir hora'}</span>
      </button>
      {verCuando && (
        <div style={{ paddingBottom: 8 }}>
          <div className="ci-rejilla-2">
            <input className="ci-campo" type="date" aria-label="Día" value={claveFecha} onChange={(e) => e.target.value && setFecha(new Date(`${e.target.value}T12:00:00`))} />
            <input className="ci-campo" type="time" step={300} aria-label="Hora" value={hora} onChange={(e) => setHora(e.target.value)} />
          </div>
          <div className="ci-chips" style={{ marginTop: 8 }}>
            {profesionales.map((x: any) => (
              <button
                key={x.id}
                type="button"
                className={`ci-chip${x.id === profesionalId ? ' ci-chip--activo' : ''}`}
                onClick={() => {
                  setProfesionalId(x.id);
                  setLineas((ls) => ls.map((l, i) => (i === 0 ? { ...l, profesionalId: x.id } : l)));
                }}
              >
                {x.nombre.split(' ')[0]}
              </button>
            ))}
          </div>
          {disponibles && disponibles.horas.length > 0 && (
            <>
              <span className="ci-et">
                {disponibles.huecosReposo > 0
                  ? `Horas libres · ${disponibles.huecosReposo} aprovechan un reposo`
                  : 'Horas libres'}
              </span>
              <div className="ci-chips" style={{ maxHeight: 118, overflowY: 'auto' }}>
                {horasSugeridas(disponibles.horas, desdeHora, 48).map((h) => (
                  <button key={h.hora} type="button" className={`ci-chip${h.hora === hora ? ' ci-chip--activo' : h.reposo ? ' ci-chip--punteado' : ''}`} onClick={() => elegirHora(h.hora)}>
                    {h.hora}
                  </button>
                ))}
              </div>
            </>
          )}
          {disponibles?.noCabe && <Aviso tono="aviso">No hay ningún turno donde quepan los {totalMin(tiemposPrimera)} min.</Aviso>}
          {disponibles?.sinTurno && profesionalId && <Aviso tono="info">{nombreProf(profesionalId).split(' ')[0]} no tiene turno ese día.</Aviso>}
        </div>
      )}
      {cierre && <Aviso tono="aviso">{avisoDeCierre(cierre)} Puedes citar igualmente; te lo recordaremos al guardar.</Aviso>}

      <CampoClienta
        clientes={clientes}
        recientes={recientes}
        elegida={clienta}
        sinClienta={sinClienta}
        detalle={detalle}
        enfocar
        onElegir={(c) => {
          setClienteId(c.id);
          setSinClienta(false);
        }}
        onSinClienta={() => {
          setSinClienta(true);
          setClienteId('');
        }}
        onQuitar={() => {
          setClienteId('');
          setSinClienta(false);
        }}
        onCrear={crearLaClienta}
      />

      {lineas.map((l, i) => {
        const srv = servicioDe(l.servicioId);
        const t = tiemposDe(l);
        const plan = planLineas[i];
        return (
          <div className="ci-elegido" key={l.clave}>
            <span className="ci-elegido-txt">
              <span className="ci-elegido-nombre">{srv?.nombre ?? 'Servicio'}</span>
              <span className="ci-elegido-detalle">
                {textoDuracion(totalMin(t))}{t.espera ? ` · reposo ${textoDuracion(t.espera)}` : ''}
                {lineas.length > 1 && plan ? ` · ${hhmm(plan.marcas.inicio)}` : ''}
                {lineas.length > 1 ? ` · ${nombreProf(l.profesionalId || profesionalId).split(' ')[0]}` : ''}
              </span>
            </span>
            <button type="button" className="ci-quitar" aria-label={`Quitar ${srv?.nombre ?? 'servicio'}`} onClick={() => setLineas((ls) => ls.filter((x) => x.clave !== l.clave))}>
              <IconoCerrar />
            </button>
          </div>
        );
      })}

      {!clienteId && !sinClienta && !servicioAntes && lineas.length === 0 && (
        <button type="button" className="ci-contexto" data-zona="servicio" style={{ borderTop: '1px solid var(--m-linea)', marginTop: 6 }} onClick={() => setServicioAntes(true)}>
          <span>¿Qué se hace?</span>
          <span className="ci-enlace">Elegir servicio</span>
        </button>
      )}
      {(clienteId || sinClienta || servicioAntes) && (lineas.length === 0 || anadiendo) && (
        <CampoServicio
          servicios={ofrecidos}
          categorias={categorias}
          habituales={detalle?.habituales ?? []}
          enfocar
          etiqueta={anadiendo ? '¿Qué más?' : '¿Qué se hace?'}
          onElegir={elegirServicio}
          onPuntual={crearPuntual}
          onCancelar={anadiendo ? () => setAnadiendo(false) : undefined}
        />
      )}

      {aprendida && primera && !primera.tiempos && (
        <div className="ci-contexto" style={{ cursor: 'default' }}>
          <span className="ci-nota">
            {voz('Con esta clienta suele durar', 'Con este cliente suele durar')} {textoDuracion(aprendida.minutos)} ({aprendida.muestras} citas)
          </span>
          <button
            type="button"
            className="ci-enlace"
            onClick={() => {
              const t = tiemposPrimera;
              cambiarLinea(primera.clave, { tiempos: { ...t, activo: Math.max(15, aprendida.minutos - t.espera - t.activo2) } });
            }}
          >
            Usar
          </button>
        </div>
      )}
      {senalCents > 0 && lineas.length === 1 && (
        <Interruptor etiqueta={`Pedir señal de ${fmtEuros(senalCents)}`} activo={pedirSenal} onChange={setPedirSenal} />
      )}
      {sinPrueba && (
        <Interruptor etiqueta="Sin prueba de alergia: agendarla 48 h antes" activo={pedirAlergia} onChange={setPedirAlergia} />
      )}
      {conDomicilio || dom.activo ? (
        <div data-zona="domicilio">
          <Interruptor etiqueta="A domicilio" activo={dom.activo} disabled={buscandoDom} onChange={(v) => { void marcarDomicilio(v); }} />
          {dom.activo && (
            <>
              <span className="ci-et">Dirección</span>
              <textarea
                className="ci-campo"
                rows={2}
                maxLength={300}
                value={dom.direccion}
                aria-label="Dirección de la cita a domicilio"
                placeholder="Calle, número, piso y población"
                onChange={(e) => ponerDom({ direccion: e.target.value })}
              />
              {zonaDom && (
                <span className="ci-nota">
                  {zonaDom.nombre || `Zona ${cpDom}`}: {zonaDom.tarifa > 0 ? `${zonaDom.tarifa.toLocaleString('es-ES', { maximumFractionDigits: 2 })} €` : 'sin desplazamiento'}, {zonaDom.ida} min de ida y {zonaDom.vuelta} de vuelta.
                </span>
              )}
              <div className="ci-rejilla-2" style={{ marginTop: 6 }}>
                <label>
                  <span className="ci-et">Ida</span>
                  <Pasos valor={dom.antesMin} texto={textoDuracion(dom.antesMin)} onCambio={(antesMin) => { viajeAMano.current = true; ponerDom({ antesMin }); }} max={TRASLADO_MAX_MIN} etiqueta="el trayecto de ida" />
                </label>
                <label>
                  <span className="ci-et">Vuelta</span>
                  <Pasos valor={dom.despuesMin} texto={textoDuracion(dom.despuesMin)} onCambio={(despuesMin) => { viajeAMano.current = true; ponerDom({ despuesMin }); }} max={TRASLADO_MAX_MIN} etiqueta="el trayecto de vuelta" />
                </label>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                <span className="ci-et" style={{ margin: 0 }}>Desplazamiento</span>
                <CampoEuros valor={dom.tarifa} onCambio={(tarifa) => { viajeAMano.current = true; ponerDom({ tarifa }); }} etiqueta="Precio del desplazamiento en euros" />
                <span>€</span>
              </label>
            </>
          )}
        </div>
      ) : null}
      {avisoDomicilio && <Aviso tono="aviso">{avisoDomicilio} Puedes seguir: es un aviso.</Aviso>}
      {avisoRecurso && <Aviso tono="aviso">{avisoRecurso.mensaje} Puedes seguir: es un aviso.</Aviso>}
      {chequeo && chequeo.rechazos.length > 0 && <Aviso tono="error">{chequeo.rechazos[0]}</Aviso>}
      {chequeo && chequeo.avisos.length > 0 && !puerta && <Aviso tono="aviso">{chequeo.avisos[0]}</Aviso>}
      {chequeo?.ocupacion === 'reposo' && modo !== 'nunca' && !reposo && (
        <Aviso tono="info">Aprovecha el reposo de otra cita.</Aviso>
      )}
      {alternativa && (
        <button type="button" className="ci-chip" style={{ marginTop: 4 }} onClick={() => elegirHora(alternativa)}>Libre a las {alternativa}</button>
      )}

      <button type="button" className="ci-contexto" aria-expanded={mas} style={{ marginTop: 6 }} onClick={() => setMas((x) => !x)}>
        <span className="ci-nota">Más opciones</span>
        <span className="ci-nota">{mas ? 'Ocultar' : 'Nota, extras, repetir'}</span>
      </button>
      {mas && (
        <div>
          <label>
            <span className="ci-et">Nota</span>
            <textarea className="ci-campo" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} />
          </label>
          {lineas.map((l) => {
            const disponibles = extrasPorServicio[l.servicioId] ?? [];
            if (disponibles.length === 0) return null;
            return (
              <div data-zona="addons" key={l.clave}>
                <span className="ci-et">{lineas.length > 1 ? `Extras de ${servicioDe(l.servicioId)?.nombre ?? 'este servicio'}` : 'Extras'}</span>
                <div className="ci-chips">
                  {disponibles.map((a: any) => {
                    const puesto = l.addons.includes(a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        aria-pressed={puesto}
                        className={`ci-chip${puesto ? ' ci-chip--activo' : ''}`}
                        onClick={() => cambiarLinea(l.clave, { addons: puesto ? l.addons.filter((x) => x !== a.id) : [...l.addons, a.id] })}
                      >
                        {a.nombre} · {fmtEuros(Math.round(Number(a.precio ?? 0) * 100))}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {lineas.length > 0 && !anadiendo && (
            <div data-zona="encadenar" style={{ marginTop: 10 }}>
              <button type="button" className="ci-chip" onClick={() => setAnadiendo(true)}>Encadenar otro servicio</button>
            </div>
          )}
          {lineas.length > 1 && (
            <>
              <span className="ci-et">Con quién cada servicio</span>
              {lineas.slice(1).map((l, i) => (
                <div className="ci-chips" key={l.clave} style={{ marginBottom: 6 }}>
                  <span className="ci-nota" style={{ alignSelf: 'center' }}>{i + 2}.</span>
                  {profesionales.map((x: any) => (
                    <button key={x.id} type="button" className={`ci-chip${x.id === (l.profesionalId || profesionalId) ? ' ci-chip--activo' : ''}`} onClick={() => cambiarLinea(l.clave, { profesionalId: x.id, tiempos: null })}>
                      {x.nombre.split(' ')[0]}
                    </button>
                  ))}
                </div>
              ))}
            </>
          )}
          {lineas.length <= 1 && !(senalCents > 0 && pedirSenal) && (
            <>
              <Interruptor etiqueta="Repetir" activo={repetir} onChange={setRepetir} />
              {repetir && (
                <div className="ci-rejilla-2">
                  <label>
                    <span className="ci-et">Cada (semanas)</span>
                    <input className="ci-campo" type="number" min={1} max={12} value={cadaSemanas} onChange={(e) => setCadaSemanas(Math.max(1, Math.min(12, parseInt(e.target.value, 10) || 1)))} />
                  </label>
                  <label>
                    <span className="ci-et">Citas en total</span>
                    <input className="ci-campo" type="number" min={2} max={12} value={veces} onChange={(e) => setVeces(Math.max(2, Math.min(12, parseInt(e.target.value, 10) || 2)))} />
                  </label>
                </div>
              )}
            </>
          )}
          <div className="ci-chips" style={{ marginTop: 10 }}>
            {clienteId && detalle?.consiente_ia && (
              <>
                <input ref={ficheroFoto} type="file" accept="image/*" hidden onChange={(e) => alFoto(e.target.files)} />
                <button type="button" className="ci-chip" disabled={foto === 'analizando'} onClick={() => ficheroFoto.current?.click()}>
                  {foto === 'analizando' ? 'Analizando…' : 'Sugerir por foto'}
                </button>
              </>
            )}
            <button type="button" className="ci-chip" onClick={() => setGrupo(true)}>Reserva de grupo</button>
          </div>
          {mensajeFoto && <Aviso tono="info">{mensajeFoto}</Aviso>}
        </div>
      )}
      {puerta && (
        <AvisosAgendaPanel rechazos={puerta.rechazos} avisos={puerta.avisos} etiquetaForzar="Crear igualmente" onCancelar={() => setPuerta(null)} onForzar={() => guardar(true)} />
      )}
      {error && <Aviso tono="error">{error}</Aviso>}
    </>
  );

  const cabecera = (
    <div className="ci-compositor-cab">
      {reposo ? (
        <span style={{ flex: 1, fontWeight: 600 }}>Encajar en el reposo</span>
      ) : (
        <span style={{ flex: 1 }}>
          <span className="ci-segmento" role="tablist" aria-label="Qué poner aquí">
            <button type="button" role="tab" aria-selected={pestana === 'cita'} onClick={() => setPestana('cita')}>Cita</button>
            <button type="button" role="tab" aria-selected={pestana === 'bloqueo'} onClick={() => setPestana('bloqueo')}>Bloqueo</button>
          </span>
        </span>
      )}
      <button type="button" className="ci-icono" aria-label="Cerrar" onClick={onClose}><IconoCerrar /></button>
    </div>
  );

  const cuerpo = pestana === 'cita' ? (
    <>
      <div className="ci-compositor-cuerpo">{cuerpoCita}</div>
      <div className="ci-compositor-pie">
        {lineas.length > 0 && (
          <div className="ci-resumen" style={{ paddingTop: 0, paddingBottom: 8 }}>
            <span className="ci-nota">
              {hora ? `${hora}${finTotal ? `–${hhmm(finTotal)}` : ''} · ` : ''}{textoDuracion(totalMinutos)}
            </span>
            <strong>{fmtEuros(totalPrecio)}</strong>
          </div>
        )}
        <button
          ref={botonCrear}
          type="button"
          className="ci-boton ci-boton--principal"
          disabled={!!faltante || guardando || (chequeo?.rechazos.length ?? 0) > 0}
          onClick={() => guardar()}
        >
          {guardando ? 'Creando…' : faltante ?? etiquetaCrear}
          {!faltante && !guardando && !isMobile && (chequeo?.rechazos.length ?? 0) === 0 && <kbd>↵</kbd>}
        </button>
      </div>
    </>
  ) : (
    <div className="ci-compositor-cuerpo">
      <FormBloqueo
        negocioId={negocioId}
        profesionales={profesionales}
        fecha={fecha}
        hora={hora}
        profesionalId={profesionalId}
        yaPuestos={(dia?.bloqueos ?? []).filter((b) => b.profesional_id === profesionalId && b.tipo !== 'reserva_temporal')}
        onCreado={bloqueoCreado}
      />
    </div>
  );

  const modalGrupo = grupo && (
    <ReservaGrupoModal
      negocioId={negocioId}
      profesionales={profesionales}
      servicios={servicios}
      clientes={clientes}
      selectedDate={fecha}
      onClose={() => setGrupo(false)}
      onSaved={() => {
        setGrupo(false);
        triggerRefresh();
        onClose?.();
      }}
    />
  );

  if (isMobile) {
    return (
      <>
        <PanelLateral etiqueta="Nueva cita" autoFoco={false} onCerrar={onClose}>
          <div ref={caja} style={{ display: 'contents' }}>
            {cabecera}
            {cuerpo}
          </div>
        </PanelLateral>
        {modalGrupo}
      </>
    );
  }

  const panel = (
    <div
      ref={caja}
      className="ci ci-compositor"
      role="dialog"
      aria-label={pestana === 'cita' ? 'Nueva cita' : 'Nuevo bloqueo'}
      style={{ left: sitio.left, top: sitio.top, maxHeight: `calc(100dvh - ${lienzo.arriba + 24}px)` }}
    >
      {cabecera}
      {cuerpo}
    </div>
  );
  return (
    <>
      {typeof document !== 'undefined' ? createPortal(panel, document.body) : panel}
      {modalGrupo}
    </>
  );
}
