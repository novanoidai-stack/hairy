// Campanas: lo que conviene hacer ahora y lo que ya ha pasado. El formulario de cuatro bloques
// vive en una hoja y solo aparece cuando se va a usar.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { can } from '@/lib/permissions';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import {
  cancelarCampana, contarSegmento, crearYEncolarCampana, listarCampanas, personalizarPreview,
  type Campana, type CampanaCanal, type SegmentoCriterios,
} from '@/lib/campanas';
import { enlaceWhatsapp } from '@/lib/clientes/mensajes';
import { telefonoLegible } from '@/lib/clientes/telefono';
import { registrarContacto } from '@/lib/datos/contactos';
import { usePerfil } from '@/lib/hooks/usePerfil';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { manualCampanas } from '@/lib/manuals/campanas';
import { supabase } from '@/lib/supabase';
import { Boton, Campo, Estilos, Hoja, Icono, Opciones, ProveedorTostadas, Seccion, useTostada } from '@/components/clientes/kit.web';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { withPlanGate, usePlan } from '@/components/PlanGateOverlay';
import { HistorialMensajes } from '@/components/campanas/HistorialMensajes.web';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

type Plantilla = { titulo: string; desc: string; seg: SegmentoCriterios; nombre: string; mensaje: string };

const PLANTILLAS: Plantilla[] = [
  { titulo: voz('Reactivar a las dormidas', 'Reactivar a los dormidos'), desc: 'Llevan 60 días o más sin venir', seg: { inactividad_dias: 60 }, nombre: voz('Reactivar dormidas', 'Reactivar dormidos'), mensaje: 'Hola {nombre}, hace tiempo que no te vemos. ¿Te busco un hueco esta semana?' },
  { titulo: voz('Premiar a las mejores', 'Premiar a los mejores'), desc: 'Cinco visitas o más y buen ticket', seg: { min_ticket: 40, min_visitas: 5 }, nombre: voz('Gracias a las mejores', 'Gracias a los mejores'), mensaje: 'Hola {nombre}, gracias por tu confianza. Te invitamos a un extra en tu próxima visita.' },
  { titulo: 'Difundir una oferta', desc: 'Toda tu clientela con teléfono', seg: {}, nombre: 'Oferta del mes', mensaje: 'Hola {nombre}, este mes tenemos una promoción especial. Escríbenos para reservar tu cita.' },
];

const ESTADO: Record<Campana['estado'], string> = { borrador: 'Borrador', encolada: 'En cola', enviando: 'Enviando', enviada: 'Enviada', cancelada: 'Cancelada' };

function resumirSegmento(seg: SegmentoCriterios): string {
  const p: string[] = [];
  if (seg.inactividad_dias) p.push(`${seg.inactividad_dias} días o más sin venir`);
  if (seg.min_visitas) p.push(`${seg.min_visitas} visitas o más`);
  if (seg.min_ticket) p.push(`ticket de ${seg.min_ticket} € o más`);
  if (seg.etiqueta) p.push(`etiqueta «${seg.etiqueta}»`);
  return p.length ? p.join(', ') : 'Toda tu clientela con contacto';
}

