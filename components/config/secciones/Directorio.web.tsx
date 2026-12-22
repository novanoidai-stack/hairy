// Directorio publico (/salones): la ficha del salon en el buscador de Mecha. Salir es opcional.
//
// La vista previa embebe la pagina publica REAL (/salon.html?preview=1) y le manda por postMessage
// lo que hay en pantalla. Se hace asi a proposito: la maqueta vive en un unico sitio (web/assets) y
// una copia en React se desincronizaria en cuanto alguien tocara el CSS. La RPC no sirve: exige
// directorio_visible, y aqui hay que poder verse antes de listarse.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Btn, FieldRow, IconBtn, Section, Segmented, STextInput, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste, BotonArchivo, CampoLargo, FilaIr, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

type NegocioFoto = { id: string; url: string; alt: string | null; orden: number };

// Lo que la RPC salon_directorio_publico no saca del formulario: se lee de las tablas del salon.
type BaseDirectorio = {
  valoracion: number | null;
  resenas_total: number;
  servicios: { nombre: string; precio: number; duracion: number; categoria: string | null }[];
  profesionales: { nombre: string }[];
  resenas: { puntuacion: number; comentario: string | null; autor: string | null; fecha: string }[];
  horario: { dia: number; abierto: boolean; apertura: string | null; cierre: string | null }[];
};

// Ancho logico del iframe: se pinta a tamano escritorio y se escala. Sin esto, en un panel estrecho
// saldria la maqueta movil y el salon creeria que asi se le ve.
const ANCHO_PREVIEW = 1080;
const MAX_FOTO = 5 * 1024 * 1024;

