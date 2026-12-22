// Mensajes: vive dentro de Clientes. A la izquierda los hilos; a la derecha el hilo abierto.
// Antes era una lista de tarjetas y un modal encima.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { withClientDataGate } from '@/components/PrivacyGateOverlay';
import { Banda, Boton, Estilos, Icono, Pista, ProveedorTostadas, useTostada } from '@/components/clientes/kit.web';
import { NavClientes } from '@/components/clientes/NavClientes.web';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { BloqueRenderer, type AccionEstado } from '@/components/chispa/BloqueRenderer.web';
import {
  apuntarRespuesta, cargarConversaciones, cargarMensajes, marcarEstado, marcarLeida, responderConversacion, TIPO_META,
  type Conversacion, type MensajeConversacion,
} from '@/lib/bandeja';
import { ejecutarAccion } from '@/lib/chispaOps';
import { normalizarRespuesta, type Bloque } from '@/lib/chispaBloques';
import { buscar, indexar } from '@/lib/clientes/busqueda';
import { enlaceWhatsapp } from '@/lib/clientes/mensajes';
import { telefonoLegible } from '@/lib/clientes/telefono';
import { triaje } from '@/lib/clientes/triaje';
import { mensajeDeError } from '@/lib/errores';
import { useAyudaIA } from '@/lib/hooks/useAyudaIA';
import { usePerfil } from '@/lib/hooks/usePerfil';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { manualBandeja } from '@/lib/manuals/bandeja';
import { eur } from '@/lib/presupuestos';
import { supabase } from '@/lib/supabase';
import { useModulo } from '@/lib/negocio/usePerfil';
import { local } from '@/lib/negocio/local';

const claveBorrador = (id: string) => `mecha-borrador-${id}`;
const leerBorrador = (id: string) => { try { return localStorage.getItem(claveBorrador(id)) ?? ''; } catch { return ''; } };
const escribirBorrador = (id: string, t: string) => { try { if (t) localStorage.setItem(claveBorrador(id), t); else localStorage.removeItem(claveBorrador(id)); } catch { /* sin almacenamiento no hay borrador */ } };

function origenTexto(c: Conversacion) {
  return c.origen === 'presupuesto' && c.presupuestos ? `Presupuesto P-${c.presupuestos.numero}` : 'Página de contacto';
}

