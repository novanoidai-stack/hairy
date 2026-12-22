// Los avisos en la web. En ordenador, un panel junto a la campana; en movil, una hoja desde abajo.
// Ordenados por lo que corre prisa, no por categorias: la pregunta al abrirlo es «que tengo que
// hacer ahora», y cada fila termina en el verbo que lo resuelve.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { AvisosData } from '@/lib/hooks/useAvisos';
import { CATEGORIA_META, tiempoRelativo, tramosDeAvisos, type AvisoItem } from '@/lib/avisosCategorias';

export function AvisosSheet({ visible, onClose, avisos }: { visible: boolean; onClose: () => void; avisos: AvisosData }) {
  const router = useRouter();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!visible) return;
    const volver = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('keydown', esc); volver?.focus?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) return null;
  const ir = (ruta: string) => { onClose(); router.push(ruta as never); };
  const tramos = tramosDeAvisos(avisos.items);

  return createPortal(
    <>
      <div className="m-avisos-velo" onClick={onClose} />
      <div className="m-avisos" role="dialog" aria-label="Avisos" tabIndex={-1} ref={panel}>
        <div className="m-avisos-cabeza">
          <h2>Avisos</h2>
          <button type="button" aria-label="Cerrar" onClick={onClose}><Ionicons name="close" size={18} color="currentColor" /></button>
        </div>
        {tramos.length === 0 ? (
          <p className="m-avisos-vacio">{avisos.loading ? 'Cargando…' : 'Todo al día. Aquí saldrá lo que necesite que hagas algo.'}</p>
        ) : tramos.map((t) => (
          <section key={t.titulo}>
            <h3>{t.titulo}</h3>
            {t.items.map((it) => <Fila key={it.id} item={it} ir={ir} avisos={avisos} />)}
          </section>
        ))}
      </div>
    </>,
    document.body,
  );
}

function Fila({ item, ir, avisos }: { item: AvisoItem; ir: (ruta: string) => void; avisos: AvisosData }) {
  const varios = (item.subItems?.length ?? 0) > 0;
  const [abierto, setAbierto] = useState(varios && item.subItems!.length <= 3);
  const prisa = item.urgencia === 'alta' || item.urgencia === 'urgente';
  return (
    <>
      <div className="m-aviso" data-prisa={prisa ? 'si' : undefined}>
        <button type="button" className="m-aviso-fila" aria-expanded={varios ? abierto : undefined} onClick={() => (varios ? setAbierto((v) => !v) : ir(item.ruta))}>
          <Ionicons name={CATEGORIA_META[item.categoria].ionicon as never} size={19} color="currentColor" />
          <span>
            <strong>{item.titulo}</strong>
            {item.subtitulo ? <small>{item.subtitulo}</small> : null}
          </span>
          {varios ? <Ionicons name={abierto ? 'chevron-up' : 'chevron-down'} size={16} color="currentColor" />
            : item.accion ? <em>{item.accion}</em> : <Ionicons name="chevron-forward" size={16} color="currentColor" />}
        </button>
        {item.hallazgoId ? (
          <button type="button" className="m-aviso-quitar" onClick={() => { void avisos.resolverHallazgo(item.hallazgoId!, 'descartado'); }} aria-label={`Quitar el aviso: ${item.titulo}`} title="Quitar este aviso">
            <Ionicons name="close" size={16} color="currentColor" />
          </button>
        ) : null}
      </div>
      {abierto ? item.subItems!.map((s) => (
        <button key={s.id} type="button" className="m-aviso-sub" onClick={() => ir(s.ruta)}>
          <span>{s.titulo}</span>
          <small>{s.subtitulo ?? tiempoRelativo(s.ts)}</small>
          <em>{s.accion ?? 'Ver'}</em>
        </button>
      )) : null}
    </>
  );
}
