// Mi jornada: lo de quien esta delante, y nada mas. Lo primero es fichar, que es un gesto; debajo,
// sin ruido, mis horas de la semana, mis citas de hoy, lo que he generado y mis fichajes. Lo del
// resto del equipo (rendimiento, control horario, comisiones) vive en Equipo.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { addDays, addMonths, addWeeks, format, parseISO, startOfDay, startOfMonth, startOfWeek } from 'date-fns';
import { es } from 'date-fns/locale';
import { supabase } from '@/lib/supabase';
import { getUserProfile, roleLabel } from '@/lib/auth';
import { identidadActiva, useIdentidadActiva } from '@/lib/identidadActiva';
import { useCalendarRefresh } from '@/lib/calendarContext';
import { withClientDataGate } from '@/components/PrivacyGateOverlay';
import { mensajeDeError } from '@/lib/errores';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { manualMiJornada } from '@/lib/manuals/mi-jornada';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { useAyudaIA } from '@/lib/hooks/useAyudaIA';
import type { Bloque } from '@/lib/chispaBloques';
import { BloqueRenderer, type AccionEstado } from '@/components/chispa/BloqueRenderer.web';
import { ejecutarAccion } from '@/lib/chispaOps';
import { fasesDe, type CitaRetraso } from '@/lib/retrasos';
import { UMBRAL_HUECO_MIN_DEFAULT } from '@/lib/organizarAgenda';
import { CITA_STATUS, CITA_STATUS_ACTIVOS } from '@/lib/constants';
import { contar, formatEUR, formatNumero, formatPct } from '@/lib/dinero';
import {
  cargarConfigJornada, cargarEstadoJornada, cargarTotales, fmtMinutos,
  type ConfigJornada, type DiaJornada, type JornadaEstado,
} from '@/lib/jornada';
import { dineroVisible } from '@/lib/jornadaGesto';
import {
  Aviso, Barra, Boton, Cabecera, Cargando, Cifra, Cifras, Enlace, Fila, Hoja, Lista, Marca, Pagina, Pliegue,
  Seccion, Segmento, Vacio, useBreve,
} from '@/components/numeros/kit.web';
import { GraficaColumnas } from '@/components/charts/Graficas.web';
import { GestoFichaje } from '@/components/jornada/GestoFichaje.web';
import { AusenciasTurnos } from '@/components/jornada/AusenciasTurnos.web';
import { RegistroJornada } from '@/components/jornada/RegistroJornada.web';
import { FichaColorModal } from '@/app/(tabs)/clientes.web';
import { voz } from '@/lib/negocio/voz';
import { useModulo } from '@/lib/negocio/usePerfil';
import { local } from '@/lib/negocio/local';

type Periodo = 'hoy' | 'semana' | 'mes';

interface CitaLista {
  inicio: string;
  cliente: string | null;
  servicio: string | null;
  es_tinte: boolean;
}
interface Resumen {
  profesional: { id: string | null; nombre: string; vinculado: boolean };
  rol: string;
  horas: number;
  citas_completadas: number;
  tintes: number;
  citas_lista: CitaLista[];
  puede_ver_importes: boolean;
  puede_ver_comision: boolean;
  total_cents?: number;
  propinas_cents?: number;
  cobros_count?: number;
  comision_cents?: number;
}
interface CitaHoy {
  id: string;
  inicio: string;
  fin: string;
  fin_activa: string | null;
  fin_espera: string | null;
  estado: string;
  cliente_id: string | null;
  clientes: { nombre: string } | Array<{ nombre: string }> | null;
  servicios: { nombre: string } | Array<{ nombre: string }> | null;
}
type MetricaObjetivo = 'ingresos' | 'servicios' | 'horas' | 'productivo';
interface MiObjetivo { id: string; metrica: MetricaObjetivo; objetivo_valor: number; bonus_cents: number | null; actual: number; profesional_id?: string }