function Hilo({ conv, onVolver, onEstado }: { conv: Conversacion; onVolver?: () => void; onEstado: (e: 'abierta' | 'resuelta') => void }) {
  const router = useRouter();
  const conPresupuestos = useModulo('presupuestos');
  const avisar = useTostada();
  const [mensajes, setMensajes] = useState<MensajeConversacion[]>([]);
  const [cargando, setCargando] = useState(true);
  // El borrador se guarda solo, en este navegador. Antes se metia en el hilo con «[BORRADOR]» delante,
  // y presupuesto_publico devuelve todos los mensajes: la clienta lo veia en su pagina.
  const [respuesta, setRespuesta] = useState(() => leerBorrador(conv.id));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const fin = useRef<HTMLDivElement>(null);

  const ia = useAyudaIA();
  const [propuesta, setPropuesta] = useState<Bloque | null>(null);
  const [estadoAccion, setEstadoAccion] = useState<AccionEstado>('pendiente');
  const [preparando, setPreparando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [m] = await Promise.all([cargarMensajes(conv.id), marcarLeida(conv.id)]);
      setMensajes(m);
    } catch (e) { setError(mensajeDeError(e)); } finally { setCargando(false); }
  }, [conv.id]);

  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => { fin.current?.scrollIntoView({ block: 'end' }); }, [mensajes.length]);
  useEffect(() => { escribirBorrador(conv.id, respuesta); }, [conv.id, respuesta]);

  useEffect(() => {
    if (ia.estado.tipo !== 'listo') return;
    const t = ia.estado.bloques.filter((b): b is Extract<Bloque, { tipo: 'texto' }> => b.tipo === 'texto').map((b) => b.texto).join('\n\n');
    if (t) setRespuesta(t);
  }, [ia.estado]);

  const tema = useMemo(() => triaje(mensajes.filter((m) => m.autor === 'cliente').map((m) => m.cuerpo)), [mensajes]);
  const historia = () => mensajes.map((m) => `${m.autor}: ${m.cuerpo}`).join('\n');

  const sugerir = () => { if (mensajes.length) void ia.analizar(local`El cliente ${conv.contacto_nombre} escribió esto:\n${historia()}\nPropón una respuesta educada y breve desde el salón.`); };

  async function preparar(tipo: 'cita' | 'presupuesto') {
    setPreparando(true);
    setPropuesta(null);
    setEstadoAccion('pendiente');
    setError('');
    try {
      const { data, error: e } = await supabase.functions.invoke('agenda-asistente', {
        body: {
          mensajes: [{ role: 'user', content: `Analiza esta conversación con ${conv.contacto_nombre}. Genera un bloque de acción de tipo '${tipo === 'cita' ? 'crear_cita' : 'crear_presupuesto'}' con los datos que puedas extraer. Si faltan datos, usa valores por defecto lógicos.\nConversación:\n${historia()}` }],
          tarea: 'accion',
          superficie: 'bandeja',
        },
      });
      if (e) { setError('No se ha podido preparar ahora mismo. Vuelve a probar.'); return; }
      const accion = normalizarRespuesta(data).find((b) => b.tipo === 'accion');
      if (accion) setPropuesta(accion);
      else setError(`No hay datos suficientes en el hilo para preparar ${tipo === 'cita' ? 'la cita' : 'el presupuesto'}. Créalo a mano.`);
    } catch (e) { setError(mensajeDeError(e)); } finally { setPreparando(false); }
  }

  async function confirmar() {
    if (!propuesta || propuesta.tipo !== 'accion') return;
    setEstadoAccion('aplicando');
    try {
      const { getUserProfile } = await import('@/lib/auth');
      const p = await getUserProfile();
      const r = await ejecutarAccion(propuesta.accion, p?.id || '');
      if (r.ok) setEstadoAccion('aplicada');
      else { setEstadoAccion('pendiente'); setError(r.error); }
    } catch (e) { setEstadoAccion('pendiente'); setError(mensajeDeError(e)); }
  }

  async function enviarCorreo() {
    if (!respuesta.trim()) { setError('Escribe tu respuesta.'); return; }
    setEnviando(true);
    setError('');
    try {
      await responderConversacion(conv.id, respuesta);
      setRespuesta('');
      await cargar();
    } catch (e) { setError(mensajeDeError(e)); } finally { setEnviando(false); }
  }

  async function porWhatsapp() {
    const t = respuesta;
    setRespuesta('');
    try { await apuntarRespuesta(conv.id, t); await cargar(); } catch (e) { setError(mensajeDeError(e, 'Se ha abierto WhatsApp, pero no se ha apuntado en el hilo.')); }
  }

  async function cambiarEstado() {
    const nuevo = conv.estado === 'abierta' ? 'resuelta' : 'abierta';
    try {
      await marcarEstado(conv.id, nuevo);
      onEstado(nuevo);
      avisar({ texto: nuevo === 'resuelta' ? 'Marcada como resuelta' : 'Reabierta' });
    } catch (e) { setError(mensajeDeError(e)); }
  }

  const whatsapp = enlaceWhatsapp(conv.contacto_telefono, respuesta);
  const tieneCorreo = !!conv.contacto_email || !!conv.cliente_id;
  const contacto = [origenTexto(conv), telefonoLegible(conv.contacto_telefono), conv.contacto_email, tema].filter(Boolean) as string[];

  return (
    <div className="mc-conversacion">
      <div className="mc-conversacion-cabeza">
        <div style={{ minWidth: 0 }}>
          {onVolver ? <button type="button" className="mc-volver" onClick={onVolver}><Icono nombre="atras" /> Mensajes</button> : null}
          <h2>{conv.contacto_nombre || 'Sin nombre'}</h2>
          <p>{contacto.length ? contacto.map((t, i) => <span key={t} className="mc-trozo">{t}{i < contacto.length - 1 ? ' · ' : ''}</span>) : 'Sin datos de contacto'}</p>
        </div>
        <div className="mc-conversacion-acciones">
          {conv.cliente_id ? <Boton tipo="texto" pequeno onClick={() => router.push(`/(tabs)/clientes?clienteId=${conv.cliente_id}` as never)}>Ver ficha</Boton> : null}
          <Boton pequeno onClick={() => void cambiarEstado()}>{conv.estado === 'abierta' ? 'Resolver' : 'Reabrir'}</Boton>
        </div>
      </div>

      {conv.presupuestos ? (
        <div style={{ padding: '10px 24px 0' }}>
          <Banda>
            <span style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
              Presupuesto P-{conv.presupuestos.numero} · {eur(conv.presupuestos.total_cents)}
              <button type="button" className="mc-enlace" onClick={() => router.push('/(tabs)/presupuestos' as never)}>Abrir</button>
            </span>
          </Banda>
        </div>
      ) : null}

      <div className="mc-burbujas">
        {cargando ? <p className="mc-segundo">Cargando…</p> : null}
        {!cargando && mensajes.length === 0 ? <p className="mc-segundo">Sin mensajes.</p> : null}
        {mensajes.map((m) => {
          const nuestro = m.autor === 'salon';
          return (
            <div key={m.id} style={{ display: 'contents' }}>
              <div className={`mc-burbuja ${nuestro ? 'mc-burbuja-nuestra' : 'mc-burbuja-suya'}`}>
                {!nuestro && m.tipo !== 'mensaje' ? <span className="mc-burbuja-tipo">{TIPO_META[m.tipo].label}</span> : null}
                {m.cuerpo}
              </div>
              <span className={`mc-burbuja-pie${nuestro ? ' nuestro' : ''}`}>{formatDistanceToNow(parseISO(m.created_at), { locale: es, addSuffix: true })}</span>
            </div>
          );
        })}
        <div ref={fin} />
      </div>

      <div className="mc-responder">
        {propuesta ? <div style={{ marginBottom: 10 }}><BloqueRenderer bloque={propuesta} accionEstado={estadoAccion} onConfirmar={() => void confirmar()} onCancelar={() => setPropuesta(null)} /></div> : null}
        <textarea className="mc-entrada" rows={2} value={respuesta} onChange={(e) => setRespuesta(e.target.value)} placeholder="Escribe tu respuesta" aria-label="Tu respuesta" />
        {error ? <p className="mc-texto-error" style={{ marginTop: 6 }}>{error}</p> : null}
        <div className="mc-responder-fila">
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <button type="button" className="mc-enlace" onClick={sugerir} disabled={ia.estado.tipo === 'cargando'}>{ia.estado.tipo === 'cargando' ? 'Escribiendo…' : 'Sugerir respuesta'}</button>
            <button type="button" className="mc-enlace" onClick={() => void preparar('cita')} disabled={preparando}>Preparar cita</button>
            {conPresupuestos ? <button type="button" className="mc-enlace" onClick={() => void preparar('presupuesto')} disabled={preparando}>Preparar presupuesto</button> : null}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {whatsapp ? <a className={`mc-btn ${tieneCorreo ? 'mc-btn-secundario' : 'mc-btn-primario'}`} href={whatsapp} target="_blank" rel="noreferrer" onClick={() => { void porWhatsapp(); }}>Abrir WhatsApp</a> : null}
            {tieneCorreo ? <Boton tipo="primario" onClick={() => void enviarCorreo()} disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar por correo'}</Boton> : null}
            {!whatsapp && !tieneCorreo ? <span className="mc-segundo" style={{ fontSize: 13 }}>Sin teléfono ni correo para contestar</span> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

type Vista = 'abiertas' | 'todas' | 'ausencias';

// Si una clienta vuelve a escribir en una conversacion resuelta, la BD le quita el leido pero no la
// reabre. Mirando solo el estado, ese mensaje no saldria en la vista por defecto aunque el numero
// de arriba lo contara.
const pendiente = (c: Conversacion) => c.estado === 'abierta' || !c.leido_at;

function Pantalla() {
  const { isMobile } = useResponsive();
  const params = useLocalSearchParams<{ seccion?: string; conversacion?: string }>();
  const perfil = usePerfil();
  const [conversaciones, setConversaciones] = useState<Conversacion[]>([]);
  const [ausencias, setAusencias] = useState<any[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [vista, setVista] = useState<Vista>(params.seccion === 'solicitudes' ? 'ausencias' : 'abiertas');
  const [abierta, setAbierta] = useState<string | null>(params.conversacion ?? null);
  const [q, setQ] = useState('');
  const [manual, setManual] = useState(false);
  const negocioId = perfil?.negocio_id ?? null;

  useEffect(() => { setVista(params.seccion === 'solicitudes' ? 'ausencias' : 'abiertas'); }, [params.seccion]);
  useEffect(() => { if (params.conversacion) { setAbierta(params.conversacion); setVista('todas'); } }, [params.conversacion]);

  const cargarAusencias = useCallback(async () => {
    if (!negocioId) return;
    const { data, error: e } = await supabase.from('bloqueos_profesional').select('*, profesionales(nombre)').eq('negocio_id', negocioId).ilike('motivo', '[PENDIENTE]%');
    if (e) { setError(mensajeDeError(e)); return; }
    setAusencias(data ?? []);
  }, [negocioId]);

  const cargar = useCallback(async () => {
    if (!negocioId) return;
    try {
      setConversaciones(await cargarConversaciones(negocioId));
      await cargarAusencias();
    } catch (e) { setError(mensajeDeError(e)); } finally { setCargando(false); }
  }, [negocioId, cargarAusencias]);

  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));

  const sinLeer = conversaciones.filter((c) => !c.leido_at).length;
  const pendientes = conversaciones.filter(pendiente).length;
  const lista = useMemo(() => {
    // La que se esta leyendo se queda en la lista aunque al abrirla deje de estar pendiente.
    const base = vista === 'abiertas' ? conversaciones.filter((c) => pendiente(c) || c.id === abierta) : conversaciones;
    return buscar(base, q, (c) => indexar({ nombre: c.contacto_nombre, telefono: c.contacto_telefono, email: c.contacto_email }));
  }, [conversaciones, vista, q, abierta]);
  const conv = conversaciones.find((c) => c.id === abierta) ?? null;

  const abrir = (c: Conversacion) => {
    setAbierta(c.id);
    setConversaciones((p) => p.map((x) => (x.id === c.id ? { ...x, leido_at: x.leido_at ?? new Date().toISOString() } : x)));
  };

  async function resolverAusencia(a: any, aprobar: boolean) {
    try {
      const tabla = supabase.from('bloqueos_profesional');
      const { error: e } = aprobar
        ? await tabla.update({ motivo: (a.motivo || '').replace('[PENDIENTE] ', '') }).eq('negocio_id', a.negocio_id).eq('id', a.id)
        : await tabla.delete().eq('negocio_id', a.negocio_id).eq('id', a.id);
      if (e) throw e;
      await cargarAusencias();
    } catch (e) { setError(mensajeDeError(e)); }
  }

  const verLista = !isMobile || !conv;
  const verHilo = !isMobile || !!conv;

  return (
    <div className="mc mc-pantalla">
      <Estilos />
      {verLista ? <NavClientes actual="mensajes" sinLeer={sinLeer} acciones={!isMobile ? <Boton tipo="texto" onClick={() => setManual(true)}>Ayuda</Boton> : undefined} /> : null}
      <div className="mc-dos" style={isMobile && !verLista ? { borderTop: 0 } : undefined}>
        {verLista ? (
          <div className="mc-maestro">
            <label className="mc-busca">
              <Icono nombre="buscar" tam={16} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, teléfono o correo" aria-label="Buscar mensajes" />
            </label>
            <div className="mc-filtros" data-demo="bandeja-filtros" role="group" aria-label="Filtrar mensajes" style={{ width: 'fit-content', maxWidth: '100%' }}>
              <button type="button" className="mc-filtro" aria-pressed={vista === 'abiertas'} onClick={() => setVista('abiertas')}>Abiertas <span>{pendientes}</span></button>
              <button type="button" className="mc-filtro" aria-pressed={vista === 'todas'} onClick={() => setVista('todas')}>Todas <span>{conversaciones.length}</span></button>
              <button type="button" className="mc-filtro" aria-pressed={vista === 'ausencias'} onClick={() => { setVista('ausencias'); setAbierta(null); }}>Ausencias del equipo <span>{ausencias.length}</span></button>
            </div>
            {error ? <div style={{ padding: '0 16px' }}><p className="mc-texto-error">{error}</p></div> : null}
            {vista === 'ausencias' ? (
              <div className="mc-hilos">
                {ausencias.length === 0 ? <Pista>Nadie ha pedido días libres.</Pista> : null}
                {ausencias.map((a) => {
                  const partes = (a.motivo || '').replace('[PENDIENTE] ', '').split(' - ');
                  return (
                    <div key={a.id} className="mc-hilo" style={{ cursor: 'default' }}>
                      <span className="mc-hilo-texto">
                        <span className="mc-hilo-linea"><strong>{a.profesionales?.nombre || 'Profesional'}</strong></span>
                        <p style={{ whiteSpace: 'normal' }}>{partes[0] || a.tipo} · {format(parseISO(a.inicio), 'd MMM', { locale: es })} a {format(parseISO(a.fin), 'd MMM yyyy', { locale: es })}</p>
                        {partes[1] ? <p style={{ whiteSpace: 'normal' }}>{partes[1]}</p> : null}
                        <span style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                          <Boton pequeno onClick={() => void resolverAusencia(a, true)}>Aprobar</Boton>
                          <Boton pequeno tipo="peligro-texto" onClick={() => void resolverAusencia(a, false)}>Rechazar</Boton>
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mc-hilos" data-demo="bandeja-mensajes">
                {cargando ? <Pista>Cargando…</Pista> : null}
                {!cargando && lista.length === 0 ? <Pista>{q ? `Nadie coincide con «${q}».` : vista === 'abiertas' ? 'No hay nada pendiente de contestar.' : 'Aquí llegarán los mensajes de tu página de contacto y las respuestas a tus presupuestos.'}</Pista> : null}
                {lista.map((c) => (
                  <button key={c.id} type="button" className="mc-hilo" aria-current={c.id === abierta ? 'true' : undefined} onClick={() => abrir(c)}>
                    <span className={`mc-hilo-punto${c.leido_at ? '' : ' sinleer'}`} aria-label={c.leido_at ? undefined : 'Sin leer'} />
                    <span className="mc-hilo-texto">
                      <span className="mc-hilo-linea"><strong style={c.leido_at ? undefined : { fontWeight: 600 }}>{c.contacto_nombre || 'Sin nombre'}</strong><small>{format(parseISO(c.ultimo_mensaje_at), 'd MMM', { locale: es })}</small></span>
                      <p>{origenTexto(c)}{c.estado === 'resuelta' ? (c.leido_at ? ' · Resuelta' : ' · Ha vuelto a escribir') : ''}</p>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}
        {verHilo ? (
          <div className="mc-detalle" style={{ overflow: 'hidden' }}>
            {conv
              ? <Hilo key={conv.id} conv={conv} onVolver={isMobile ? () => setAbierta(null) : undefined} onEstado={(e) => setConversaciones((p) => p.map((x) => (x.id === conv.id ? { ...x, estado: e } : x)))} />
              : !isMobile ? <Pista>{lista.length ? 'Elige un mensaje para leerlo.' : ''}</Pista> : null}
          </div>
        ) : null}
      </div>
      {manual ? <ManualPanel content={manualBandeja} isMobile={isMobile} onClose={() => setManual(false)} /> : null}
    </div>
  );
}

function BandejaScreen() {
  return <ProveedorTostadas><Pantalla /></ProveedorTostadas>;
}

export default withClientDataGate(BandejaScreen, 'Mensajes');