function Componer({ inicial, ejemplo, salon, onCerrar, onHecha }: { inicial: Plantilla | null; ejemplo: string; salon: string; onCerrar: () => void; onHecha: (c: Campana) => void }) {
  const [nombre, setNombre] = useState(inicial?.nombre ?? '');
  const [canal, setCanal] = useState<CampanaCanal>('whatsapp');
  const [mensaje, setMensaje] = useState(inicial?.mensaje ?? '');
  const [seg, setSeg] = useState<SegmentoCriterios>(inicial?.seg ?? {});
  const [conteo, setConteo] = useState<number | null>(null);
  const [contando, setContando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (reloj.current) clearTimeout(reloj.current);
    setContando(true);
    reloj.current = setTimeout(async () => {
      try { setConteo(await contarSegmento(canal, seg)); setError(''); }
      catch (e) { reportarError(e, { origen: 'app', tipo: 'operativo' }); setError(mensajeDeError(e, 'No se ha podido contar.')); setConteo(null); }
      finally { setContando(false); }
    }, 300);
    return () => { if (reloj.current) clearTimeout(reloj.current); };
  }, [canal, seg]);

  const numero = (k: keyof SegmentoCriterios) => (e: React.ChangeEvent<HTMLInputElement>) => setSeg((p) => ({ ...p, [k]: e.target.value === '' ? undefined : Number(e.target.value) }));
  const listo = !!nombre.trim() && !!mensaje.trim() && (conteo ?? 0) > 0 && !guardando;

  async function poner() {
    setGuardando(true);
    setError('');
    try {
      onHecha(await crearYEncolarCampana(nombre.trim(), canal, mensaje, seg));
    } catch (e) {
      reportarError(e, { origen: 'app', tipo: 'operativo' });
      setError(mensajeDeError(e, 'No se ha podido poner en cola.'));
      setGuardando(false);
    }
  }

  return (
    <Hoja
      titulo="Nueva campaña"
      onCerrar={onCerrar}
      bloqueada={guardando}
      pie={(
        <>
          <span className="mc-empuja mc-segundo" aria-live="polite">{contando ? 'Contando…' : conteo === null ? '' : `${conteo} ${conteo === 1 ? voz('clienta', 'cliente') : voz('clientas', 'clientes')}`}</span>
          <Boton tipo="primario" onClick={() => void poner()} disabled={!listo}>{guardando ? 'Guardando…' : 'Poner en cola'}</Boton>
        </>
      )}
    >
      <Campo etiqueta="Nombre, solo para ti"><input className="mc-entrada" value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo>
      <div className="mc-campo">
        <span className="mc-etiqueta">Por dónde</span>
        <Opciones valor={canal} opciones={[{ id: 'whatsapp' as CampanaCanal, etiqueta: 'WhatsApp' }, { id: 'email' as CampanaCanal, etiqueta: 'Correo' }]} onCambio={(v) => { if (v) setCanal(v); }} etiqueta="Canal" />
      </div>
      <div data-demo="campanas-segmento">
        <div className="mc-dos-campos">
          <Campo etiqueta="Días sin venir"><input className="mc-entrada" inputMode="numeric" value={seg.inactividad_dias ?? ''} onChange={numero('inactividad_dias')} /></Campo>
          <Campo etiqueta="Visitas mínimas"><input className="mc-entrada" inputMode="numeric" value={seg.min_visitas ?? ''} onChange={numero('min_visitas')} /></Campo>
        </div>
        <div className="mc-dos-campos">
          <Campo etiqueta="Ticket medio desde (€)"><input className="mc-entrada" inputMode="numeric" value={seg.min_ticket ?? ''} onChange={numero('min_ticket')} /></Campo>
          <Campo etiqueta="Etiqueta"><input className="mc-entrada" value={seg.etiqueta ?? ''} onChange={(e) => setSeg((p) => ({ ...p, etiqueta: e.target.value || undefined }))} /></Campo>
        </div>
        <p className="mc-segundo" style={{ marginTop: 8, fontSize: 13 }}>{resumirSegmento(seg)}</p>
      </div>
      <Campo etiqueta="Mensaje" ayuda={voz('{nombre} se cambia por el nombre de cada clienta.', '{nombre} se cambia por el nombre de cada cliente.')}>
        <textarea className="mc-entrada" rows={4} value={mensaje} onChange={(e) => setMensaje(e.target.value)} placeholder="Hola {nombre}, …" />
      </Campo>
      {mensaje.trim() ? (
        <div className="mc-campo">
          <span className="mc-etiqueta">Así le llega · {salon}</span>
          <div className="mc-burbuja-previa">{personalizarPreview(mensaje, ejemplo)}</div>
        </div>
      ) : null}
      {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
    </Hoja>
  );
}

type Destinataria = { id: string; cliente_id: string | null; nombre: string | null; contacto: string; mensaje_final: string; estado: string };

