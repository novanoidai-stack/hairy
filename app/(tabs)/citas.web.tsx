import { useState, useEffect, useMemo, useCallback, type ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { useDebounce } from '@/lib/hooks/useDebounce';
import { DESIGN_TOKENS } from '@/lib/designTokens';
import { formaDeCita } from '@/lib/agenda/formaCita';
import { contar, formatEuros } from '@/lib/dinero';
import { reportarError } from '@/lib/reportarError';
import { esConfirmada, esPendiente, esNoShow, esCompletada, esSinConfirmar48h, VENTANA_SIN_CONFIRMAR_MS } from '@/lib/citasMetrics';
import { PageLoader } from '@/components/ui/DesignComponents';
import { withClientDataGate } from '@/components/PrivacyGateOverlay';
import { usePaginaManualVista } from '@/lib/hooks/usePaginaManualVista';
import { manualCitas } from '@/lib/manuals/citas';
import { AvisoPrimeraVisita } from '@/components/manuals/AvisoPrimeraVisita.web';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { differenceInCalendarDays, format, parseISO, startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { es } from 'date-fns/locale';
import '@/components/agenda/agenda.css';
import { voz } from '@/lib/negocio/voz';
import { tonosPorServicio } from '@/lib/agenda/colorCita';
import { colorGuardado, MarcaLista, TonoCitas, type TonoDe } from '@/components/agenda/rejilla/tono.web';
import { EstadoCita } from '@/components/agenda/ui/EstadoCita.web';

// Pagina CITAS (barra inferior): CRM/historial unificado de TODAS las citas con
// filtros (rango de fecha, estado, profesional, servicio, confirmacion, canal) y
// buscador. Solo lectura + salto a la Agenda del dia. Reescrita 12 jul: la version
// previa consultaba columnas inexistentes (clientes.notas_internas, servicios.precio_eur,
// servicios.color, citas.precio_final_eur) y referenciaba un DetalleCitaModal que no
// existia => la pagina no cargaba datos y petaba al abrir una fila.

const T = DESIGN_TOKENS;

// Estados canonicos en BD (alineados con CITA_STATUS). El no-show es 'no_presentada'
// (termino oficial del glosario); el antiguo 'no_show' se unifico en la migracion
// kpi-a-unificar-no-show.
const ESTADOS: Array<{ value: string; label: string; color: string }> = [
  { value: 'pendiente', label: 'Pendiente', color: T.warning },
  { value: 'confirmada', label: 'Confirmada', color: T.success },
  { value: 'completada', label: 'Completada', color: T.primary },
  { value: 'cancelada', label: 'Cancelada', color: T.danger },
  { value: 'no_presentada', label: 'No presentada', color: T.danger },
];
const ESTADO_META = new Map(ESTADOS.map((e) => [e.value, e]));

const CANAL_LABEL: Record<string, string> = {
  manual: 'Mostrador', web: 'Web', whatsapp: 'WhatsApp', agente_voz: 'Voz IA', asistente_ia: 'Asistente',
};

type DiaDeLista = { clave: string; fecha: Date; citas: Cita[] };

/** «Hoy», «Mañana» o «Ayer»: antes de leer la fecha ya se sabe donde se esta. */
function cuandoEs(fecha: Date): string | null {
  const dias = differenceInCalendarDays(fecha, new Date());
  return dias === 0 ? 'Hoy' : dias === 1 ? 'Mañana' : dias === -1 ? 'Ayer' : null;
}

interface Cita {
  id: string; inicio: string; fin: string; estado: string;
  profesional_id: string | null; servicio_id: string | null; cliente_id: string | null;
  confirmada_cliente: boolean | null; notas: string | null; importe_final: number | null;
  cobrada: boolean | null; canal: string | null; created_at: string;
  oculta_en_calendario: boolean | null;
}

function eur(n: number | null | undefined): string {
  return n == null ? '-' : formatEuros(Number(n), { decimales: 'auto' });
}

function CitasCRMScreen() {
  const { isMobile } = useResponsive();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [citas, setCitas] = useState<Cita[]>([]);
  const [clientes, setClientes] = useState<any[]>([]);
  const [servicios, setServicios] = useState<any[]>([]);
  const [profesionales, setProfesionales] = useState<any[]>([]);
  const [categorias, setCategorias] = useState<{ id: string; nombre: string; color: string | null }[]>([]);

  // Filtros
  const [dateRange, setDateRange] = useState<'hoy' | 'semana' | 'mes' | 'todo'>('semana');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [profFilter, setProfFilter] = useState('todos');
  const [srvFilter, setSrvFilter] = useState('todos');
  const [soloSinConfirmar, setSoloSinConfirmar] = useState(false);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 200);

  const [selectedCita, setSelectedCita] = useState<Cita | null>(null);
  const [showManualPanel, setShowManualPanel] = useState(false);
  const paginaManual = usePaginaManualVista('citas');

  const fetchBaseData = useCallback(async () => {
    try {
      const [cliRes, srvRes, profRes, catRes] = await Promise.all([
        supabase.from('clientes').select('id, nombre, telefono, email, notas, bloqueado, etiquetas'),
        supabase.from('servicios').select('id, nombre, duracion_activa_min, duracion_espera_min, precio, categoria_id'),
        supabase.from('profesionales').select('id, nombre, color, activo, foto_perfil').eq('activo', true),
        supabase.from('categorias_servicio').select('id, nombre, color'),
      ]);
      if (catRes.error) reportarError(catRes.error, { origen: 'app', tipo: 'operativo' });
      else setCategorias(catRes.data ?? []);
      if (cliRes.error) reportarError(cliRes.error, { origen: 'app', tipo: 'operativo' });
      if (srvRes.error) reportarError(srvRes.error, { origen: 'app', tipo: 'operativo' });
      if (profRes.error) reportarError(profRes.error, { origen: 'app', tipo: 'operativo' });

      if (cliRes.data) setClientes(cliRes.data);
      if (srvRes.data) setServicios(srvRes.data);
      if (profRes.data) setProfesionales(profRes.data);
    } catch (e) {
      console.error(e);
      reportarError(e, { origen: 'app', tipo: 'excepcion' });
    }
  }, []);

  const fetchCitas = useCallback(async () => {
    setLoading(true);
    try {
      let q = supabase
        .from('citas')
        .select('id, inicio, fin, estado, profesional_id, servicio_id, cliente_id, confirmada_cliente, notas, importe_final, cobrada, canal, created_at, oculta_en_calendario')
        .order('inicio', { ascending: false });

      if (soloSinConfirmar) {
        const now = new Date();
        q = q.gt('inicio', now.toISOString()).lte('inicio', new Date(now.getTime() + VENTANA_SIN_CONFIRMAR_MS).toISOString());
      } else if (dateRange !== 'todo') {
        const now = new Date();
        let start: Date | undefined, end: Date | undefined;
        if (dateRange === 'hoy') { start = startOfDay(now); end = endOfDay(now); }
        else if (dateRange === 'semana') { start = startOfWeek(now, { weekStartsOn: 1 }); end = endOfWeek(now, { weekStartsOn: 1 }); }
        else if (dateRange === 'mes') { start = startOfMonth(now); end = endOfMonth(now); }
        if (start && end) q = q.gte('inicio', start.toISOString()).lte('inicio', end.toISOString());
      }
      if (statusFilter === 'cobradas') {
        q = q.eq('cobrada', true);
      } else if (statusFilter === 'sin_cobrar') {
        q = q.or('cobrada.is.null,cobrada.eq.false').neq('estado', 'cancelada');
      } else if (statusFilter !== 'todos' && !soloSinConfirmar) {
        q = q.eq('estado', statusFilter);
      }
      if (profFilter !== 'todos') q = q.eq('profesional_id', profFilter);
      if (srvFilter !== 'todos') q = q.eq('servicio_id', srvFilter);

      q = q.limit(1000);
      const { data, error: citasErr } = await q;
      if (citasErr) {
        reportarError(citasErr, { origen: 'app', tipo: 'operativo' });
      } else if (data) {
        setCitas(data as Cita[]);
      }
    } catch (e) {
      console.error(e);
      reportarError(e, { origen: 'app', tipo: 'excepcion' });
    } finally {
      setLoading(false);
    }
  }, [dateRange, statusFilter, profFilter, srvFilter, soloSinConfirmar]);

  useEffect(() => { fetchBaseData(); }, [fetchBaseData]);
  useEffect(() => { fetchCitas(); }, [fetchCitas]);

  const srvMap = useMemo(() => new Map(servicios.map((s) => [s.id, s])), [servicios]);
  const cliMap = useMemo(() => new Map(clientes.map((c) => [c.id, c])), [clientes]);
  const profMap = useMemo(() => new Map(profesionales.map((p) => [p.id, p])), [profesionales]);
  // Los mismos colores que la agenda, elegidos alli.
  const tonoDe = useMemo<TonoDe>(() => {
    const por = colorGuardado();
    const tonos = tonosPorServicio(servicios, categorias);
    return (c) => {
      if (por === 'ninguno') return null;
      if (por === 'profesional') return profMap.get(c.profesional_id ?? '')?.color ?? null;
      return tonos.get(c.servicio_id ?? '')?.color ?? null;
    };
  }, [servicios, categorias, profMap]);

  const filteredCitas = useMemo(() => {
    let list = citas;
    // Predicado canonico compartido con avisos y agenda (48h + confirmada por el
    // salon + sin respuesta del cliente): las tres pantallas dicen lo mismo.
    if (soloSinConfirmar) { const ahora = Date.now(); list = list.filter((c) => esSinConfirmar48h(c, ahora)); }
    if (debouncedSearch.trim()) {
      const s = debouncedSearch.toLowerCase();
      list = list.filter((c) => {
        const cli = c.cliente_id ? cliMap.get(c.cliente_id) : null;
        const srv = c.servicio_id ? srvMap.get(c.servicio_id) : null;
        return (cli?.nombre?.toLowerCase() || '').includes(s)
          || (cli?.telefono || '').includes(s)
          || (srv?.nombre?.toLowerCase() || '').includes(s);
      });
    }
    return list;
  }, [citas, debouncedSearch, soloSinConfirmar, cliMap, srvMap]);

  // Resumen (sobre lo filtrado) para dar contexto tipo CRM.
  const stats = useMemo(() => {
    let confirmadas = 0, pendientes = 0, noshows = 0, ingresos = 0;
    for (const c of filteredCitas) {
      if (esConfirmada(c)) confirmadas++;
      else if (esPendiente(c)) pendientes++;
      else if (esNoShow(c)) noshows++;
      if (esCompletada(c) || c.cobrada) {
        const srv = c.servicio_id ? srvMap.get(c.servicio_id) : null;
        ingresos += c.importe_final != null ? Number(c.importe_final) : Number(srv?.precio || 0);
      }
    }
    return { total: filteredCitas.length, confirmadas, pendientes, noshows, ingresos };
  }, [filteredCitas, srvMap]);

  // De hoy en adelante y por orden de hora, que es como se vive el dia. Lo anterior va despues, con
  // lo mas reciente primero. Antes salia todo del reves: pasado mañana arriba y las 17:00 antes
  // que las 10:00.
  const { proximos, anteriores } = useMemo(() => {
    const dias: DiaDeLista[] = [];
    for (const c of filteredCitas) {
      const fecha = parseISO(c.inicio);
      const clave = format(fecha, 'yyyy-MM-dd');
      const ultimo = dias[dias.length - 1];
      if (ultimo?.clave === clave) ultimo.citas.push(c);
      else dias.push({ clave, fecha, citas: [c] });
    }
    for (const d of dias) d.citas.reverse();
    const hoy = format(new Date(), 'yyyy-MM-dd');
    return {
      proximos: dias.filter((d) => d.clave >= hoy).reverse(),
      anteriores: dias.filter((d) => d.clave < hoy),
    };
  }, [filteredCitas]);

  const abrirEnAgenda = (c: Cita) => {
    const fecha = format(parseISO(c.inicio), 'yyyy-MM-dd');
    setSelectedCita(null);
    router.push(`/(tabs)?fecha=${fecha}&cita=${c.id}` as never);
  };

  const hayFiltros = search || dateRange !== 'semana' || statusFilter !== 'todos' || profFilter !== 'todos' || srvFilter !== 'todos' || soloSinConfirmar;
  const irAgenda = () => router.push('/(tabs)' as never);
  const ahora = Date.now();
  const importe = (c: Cita) => {
    const srv = c.servicio_id ? srvMap.get(c.servicio_id) : null;
    return c.importe_final != null ? eur(c.importe_final) : srv?.precio ? eur(srv.precio) : '-';
  };

  return (
    <TonoCitas value={tonoDe}>
    <div className="ag-raiz" style={{ height: 'calc(100vh / var(--mecha-zoom, 1))' }}>
      {/* Lista es una vista mas de Hoy: misma fila que la agenda. */}
      <div className="ag-barra">
        <span className="ag-fecha" style={{ marginLeft: 6 }}>Citas</span>
        {!isMobile ? (
          <div className="ag-vistas" role="group" aria-label="Vista">
            <button type="button" aria-pressed={false} onClick={irAgenda}>Día</button>
            <button type="button" aria-pressed={false} onClick={irAgenda}>Semana</button>
            <button type="button" aria-pressed={false} onClick={irAgenda}>Mes</button>
            <button type="button" aria-pressed>Lista</button>
          </div>
        ) : (
          <button type="button" className="ag-boton" onClick={irAgenda}>Agenda</button>
        )}
        <div className="ag-barra-hueco" />
        <button type="button" className="ag-boton ag-boton-icono" onClick={() => setShowManualPanel(true)} aria-label="Cómo funciona esta pantalla" title="Cómo funciona esta pantalla">?</button>
      </div>

      {!paginaManual.loading && !paginaManual.visto && (
        <div style={{ flexShrink: 0 }}>
          <AvisoPrimeraVisita
            content={manualCitas}
            isMobile={isMobile}
            onVerManual={() => { paginaManual.marcarVisto(); setShowManualPanel(true); }}
            onCerrar={paginaManual.marcarVisto}
          />
        </div>
      )}

      {/* Filtros: una fila. El resumen es una frase, no cinco tarjetas. */}
      <div data-demo="citas-filtros" className="ag-tabla-filtros">
        <input className="ag-campo" style={{ flex: '1 1 200px', minWidth: 160, maxWidth: 300 }} placeholder={voz('Buscar clienta, teléfono o servicio', 'Buscar cliente, teléfono o servicio')} aria-label="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="ag-campo" aria-label="Cuándo" value={dateRange} onChange={(e) => setDateRange(e.target.value as any)}>
          <option value="hoy">Hoy</option>
          <option value="semana">Esta semana</option>
          <option value="mes">Este mes</option>
          <option value="todo">Histórico</option>
        </select>
        <select className="ag-campo" aria-label="Estado" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="todos">Todos los estados</option>
          <option value="cobradas">Cobradas</option>
          <option value="sin_cobrar">Sin cobrar</option>
          {ESTADOS.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
        </select>
        <select className="ag-campo" aria-label="Profesional" value={profFilter} onChange={(e) => setProfFilter(e.target.value)}>
          <option value="todos">Todo el equipo</option>
          {profesionales.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
        <select className="ag-campo" aria-label="Servicio" value={srvFilter} onChange={(e) => setSrvFilter(e.target.value)}>
          <option value="todos">Todos los servicios</option>
          {servicios.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
        </select>
        <button
          type="button"
          className="ag-boton"
          data-demo="citas-sinconfirmar"
          aria-pressed={soloSinConfirmar}
          title={voz('Citas de las próximas 48 h sin respuesta de la clienta (mismo criterio que los avisos y la agenda)', 'Citas de las próximas 48 h sin respuesta del cliente (mismo criterio que los avisos y la agenda)')}
          onClick={() => setSoloSinConfirmar((v) => !v)}
        >
          Sin confirmar 48 h
        </button>
        {hayFiltros ? (
          <button type="button" className="ag-enlace" onClick={() => { setSearch(''); setDateRange('semana'); setStatusFilter('todos'); setProfFilter('todos'); setSrvFilter('todos'); setSoloSinConfirmar(false); }}>
            Quitar filtros
          </button>
        ) : null}
      </div>
      <div data-demo="citas-stats" className="ag-tabla-resumen">
        {stats.total} {stats.total === 1 ? 'cita' : 'citas'} · {stats.confirmadas} confirmadas · {stats.pendientes} sin confirmar · {stats.noshows} no vinieron · {eur(stats.ingresos)}
      </div>

      <div className="ag-tabla-lienzo">
        {loading ? (
          <div style={{ padding: 48, display: 'grid', placeItems: 'center' }}><PageLoader /></div>
        ) : filteredCitas.length === 0 ? (
          <div className="ag-vacio" style={{ padding: 48, textAlign: 'center' }}>No hay citas con estos filtros.</div>
        ) : (
          <>
          {[...proximos, ...anteriores].map((dia, i) => (
            <section key={dia.clave}>
              {i === proximos.length && i > 0 ? <h2 className="ag-tabla-corte">Días anteriores</h2> : null}
              <h3 className="ag-tabla-dia">
                <strong>
                  {cuandoEs(dia.fecha) ?? format(dia.fecha, "EEEE d 'de' MMMM", { locale: es })}
                  {cuandoEs(dia.fecha) ? <small>{format(dia.fecha, "EEEE d 'de' MMMM", { locale: es })}</small> : null}
                </strong>
                <span>{contar(dia.citas.length, 'cita')}</span>
              </h3>
              {dia.citas.map((c) => {
                const cli = c.cliente_id ? cliMap.get(c.cliente_id) : null;
                const srv = c.servicio_id ? srvMap.get(c.servicio_id) : null;
                const prof = c.profesional_id ? profMap.get(c.profesional_id) : null;
                const v = formaDeCita(c, ahora);
                return (
                  <button key={c.id} type="button" className="ag-tabla-fila" onClick={() => setSelectedCita(c)}>
                    <span className="ag-tabla-hora">{format(parseISO(c.inicio), 'HH:mm')}</span>
                    <MarcaLista cita={c} forma={v.forma} pendienteCobro={v.pendienteCobro} />
                    <span className="ag-lista-datos">
                      <strong>{cli?.nombre || voz('Sin clienta', 'Sin cliente')}</strong>
                      {/* Si no cabe se recorta el servicio, nunca quien atiende. */}
                      <span className="ag-tabla-que">
                        {srv?.nombre ? <span>{srv.nombre}</span> : null}
                        {prof?.nombre ? <span>{srv?.nombre ? ' · ' : ''}{prof.nombre.split(' ')[0]}</span> : null}
                      </span>
                    </span>
                    {!isMobile ? <span className="ag-tabla-canal">{c.canal ? (CANAL_LABEL[c.canal] || c.canal) : ''}</span> : null}
                    {!isMobile ? <span className="ag-tabla-estado"><EstadoCita vista={v} /></span> : null}
                    <span className="ag-tabla-fin">
                      <span className="ag-tabla-importe">{importe(c)}</span>
                      {/* En el movil, debajo del precio: en su columna dejaba los nombres en «Sara Domíng…». */}
                      {isMobile && v.etiqueta ? <EstadoCita vista={v} /> : null}
                    </span>
                  </button>
                );
              })}
            </section>
          ))}
          </>
        )}
      </div>

      {selectedCita && (() => {
        const c = selectedCita;
        const cli = c.cliente_id ? cliMap.get(c.cliente_id) : null;
        const srv = c.servicio_id ? srvMap.get(c.servicio_id) : null;
        const prof = c.profesional_id ? profMap.get(c.profesional_id) : null;
        const v = formaDeCita(c, ahora);
        const Fila = ({ k, val }: { k: string; val: ReactNode }) => (
          <div className="ag-fila"><span>{k}</span><b>{val}</b></div>
        );
        return (
          <div className="ag-velo" onClick={() => setSelectedCita(null)}>
            <div className="ag-dialogo" role="dialog" aria-label={cli?.nombre || 'Cita'} onClick={(e) => e.stopPropagation()}>
              <h3>{cli?.nombre || voz('Sin clienta', 'Sin cliente')}</h3>
              <p>{srv?.nombre || 'Sin servicio'}</p>
              <div>
                <Fila k="Estado" val={v.etiqueta || 'Confirmada'} />
                <Fila k="Fecha" val={format(parseISO(c.inicio), 'd MMM yyyy', { locale: es })} />
                <Fila k="Hora" val={`${format(parseISO(c.inicio), 'HH:mm')} – ${format(parseISO(c.fin), 'HH:mm')}`} />
                <Fila k="Profesional" val={prof?.nombre || '-'} />
                <Fila k="Canal" val={c.canal ? (CANAL_LABEL[c.canal] || c.canal) : '-'} />
                <Fila k={voz('Confirmada por la clienta', 'Confirmada por el cliente')} val={c.confirmada_cliente ? 'Sí' : 'No'} />
                <Fila k="Importe" val={importe(c)} />
                <Fila k="Cobrada" val={c.cobrada ? 'Sí' : 'No'} />
                {cli?.telefono ? <Fila k="Teléfono" val={cli.telefono} /> : null}
                {c.notas ? <Fila k="Notas" val={c.notas} /> : null}
              </div>
              <div className="ag-dialogo-acciones">
                {cli?.telefono ? <a className="ag-accion" href={`tel:${cli.telefono}`} style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Llamar</a> : null}
                <button type="button" className="ag-accion" onClick={() => setSelectedCita(null)}>Cerrar</button>
                <button type="button" className="ag-accion" data-principal="si" onClick={() => abrirEnAgenda(c)}>Abrir en la agenda</button>
              </div>
            </div>
          </div>
        );
      })()}

      {showManualPanel && (
        <ManualPanel
          content={manualCitas}
          isMobile={isMobile}
          onClose={() => setShowManualPanel(false)}
        />
      )}
    </div>
    </TonoCitas>
  );
}

export default withClientDataGate(CitasCRMScreen, 'Citas');