function VistaPrevia({ datos, avisos }: {
  datos: {
    slug: string; nombre: string; descripcion: string; direccion: string; ciudad: string; provincia: string;
    telefono: string; web: string; fotos: { url: string; alt: string | null }[];
  };
  avisos: string[];
}) {
  const { negocioId } = useAjustes();
  // Cerrada: es una pagina entera dentro de esta, y no hace falta para rellenar los datos.
  const [abierto, setAbierto] = useState(false);
  const [vista, setVista] = useState<'ficha' | 'tarjeta'>('ficha');
  const [base, setBase] = useState<BaseDirectorio | null>(null);
  const [listo, setListo] = useState(false);
  const [sinIframe, setSinIframe] = useState(false);
  const [alto, setAlto] = useState(900);
  const [escala, setEscala] = useState(1);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const cajaRef = useRef<HTMLDivElement | null>(null);

  // Al desplegar y no al entrar: son cinco consultas que muchas visitas no necesitan.
  useEffect(() => {
    if (!abierto || !negocioId || base) return;
    let cancel = false;
    (async () => {
      const [srv, cats, profs, res, hor] = await Promise.all([
        supabase.from('servicios')
          .select('nombre, precio, duracion_activa_min, duracion_espera_min, duracion_activa_extra_min, categoria, categoria_id')
          .eq('negocio_id', negocioId).eq('activo', true).eq('reservable_online', true),
        supabase.from('categorias_servicio').select('id, nombre, orden').eq('negocio_id', negocioId),
        supabase.from('profesionales').select('nombre').eq('negocio_id', negocioId).eq('activo', true).order('nombre'),
        supabase.from('resenas').select('puntuacion, comentario, autor_nombre, created_at')
          .eq('negocio_id', negocioId).eq('visible', true).order('created_at', { ascending: false }),
        supabase.from('negocio_horarios').select('dia_semana, abierto, apertura, cierre')
          .eq('negocio_id', negocioId).order('dia_semana'),
      ]);
      if (cancel) return;
      const catsPorId = new Map((cats.data || []).map((c) => [c.id as string, c as { nombre: string; orden: number | null }]));
      const servicios = ((srv.data || []) as Record<string, unknown>[]).map((s) => {
        const cat = s.categoria_id ? catsPorId.get(s.categoria_id as string) : undefined;
        return {
          nombre: String(s.nombre || ''),
          precio: Number(s.precio) || 0,
          duracion: (Number(s.duracion_activa_min) || 0) + (Number(s.duracion_espera_min) || 0) + (Number(s.duracion_activa_extra_min) || 0),
          categoria: (cat?.nombre ?? (s.categoria as string | null)) || null,
          orden: cat?.orden ?? null,
        };
      });
      // Mismo orden que la RPC: por orden de categoria (las sueltas al final) y luego por nombre.
      servicios.sort((a, b) => {
        const oa = a.orden ?? Number.MAX_SAFE_INTEGER;
        const ob = b.orden ?? Number.MAX_SAFE_INTEGER;
        return oa !== ob ? oa - ob : a.nombre.localeCompare(b.nombre, 'es');
      });
      const puntuaciones = (res.data || []).map((r) => Number(r.puntuacion) || 0);
      setBase({
        valoracion: puntuaciones.length
          ? Math.round((puntuaciones.reduce((a, b) => a + b, 0) / puntuaciones.length) * 10) / 10
          : null,
        resenas_total: puntuaciones.length,
        servicios: servicios.map(({ orden: _orden, ...s }) => s),
        profesionales: (profs.data || []).map((p) => ({ nombre: String(p.nombre || '') })),
        resenas: (res.data || []).slice(0, 10).map((r) => ({
          puntuacion: Number(r.puntuacion) || 0,
          comentario: r.comentario as string | null,
          autor: r.autor_nombre as string | null,
          fecha: r.created_at as string,
        })),
        horario: (hor.data || []).map((h) => ({
          dia: Number(h.dia_semana) || 0,
          abierto: !!h.abierto,
          apertura: h.apertura as string | null,
          cierre: h.cierre as string | null,
        })),
      });
    })().catch((e) => reportarError(e, { origen: 'app', tipo: 'operativo' }));
    return () => { cancel = true; };
  }, [abierto, negocioId, base]);

  // Mismos nombres de campo que salon_directorio_publico: la vista previa pinta con ese codigo.
  const carga = useMemo(() => ({
    slug: datos.slug,
    nombre: datos.nombre,
    descripcion: datos.descripcion || null,
    direccion: datos.direccion || null,
    ciudad: datos.ciudad || null,
    provincia: datos.provincia || null,
    telefono: datos.telefono || null,
    web: datos.web || null,
    fotos: datos.fotos,
    valoracion: base?.valoracion ?? null,
    resenas_total: base?.resenas_total ?? 0,
    servicios: base?.servicios ?? [],
    profesionales: base?.profesionales ?? [],
    resenas: base?.resenas ?? [],
    horario: base?.horario ?? [],
  }), [datos, base]);

  useEffect(() => {
    if (!abierto) return;
    const alMensaje = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if (!iframeRef.current || ev.source !== iframeRef.current.contentWindow) return;
      const m = ev.data as { tipo?: string; alto?: number };
      if (m?.tipo === 'mecha-preview-listo') setListo(true);
      if (m?.tipo === 'mecha-preview-alto' && m.alto) setAlto(Math.max(240, m.alto));
    };
    window.addEventListener('message', alMensaje);
    return () => window.removeEventListener('message', alMensaje);
  }, [abierto]);

  // La pagina publica solo existe donde se sirve web/. Sin este aviso el panel se quedaria en blanco.
  useEffect(() => {
    if (!abierto || listo) return;
    const t = setTimeout(() => setSinIframe(true), 4000);
    return () => clearTimeout(t);
  }, [abierto, listo]);

  useEffect(() => {
    if (!listo || !base) return;
    iframeRef.current?.contentWindow?.postMessage({ tipo: 'mecha-preview', vista, datos: carga }, window.location.origin);
  }, [listo, base, vista, carga]);

  useEffect(() => {
    const caja = cajaRef.current;
    if (!caja || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setEscala(Math.min(1, (caja.clientWidth || ANCHO_PREVIEW) / ANCHO_PREVIEW)));
    ro.observe(caja);
    return () => ro.disconnect();
  }, [abierto]);

  const todos = useMemo(() => {
    const lista = [...avisos];
    if (base && !base.servicios.length) lista.push(local('No tienes servicios reservables online: tu ficha sale sin precios, y es lo primero que mira quien busca salón.'));
    return lista;
  }, [avisos, base]);

  return (
    <Section
      title="Vista previa"
      desc={voz('Cómo te ve una clienta en el directorio, con lo que tienes escrito ahora.', 'Cómo te ve un cliente en el directorio, con lo que tienes escrito ahora.')}
      action={<Btn variant="soft" size="sm" onClick={() => setAbierto((v) => !v)}>{abierto ? 'Ocultar' : 'Ver'}</Btn>}
    >
      {abierto ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 10 }}>
          <div>
            <Segmented
              value={vista}
              onChange={(v) => setVista(v as 'ficha' | 'tarjeta')}
              options={[{ value: 'ficha', label: 'Su ficha' }, { value: 'tarjeta', label: 'En resultados' }]}
            />
          </div>
          {todos.length > 0 ? (
            <div>{todos.map((a) => <Mensaje key={a} tono="aviso">{a}</Mensaje>)}</div>
          ) : null}
          <div
            ref={cajaRef}
            style={{
              position: 'relative', width: '100%', overflow: 'hidden', borderRadius: 12,
              boxShadow: '0 0 0 1px var(--m-linea)', background: '#fff',
              height: sinIframe && !listo ? 84 : alto * escala,
            }}
          >
            {sinIframe && !listo ? (
              <p style={{ margin: 0, padding: 16, fontSize: 15, color: 'var(--m-tinta-2)' }}>
                No se ha podido cargar la vista previa. Inténtalo de nuevo en un momento.
              </p>
            ) : null}
            <iframe
              ref={iframeRef}
              src="/salon.html?preview=1"
              title="Vista previa del directorio"
              style={{
                width: ANCHO_PREVIEW, height: alto, border: 0, display: sinIframe && !listo ? 'none' : 'block',
                transform: `scale(${escala})`, transformOrigin: 'top left',
              }}
            />
          </div>
        </div>
      ) : null}
    </Section>
  );
}

