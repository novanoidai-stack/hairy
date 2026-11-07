// Fotos de sus trabajos. Bucket privado: se pintan con URL firmadas (decision 3 de CLAUDE.md).
import { useRef, useState } from 'react';
// @ts-ignore: react-dom no trae tipos en este proyecto
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { useFotos, type FotoCliente } from '@/lib/datos/fichaCliente';
import { InstagramPostModal } from '../InstagramPostModal.web';
import { Boton, Seccion, useTostada } from '../kit.web';

const MAX_BYTES = 5 * 1024 * 1024;

export function SeccionFotos({ negocioId, clienteId, publicarPermitido, refCaja }: { negocioId: string; clienteId: string; publicarPermitido: boolean; refCaja?: (el: HTMLElement | null) => void }) {
  const fotos = useFotos(negocioId, clienteId);
  const qc = useQueryClient();
  const avisar = useTostada();
  const entrada = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [visor, setVisor] = useState<FotoCliente | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [post, setPost] = useState(false);
  const lista = fotos.data ?? [];

  async function subir(ficheros: FileList | null) {
    if (!ficheros?.length) return;
    setSubiendo(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      for (const f of Array.from(ficheros)) {
        if (!f.type.startsWith('image/')) continue;
        if (f.size > MAX_BYTES) { avisar({ texto: `«${f.name}» pesa más de 5 MB.` }); continue; }
        const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        const ruta = `${negocioId}/${clienteId}/${crypto.randomUUID()}.${ext}`;
        const subida = await supabase.storage.from('cliente-fotos').upload(ruta, f, { contentType: f.type || 'image/jpeg', upsert: false });
        if (subida.error) throw subida.error;
        const { error } = await supabase.from('cliente_fotos').insert({ cliente_id: clienteId, negocio_id: negocioId, storage_path: ruta, url: null, created_by: u?.user?.id ?? null });
        if (error) throw error;
      }
      await qc.invalidateQueries({ queryKey: ['cliente_fotos', negocioId, clienteId] });
    } catch (e) {
      avisar({ texto: mensajeDeError(e, 'No se ha podido subir alguna foto.') });
    } finally {
      setSubiendo(false);
      if (entrada.current) entrada.current.value = '';
    }
  }

  async function borrar(f: FotoCliente) {
    setVisor(null);
    setConfirmar(false);
    try {
      const { error: e1 } = await supabase.storage.from('cliente-fotos').remove([f.storage_path]);
      if (e1) throw e1;
      const { error: e2 } = await supabase.from('cliente_fotos').delete().eq('id', f.id);
      if (e2) throw e2;
      await qc.invalidateQueries({ queryKey: ['cliente_fotos', negocioId, clienteId] });
    } catch (e) {
      avisar({ texto: mensajeDeError(e, 'No se ha podido borrar la foto.') });
    }
  }

  return (
    <Seccion
      id="ficha-fotos"
      titulo="Fotos"
      refCaja={refCaja}
      nota={lista.length || undefined}
      acciones={lista.length >= 2 ? (
        <button
          type="button"
          className="mc-enlace"
          onClick={() => { if (publicarPermitido) setPost(true); else avisar({ texto: 'Necesitas su permiso para publicar fotos y para usar el asistente. Míralo en Privacidad.' }); }}
        >Preparar un post</button>
      ) : null}
    >
      <input ref={entrada} type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={(e) => void subir(e.target.files)} />
      <div className="mc-fotos">
        {lista.map((f) => (
          <button key={f.id} type="button" className="mc-foto" aria-label="Ver foto" onClick={() => { setVisor(f); setConfirmar(false); }}><img src={f.url} alt="" loading="lazy" /></button>
        ))}
        <button type="button" className="mc-foto mc-foto-mas" aria-label="Subir foto" disabled={subiendo} onClick={() => entrada.current?.click()}>{subiendo ? '…' : '+'}</button>
      </div>
      {visor ? createPortal(
        <div className="mc"><div className="mc-visor" onClick={() => setVisor(null)}>
          <img src={visor.url} alt="Foto de un trabajo" />
          <div className="mc-visor-acciones" onClick={(e) => e.stopPropagation()}>
            {confirmar ? <Boton tipo="peligro" onClick={() => void borrar(visor)}>Borrar esta foto</Boton> : <Boton onClick={() => setConfirmar(true)}>Borrar</Boton>}
            <Boton onClick={() => setVisor(null)}>Cerrar</Boton>
          </div>
        </div></div>,
        document.body,
      ) : null}
      {post ? <InstagramPostModal fotos={lista} onClose={() => setPost(false)} /> : null}
    </Seccion>
  );
}