function Detalle({ campana, negocioId, onCerrar, onCancelada }: { campana: Campana; negocioId: string; onCerrar: () => void; onCancelada: () => void }) {
  const avisar = useTostada();
  const [hechas, setHechas] = useState<Set<string>>(new Set());
  const lista = useQuery({
    queryKey: ['campana_destinatarios', negocioId, campana.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('campana_destinatarios').select('id, cliente_id, nombre, contacto, mensaje_final, estado').eq('campana_id', campana.id).order('nombre').limit(1000);
      if (error) throw error;
      return (data ?? []) as Destinataria[];
    },
  });
  const filas = lista.data ?? [];
  const n = (e: string) => filas.filter((d) => d.estado === e).length;
  const pendientes = n('pendiente');
  const cancelable = campana.estado === 'borrador' || campana.estado === 'encolada';

  async function cancelar() {
    try { await cancelarCampana(campana.id); onCancelada(); }
    catch (e) { reportarError(e, { origen: 'app', tipo: 'operativo' }); avisar({ texto: mensajeDeError(e, 'No se ha podido cancelar.') }); }
  }

  return (
    <Hoja
      ancha
      titulo={campana.nombre}
      subtitulo={`${ESTADO[campana.estado]} · ${campana.canal === 'email' ? 'Correo' : 'WhatsApp'}`}
      onCerrar={onCerrar}
      pie={cancelable ? <Boton tipo="peligro-texto" className="mc-empuja" onClick={() => void cancelar()}>Cancelar campaña</Boton> : undefined}
    >
      <div className="mc-burbuja-previa" style={{ marginTop: 4 }}>{campana.mensaje}</div>
      <p className="mc-segundo" style={{ marginTop: 10, fontSize: 13 }}>{resumirSegmento(campana.segmento)}</p>
      <p style={{ marginTop: 14 }}><span className="mc-cifra">{n('enviado')}</span> <span className="mc-segundo">enviados de {filas.length || campana.total_destinatarios}{n('error') ? ` · ${n('error')} con error` : ''}</span></p>
      {pendientes > 0 && campana.canal === 'whatsapp' ? <p className="mc-segundo" style={{ marginTop: 4, fontSize: 13 }}>Quedan {pendientes} pendientes. Si no quieres esperar, puedes mandarlos tú una a una.</p> : null}
      <div style={{ marginTop: 10 }}>
        {filas.slice(0, 200).map((d) => {
          const enlace = campana.canal === 'whatsapp' ? enlaceWhatsapp(d.contacto, d.mensaje_final) : `mailto:${d.contacto}?body=${encodeURIComponent(d.mensaje_final)}`;
          return (
            <div key={d.id} className="mc-recordar">
              <span className="mc-recordar-texto"><strong>{d.nombre || 'Sin nombre'}</strong><span>{telefonoLegible(d.contacto) || d.contacto}</span></span>
              {d.estado === 'pendiente' && enlace ? (
                hechas.has(d.id) ? <span className="mc-segundo" style={{ fontSize: 13 }}>Abierto</span> : (
                  <a
                    className="mc-btn mc-btn-secundario mc-btn-pequeno"
                    href={enlace}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => {
                      setHechas((p) => new Set(p).add(d.id));
                      if (d.cliente_id) void registrarContacto(negocioId, { clienteId: d.cliente_id, motivo: 'campana', canal: campana.canal === 'email' ? 'email' : 'whatsapp', nota: d.mensaje_final }).catch((e) => reportarError(e, { origen: 'app', tipo: 'operativo' }));
                    }}
                  >Abrir</a>
                )
              ) : <span className="mc-segundo" style={{ fontSize: 13 }}>{d.estado === 'enviado' ? 'Enviado' : d.estado === 'error' ? 'Error' : d.estado === 'descartado' ? 'Descartado' : 'Pendiente'}</span>}
            </div>
          );
        })}
      </div>
    </Hoja>
  );
}