const METRICA: Record<MetricaObjetivo, string> = {
  ingresos: 'Dinero generado', servicios: 'Servicios completados', horas: 'Horas trabajadas', productivo: 'Reposo aprovechado',
};
const valorObjetivo = (m: MetricaObjetivo, v: number) => {
  if (m === 'ingresos') return formatEUR(Math.round(v * 100), { decimales: 'nunca' });
  if (m === 'horas') return `${formatNumero(v, 1)} h`;
  if (m === 'productivo') return formatPct(v);
  return formatNumero(v);
};

const PERIODO_TEXTO: Record<Periodo, string> = { hoy: 'hoy', semana: 'esta semana', mes: 'este mes' };

// Rango [desde, hasta) en hora local para el periodo elegido.
function rangoDe(periodo: Periodo): [Date, Date] {
  const ahora = new Date();
  if (periodo === 'hoy') { const d = startOfDay(ahora); return [d, addDays(d, 1)]; }
  if (periodo === 'semana') { const d = startOfWeek(ahora, { weekStartsOn: 1 }); return [d, addWeeks(d, 1)]; }
  const d = startOfMonth(ahora);
  return [d, addMonths(d, 1)];
}

const nombreDe = (rel: { nombre: string } | Array<{ nombre: string }> | null) => (Array.isArray(rel) ? rel[0]?.nombre : rel?.nombre) ?? null;

// Huecos reales de hoy, con las mismas primitivas de fase que "Organizar mi agenda" para no
// reinventar la regla activa/reposo. Dos tipos: el reposo de un servicio en curso y el hueco muerto
// entre dos citas. Solo cuentan los que no han pasado.
interface HuecoHoy { tipo: 'reposo' | 'entre_citas'; inicioMs: number; minutos: number; cliente: string | null }

function calcularHuecosHoy(citas: CitaRetraso[], ahoraMs: number, umbralMin = UMBRAL_HUECO_MIN_DEFAULT): HuecoHoy[] {
  const fases = citas.map((c) => ({ f: fasesDe(c), cliente: c.cliente ?? null })).sort((a, b) => a.f.ini - b.f.ini);
  const huecos: HuecoHoy[] = [];
  for (const { f, cliente } of fases) {
    if (f.finE > f.finA && f.finE > ahoraMs) {
      const minutos = Math.round((f.finE - f.finA) / 60000);
      if (minutos >= umbralMin) huecos.push({ tipo: 'reposo', inicioMs: f.finA, minutos, cliente });
    }
  }
  for (let i = 0; i < fases.length - 1; i += 1) {
    const actual = fases[i].f;
    const siguiente = fases[i + 1].f;
    if (siguiente.ini <= actual.fin || siguiente.ini <= ahoraMs) continue;
    const minutos = Math.round((siguiente.ini - actual.fin) / 60000);
    if (minutos >= umbralMin) huecos.push({ tipo: 'entre_citas', inicioMs: actual.fin, minutos, cliente: null });
  }
  return huecos.sort((a, b) => a.inicioMs - b.inicioMs);
}

const horaDe = (ms: number) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

function textoHueco(h: HuecoHoy): string {
  const hora = horaDe(h.inicioMs);
  if (h.tipo === 'reposo') {
    return `Tienes ${h.minutos} min libres a partir de las ${hora} mientras ${h.cliente ? `el servicio de ${h.cliente}` : 'un servicio'} está en reposo.`;
  }
  return `Tienes ${h.minutos} min libres a partir de las ${hora} antes de tu siguiente cita.`;
}

const DIAS_SEMANA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

