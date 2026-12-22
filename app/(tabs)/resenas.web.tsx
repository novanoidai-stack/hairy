// Resenas: como vais, a quien hay que atender y lo que dicen. Antes eran siete barras con degradado
// y fueguitos, cuatro filas de filtros y tarjetas con todo abierto.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { withPlanGate } from '@/components/PlanGateOverlay';
import { withClientDataGate } from '@/components/PrivacyGateOverlay';
import { BloqueRenderer } from '@/components/chispa/BloqueRenderer.web';
import { Boton, Campo, Estilos, Hoja, Icono, Pista, ProveedorTostadas, Seccion, useTostada } from '@/components/clientes/kit.web';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { normalizarTexto } from '@/lib/clientes/busqueda';
import { enlaceWhatsapp } from '@/lib/clientes/mensajes';
import { mensajeDeError } from '@/lib/errores';
import { useAyudaIA } from '@/lib/hooks/useAyudaIA';
import { usePerfil } from '@/lib/hooks/usePerfil';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { manualResenas } from '@/lib/manuals/resenas';
import { reportarError } from '@/lib/reportarError';
import { supabase } from '@/lib/supabase';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

interface Resena {
  id: string;
  puntuacion: number;
  comentario: string | null;
  autor_nombre: string | null;
  created_at: string;
  visible: boolean;
  fuente: string | null;
  cliente_id: string | null;
  mecha_puntuacion: number | null;
  mecha_comentario: string | null;
  salon_trato_puntuacion: number | null;
  salon_productos_puntuacion: number | null;
  mecha_facilidad_puntuacion: number | null;
  mecha_disponibilidad_puntuacion: number | null;
  mecha_pagos_puntuacion: number | null;
  mecha_mejora_comentario: string | null;
  profesional_id: string | null;
  profesional_puntuacion: number | null;
  respuesta_borrador: string | null;
  clientes?: { nombre: string | null; telefono: string | null } | null;
}

type Clave = 'puntuacion' | 'salon_trato_puntuacion' | 'salon_productos_puntuacion' | 'mecha_puntuacion' | 'mecha_facilidad_puntuacion' | 'mecha_disponibilidad_puntuacion' | 'mecha_pagos_puntuacion';

const METRICAS: { clave: Clave; etiqueta: string }[] = [
  { clave: 'puntuacion', etiqueta: local('Salón') },
  { clave: 'salon_trato_puntuacion', etiqueta: 'Trato' },
  { clave: 'salon_productos_puntuacion', etiqueta: 'Limpieza y productos' },
  { clave: 'mecha_puntuacion', etiqueta: 'Reservas' },
  { clave: 'mecha_facilidad_puntuacion', etiqueta: 'Facilidad de reserva' },
  { clave: 'mecha_disponibilidad_puntuacion', etiqueta: 'Huecos disponibles' },
  { clave: 'mecha_pagos_puntuacion', etiqueta: 'Pagos' },
];

function media(lista: Resena[], k: Clave) {
  const v = lista.map((r) => r[k]).filter((x): x is number => typeof x === 'number' && x > 0);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : 0;
}

const coma = (n: number) => String(n).replace('.', ',');

/** Lo que puntuo por separado, en una linea. */
function parciales(r: Resena) {
  return ([['Trato', r.salon_trato_puntuacion], ['Limpieza', r.salon_productos_puntuacion], ['Profesional', r.profesional_puntuacion], ['Reservas', r.mecha_puntuacion], ['Facilidad', r.mecha_facilidad_puntuacion], ['Huecos', r.mecha_disponibilidad_puntuacion], ['Pagos', r.mecha_pagos_puntuacion]] as [string, number | null][])
    .filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(' · ');
}

function Estrellas({ valor }: { valor: number }) {
  const n = Math.round(valor);
  return <span className="mc-estrellas" aria-label={`${n} de 5`}>{'★'.repeat(n)}<i>{'★'.repeat(5 - n)}</i></span>;
}

