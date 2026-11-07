// Categorias de servicio: agrupan el catalogo en la agenda, en el cobro y en el portal.
import { useState, type ReactNode } from 'react';
import { CATEGORY_COLOR_TOKENS, categoryColorHex, type CategoryColorToken } from '@/lib/categoryColors';
import { Btn, IconBtn, STextInput } from '@/components/ui/SettingsAtoms';
import { Mensaje, PanelLateral } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { mensajeDeError } from '@/lib/errores';
import type { CategoriaServicio, Servicio } from './InspectorServicio.web';

if (typeof document !== 'undefined' && !document.getElementById('hoja-categorias-css')) {
  const style = document.createElement('style');
  style.id = 'hoja-categorias-css';
  style.textContent = `
    .aj-cat { display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 8px 0; border-bottom: 1px solid var(--m-linea); }
    .aj-cat:last-child { border-bottom: 0; }
    .aj-muestra { width: 28px; height: 28px; padding: 0; border: 0; border-radius: 50%; cursor: pointer; box-shadow: inset 0 0 0 2px transparent; }
    .aj-muestra[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--m-fondo), 0 0 0 4px var(--m-tinta); }
    .aj-icono-cat { display: grid; place-items: center; width: 40px; height: 40px; padding: 0; border: 0; border-radius: 12px; background: var(--m-superficie); color: var(--m-tinta-2); cursor: pointer; }
    .aj-icono-cat[aria-pressed="true"] { background: var(--m-tinta); color: var(--m-sobre-tinta); }
    .aj-cat-rotulo { margin: 16px 0 8px; font-size: 13px; color: var(--m-tinta-2); }
  `;
  document.head.appendChild(style);
}

const trazo = (hijos: ReactNode) => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {hijos}
  </svg>
);

// Las claves son las que hay guardadas en categorias_servicio.icono: no se renombran.
export const ICONOS_CATEGORIA: Record<string, { nombre: string; dibujo: ReactNode }> = {
  general: { nombre: 'General', dibujo: trazo(<><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></>) },
  scissors: { nombre: 'Corte', dibujo: trazo(<><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><line x1="9.8" y1="8.2" x2="21" y2="19" /><line x1="9.8" y1="15.8" x2="21" y2="5" /></>) },
  brush: { nombre: 'Color', dibujo: trazo(<><path d="m18 11-8-8H6v4l8 8Z" /><path d="m6 7 1-1" /><path d="m9 10 1-1" /><path d="m14 15 4 4a2 2 0 0 0 2.8-2.8l-4-4Z" /></>) },
  droplet: { nombre: 'Lavado', dibujo: trazo(<path d="M12 22a7 7 0 0 0 7-7c0-4.3-7-11-7-11S5 10.7 5 15a7 7 0 0 0 7 7z" />) },
  sparkles: { nombre: 'Uñas', dibujo: trazo(<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />) },
  razor: { nombre: 'Barba', dibujo: trazo(<><path d="M3 7h18M6 7V3h12v4M12 7v14M9 21h6" /><path d="M9 11h6M9 15h6" /></>) },
  spa: { nombre: 'Masaje', dibujo: trazo(<><path d="M12 12c2 0 4-1 5-3a6 6 0 0 0-10 0c1 2 3 3 5 3Z" /><path d="M12 12c-2 0-4 1-5 3a6 6 0 0 0 10 0c-1-2-3-3-5-3Z" /><path d="M12 2a15 15 0 0 0-3 10 15 15 0 0 0 3 10 15 15 0 0 0 3-10A15 15 0 0 0 12 2Z" /></>) },
  star: { nombre: 'Especial', dibujo: trazo(<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />) },
};

export function SelectorColor({ valor, onCambiar }: { valor: string; onCambiar: (t: CategoryColorToken) => void }) {
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
      {CATEGORY_COLOR_TOKENS.map((token) => (
        <button
          key={token}
          type="button"
          className="aj-muestra"
          aria-label={`Color ${token}`}
          aria-pressed={valor === token}
          style={{ background: categoryColorHex(token) }}
          onClick={() => onCambiar(token)}
        />
      ))}
    </div>
  );
}

