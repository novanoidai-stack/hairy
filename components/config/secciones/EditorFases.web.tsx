// La secuencia de un servicio. Para un corte es un solo tiempo; para un tinte, trabajo y reposo; para
// un balayage, las fases que haga falta. El mismo control sirve para los tres.
import { useMemo } from 'react';
import { Btn, IconBtn, NumberInput } from '@/components/ui/SettingsAtoms';
import { ETIQUETA_TIPO, faseNueva, problemaDeFases, reposoDeFases, siguienteTipo, totalDeFases, type Fase } from '@/lib/ajustes/fases';
import { voz } from '@/lib/negocio/voz';

if (typeof document !== 'undefined') {
  const id = 'editor-fases-css';
  if (!document.getElementById(id)) {
    const style = document.createElement('style');
    style.id = id;
    style.textContent = `
      .aj-fase { display: grid; grid-template-columns: 74px minmax(0, 1fr) auto 30px; align-items: center; gap: 8px; padding: 6px 0; }
      .aj-fase-tipo { min-height: 36px; padding: 0 6px; border: 0; border-radius: 8px; background: var(--m-tinta); color: var(--m-sobre-tinta); font: inherit; font-size: 13px; cursor: pointer; }
      .aj-fase-tipo[data-tipo="reposo"] { color: var(--m-tinta); background: repeating-linear-gradient(135deg, var(--m-superficie) 0 6px, var(--m-riel-2) 6px 7px); }
      .aj-fase-tipo[data-tipo="transicion"] { color: var(--m-tinta); background: var(--m-superficie); }
      .aj-fase-nombre { min-width: 0; height: 36px; padding: 0 10px; border: 0; border-radius: 8px; background: var(--m-superficie) !important; color: var(--m-tinta); font: inherit; font-size: 15px; }
      .aj-fase-nombre:focus-visible { outline: 2px solid var(--m-acento); outline-offset: -2px; }
      .aj-secuencia { display: flex; gap: 2px; height: 28px; margin: 12px 0 6px; border-radius: 8px; overflow: hidden; }
      .aj-secuencia div { display: grid; place-items: center; min-width: 0; overflow: hidden; font-size: 12px; white-space: nowrap; color: var(--m-sobre-tinta); background: var(--m-tinta); }
      .aj-secuencia div[data-tipo="reposo"] { color: var(--m-tinta); background: repeating-linear-gradient(135deg, var(--m-superficie) 0 6px, var(--m-riel-2) 6px 7px); }
      .aj-secuencia div[data-tipo="transicion"] { color: var(--m-tinta); background: var(--m-riel-2); }
      @media (max-width: 420px) {
        .aj-fase { grid-template-columns: 74px minmax(0, 1fr) 30px; }
        .aj-fase .sa-num { grid-column: 1 / 3; }
        .aj-fase .sa-icono { grid-column: 3; grid-row: 1; }
      }
    `;
    document.head.appendChild(style);
  }
}

// Una barra, con la misma forma que en la agenda: el reposo va a rayas porque es tiempo libre.
export function Secuencia({ fases }: { fases: Fase[] }) {
  const total = totalDeFases(fases);
  const reposo = reposoDeFases(fases);
  return (
    <div>
      <div className="aj-secuencia" aria-hidden>
        {fases.map((f, i) => (
          <div key={i} data-tipo={f.tipo} style={{ flex: Math.max(Number(f.min) || 0, 1) }}>{Number(f.min) || 0}</div>
        ))}
      </div>
      <p style={{ margin: '0 0 12px', fontSize: 13, lineHeight: 1.4, color: 'var(--m-tinta)' }}>
        {total} min en total.{reposo > 0 ? voz(` En ${reposo} min de reposo puede entrar otra clienta.`, ` En ${reposo} min de reposo puede entrar otro cliente.`) : ''}
      </p>
    </div>
  );
}

export function EditorFases({ fases, onCambio }: { fases: Fase[]; onCambio: (f: Fase[]) => void }) {
  const problema = useMemo(() => problemaDeFases(fases), [fases]);
  const cambiar = (i: number, cambios: Partial<Fase>) => onCambio(fases.map((f, x) => (x === i ? { ...f, ...cambios } : f)));
  return (
    <div>
      <Secuencia fases={fases} />
      {fases.map((f, i) => (
        <div key={i} className="aj-fase">
          <button
            type="button"
            className="aj-fase-tipo"
            data-tipo={f.tipo}
            title="Cambiar el tipo"
            aria-label={`Fase ${i + 1}: ${ETIQUETA_TIPO[f.tipo]}. Cambiar el tipo`}
            onClick={() => cambiar(i, { tipo: siguienteTipo(f.tipo) })}
          >
            {ETIQUETA_TIPO[f.tipo]}
          </button>
          <input
            className="aj-fase-nombre"
            value={f.etiqueta ?? ''}
            maxLength={40}
            placeholder={f.tipo === 'reposo' ? 'Exposición' : 'Aplicación'}
            aria-label={`Nombre de la fase ${i + 1}`}
            onChange={(e) => cambiar(i, { etiqueta: e.target.value })}
          />
          <NumberInput value={f.min} onChange={(v) => cambiar(i, { min: v === '' ? 0 : Number(v) })} unit="min" step={5} min={1} max={300} width={120} />
          <IconBtn icon="x" size={30} title="Quitar la fase" disabled={fases.length === 1} onClick={() => onCambio(fases.filter((_, x) => x !== i))} />
        </div>
      ))}
      <div style={{ padding: '6px 0 12px' }}>
        <Btn variant="soft" size="sm" icon="plus" disabled={fases.length >= 12} onClick={() => onCambio([...fases, faseNueva(fases)])}>Añadir fase</Btn>
      </div>
      {problema ? <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--m-error)' }}>{problema}</p> : null}
    </div>
  );
}