function MiJornadaScreen() {
  const { isMobile } = useResponsive();
  const conColor = useModulo('color');
  const { refreshTrigger } = useCalendarRefresh();
  // Reactiva: al cambiar de persona en el mostrador, la pantalla tiene que ser ya de la nueva.
  const identidad = useIdentidadActiva();
  const identidadProfesionalId = identidad?.profesionalId ?? null;
  const breve = useBreve();
  const avisar = useCallback((texto: string, error?: boolean) => breve.mostrar(texto, { error }), [breve.mostrar]);

  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [estado, setEstado] = useState<JornadaEstado | null>(null);
  const [config, setConfig] = useState<ConfigJornada | null>(null);
  const [ajustes, setAjustes] = useState<Record<string, unknown> | null>(null);
  const [negocioId, setNegocioId] = useState('');
  const [salonNombre, setSalonNombre] = useState('');
  const [rolIdentidad, setRolIdentidad] = useState<string | null>(null);
  const [semana, setSemana] = useState<DiaJornada[]>([]);
  const [minutosSemana, setMinutosSemana] = useState(0);
  const [citasHoy, setCitasHoy] = useState<CitaHoy[]>([]);
  const [huecos, setHuecos] = useState<HuecoHoy[]>([]);
  const [objetivos, setObjetivos] = useState<MiObjetivo[]>([]);
  const [resena, setResena] = useState<{ puntuacion: number; comentario: string | null } | null>(null);
  const [verManual, setVerManual] = useState(false);
  const [verCitasPeriodo, setVerCitasPeriodo] = useState(false);
  const [ficha, setFicha] = useState<null | {
    mode: 'add' | 'edit'; ficha: Record<string, unknown>; clienteId: string; citasCliente: unknown[];
    servicios: unknown[]; equipo: Array<{ id: string; nombre: string }>;
  }>(null);
  const [accionIA, setAccionIA] = useState<AccionEstado>('pendiente');
  const ayudaIA = useAyudaIA();

  // Al cambiar de persona en el mostrador salen dos cargas seguidas (soltar y elegir) y no hay
  // garantia de orden: sin este guardia, la del hueco intermedio podia pisar a la buena.
  const secuencia = useRef(0);

  const cargarJornada = useCallback(async () => {
    const turno = ++secuencia.current;
    const vigente = () => turno === secuencia.current;
    const profile = await getUserProfile();
    if (!vigente() || !profile?.negocio_id) return null;
    setNegocioId(profile.negocio_id);
    setSalonNombre(profile.nombre_negocio || profile.negocio_id);
    // Con acceso compartido la cuenta es la del jefe: las marcas de cada uno van por su ficha.
    const activa = identidadActiva(profile.negocio_id);
    setRolIdentidad(activa?.rol ?? null);
    const [nuevoEstado, nuevaConfig] = await Promise.all([
      cargarEstadoJornada(activa?.profesionalId ?? null),
      cargarConfigJornada().catch(() => null),
    ]);
    if (!vigente()) return null;
    setEstado(nuevoEstado);
    if (nuevaConfig) setConfig(nuevaConfig);
    return { negocio: profile.negocio_id, profesionalId: activa?.profesionalId ?? null, vigente };
  }, []);

  const cargarSemana = useCallback(async (fichaId: string | null) => {
    if (!fichaId) { setSemana([]); setMinutosSemana(0); return; }
    const lunes = startOfWeek(new Date(), { weekStartsOn: 1 });
    const t = await cargarTotales(format(lunes, 'yyyy-MM-dd'), format(addDays(lunes, 6), 'yyyy-MM-dd'), fichaId);
    setSemana(t.dias);
    setMinutosSemana(t.total_minutos);
  }, []);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const base = await cargarJornada();
      if (!base) return;
      const { negocio, profesionalId, vigente } = base;
      const [d, h] = rangoDe(periodo);
      // Con un solo correo la ficha hay que decirla: es quien se identifico en la tablet. El
      // servidor comprueba que sea de este salon antes de hacerle caso.
      const [resumenRes, ajustesRes] = await Promise.all([
        supabase.rpc('mi_jornada_resumen', { p_desde: d.toISOString(), p_hasta: h.toISOString(), p_profesional_id: profesionalId }),
        supabase.from('negocio_config').select('config').eq('negocio_id', negocio).maybeSingle(),
      ]);
      if (resumenRes.error) throw resumenRes.error;
      if (!vigente()) return;
      const nuevo = resumenRes.data as Resumen;
      setResumen(nuevo);
      setAjustes((ajustesRes.data?.config as Record<string, unknown> | null) ?? null);
      const fichaId = nuevo.profesional?.id ?? null;

      const hoy0 = startOfDay(new Date());
      const [citasRes, objetivosRes, resenaRes] = await Promise.all([
        fichaId
          ? supabase.from('citas')
            .select('id, inicio, fin, fin_activa, fin_espera, estado, cliente_id, clientes(nombre), servicios(nombre)')
            .eq('negocio_id', negocio).eq('profesional_id', fichaId)
            .gte('inicio', hoy0.toISOString()).lt('inicio', addDays(hoy0, 1).toISOString())
            .in('estado', [...CITA_STATUS_ACTIVOS, CITA_STATUS.COMPLETADA])
            .order('inicio', { ascending: true })
          : Promise.resolve({ data: [] as CitaHoy[], error: null }),
        // mis_objetivos_progreso mira la cuenta: con un solo correo daria los del jefe a todo el mundo.
        profesionalId ? supabase.rpc('objetivos_negocio_progreso') : supabase.rpc('mis_objetivos_progreso'),
        (() => {
          const q = supabase.from('resenas').select('puntuacion, comentario').eq('negocio_id', negocio)
            .gte('created_at', new Date(Date.now() - 48 * 3600000).toISOString())
            .order('created_at', { ascending: false }).limit(1);
          return fichaId ? q.eq('profesional_id', fichaId) : q;
        })(),
        cargarSemana(fichaId),
      ]);
      if (!vigente()) return;
      if (citasRes.error) throw citasRes.error;
      const citas = (citasRes.data as CitaHoy[]) ?? [];
      setCitasHoy(citas);
      setHuecos(calcularHuecosHoy(citas.map((c) => ({
        id: c.id, inicio: c.inicio, fin: c.fin, fin_activa: c.fin_activa, fin_espera: c.fin_espera, cliente: nombreDe(c.clientes),
      })) as CitaRetraso[], Date.now()));
      const todos = ((objetivosRes.data as { objetivos?: MiObjetivo[] } | null)?.objetivos) ?? [];
      setObjetivos(profesionalId ? todos.filter((o) => o.profesional_id === profesionalId) : todos);
      const ultima = resenaRes.data?.[0];
      setResena(ultima && ultima.puntuacion >= 4 ? ultima : null);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setCargando(false);
    }
  }, [periodo, cargarJornada, cargarSemana]);

  useEffect(() => { void cargar(); }, [cargar, refreshTrigger, identidadProfesionalId]);

  // Sin esto, cambiar de periodo dejaba un analisis hablando de cifras que ya no se ven.
  useEffect(() => { ayudaIA.reset(); }, [periodo]);

  // Fichar solo recarga lo del fichaje: el resto de la pantalla no cambia y no tiene que parpadear.
  const trasFichar = useCallback(async () => {
    try {
      setEstado(await cargarEstadoJornada(identidadProfesionalId));
      await cargarSemana(resumen?.profesional?.id ?? null);
    } catch (err) {
      setError(mensajeDeError(err));
    }
  }, [identidadProfesionalId, cargarSemana, resumen?.profesional?.id]);

  const abrirFicha = async (cita: { citaId?: string; clienteId?: string | null; inicio: string }) => {
    try {
      const profesionalId = resumen?.profesional?.id ?? null;
      let citaId = cita.citaId;
      let clienteId = cita.clienteId ?? null;
      if (!citaId && profesionalId) {
        // La lista del periodo no trae ids. La hora y la ficha la identifican sin mirar nombres.
        const { data } = await supabase.from('citas').select('id, cliente_id')
          .eq('negocio_id', negocioId).eq('profesional_id', profesionalId).eq('inicio', cita.inicio).limit(1).maybeSingle();
        citaId = data?.id;
        clienteId = data?.cliente_id ?? null;
      }
      if (!clienteId) { avisar(voz('Esta cita no tiene una clienta vinculada.', 'Esta cita no tiene un cliente vinculado.'), true); return; }

      const [porCita, porClienta, delaClienta, servicios, equipo] = await Promise.all([
        citaId ? supabase.from('fichas_tecnicas_color').select('*').eq('cita_id', citaId).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from('fichas_tecnicas_color').select('*').eq('cliente_id', clienteId).eq('negocio_id', negocioId)
          .order('created_at', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('citas').select('id, inicio, fin, estado, servicio_id, profesional_id, cliente_id')
          .eq('cliente_id', clienteId).order('inicio', { ascending: false }),
        supabase.from('servicios').select('id, nombre, categoria, duracion_espera_min').eq('negocio_id', negocioId).eq('activo', true).order('nombre'),
        supabase.from('profesionales').select('id, nombre').eq('negocio_id', negocioId).eq('activo', true).order('nombre'),
      ]);
      const previa = porCita.data
        ?? (porClienta.data ? { ...porClienta.data, id: undefined, cita_id: citaId ?? null, profesional_id: profesionalId } : null);
      setFicha({
        mode: porCita.data ? 'edit' : 'add',
        ficha: (previa ?? { cita_id: citaId ?? null, profesional_id: profesionalId }) as Record<string, unknown>,
        clienteId,
        citasCliente: delaClienta.data ?? [],
        servicios: servicios.data ?? [],
        equipo: (equipo.data as Array<{ id: string; nombre: string }>) ?? [],
      });
    } catch (err) {
      avisar(mensajeDeError(err), true);
    }
  };

  const analizarDia = () => {
    setAccionIA('pendiente');
    const textoHuecos = huecos.length > 0
      ? `Huecos libres REALES detectados hoy (no inventes otros ni cambies estos): ${huecos.map((h) => `${h.minutos} min a las ${horaDe(h.inicioMs)}${h.tipo === 'reposo' ? ' (reposo de un servicio en curso)' : ''}`).join('; ')}.`
      : 'Sin huecos libres relevantes detectados hoy.';
    ayudaIA.analizar(`Analiza el día del profesional ${resumen?.profesional.nombre}.
Tiene ${citasHoy.length} citas hoy.
Citas: ${JSON.stringify(citasHoy.map((c) => ({ inicio: c.inicio, cliente: nombreDe(c.clientes), servicio: nombreDe(c.servicios), estado: c.estado })))}.
Horas trabajadas hoy: ${fmtMinutos(estado?.minutos_hoy ?? 0)}.
${textoHuecos}
Si hay huecos libres reales (los de arriba), sugiere una forma concreta de aprovecharlos (contactar
a una clienta que lleva tiempo sin venir, adelantar una tarea, o simplemente descansar si el día ha
sido intenso); si no hay ninguno, no inventes que los hay.
No propongas crear una cita nueva: no tienes los datos (servicio, profesional, hora)
para proponerla completa, así que no llames a esa herramienta.
FORMATO OBLIGATORIO (nada de párrafos de prosa corridos), tono amistoso:
- Titular corto en **negrita** (máximo 8 palabras) con el resumen del día.
- 1 a 3 viñetas, una por línea empezando por "- ", con la métrica o sugerencia clave en **negrita**.`);
  };

  const bloquesIA: Bloque[] = ayudaIA.estado.tipo === 'listo' ? ayudaIA.estado.bloques : [];
  const confirmarIA = async (accion?: unknown) => {
    const bloque = bloquesIA.find((b): b is Extract<Bloque, { tipo: 'accion' }> => b.tipo === 'accion');
    if (!bloque) return;
    setAccionIA('aplicando');
    const usuario = await getUserProfile();
    const res = await ejecutarAccion((accion as typeof bloque.accion) ?? bloque.accion, usuario?.id || '');
    if (res.ok) setAccionIA('aplicada');
    else { setAccionIA('pendiente'); avisar(res.error, true); }
  };

  const zona = config?.zona ?? 'Europe/Madrid';
  const vinculado = resumen?.profesional.vinculado ?? false;
  const fichaId = resumen?.profesional?.id ?? null;
  const marcas = estado?.marcas ?? [];
  const ultimaMarca = marcas[marcas.length - 1];
  // Con acceso compartido, delante del dispositivo esta quien se identifico: manda su rol.
  const rolTexto = rolIdentidad ? roleLabel({ role: rolIdentidad } as never)
    : resumen?.rol ? roleLabel({ role: resumen.rol } as never) : '';
  const visible = dineroVisible(
    { importes: !!resumen?.puede_ver_importes, comision: !!resumen?.puede_ver_comision }, rolIdentidad, ajustes,
  );

  // Ingresos reales = lo cobrado sin la propina, que va siempre aparte (lib/metricasNegocio).
  const cobradoCents = (resumen?.total_cents ?? 0) - (resumen?.propinas_cents ?? 0);
  const numCobros = resumen?.cobros_count ?? 0;

  const barras = useMemo(() => {
    const lunes = startOfWeek(new Date(), { weekStartsOn: 1 });
    const hoy = format(new Date(), 'yyyy-MM-dd');
    return DIAS_SEMANA.map((eje, i) => {
      const dia = format(addDays(lunes, i), 'yyyy-MM-dd');
      return { eje, valor: semana.filter((d) => d.dia === dia).reduce((s, d) => s + d.minutos, 0), destacada: dia === hoy };
    });
  }, [semana]);
  const jornadaSemanal = config?.jornada_semanal ?? 40;

  if (cargando && !resumen) {
    return <Pagina><Cargando lineas={6} /></Pagina>;
  }

  const objetivosVisibles = objetivos.filter((o) => o.metrica !== 'ingresos' || visible.importes);

  return (
    <Pagina>
      <div className="j-cabeza"><Cabecera
        atras={{ etiqueta: local('Salón'), onPress: () => router.replace('/(tabs)/salon') }}
        titulo="Mi jornada"
        detalle={[resumen?.profesional.nombre, rolTexto].filter(Boolean).join(' · ') || undefined}
        acciones={(
          <Boton tipo="quieto" compacto aria-label="Manual de esta página" title="Manual de esta página" onClick={() => setVerManual(true)}>
            <Ionicons color="currentColor" name="help-circle-outline" size={20} />
          </Boton>
        )}
      /></div>

      {error ? <div style={{ marginBottom: 20 }}><Aviso tono="error" titulo="No se ha podido cargar" texto={error} acciones={<Enlace onClick={() => { void cargar(); }}>Reintentar</Enlace>} /></div> : null}

      {resena ? (
        <div style={{ marginBottom: 20 }}>
          <Aviso tono="bien" titulo={`Tienes una reseña nueva de ${resena.puntuacion} estrellas`} texto={resena.comentario ?? undefined} />
        </div>
      ) : null}

      {resumen && !vinculado ? (
        <div style={{ marginBottom: 20 }}>
          <Aviso
            tono="aviso" titulo="Tu cuenta no está vinculada a una ficha"
            texto="Para fichar y ver tus citas y tus números, pídele al responsable que te vincule desde Equipo."
          />
        </div>
      ) : null}

      {estado && vinculado ? (
        <GestoFichaje
          estado={estado} zona={zona} profesionalId={identidadProfesionalId ?? fichaId}
          profesionalNombre={resumen?.profesional.nombre ?? ''} onCambio={trasFichar} onAviso={avisar}
        />
      ) : null}

      {vinculado ? (
        <div className="j-dos">
          <Seccion titulo="Mi semana">
            <div className="j-semana-total">
              <span className="n-t21 n-num">{fmtMinutos(minutosSemana)}</span>
              <span className="n-suave n-t13">de {formatNumero(jornadaSemanal, 1)} h de referencia</span>
            </div>
            <Barra pct={(minutosSemana / (jornadaSemanal * 60)) * 100} />
            <div style={{ marginTop: 14 }}>
              <GraficaColumnas barras={barras} formato={fmtMinutos} alto={120} resumen={`Horas de esta semana: ${fmtMinutos(minutosSemana)}`} />
            </div>
          </Seccion>

          <Seccion titulo="Mis citas de hoy" nota={citasHoy.length ? contar(citasHoy.length, 'cita') : undefined}>
            {citasHoy.length === 0 ? <Vacio>Hoy no tienes citas.</Vacio> : (
              <Lista>
                {citasHoy.map((c) => (
                  <Fila
                    key={c.id}
                    inicio={<span className="j-hora-cita">{format(parseISO(c.inicio), 'HH:mm', { locale: es })}</span>}
                    titulo={nombreDe(c.clientes) ?? voz('Sin clienta', 'Sin cliente')}
                    detalle={nombreDe(c.servicios) ?? 'Servicio'}
                    valor={c.estado === CITA_STATUS.COMPLETADA ? <Marca tono="bien">Hecha</Marca> : undefined}
                    flecha
                    onPress={() => { void abrirFicha({ citaId: c.id, clienteId: c.cliente_id, inicio: c.inicio }); }}
                  />
                ))}
              </Lista>
            )}
            {huecos.length > 0 ? <p className="j-nota">{textoHueco(huecos[0])}</p> : null}
          </Seccion>
        </div>
      ) : null}

      {vinculado ? (
        <div data-demo="jornada-resumen" className="j-bloque">
          <Seccion
            titulo="Lo que he generado"
            accion={(
              <Segmento
                etiqueta="Periodo" valor={periodo} onCambio={setPeriodo}
                opciones={[{ valor: 'hoy', etiqueta: 'Hoy' }, { valor: 'semana', etiqueta: 'Semana' }, { valor: 'mes', etiqueta: 'Mes' }]}
              />
            )}
          >
            <Cifras>
              {visible.importes ? (
                <Cifra grande etiqueta={`Cobrado ${PERIODO_TEXTO[periodo]}`} valor={formatEUR(cobradoCents)} nota={contar(numCobros, 'cobro')} />
              ) : null}
              {visible.comision ? <Cifra grande etiqueta="Comisión estimada" valor={formatEUR(resumen?.comision_cents ?? 0)} nota="Sobre la base sin IVA" /> : null}
              <Cifra grande etiqueta="Citas completadas" valor={formatNumero(resumen?.citas_completadas ?? 0)} nota={conColor ? contar(resumen?.tintes ?? 0, 'de color', 'de color') : undefined} />
              <Cifra grande etiqueta="Horas" valor={fmtMinutos((resumen?.horas ?? 0) * 60)} />
            </Cifras>
            <div style={{ marginTop: 18 }}>
              <Lista>
                {visible.importes ? (
                  <>
                    <Fila titulo="Propinas" detalle="Aparte de lo cobrado" valor={formatEUR(resumen?.propinas_cents ?? 0)} />
                    <Fila titulo="Ticket medio" detalle="Por cobro" valor={formatEUR(numCobros > 0 ? Math.round(cobradoCents / numCobros) : 0)} />
                  </>
                ) : null}
                <Fila titulo="Ver mis citas completadas" detalle={conColor ? 'Con su fórmula de color' : undefined} flecha onPress={() => setVerCitasPeriodo(true)} />
              </Lista>
            </div>
          </Seccion>
        </div>
      ) : null}

      {objetivosVisibles.length > 0 ? (
        <Seccion titulo="Mis objetivos" nota="Este mes">
          {objetivosVisibles.map((o) => {
            const pct = Math.min(100, (o.actual / o.objetivo_valor) * 100);
            const hecho = pct >= 100;
            return (
              <div key={o.id} className="j-objetivo">
                <div className="j-objetivo-cabeza">
                  <span>{METRICA[o.metrica]}</span>
                  <span className="n-num">{valorObjetivo(o.metrica, o.actual)} de {valorObjetivo(o.metrica, o.objetivo_valor)}</span>
                </div>
                <Barra pct={pct} acento={!hecho} />
                {o.bonus_cents ? (
                  <p className="j-nota">Bonus de {formatEUR(o.bonus_cents)}{hecho ? ', conseguido.' : '.'}</p>
                ) : null}
              </div>
            );
          })}
        </Seccion>
      ) : null}

      {vinculado ? (
        <Seccion
          titulo="Mis fichajes"
          texto="Tus entradas, salidas y pausas. Puedes descargar tu copia cuando quieras: se conserva cuatro años y no se puede borrar. Si falta o sobra una marca, pide una corrección."
        >
          <RegistroJornada
            alcance="propio"
            salon={{ nombre: salonNombre }}
            miProfesionalId={fichaId}
            // Al fichar aqui cambia la ultima marca: asi la tabla no se queda con lo de antes.
            recargarToken={`${marcas.length}:${ultimaMarca?.marcado_at ?? ''}`}
            isMobile={isMobile}
          />
        </Seccion>
      ) : null}

      {negocioId ? <AusenciasTurnos negocioId={negocioId} profesionalId={fichaId} onAviso={avisar} /> : null}

      {vinculado ? (
        <Seccion>
          <Pliegue titulo="Analizar mi día" abierto={ayudaIA.estado.tipo !== 'idle'}>
            <p className="n-parrafo">Busca huecos que puedas aprovechar en tus citas de hoy, incluidos los tiempos de reposo.</p>
            {ayudaIA.estado.tipo === 'error' ? <div style={{ marginTop: 12 }}><Aviso tono="error" texto={ayudaIA.estado.mensaje} /></div> : null}
            {ayudaIA.estado.tipo === 'vacio' ? <p className="j-nota">No hay nada que destacar en tu día.</p> : null}
            {bloquesIA.map((b, i) => (
              <div key={i} style={{ marginTop: 12 }}>
                <BloqueRenderer
                  bloque={b} isMobile={isMobile} accionEstado={accionIA}
                  onConfirmar={confirmarIA} onCancelar={() => setAccionIA('cancelada')}
                />
              </div>
            ))}
            <div style={{ marginTop: 12 }}>
              <Boton compacto disabled={ayudaIA.estado.tipo === 'cargando'} onClick={analizarDia}>
                {ayudaIA.estado.tipo === 'cargando' ? 'Analizando…' : 'Analizar mi día'}
              </Boton>
            </div>
          </Pliegue>
        </Seccion>
      ) : null}

      {verCitasPeriodo ? (
        <Hoja titulo="Citas completadas" detalle={PERIODO_TEXTO[periodo]} onCerrar={() => setVerCitasPeriodo(false)}>
          {(resumen?.citas_lista?.length ?? 0) === 0 ? <Vacio>No tienes citas completadas {PERIODO_TEXTO[periodo]}.</Vacio> : (
            <Lista>
              {resumen?.citas_lista.map((c) => (
                <Fila
                  key={`${c.inicio}-${c.cliente}`}
                  titulo={c.cliente ?? voz('Sin clienta', 'Sin cliente')}
                  detalle={`${format(parseISO(c.inicio), "d MMM 'a las' HH:mm", { locale: es })} · ${c.servicio ?? 'Servicio'}`}
                  valor={c.es_tinte ? <Marca>Color</Marca> : undefined}
                  flecha
                  onPress={() => { setVerCitasPeriodo(false); void abrirFicha({ inicio: c.inicio }); }}
                />
              ))}
            </Lista>
          )}
        </Hoja>
      ) : null}

      {verManual ? <ManualPanel content={manualMiJornada} isMobile={isMobile} onClose={() => setVerManual(false)} /> : null}

      {ficha ? (
        <FichaColorModal
          mode={ficha.mode}
          ficha={ficha.ficha as never}
          clienteId={ficha.clienteId}
          negocioId={negocioId}
          citasCliente={ficha.citasCliente as never}
          servicios={ficha.servicios as never}
          profesionales={ficha.equipo as never}
          onClose={() => setFicha(null)}
          onSaved={async () => { setFicha(null); await cargar(); }}
        />
      ) : null}

      {breve.nodo}
    </Pagina>
  );
}

export default withClientDataGate(MiJornadaScreen, 'Mi jornada');