export function HojaCategorias({ categorias, servicios, onCerrar, onGuardar, onEliminar, onReordenar }: {
  categorias: CategoriaServicio[];
  servicios: Servicio[];
  onCerrar: () => void;
  onGuardar: (input: { id?: string; nombre: string; color: string; icono?: string }) => Promise<CategoriaServicio | null>;
  onEliminar: (id: string) => Promise<void>;
  onReordenar: (ids: string[]) => Promise<void>;
}) {
  const { avisar } = useAjustes();
  const [editando, setEditando] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState('');
  const [color, setColor] = useState<CategoryColorToken>('primary');
  const [icono, setIcono] = useState('general');

  const abrir = (cat?: CategoriaServicio) => {
    setEditando(cat?.id ?? null);
    setCreando(!cat);
    setNombre(cat?.nombre ?? '');
    setColor(((cat?.color as CategoryColorToken) || 'primary'));
    setIcono(cat?.icono || 'general');
  };
  const cerrarFormulario = () => { setEditando(null); setCreando(false); };
  const guardar = async () => {
    if (!nombre.trim()) return;
    await onGuardar({ id: editando ?? undefined, nombre: nombre.trim(), color, icono });
    cerrarFormulario();
  };
  const mover = (i: number, d: -1 | 1) => {
    const destino = i + d;
    if (destino < 0 || destino >= categorias.length) return;
    const ids = categorias.map((c) => c.id);
    [ids[i], ids[destino]] = [ids[destino], ids[i]];
    void onReordenar(ids);
  };

  return (
    <PanelLateral titulo="Categorías" onCerrar={onCerrar}>
      {categorias.length === 0 ? <Mensaje>Aún no hay categorías. Crea la primera.</Mensaje> : null}
      <div>
        {categorias.map((cat, i) => {
          const cuantos = servicios.filter((s) => s.categoria_id === cat.id).length;
          return (
            <div key={cat.id} className="aj-cat">
              <span style={{ display: 'flex', flexDirection: 'column' }}>
                <IconBtn icon="chevU" size={24} title={`Subir ${cat.nombre}`} disabled={i === 0} onClick={() => mover(i, -1)} />
                <IconBtn icon="chevD" size={24} title={`Bajar ${cat.nombre}`} disabled={i === categorias.length - 1} onClick={() => mover(i, 1)} />
              </span>
              <span style={{ display: 'inline-flex', color: categoryColorHex(cat.color) }}>
                {(ICONOS_CATEGORIA[cat.icono || 'general'] ?? ICONOS_CATEGORIA.general).dibujo}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 15 }}>{cat.nombre}</span>
                <span style={{ display: 'block', fontSize: 13, color: 'var(--m-tinta-2)' }}>
                  {cuantos} {cuantos === 1 ? 'servicio' : 'servicios'}
                </span>
              </span>
              <IconBtn icon="edit" size={36} title={`Editar ${cat.nombre}`} onClick={() => abrir(cat)} />
              <IconBtn icon="trash" size={36} tone="danger" title={`Eliminar ${cat.nombre}`} onClick={() => { void onEliminar(cat.id); }} />
            </div>
          );
        })}
      </div>

      {creando || editando ? (
        <div style={{ marginTop: 16 }}>
          <STextInput value={nombre} onChange={setNombre} placeholder="Nombre, por ejemplo Mechas" />
          <p className="aj-cat-rotulo">Color</p>
          <SelectorColor valor={color} onCambiar={setColor} />
          <p className="aj-cat-rotulo">Icono</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {Object.entries(ICONOS_CATEGORIA).map(([clave, i]) => (
              <button
                key={clave}
                type="button"
                className="aj-icono-cat"
                aria-label={i.nombre}
                title={i.nombre}
                aria-pressed={icono === clave}
                onClick={() => setIcono(clave)}
              >
                {i.dibujo}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
            <Btn variant="soft" onClick={cerrarFormulario}>Cancelar</Btn>
            <Btn variant="primary" disabled={!nombre.trim()} onClick={() => { guardar().catch((e) => avisar(mensajeDeError(e, 'No se ha podido guardar.'))); }}>
              {editando ? 'Guardar categoría' : 'Crear categoría'}
            </Btn>
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 16 }}><Btn variant="soft" icon="plus" onClick={() => abrir()}>Nueva categoría</Btn></div>
      )}
    </PanelLateral>
  );
}
