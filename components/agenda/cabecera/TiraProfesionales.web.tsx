// A quien se esta mirando, en el movil.
//
// Con doce personas, deslizar columna a columna hasta llegar a la novena era lo mas lento
// de la agenda. Aqui estan todas por su nombre y un toque lleva a cualquiera. Sustituye a
// la cabecera de columnas: ocupa lo mismo y dice mas.
//
// En el dia salta a su columna; en semana y mes filtra, porque ahi no caben todas.
import { useEffect, useRef } from 'react';
import { Trazo } from '../ui/Trazo.web';

interface Props {
  profesionales: { id: string; nombre: string }[];
  /** De vacaciones todo el dia: se ven apagadas para no tener que preguntar. */
  ausentes?: { id: string; nombre: string }[];
  activoId: string | null;
  /** Hay opcion de ver a todo el equipo a la vez. */
  conTodos: boolean;
  onElegir: (id: string) => void;
  onTodos: () => void;
  /** Lo que se puede hacer con la persona activa. Solo en el dia. */
  onMenu?: (boton: HTMLElement) => void;
  aviso?: string | null;
}

export function TiraProfesionales({ profesionales, ausentes = [], activoId, conTodos, onElegir, onTodos, onMenu, aviso }: Props) {
  const tira = useRef<HTMLDivElement>(null);

  // La activa siempre a la vista: si se llega deslizando la agenda, la tira la acompaña.
  useEffect(() => {
    const t = tira.current;
    const b = t?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!t || !b) return;
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    t.scrollTo({ left: b.offsetLeft - (t.clientWidth - b.offsetWidth) / 2, behavior: quieto ? 'auto' : 'smooth' });
  }, [activoId]);

  return (
    <div className="ag-tira-prof-marco">
      <div className="ag-tira-prof" ref={tira} role="group" aria-label="A quién ver">
        {conTodos ? (
          <button type="button" aria-pressed={activoId === null} onClick={onTodos}>Todos</button>
        ) : null}
        {profesionales.map((p) => (
          <button key={p.id} type="button" aria-pressed={activoId === p.id} onClick={() => onElegir(p.id)}>
            {p.nombre.split(' ')[0]}
          </button>
        ))}
        {ausentes.map((p) => (
          <button key={p.id} type="button" disabled title={`${p.nombre} está de vacaciones`}>{p.nombre.split(' ')[0]}</button>
        ))}
      </div>
      {aviso ? <span className="ag-tira-prof-aviso">{aviso}</span> : null}
      {onMenu ? (
        <button type="button" className="ag-tira-prof-mas" aria-label="Más de esta persona" onClick={(e) => onMenu(e.currentTarget)}>
          <Trazo nombre="puntos" size={18} />
        </button>
      ) : null}
    </div>
  );
}