function Pantalla() {
  const router = useRouter();
  const { isMobile } = useResponsive();
  const perfil = usePerfil();
  const plan = usePlan('campanas');
  const gestor = perfil === undefined ? null : can(perfil, 'informes.ver');
  const puede = plan.permitido;
  const negocioId = perfil?.negocio_id ?? '';
  const avisar = useTostada();

  const [campanas, setCampanas] = useState<Campana[]>([]);
  const [conteos, setConteos] = useState<Record<string, number>>({});
  const [componer, setComponer] = useState<{ plantilla: Plantilla | null } | null>(null);
  const [detalle, setDetalle] = useState<Campana | null>(null);
  const [manual, setManual] = useState(false);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try { setCampanas(await listarCampanas()); } catch (e) { setError(mensajeDeError(e, 'No se han podido cargar las campañas.')); }
  }, []);

  useEffect(() => { if (gestor && puede) void cargar(); }, [gestor, puede, cargar]);

  useEffect(() => {
    if (!gestor || !puede) return;
    let vivo = true;
    void Promise.all(PLANTILLAS.map((p) => contarSegmento('whatsapp', p.seg).then((n) => [p.titulo, n] as const).catch(() => [p.titulo, -1] as const)))
      .then((r) => { if (vivo) setConteos(Object.fromEntries(r)); });
    return () => { vivo = false; };
  }, [gestor, puede, campanas.length]);

  const ejemplo = useMemo(() => (perfil?.nombre ?? 'Ana').split(' ')[0] || 'Ana', [perfil]);
  const salon = perfil?.nombre_negocio || local('Tu salón');

  if (gestor === false) {
    return <div className="mc mc-pantalla"><Estilos /><p className="mc-pista">{local('Las campañas las gestiona la dirección del salón.')}</p></div>;
  }

  return (
    <div className="mc mc-pantalla">
      <Estilos />
      <div className="mc-pagina">
        <div className="mc-pagina-dentro">
          <div className="mc-pagina-cabeza">
            <div>
              <button type="button" className="mc-volver" onClick={() => router.replace('/(tabs)/salon' as never)}><Icono nombre="atras" /> {local('Salón')}</button>
              <h1>Campañas</h1>
            </div>
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              {!isMobile ? <Boton tipo="texto" onClick={() => setManual(true)}>Ayuda</Boton> : null}
              {puede ? <Boton tipo="primario" data-demo-abrir="campanas-segmento" onClick={() => setComponer({ plantilla: null })}>Nueva campaña</Boton> : null}
            </div>
          </div>
          {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}

          {!plan.cargando && !puede ? <p className="mc-segundo" style={{ marginTop: 16 }}>{local('Las campañas entran en el plan Estudio. Con tu plan puedes ver aquí todo lo que tu salón ha enviado.')}</p> : null}

          {puede ? (
            <Seccion titulo="Qué puedes hacer">
              <div data-demo="campanas-plantillas">
                {PLANTILLAS.map((p) => {
                  const n = conteos[p.titulo];
                  return (
                    <div key={p.titulo} className="mc-recordar">
                      <button type="button" className="mc-recordar-texto" onClick={() => setComponer({ plantilla: p })}>
                        <strong>{p.titulo}</strong>
                        <span>{p.desc}</span>
                      </button>
                      {n === undefined || n < 0 ? null : <span className="mc-segundo" style={{ fontSize: 13 }}>{n} {n === 1 ? voz('clienta', 'cliente') : voz('clientas', 'clientes')}</span>}
                      <Boton pequeno onClick={() => setComponer({ plantilla: p })}>Preparar</Boton>
                    </div>
                  );
                })}
              </div>
            </Seccion>
          ) : null}

          {puede ? (
            <Seccion titulo="Qué ha pasado">
              {campanas.length === 0 ? <p className="mc-segundo" style={{ padding: '12px 0' }}>Aún no has preparado ninguna campaña.</p> : null}
              {campanas.map((c) => (
                <button key={c.id} type="button" className="mc-visita" onClick={() => setDetalle(c)}>
                  <span className="mc-visita-fecha">{new Date(c.encolada_en ?? c.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span>
                  <span className="mc-visita-texto"><strong>{c.nombre}</strong><span>{c.total_destinatarios} {c.total_destinatarios === 1 ? voz('clienta', 'cliente') : voz('clientas', 'clientes')} · {c.canal === 'email' ? 'Correo' : 'WhatsApp'}</span></span>
                  <span className="mc-segundo" style={{ fontSize: 13, flexShrink: 0 }}>{ESTADO[c.estado]}</span>
                </button>
              ))}
            </Seccion>
          ) : null}

          <Seccion titulo={local('Lo que ha salido del salón')}>
            <HistorialMensajes isMobile={isMobile} />
          </Seccion>
        </div>
      </div>

      {componer ? (
        <Componer
          inicial={componer.plantilla}
          ejemplo={ejemplo}
          salon={salon}
          onCerrar={() => setComponer(null)}
          onHecha={(c) => { setComponer(null); avisar({ texto: voz(`En cola: ${c.total_destinatarios} clientas`, `En cola: ${c.total_destinatarios} clientes`) }); void cargar(); }}
        />
      ) : null}
      {detalle ? <Detalle campana={detalle} negocioId={negocioId} onCerrar={() => setDetalle(null)} onCancelada={() => { setDetalle(null); avisar({ texto: 'Campaña cancelada' }); void cargar(); }} /> : null}
      {manual ? <ManualPanel content={manualCampanas} isMobile={isMobile} onClose={() => setManual(false)} /> : null}
    </div>
  );
}

function CampanasScreen() {
  return <ProveedorTostadas><Pantalla /></ProveedorTostadas>;
}

export default withPlanGate(CampanasScreen, 'recordatorios');
