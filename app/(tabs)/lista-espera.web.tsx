import { useEffect, useMemo, useState, useCallback } from 'react';
import { alfa, DESIGN_TOKENS } from '@/lib/designTokens';
import { supabase } from '@/lib/supabase';
import { getUserProfile, can } from '@/lib/auth';
import { withClientDataGate } from '@/components/PrivacyGateOverlay';
import { NEGOCIO_ID_FALLBACK } from '@/lib/constants';
import { useRouter } from 'expo-router';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { mensajeDeError } from '@/lib/errores';
import { SSelect, STextInput } from '@/components/ui/SettingsAtoms';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { PageLoader } from '@/components/ui/DesignComponents';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { usePaginaManualVista } from '@/lib/hooks/usePaginaManualVista';
import { manualListaEspera } from '@/lib/manuals/lista-espera';
import { AvisoPrimeraVisita } from '@/components/manuals/AvisoPrimeraVisita.web';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { withPlanGate } from '@/components/PlanGateOverlay';
import { Flotante } from '@/components/agenda/ui/Flotante.web';
import '@/components/agenda/agenda.css';

// ---------------------------------------------------------------------------
// Tokens (consistentes con el resto de .web.tsx)
// ---------------------------------------------------------------------------
const T = {
  bg: DESIGN_TOKENS.bg,
  panel: DESIGN_TOKENS.bgPanel,
  card: DESIGN_TOKENS.bgCard,
  cardHi: DESIGN_TOKENS.bgCardHi,
  border: DESIGN_TOKENS.border,
  borderHi: DESIGN_TOKENS.borderHi,
  text: DESIGN_TOKENS.text,
  textSec: DESIGN_TOKENS.textSecondary,
  textTer: DESIGN_TOKENS.textSecondary,
  primary: DESIGN_TOKENS.primary,
  primaryHi: DESIGN_TOKENS.primaryHi,
  primarySoft: DESIGN_TOKENS.primarySoft,
  success: DESIGN_TOKENS.success,
  successSoft: DESIGN_TOKENS.successSoft,
  warning: DESIGN_TOKENS.warning,
  warningSoft: DESIGN_TOKENS.warningSoft,
  danger: DESIGN_TOKENS.danger,
  dangerSoft: DESIGN_TOKENS.dangerSoft,
};

const ANIM = `
  @keyframes leFade { from { opacity: 0 } to { opacity: 1 } }
  @keyframes leUp { from { opacity: 0; transform: translateY(12px) } to { opacity: 1; transform: translateY(0) } }
  .le-row { animation: leUp 0.35s cubic-bezier(0.16,1,0.3,1) both; transition: background 0.15s ease; }
  .le-row:hover { background: rgb(var(--m-acento-rgb) / .06) !important; }
  .le-btn { transition: transform 0.15s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.15s ease, filter 0.15s ease, box-shadow 0.15s ease; cursor: pointer; }
  .le-btn:hover:not(:disabled) { transform: translateY(-1px); filter: brightness(1.04); box-shadow: 0 4px 14px rgba(0,0,0,0.12); }
  .le-btn:active:not(:disabled) { transform: translateY(0) scale(0.97); opacity: 0.9; transition-duration: 0.08s; }
  .le-chip { transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease, filter 0.15s ease; cursor: pointer; }
  .le-chip:hover:not(.is-active) { background: rgb(var(--m-contra-rgb) / .06) !important; border-color: var(--m-linea-3) !important; }
  .le-chip.is-active:hover { filter: brightness(0.96); }
  .le-opt { transition: background 0.12s ease; }
  .le-opt:hover { background: rgb(var(--m-acento-rgb) / .06) !important; }
`;