// Campo de texto de `negocio_portal`. El texto se ve tal cual se escribe, pero se guarda limpio: una
// «Madrid » con espacio seria otra ciudad en el buscador.
function CampoPortal({ columna, placeholder, width }: { columna: string; placeholder: string; width?: number }) {
  const { portal, ponerPortal } = useAjustes();
  const guardado: string = portal?.[columna] ?? '';
  const [texto, setTexto] = useState(guardado);
  useEffect(() => { setTexto((t) => (t.trim() === guardado ? t : guardado)); }, [guardado]);
  return (
    <STextInput
      width={width}
      value={texto}
      placeholder={placeholder}
      onChange={(v) => { setTexto(v); ponerPortal({ [columna]: v.trim() || null }); }}
    />
  );
}

// Coordenada opcional: vacio es null; undefined si no es un numero dentro de rango.
function coordenada(texto: string, limite: number): number | null | undefined {
  const t = texto.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return !Number.isFinite(n) || n < -limite || n > limite ? undefined : n;
}

export function SeccionDirectorio() {
  const { negocioId, portal, ponerPortal, confirmar, avisar, ir } = useAjustes();
  const [fotos, setFotos] = useState<NegocioFoto[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [errorFotos, setErrorFotos] = useState('');
  const [lat, setLat] = useState(portal?.lat != null ? String(portal.lat) : '');
  const [lng, setLng] = useState(portal?.lng != null ? String(portal.lng) : '');
  const [geo, setGeo] = useState<{ ok: boolean; text: string } | null>(null);
  const [calculando, setCalculando] = useState(false);

  useEffect(() => {
    if (!negocioId) return;
    let vivo = true;
    supabase.from('negocio_fotos').select('id, url, alt, orden').eq('negocio_id', negocioId).order('orden').order('created_at')
      .then(({ data, error }) => {
        if (!vivo) return;
        if (error) reportarError(error, { origen: 'app', tipo: 'operativo' });
        setFotos((data as NegocioFoto[]) ?? []);
      });
    return () => { vivo = false; };
  }, [negocioId]);

  const ponerCoordenada = (columna: 'lat' | 'lng', texto: string) => {
    if (columna === 'lat') setLat(texto); else setLng(texto);
    const valor = coordenada(texto, columna === 'lat' ? 90 : 180);
    // Lo que no es un numero valido no se guarda: la tabla lo rechazaria y fallaria todo lo demas.
    if (valor === undefined) {
      setGeo({ ok: false, text: columna === 'lat' ? 'La latitud va de -90 a 90.' : 'La longitud va de -180 a 180.' });
      return;
    }
    setGeo(null);
    ponerPortal({ [columna]: valor });
  };

  // Las coordenadas salen de la direccion, via la edge geocodificar-direccion: asi nadie tiene que
  // buscarlas a mano en un mapa.
  const calcular = useCallback(async () => {
    setGeo(null);
    const direccion: string = portal?.direccion ?? '';
    const ciudad: string = portal?.ciudad ?? '';
    if (direccion.trim().length < 3 && ciudad.trim().length < 3) {
      setGeo({ ok: false, text: local('Escribe tu dirección en Datos del salón y tu ciudad aquí.') });
      return;
    }
    setCalculando(true);
    const noEncontrada = 'No encontramos esa dirección. Revisa la calle y la ciudad, o pon las coordenadas a mano.';
    try {
      const { data, error } = await supabase.functions.invoke('geocodificar-direccion', {
        body: { direccion: direccion.trim(), codigo_postal: (portal?.codigo_postal ?? '').trim(), ciudad: ciudad.trim(), provincia: (portal?.provincia ?? '').trim() },
      });
      if (error) {
        let codigo = '';
        try { codigo = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? ''; } catch { /* sin cuerpo */ }
        setGeo({
          ok: false,
          text: codigo === 'no_encontrada' || codigo === 'direccion_insuficiente' ? noEncontrada : 'No se pudo calcular ahora. Inténtalo en un momento.',
        });
        return;
      }
      const d = data as { lat?: number; lng?: number } | null;
      if (d && Number.isFinite(d.lat) && Number.isFinite(d.lng)) {
        setLat(String(d.lat));
        setLng(String(d.lng));
        ponerPortal({ lat: d.lat, lng: d.lng });
        setGeo({ ok: true, text: 'Ubicación calculada. Compruébala en la vista previa.' });
      } else {
        setGeo({ ok: false, text: noEncontrada });
      }
    } catch (e) {
      reportarError(e, { origen: 'app', tipo: 'operativo' });
      setGeo({ ok: false, text: 'No se pudo calcular ahora. Inténtalo en un momento.' });
    } finally {
      setCalculando(false);
    }
  }, [portal?.direccion, portal?.ciudad, portal?.codigo_postal, portal?.provincia, ponerPortal]);

  // Las fotos no esperan a nada: cada una es una fila y un objeto en el bucket.
  const subirFotos = async (archivos: FileList | null) => {
    if (!archivos?.length || !negocioId) return;
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    setErrorFotos('');
    setSubiendo(true);
    const nuevas: NegocioFoto[] = [];
    let orden = fotos.length ? Math.max(...fotos.map((f) => f.orden)) + 1 : 0;
    try {
      for (const archivo of Array.from(archivos)) {
        if (!archivo.type.startsWith('image/')) { setErrorFotos('Solo se pueden subir imágenes.'); continue; }
        if (archivo.size > MAX_FOTO) { setErrorFotos(`«${archivo.name}» pasa de 5 MB.`); continue; }
        const ext = (archivo.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        const azar = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
        // La politica del bucket exige que la primera carpeta sea el negocio_id.
        const ruta = `${negocioId}/${azar}.${ext}`;
        const subida = await supabase.storage.from('salon-fotos').upload(ruta, archivo, { contentType: archivo.type || 'image/jpeg', upsert: false });
        if (subida.error) { setErrorFotos('No se pudo subir la foto.'); continue; }
        const url = supabase.storage.from('salon-fotos').getPublicUrl(ruta).data.publicUrl;
        const fila = await supabase.from('negocio_fotos').insert({ negocio_id: negocioId, url, orden }).select('id, url, alt, orden').single();
        if (fila.error || !fila.data) {
          // Sin fila, el objeto subido se queda huerfano: se retira.
          const { error: errorBucket } = await supabase.storage.from('salon-fotos').remove([ruta]);
          if (errorBucket) reportarError(errorBucket, { origen: 'app', tipo: 'operativo' });
          setErrorFotos(mensajeDeError(fila.error, 'No se pudo guardar la foto.'));
          continue;
        }
        nuevas.push(fila.data as NegocioFoto);
        orden += 1;
      }
      if (nuevas.length) {
        setFotos((prev) => [...prev, ...nuevas]);
        avisar(nuevas.length === 1 ? 'Foto subida' : `${nuevas.length} fotos subidas`);
      }
    } catch (e) {
      reportarError(e, { origen: 'app', tipo: 'operativo' });
      setErrorFotos('No se pudo subir la foto.');
    } finally {
      setSubiendo(false);
    }
  };

  const quitarFoto = async (foto: NegocioFoto) => {
    const ok = await confirmar({ titulo: 'Quitar esta foto', texto: 'Deja de verse en tu ficha del directorio.', accion: 'Quitar', peligro: true });
    if (!ok) return;
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    setErrorFotos('');
    const { error } = await supabase.from('negocio_fotos').delete().eq('id', foto.id);
    if (error) { setErrorFotos(mensajeDeError(error, 'No se pudo quitar la foto.')); return; }
    // El objeto se retira despues: si falla, la foto ya no se ve, que es lo que importa.
    const marca = '/salon-fotos/';
    const i = foto.url.indexOf(marca);
    if (i >= 0) {
      const { error: errorBucket } = await supabase.storage.from('salon-fotos').remove([foto.url.slice(i + marca.length)]);
      if (errorBucket) reportarError(errorBucket, { origen: 'app', tipo: 'operativo' });
    }
    setFotos((prev) => prev.filter((f) => f.id !== foto.id));
  };

  // La principal es la de `orden` mas bajo: la unica que sale en el listado.
  const hacerPrincipal = async (foto: NegocioFoto) => {
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    setErrorFotos('');
    const ordenadas = [foto, ...fotos.filter((f) => f.id !== foto.id)].map((f, i) => ({ ...f, orden: i }));
    setFotos(ordenadas);
    for (const f of ordenadas) {
      const { error } = await supabase.from('negocio_fotos').update({ orden: f.orden }).eq('id', f.id);
      if (error) { setErrorFotos(mensajeDeError(error, 'No se pudo reordenar.')); return; }
    }
  };

  const descripcion: string = portal?.descripcion ?? '';
  const ciudad: string = portal?.ciudad ?? '';
  const visible = !!portal?.directorio_visible;

  // Lo que penaliza en el directorio y el salon no tiene por que saber, junto a lo que se esta viendo.
  const avisos = useMemo(() => {
    const lista: string[] = [];
    if (!visible) lista.push('Ahora mismo no sales en el directorio: nadie ve todavía esta ficha.');
    if (!ciudad.trim()) lista.push('Sin ciudad no te encuentran buscando por zona.');
    if (!fotos.length) lista.push('Sin fotos sales con la inicial de tu nombre sobre un fondo de color.');
    if (!descripcion.trim()) lista.push(local('Sin descripción tu ficha no cuenta nada de tu salón.'));
    if (!lat.trim() || !lng.trim()) lista.push('Sin ubicación no te ordenamos por cercanía.');
    return lista;
  }, [visible, ciudad, fotos.length, descripcion, lat, lng]);

  const datos = useMemo(() => ({
    slug: portal?.slug ?? '',
    nombre: portal?.nombre_publico ?? '',
    descripcion,
    direccion: portal?.direccion ?? '',
    ciudad,
    provincia: portal?.provincia ?? '',
    telefono: portal?.telefono ?? '',
    web: portal?.web ?? '',
    fotos: fotos.map((f) => ({ url: f.url, alt: f.alt })),
  }), [portal?.slug, portal?.nombre_publico, descripcion, portal?.direccion, ciudad, portal?.provincia, portal?.telefono, portal?.web, fotos]);

  if (!portal) {
    return (
      <Section title="Primero, tu portal" desc="La ficha del directorio lleva a tu página de reservas.">
        <FilaIr titulo="Crear mi enlace" onClick={() => ir('reserva')} />
      </Section>
    );
  }

  return (
    <>
      <Section title="Tu ficha">
        <Ajuste id="directorio_visible">
          <Toggle on={visible} onChange={(v) => ponerPortal({ directorio_visible: v })} />
        </Ajuste>
        <Ajuste id="descripcion" full>
          <CampoLargo
            value={descripcion}
            onChange={(v) => ponerPortal({ descripcion: v || null })}
            maxLength={600}
            etiqueta="Descripción"
            placeholder="Barbería de barrio con veinte años detrás. Cortes clásicos y afeitado a navaja."
          />
        </Ajuste>
        <Ajuste id="ciudad">
          <CampoPortal columna="ciudad" placeholder="A Coruña" width={220} />
        </Ajuste>
        <FieldRow label="Provincia y código postal" hint="Ayudan a situarte en tu ficha.">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <CampoPortal columna="provincia" placeholder="A Coruña" width={160} />
            <CampoPortal columna="codigo_postal" placeholder="15004" width={100} />
          </div>
        </FieldRow>
        <Ajuste id="coordenadas" full>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <STextInput width={160} value={lat} onChange={(v) => ponerCoordenada('lat', v)} placeholder="Latitud: 43.3713" />
              <STextInput width={160} value={lng} onChange={(v) => ponerCoordenada('lng', v)} placeholder="Longitud: -8.4188" />
            </div>
            <div><Btn variant="soft" size="sm" onClick={calcular} disabled={calculando}>{calculando ? 'Calculando…' : 'Calcular desde mi dirección'}</Btn></div>
            {geo ? <Mensaje tono={geo.ok ? 'bien' : 'error'}>{geo.text}</Mensaje> : null}
          </div>
        </Ajuste>
        <Ajuste id="fotos" full>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}>
            {fotos.length > 0 ? (
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                {fotos.map((f, i) => (
                  <div key={f.id} style={{ width: 132 }}>
                    <img src={f.url} alt={f.alt || ''} style={{ display: 'block', width: 132, height: 96, borderRadius: 12, objectFit: 'cover' }} />
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 4, minHeight: 30 }}>
                      {i === 0
                        ? <span style={{ fontSize: 13, color: 'var(--m-tinta-2)' }}>Principal</span>
                        : <button type="button" className="aj-enlace" onClick={() => hacerPrincipal(f)}>Hacer principal</button>}
                      <IconBtn icon="trash" tone="danger" size={30} title="Quitar la foto" onClick={() => { quitarFoto(f).catch((e) => setErrorFotos(mensajeDeError(e, 'No se pudo quitar la foto.'))); }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
            <div><BotonArchivo multiple onArchivos={subirFotos} disabled={subiendo}>{subiendo ? 'Subiendo…' : fotos.length ? 'Añadir fotos' : 'Subir fotos'}</BotonArchivo></div>
            {errorFotos ? <Mensaje tono="error">{errorFotos}</Mensaje> : null}
          </div>
        </Ajuste>
      </Section>

      <VistaPrevia datos={datos} avisos={avisos} />
    </>
  );
}