function ResponderHoja({ r, onCerrar, onGuardada }: { r: Resena; onCerrar: () => void; onGuardada: (texto: string) => void }) {
  const ia = useAyudaIA();
  const [texto, setTexto] = useState(r.respuesta_borrador ?? '');
  const [error, setError] = useState('');
  const nombre = r.clientes?.nombre || r.autor_nombre || 'Anónimo';
  const whatsapp = enlaceWhatsapp(r.clientes?.telefono, texto);

  useEffect(() => {
    if (ia.estado.tipo !== 'listo') return;
    const t = ia.estado.bloques.filter((b) => b.tipo === 'texto').map((b) => (b as { texto: string }).texto).join('\n\n');
    if (t) setTexto(t);
  }, [ia.estado]);

  async function guardar() {
    setError('');
    const { error: e } = await supabase.from('resenas').update({ respuesta_borrador: texto.trim() || null }).eq('id', r.id);
    if (e) { setError(mensajeDeError(e)); return; }
    onGuardada(texto.trim());
  }

  return (
    <Hoja
      titulo={`Contestar a ${nombre.split(' ')[0]}`}
      onCerrar={onCerrar}
      pie={(
        <>
          <Boton tipo="texto" className="mc-empuja" onClick={() => void guardar()}>Marcar como atendida</Boton>
          {whatsapp ? <a className="mc-btn mc-btn-primario" href={whatsapp} target="_blank" rel="noreferrer" onClick={() => { void guardar(); }}>Abrir WhatsApp</a> : null}
        </>
      )}
    >
      <p className="mc-segundo"><Estrellas valor={r.puntuacion} /> {r.comentario ? `«${r.comentario}»` : 'Sin comentario'}</p>
      <Campo etiqueta="Tu respuesta" ayuda={whatsapp ? 'Se abre WhatsApp con este texto. Lo envías tú.' : 'No tenemos su teléfono: apúntalo aquí para que quede atendida.'}>
        <textarea className="mc-entrada" rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </Campo>
      <button
        type="button"
        className="mc-enlace"
        style={{ marginTop: 8 }}
        disabled={ia.estado.tipo === 'cargando'}
        onClick={() => void ia.analizar(voz(local`Una clienta ha dejado esta opinión de ${r.puntuacion} sobre 5: "${r.comentario ?? ''}". Escribe una respuesta breve, cercana y sin excusas desde el salón. Solo el texto.`, local`Un cliente ha dejado esta opinión de ${r.puntuacion} sobre 5: "${r.comentario ?? ''}". Escribe una respuesta breve, cercana y sin excusas desde el salón. Solo el texto.`))}
      >{ia.estado.tipo === 'cargando' ? 'Escribiendo…' : 'Sugerir respuesta'}</button>
      {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
    </Hoja>
  );
}

function Pantalla() {
  const { isMobile } = useResponsive();
  const router = useRouter();
  const perfil = usePerfil();
  const avisar = useTostada();
  const ia = useAyudaIA();
  const [resenas, setResenas] = useState<Resena[]>([]);
  const [equipo, setEquipo] = useState<Record<string, string>>({});
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [manual, setManual] = useState(false);
  const [responder, setResponder] = useState<Resena | null>(null);
  const [borrar, setBorrar] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [nota, setNota] = useState('0');
  const [periodo, setPeriodo] = useState('todo');
  const [prof, setProf] = useState('todos');
  const negocioId = perfil?.negocio_id ?? null;

  const cargar = useCallback(async () => {
    if (!negocioId) return;
    const [{ data, error: e1 }, { data: pros, error: e2 }] = await Promise.all([
      supabase.from('resenas').select(`
        id, puntuacion, comentario, autor_nombre, created_at, visible, fuente, cliente_id,
        mecha_puntuacion, mecha_comentario, salon_trato_puntuacion, salon_productos_puntuacion,
        mecha_facilidad_puntuacion, mecha_disponibilidad_puntuacion, mecha_pagos_puntuacion,
        mecha_mejora_comentario, profesional_id, profesional_puntuacion, respuesta_borrador,
        clientes(nombre, telefono)
      `).eq('negocio_id', negocioId).order('created_at', { ascending: false }),
      supabase.from('profesionales').select('id, nombre').eq('negocio_id', negocioId),
    ]);
    if (e1) { reportarError(e1, { origen: 'app', tipo: 'operativo' }); setError(mensajeDeError(e1, 'No se han podido cargar las reseñas.')); }
    if (e2) reportarError(e2, { origen: 'app', tipo: 'operativo' });
    setResenas((data ?? []) as unknown as Resena[]);
    setEquipo(Object.fromEntries((pros ?? []).map((p) => [p.id, p.nombre])));
    setCargando(false);
  }, [negocioId]);

  useEffect(() => { void cargar(); }, [cargar]);

  const filtradas = useMemo(() => {
    const corte = periodo === 'todo' ? 0 : Date.now() - Number(periodo) * 86400000;
    const t = normalizarTexto(q);
    return resenas.filter((r) => {
      if (nota === 'comentario' && !r.comentario && !r.mecha_mejora_comentario) return false;
      if (nota === 'reservas' && !r.mecha_puntuacion) return false;
      if (Number(nota) > 0 && Math.round(r.puntuacion) !== Number(nota)) return false;
      if (corte && parseISO(r.created_at).getTime() < corte) return false;
      if (prof !== 'todos' && r.profesional_id !== prof) return false;
      return !t || normalizarTexto(`${r.comentario ?? ''} ${r.mecha_mejora_comentario ?? ''} ${r.autor_nombre ?? ''}`).includes(t);
    });
  }, [resenas, nota, periodo, prof, q]);

  const total = media(filtradas, 'puntuacion');
  // Lo que hay que atender: las malas sin respuesta. Baja a medida que se contestan.
  const porAtender = useMemo(() => resenas.filter((r) => r.puntuacion <= 3 && !r.respuesta_borrador), [resenas]);
  const metricas = METRICAS.map((m) => ({ ...m, media: media(filtradas, m.clave), n: filtradas.filter((r) => (r[m.clave] ?? 0) > 0).length })).filter((m) => m.n > 0);
  const mejor = [...metricas].sort((a, b) => b.media - a.media)[0];
  const peor = [...metricas].sort((a, b) => a.media - b.media)[0];
  const sugerencias = filtradas.map((r) => r.mecha_mejora_comentario).filter(Boolean).slice(0, 3) as string[];

  async function alternarVisible(r: Resena) {
    setResenas((p) => p.map((x) => (x.id === r.id ? { ...x, visible: !r.visible } : x)));
    const { error: e } = await supabase.from('resenas').update({ visible: !r.visible }).eq('id', r.id);
    if (e) {
      setResenas((p) => p.map((x) => (x.id === r.id ? { ...x, visible: r.visible } : x)));
      avisar({ texto: mensajeDeError(e) });
    }
  }

  async function eliminar(id: string) {
    setBorrar(null);
    const { error: e } = await supabase.from('resenas').delete().eq('id', id);
    if (e) { avisar({ texto: mensajeDeError(e) }); return; }
    setResenas((p) => p.filter((x) => x.id !== id));
  }

  const resumir = () => {
    const textos = filtradas.map((r) => `[${r.puntuacion}/5]: ${r.comentario || r.mecha_mejora_comentario || 'Sin comentario'}`).join('\n');
    void ia.analizar(`Analiza estas valoraciones de clientes y resume los temas recurrentes en un titular corto en negrita y de 2 a 4 viñetas que empiecen por "- ". Valoraciones:\n${textos}`);
  };

  const fila = (r: Resena, i: number) => {
    const nombre = r.clientes?.nombre || r.autor_nombre || 'Anónimo';
    return (
      <div key={r.id} {...(i === 0 ? { 'data-demo': 'resenas-lista' } : {})} className={`mc-resena${r.visible ? '' : ' mc-oculta'}`} data-baja={r.puntuacion <= 3 ? 'si' : undefined}>
        <div className="mc-resena-nota">
          <b>{r.puntuacion}</b>
          <Estrellas valor={r.puntuacion} />
        </div>
        <div className="mc-resena-cuerpo">
        <div className="mc-resena-linea">
          <strong>{nombre}{r.profesional_id ? <span className="mc-segundo"> · {equipo[r.profesional_id] ?? 'Profesional'}</span> : null}</strong>
          <small>{format(parseISO(r.created_at), 'd MMM yyyy', { locale: es })}</small>
        </div>
        {r.comentario ? <p>{r.comentario}</p> : null}
        {parciales(r) ? <p className="mc-segundo" style={{ fontSize: 13 }}>{parciales(r)}</p> : null}
        {r.mecha_mejora_comentario ? <p className="mc-segundo" style={{ fontSize: 13 }}>Mejoraría: {r.mecha_mejora_comentario}</p> : null}
        {r.respuesta_borrador ? <p className="mc-segundo" style={{ fontSize: 13 }}>Tu respuesta: {r.respuesta_borrador}</p> : null}
        <div className="mc-resena-acciones">
          <button type="button" className="mc-enlace" onClick={() => setResponder(r)}>{r.respuesta_borrador ? 'Editar respuesta' : 'Contestar'}</button>
          {r.cliente_id ? <button type="button" className="mc-enlace" onClick={() => router.push(`/(tabs)/clientes?clienteId=${r.cliente_id}` as never)}>Ver ficha</button> : null}
          <button type="button" className="mc-enlace" onClick={() => void alternarVisible(r)}>{r.visible ? 'Ocultar del portal' : 'Mostrar en el portal'}</button>
          {borrar === r.id
            ? <><span className="mc-segundo" style={{ fontSize: 13 }}>¿Borrar para siempre?</span><button type="button" className="mc-enlace" style={{ color: 'var(--mc-error)' }} onClick={() => void eliminar(r.id)}>Borrar</button><button type="button" className="mc-enlace" onClick={() => setBorrar(null)}>No</button></>
            : <button type="button" className="mc-enlace" onClick={() => setBorrar(r.id)}>Borrar</button>}
        </div>
        </div>
      </div>
    );
  };

  return (
    <div className="mc mc-pantalla">
      <Estilos />
      <div className="mc-pagina">
        <div className="mc-pagina-dentro">
          <div className="mc-pagina-cabeza">
            <div>
              <button type="button" className="mc-volver" onClick={() => router.replace('/(tabs)/salon' as never)}><Icono nombre="atras" /> {local('Salón')}</button>
              <h1>Reseñas</h1>
              {!cargando && resenas.length > 0 ? <p>{mejor && peor && mejor.clave !== peor.clave ? `Lo mejor, ${mejor.etiqueta.toLowerCase()}. Lo que más flojea, ${peor.etiqueta.toLowerCase()}.` : `${filtradas.length} opiniones`}</p> : null}
            </div>
            {resenas.length > 0 ? (
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div className="mc-cifra">{total ? coma(total) : '–'}</div>
                <div className="mc-segundo" style={{ fontSize: 13 }}>{filtradas.length} {filtradas.length === 1 ? 'opinión' : 'opiniones'}</div>
              </div>
            ) : null}
          </div>
          {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
          {cargando ? <Pista>Cargando…</Pista> : null}
          {!cargando && resenas.length === 0 ? <Pista>{voz('Cuando tus clientas dejen opiniones en tu portal, aparecerán aquí.', 'Cuando tus clientes dejen opiniones en tu portal, aparecerán aquí.')}</Pista> : null}

          {porAtender.length > 0 ? (
            <Seccion titulo="Para atender" nota={porAtender.length}>
              {porAtender.slice(0, 5).map(fila)}
            </Seccion>
          ) : null}

          {metricas.length > 0 ? (
            <details className="mc-pliegue" data-demo="resenas-categorias">
              <summary>Por categorías</summary>
              {metricas.map((m) => (
                <div key={m.clave} className="mc-fila" style={{ alignItems: 'center' }}>
                  <span style={{ flex: '0 0 170px', color: 'var(--m-tinta-2)' }}>{m.etiqueta}</span>
                  <span className="mc-barra-media"><i style={{ width: `${(m.media / 5) * 100}%` }} /></span>
                  <span style={{ flex: '0 0 32px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{coma(m.media)}</span>
                </div>
              ))}
              {sugerencias.map((s) => <p key={s} className="mc-segundo" style={{ marginTop: 8, fontSize: 13 }}>«{s}»</p>)}
            </details>
          ) : null}

          {resenas.length > 0 ? (
            <Seccion
              titulo="Todas"
              acciones={(
                <>
                  <button type="button" className="mc-enlace" onClick={resumir} disabled={ia.estado.tipo === 'cargando' || filtradas.length === 0}>{ia.estado.tipo === 'cargando' ? 'Leyendo…' : 'Resumir lo que dicen'}</button>
                  {!isMobile ? <button type="button" className="mc-enlace" onClick={() => setManual(true)}>Ayuda</button> : null}
                </>
              )}
            >
              {ia.estado.tipo === 'error' ? <p className="mc-texto-error" style={{ marginTop: 8 }}>{ia.estado.mensaje}</p> : null}
              {ia.estado.tipo === 'listo' ? <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>{ia.estado.bloques.map((b, i) => <BloqueRenderer key={i} bloque={b} />)}</div> : null}
              <div data-demo="resenas-filtros" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                <input className="mc-entrada" style={{ flex: '1 1 200px', minHeight: 40 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en lo que dicen" aria-label="Buscar en las reseñas" />
                <select className="mc-entrada" style={{ flex: '0 1 130px', minHeight: 40 }} value={nota} onChange={(e) => setNota(e.target.value)} aria-label="Puntuación">
                  <option value="0">Todas</option>
                  {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} estrellas</option>)}
                  <option value="comentario">Con comentario</option>
                  <option value="reservas">Valoran las reservas</option>
                </select>
                <select className="mc-entrada" style={{ flex: '0 1 130px', minHeight: 40 }} value={periodo} onChange={(e) => setPeriodo(e.target.value)} aria-label="Periodo">
                  <option value="todo">Siempre</option><option value="7">7 días</option><option value="30">30 días</option><option value="90">90 días</option>
                </select>
                {Object.keys(equipo).length > 0 ? (
                  <select className="mc-entrada" style={{ flex: '0 1 150px', minHeight: 40 }} value={prof} onChange={(e) => setProf(e.target.value)} aria-label="Profesional">
                    <option value="todos">Todo el equipo</option>
                    {Object.entries(equipo).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
                  </select>
                ) : null}
              </div>
              {filtradas.length === 0 ? <Pista>Ninguna con estos filtros.</Pista> : filtradas.map(fila)}
            </Seccion>
          ) : null}
        </div>
      </div>
      {responder ? <ResponderHoja r={responder} onCerrar={() => setResponder(null)} onGuardada={(t) => { setResenas((p) => p.map((x) => (x.id === responder.id ? { ...x, respuesta_borrador: t || null } : x))); setResponder(null); avisar({ texto: 'Apuntada como atendida' }); }} /> : null}
      {manual ? <ManualPanel content={manualResenas} isMobile={isMobile} onClose={() => setManual(false)} /> : null}
    </div>
  );
}

function ResenasScreen() {
  return <ProveedorTostadas><Pantalla /></ProveedorTostadas>;
}

export default withPlanGate(withClientDataGate(ResenasScreen, 'Reseñas'), 'resenas');