function Icon({ name, size = 16, color = T.text }: { name: string; size?: number; color?: string }) {
  const paths: Record<string, string> = {
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  };
  return (
    <span style={{ display: 'inline-flex', color, flexShrink: 0 }} dangerouslySetInnerHTML={{
      __html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[name] || ''}</svg>`,
    }} />
  );
}

interface ListaItem {
  id: string;
  negocio_id: string;
  cliente_id: string | null;
  nombre: string | null;
  telefono: string | null;
  servicio_id: string | null;
  profesional_id: string | null;
  desde: string | null;
  hasta: string | null;
  franja: 'manana' | 'tarde' | 'cualquiera';
  nota: string | null;
  estado: 'esperando' | 'avisado' | 'resuelta' | 'cancelada';
  prioridad: number;
  created_at: string;
  avisado_at: string | null;
}

interface AvisoEstado {
  id: string;
  estado: 'pendiente' | 'enviado' | 'fallido';
  enviado_at: string | null;
  cita_id: string | null;
}
interface Servicio { id: string; nombre: string; }
interface Profesional { id: string; nombre: string; color: string; }
interface Cliente { id: string; nombre: string; telefono: string | null; }
interface Nivel { id: string; nombre: string; color: string; orden: number; }

type FiltroEstado = 'activas' | 'esperando' | 'avisado' | 'todas';

const FRANJA_LABEL: Record<string, string> = { manana: 'Mañana', tarde: 'Tarde', cualquiera: 'Cualquier hora' };

function ListaEsperaScreen() {
  const router = useRouter();
  const { isMobile } = useResponsive();
  const [showManualPanel, setShowManualPanel] = useState(false);
  const paginaManual = usePaginaManualVista('lista-espera');
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [negocioId, setNegocioId] = useState('');
  const [items, setItems] = useState<ListaItem[]>([]);
  const [servicios, setServicios] = useState<Servicio[]>([]);
  const [profesionales, setProfesionales] = useState<Profesional[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [niveles, setNiveles] = useState<Nivel[]>([]);
  const [filtro, setFiltro] = useState<FiltroEstado>('activas');
  const [busqueda, setBusqueda] = useState('');
  const [menu, setMenu] = useState<{ id: string; ancla: HTMLElement } | null>(null);
  const [fallo, setFallo] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  // Sesion 8-B: estado de avisos por lista de espera
  const [avisosEstado, setAvisosEstado] = useState<Record<string, AvisoEstado>>({});

  const cargar = useCallback(async () => {
    setLoading(true);
    const profile = await getUserProfile();
    if (profile && !can(profile, 'agenda.ver_todas')) { setAccessDenied(true); setLoading(false); return; }
    const nId = profile?.negocio_id || NEGOCIO_ID_FALLBACK;
    setNegocioId(nId);
    const [le, srv, prof, cli, niv] = await Promise.all([
      supabase.from('lista_espera').select('*').eq('negocio_id', nId).order('prioridad', { ascending: false }).order('created_at', { ascending: true }),
      supabase.from('servicios').select('id, nombre').eq('negocio_id', nId),
      supabase.from('profesionales').select('id, nombre, color').eq('negocio_id', nId).eq('activo', true),
      supabase.from('clientes').select('id, nombre, telefono').eq('negocio_id', nId).order('nombre').limit(500),
      supabase.from('niveles_fidelizacion').select('id, nombre, color, orden').eq('negocio_id', nId).eq('activo', true).order('orden', { ascending: false }),
    ]);
    setItems(le.data ?? []);
    setServicios(srv.data ?? []);
    setProfesionales(prof.data ?? []);
    setClientes(cli.data ?? []);
    setNiveles(niv.data ?? []);

    // Sesion 8-B: cargar estado de avisos (pendiente/enviado/fallido)
    // Nota: lista_espera_avisos tiene RLS desactivado proposito, solo service_role.
    // Como no podemos leerla directamente, mostramos un indicador basado en el estado de la lista.
    // Cuando la lista pasa a 'avisado', significa que se encolo un aviso.
    setLoading(false);
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const srvMap = useMemo(() => new Map(servicios.map(s => [s.id, s.nombre])), [servicios]);
  const profMap = useMemo(() => new Map(profesionales.map(p => [p.id, p])), [profesionales]);

  const nivelParaPrioridad = useCallback((prioridad: number): Nivel | null => {
    if (niveles.length === 0) return null;
    const exacto = niveles.find(n => n.orden === prioridad);
    if (exacto) return exacto;
    // Fallback: el nivel de mayor orden que no supere la prioridad guardada.
    const candidatos = niveles.filter(n => n.orden <= prioridad).sort((a, b) => b.orden - a.orden);
    return candidatos[0] ?? null;
  }, [niveles]);

  const visibles = useMemo(() => {
    const porEstado = filtro === 'todas' ? items
      : filtro === 'activas' ? items.filter(i => i.estado === 'esperando' || i.estado === 'avisado')
      : items.filter(i => i.estado === filtro);
    const q = busqueda.trim().toLowerCase();
    if (!q) return porEstado;
    return porEstado.filter(i =>
      (i.nombre || '').toLowerCase().includes(q) ||
      (i.telefono || '').toLowerCase().includes(q) ||
      (i.nota || '').toLowerCase().includes(q)
    );
  }, [items, filtro, busqueda]);

  const conteo = useMemo(() => ({
    esperando: items.filter(i => i.estado === 'esperando').length,
    avisado: items.filter(i => i.estado === 'avisado').length,
  }), [items]);

  // -- Acciones --
  // Sin mirar el error, un fallo de permisos dejaba la pantalla igual y la persona creia que estaba hecho.
  const fallar = useCallback(() => {
    setFallo('No se ha podido guardar. Inténtalo de nuevo.');
    setTimeout(() => setFallo(''), 5000);
  }, []);

  const marcarAvisado = useCallback(async (item: ListaItem) => {
    const avisado_at = new Date().toISOString();
    const { error } = await supabase.from('lista_espera').update({ estado: 'avisado', avisado_at }).eq('id', item.id);
    if (error) { fallar(); return; }
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, estado: 'avisado', avisado_at } : i));
  }, [fallar]);

  const marcarResuelta = useCallback(async (item: ListaItem) => {
    const { error } = await supabase.from('lista_espera').update({ estado: 'resuelta' }).eq('id', item.id);
    if (error) { fallar(); return; }
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, estado: 'resuelta' } : i));
  }, [fallar]);

  const ajustarPrioridad = useCallback(async (item: ListaItem, delta: number) => {
    const nueva = Math.max(item.prioridad + delta, 0);
    const { error } = await supabase.from('lista_espera').update({ prioridad: nueva }).eq('id', item.id);
    if (error) { fallar(); return; }
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, prioridad: nueva } : i));
  }, [fallar]);

  const quitar = useCallback(async (item: ListaItem) => {
    if (typeof window !== 'undefined' && !window.confirm('¿Quitar a esta persona de la lista de espera?')) return;
    const { error } = await supabase.from('lista_espera').delete().eq('id', item.id);
    if (error) { fallar(); return; }
    setItems(prev => prev.filter(i => i.id !== item.id));
  }, [fallar]);

  const abrirWhatsApp = (tel: string | null) => {
    if (!tel || typeof window === 'undefined') return;
    const limpio = tel.replace(/[^0-9+]/g, '');
    window.open(`https://wa.me/${limpio}`, '_blank');
  };

  if (loading) {
    // Loader consistente con el resto de pestañas (spinner + aviso si tarda),
    // en vez de un texto plano que puede parecer que la pantalla se colgó.
    return <PageLoader message="Cargando lista de espera..." />;
  }
  if (accessDenied) {
    return <div style={{ minHeight: 'calc(100vh / var(--mecha-zoom, 1))', background: T.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', color: T.textSec, padding: 24, textAlign: 'center' }}>No tienes permiso para ver la lista de espera.</div>;
  }

  const agendar = (item: ListaItem) => {
    window.dispatchEvent(new CustomEvent('agenda-nueva-cita', { detail: { clienteId: item.cliente_id, servicioId: item.servicio_id, notas: item.nota, profId: item.profesional_id, waitlistId: item.id } }));
    router.push('/(tabs)');
  };

  return (
    <div className="ag-raiz">
      <style dangerouslySetInnerHTML={{ __html: ANIM }} />
      <div className="ag-barra">
        <span className="ag-fecha" style={{ marginLeft: 6 }}>Lista de espera</span>
        <div className="ag-barra-hueco" />
        <button type="button" className="ag-boton ag-boton-icono" onClick={() => setShowManualPanel(true)} aria-label="Cómo funciona esta pantalla" title="Cómo funciona esta pantalla">?</button>
        <div className="ag-primario">
          <button type="button" className="ag-primario-accion" style={{ paddingRight: 16 }} onClick={() => setShowAdd(true)}>Añadir</button>
        </div>
      </div>

      {!paginaManual.loading && !paginaManual.visto && (
        <div style={{ flexShrink: 0 }}>
          <AvisoPrimeraVisita
            content={manualListaEspera}
            isMobile={isMobile}
            onVerManual={() => { paginaManual.marcarVisto(); setShowManualPanel(true); }}
            onCerrar={paginaManual.marcarVisto}
          />
        </div>
      )}

      <div className="ag-tabla-filtros" style={{ borderBottom: '1px solid var(--m-linea)' }}>
        <div className="ag-vistas" role="tablist" aria-label="Estado de la lista de espera" style={{ marginLeft: 0 }}>
          {([
            { k: 'activas', label: `Activas ${conteo.esperando + conteo.avisado}` },
            { k: 'esperando', label: `Esperando ${conteo.esperando}` },
            { k: 'avisado', label: `Avisadas ${conteo.avisado}` },
            { k: 'todas', label: 'Todas' },
          ] as { k: FiltroEstado; label: string }[]).map((f) => (
            <button key={f.k} type="button" role="tab" aria-selected={filtro === f.k} aria-pressed={filtro === f.k} onClick={() => setFiltro(f.k)}>{f.label}</button>
          ))}
        </div>
        <div style={{ flex: 1 }} />
        <input className="ag-campo" style={{ width: isMobile ? '100%' : 240, flexShrink: 0 }} placeholder="Buscar por nombre o teléfono" aria-label="Buscar" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      </div>

      <div className="ag-tabla-lienzo">
        {/* `data-demo` va en la lista: el paso del recorrido habla de quien esta apuntado. */}
        {visibles.length === 0 ? (
          <div data-demo="espera-lista" className="ag-vacio" style={{ padding: 48, textAlign: 'center' }}>Nadie en esta vista.</div>
        ) : (
          <div data-demo="espera-lista">
            {visibles.map((item) => {
              const prof = item.profesional_id ? profMap.get(item.profesional_id) : null;
              const cerrada = item.estado === 'resuelta' || item.estado === 'cancelada';
              const niv = nivelParaPrioridad(item.prioridad);
              const queQuiere = [
                item.servicio_id ? srvMap.get(item.servicio_id) : 'Cualquier servicio',
                prof ? `con ${prof.nombre.split(' ')[0]}` : null,
                FRANJA_LABEL[item.franja] || 'Cualquier hora',
              ].filter(Boolean).join(' · ');
              const apuntada = parseISO(item.created_at);
              const dias = differenceInCalendarDays(new Date(), apuntada);
              const lleva = dias === 0 ? 'Hoy' : dias === 1 ? '1 día' : `${dias} días`;
              const cuando = [
                niv?.nombre,
                `Apuntada el ${format(apuntada, "d MMM 'a las' HH:mm", { locale: es })}`,
                item.telefono,
                item.estado === 'avisado' && item.avisado_at ? `Avisada el ${format(parseISO(item.avisado_at), "d MMM 'a las' HH:mm", { locale: es })}` : null,
                item.estado === 'resuelta' ? 'Resuelta' : null,
                item.estado === 'cancelada' ? 'Cancelada' : null,
              ].filter(Boolean).join(' · ');
              return (
                <div key={item.id} className="ag-espera-fila" data-cerrada={cerrada ? 'si' : 'no'}>
                  <div className="ag-espera-datos">
                    <strong>{item.nombre || 'Sin nombre'}</strong>
                    <b>{queQuiere}</b>
                    {item.nota ? <em>{item.nota}</em> : null}
                    <span>{cuando}</span>
                  </div>
                  {!cerrada ? <div className="ag-espera-lleva"><b>{lleva}</b><span>{dias === 0 ? 'apuntada' : 'esperando'}</span></div> : null}
                  {!cerrada ? (
                    <div className="ag-espera-acciones" data-demo="espera-acciones">
                      {item.telefono ? <button type="button" className="ag-mini" onClick={() => abrirWhatsApp(item.telefono)}>WhatsApp</button> : null}
                      <button type="button" className="ag-mini" data-principal="si" onClick={() => agendar(item)}>Agendar</button>
                      <button
                        type="button" className="ag-boton ag-boton-icono" aria-label={`Más acciones de ${item.nombre || 'esta persona'}`} aria-haspopup="menu" aria-expanded={menu?.id === item.id}
                        onClick={(e) => setMenu(menu?.id === item.id ? null : { id: item.id, ancla: e.currentTarget })}
                      >···</button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {fallo ? <div className="ag-aviso" data-error="si" role="alert"><span>{fallo}</span></div> : null}

      {/* Lo que no es lo de cada dia, a un gesto: la fila se queda con lo que se hace siempre. */}
      {menu ? (() => {
        const item = items.find((i) => i.id === menu.id);
        if (!item) return null;
        const y = (accion: () => void) => () => { setMenu(null); accion(); };
        return (
          <Flotante abierto ancla={menu.ancla} alinear="derecha" ancho={220} onCerrar={() => setMenu(null)} etiqueta="Más acciones">
            <button type="button" className="ag-opcion" onClick={y(() => ajustarPrioridad(item, 1))}>Subir prioridad</button>
            <button type="button" className="ag-opcion" onClick={y(() => ajustarPrioridad(item, -1))}>Bajar prioridad</button>
            {item.estado === 'esperando' ? <button type="button" className="ag-opcion" onClick={y(() => marcarAvisado(item))}>Marcar avisada</button> : null}
            <button type="button" className="ag-opcion" onClick={y(() => marcarResuelta(item))}>Marcar resuelta</button>
            <div className="ag-separador" />
            <button type="button" className="ag-opcion" data-peligro="si" onClick={y(() => quitar(item))}>Quitar de la lista</button>
          </Flotante>
        );
      })() : null}

      {showAdd && (
        <AddModal
          negocioId={negocioId}
          servicios={servicios}
          profesionales={profesionales}
          clientes={clientes}
          onClose={() => setShowAdd(false)}
          onSaved={() => { setShowAdd(false); cargar(); }}
        />
      )}
      {showManualPanel && (
        <ManualPanel
          content={manualListaEspera}
          isMobile={isMobile}
          onClose={() => setShowManualPanel(false)}
        />
      )}
    </div>
  );
}

function iconBtn(color: string): React.CSSProperties {
  return { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, borderRadius: 9, border: `1px solid ${alfa(color, 0.2)}`, background: 'transparent' };
}

// ---------------------------------------------------------------------------
// Modal de alta
// ---------------------------------------------------------------------------
function AddModal({ negocioId, servicios, profesionales, clientes, onClose, onSaved }: {
  negocioId: string;
  servicios: Servicio[];
  profesionales: Profesional[];
  clientes: Cliente[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [clienteId, setClienteId] = useState('');
  const [servicioId, setServicioId] = useState('');
  const [profesionalId, setProfesionalId] = useState('');
  const [franja, setFranja] = useState<'manana' | 'tarde' | 'cualquiera'>('cualquiera');
  const [nota, setNota] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const q = nombre.trim().toLowerCase();
  const matchesClientes = q && !clienteId
    ? clientes.filter(c => c.nombre.toLowerCase().includes(q) || (c.telefono || '').includes(nombre.trim())).slice(0, 6)
    : [];

  const guardar = async () => {
    setErr('');
    if (!nombre.trim()) { setErr('Indica al menos el nombre.'); return; }
    setSaving(true);
    const { error } = await supabase.from('lista_espera').insert({
      negocio_id: negocioId,
      cliente_id: clienteId || null,
      nombre: nombre.trim(),
      telefono: telefono.trim() || null,
      servicio_id: servicioId || null,
      profesional_id: profesionalId || null,
      franja,
      nota: nota.trim() || null,
      estado: 'esperando',
    });
    setSaving(false);
    if (error) { setErr(mensajeDeError(error, 'No se pudo guardar en la lista de espera.')); return; }
    onSaved();
  };

  const labelStyle: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, color: T.textSec, marginBottom: 5 };

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: DESIGN_TOKENS.overlayHi, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 16, animation: 'leFade 0.2s ease both' }}>
      <div className="m-flotante" onClick={e => e.stopPropagation()} style={{ width: 460, maxWidth: '100%', maxHeight: 'calc(90vh / var(--mecha-zoom, 1))', overflowY: 'auto', background: T.panel, borderRadius: 18, padding: 24, boxShadow: '0 24px 60px rgba(28,24,20,0.25)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: T.text, margin: 0 }}>Añadir a la lista de espera</h2>
          <button className="le-btn" onClick={onClose} style={{ ...iconBtn(T.textTer), border: 'none' }}><Icon name="x" size={18} color={T.textSec} /></button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={labelStyle}>Cliente *</label>
            <div style={{ position: 'relative' }}>
              <STextInput value={nombre} onChange={(v) => { setNombre(v); setClienteId(''); }} placeholder="Busca por nombre o teléfono, o escribe uno nuevo" leadingIcon="search" />
              {matchesClientes.length > 0 && (
                <div className="m-flotante" style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, background: T.panel, border: `1px solid ${T.borderHi}`, borderRadius: 10, boxShadow: '0 16px 40px rgba(28,24,20,0.18)', padding: 4, zIndex: 60, maxHeight: 220, overflowY: 'auto' }}>
                  {matchesClientes.map(c => (
                    <button key={c.id} className="le-opt" onClick={() => { setClienteId(c.id); setNombre(c.nombre); setTelefono(c.telefono || ''); }}
                      style={{ width: '100%', textAlign: 'left', padding: '8px 10px', borderRadius: 7, background: 'transparent', border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 1 }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{c.nombre}</span>
                      {c.telefono && <span style={{ fontSize: 11, color: T.textTer }}>{c.telefono}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {clienteId ? (
              <div style={{ marginTop: 6, fontSize: 11.5, color: T.success, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                Cliente existente
                <button className="le-btn" onClick={() => setClienteId('')} style={{ border: 'none', background: 'transparent', color: T.textTer, fontSize: 11, cursor: 'pointer', textDecoration: 'underline', padding: 0 }}>cambiar</button>
              </div>
            ) : nombre.trim() ? (
              <div style={{ marginTop: 6, fontSize: 11.5, color: T.textTer }}>Se añadirá como cliente nuevo</div>
            ) : null}
          </div>
          <div>
            <label style={labelStyle}>Teléfono</label>
            <PhoneInput value={telefono} onChange={(e164) => setTelefono(e164)} placeholder="600 000 000" />
          </div>
          <div>
            <label style={labelStyle}>Servicio</label>
            <SSelect
              value={servicioId}
              onChange={setServicioId}
              width="100%"
              placeholder="Cualquier servicio"
              options={[{ value: '', label: 'Cualquier servicio' }, ...servicios.map(s => ({ value: String(s.id), label: s.nombre }))]}
            />
          </div>
          <div>
            <label style={labelStyle}>Profesional preferido</label>
            <SSelect
              value={profesionalId}
              onChange={setProfesionalId}
              width="100%"
              placeholder="Cualquier profesional"
              options={[{ value: '', label: 'Cualquier profesional' }, ...profesionales.map(p => ({ value: String(p.id), label: p.nombre }))]}
            />
          </div>
          <div>
            <label style={labelStyle}>Franja preferida</label>
            <div style={{ display: 'flex', gap: 8 }}>
              {(['manana', 'tarde', 'cualquiera'] as const).map(f => (
                <button key={f} className={franja === f ? "le-chip is-active" : "le-chip"} onClick={() => setFranja(f)} style={{
                  flex: 1, padding: '9px 0', borderRadius: 9, fontSize: 13, fontWeight: 600,
                  border: `1.5px solid ${franja === f ? T.primary : T.border}`, background: franja === f ? T.primary : T.card, color: franja === f ? DESIGN_TOKENS.onPrimary : T.textSec,
                }}>{FRANJA_LABEL[f]}</button>
              ))}
            </div>
          </div>
          <div>
            <label style={labelStyle}>Nota</label>
            <div style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, boxSizing: 'border-box' }}>
              <textarea value={nota} onChange={e => setNota(e.target.value)} placeholder="Disponibilidad, preferencias…" rows={2}
                style={{ width: '100%', padding: '10px 12px', background: 'transparent', border: 'none', outline: 'none', resize: 'vertical', color: T.text, fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box', display: 'block' }} />
            </div>
          </div>
        </div>

        {err && <div style={{ marginTop: 12, fontSize: 13, color: T.danger }}>{err}</div>}

        <button className="le-btn" onClick={guardar} disabled={saving} style={{ width: '100%', marginTop: 18, padding: '13px', borderRadius: 11, border: 'none', background: T.primary, color: DESIGN_TOKENS.onPrimary, fontSize: 15, fontWeight: 700, opacity: saving ? 0.6 : 1 }}>
          {saving ? 'Guardando…' : 'Añadir a la lista'}
        </button>
      </div>
    </div>
  );
}

export default withPlanGate(withClientDataGate(ListaEsperaScreen, 'Lista de espera'), 'lista_espera');
