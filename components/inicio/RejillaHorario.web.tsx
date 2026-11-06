// La semana se pinta. Un arrastre marca o borra un rectangulo de dias y horas: de lunes
// a viernes es un gesto, y la comida de toda la semana, otro. La logica vive en
// lib/inicio/horario.ts; aqui solo estan el dedo y el dibujo.
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  alternarDia, aMinutos, celdasDe, filasDe, LETRAS_DIA, MIN_CELDA, NOMBRES_DIA, pintar, rangoDe, resumenSemana, type Celda, type Rango,
} from '@/lib/inicio/horario';
import type { DiaHorario, SemanaHorario } from '@/lib/inicio/tipos';

// Toda la semana tiene que caber sin desplazar: sobre la rejilla el dedo pinta, no mueve la
// pagina. En una pantalla baja las filas encogen.
function altoDeFila(filas: number): number {
  const alto = typeof window === 'undefined' ? 900 : window.innerHeight;
  return Math.max(9, Math.min(15, Math.floor((alto - 340) / filas)));
}

function tramosDe(d: DiaHorario): [number, number][] {
  if (!d.abierto) return [];
  const a = aMinutos(d.apertura);
  const c = aMinutos(d.cierre);
  if (a === null || c === null) return [];
  const pi = aMinutos(d.pausaInicio);
  const pf = aMinutos(d.pausaFin);
  return pi !== null && pf !== null ? [[a, pi], [pf, c]] : [[a, c]];
}

export function RejillaHorario({ semana, onCambio }: { semana: SemanaHorario; onCambio: (s: SemanaHorario) => void }) {
  const rango: Rango = useMemo(() => rangoDe(semana), [semana]);
  const filas = filasDe(rango);
  const ALTO_FILA = useMemo(() => altoDeFila(filas), [filas]);
  const lienzo = useRef<HTMLDivElement>(null);
  const arrastre = useRef<{ desde: Celda; valor: boolean; base: SemanaHorario; ultima: string } | null>(null);
  const [previa, setPrevia] = useState<SemanaHorario | null>(null);
  const [cursor, setCursor] = useState<Celda | null>(null);
  const visible = previa ?? semana;

  const celdaDe = (e: PointerEvent): Celda => {
    const r = (lienzo.current as HTMLDivElement).getBoundingClientRect();
    const dia = Math.floor(((e.clientX - r.left) / r.width) * 7);
    const fila = Math.floor(((e.clientY - r.top) / r.height) * filas);
    return { dia: Math.min(6, Math.max(0, dia)), fila: Math.min(filas - 1, Math.max(0, fila)) };
  };

  const empezar = (e: PointerEvent) => {
    if (e.button > 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const desde = celdaDe(e);
    // La primera celda decide: sobre lo vacio se pinta, sobre lo pintado se borra.
    const valor = !celdasDe(semana[desde.dia], rango)[desde.fila];
    arrastre.current = { desde, valor, base: semana, ultima: `${desde.dia}:${desde.fila}` };
    setPrevia(pintar(semana, desde, desde, valor, rango));
  };

  const mover = (e: PointerEvent) => {
    const a = arrastre.current;
    if (!a) return;
    const c = celdaDe(e);
    const clave = `${c.dia}:${c.fila}`;
    if (clave === a.ultima) return;
    a.ultima = clave;
    setPrevia(pintar(a.base, a.desde, c, a.valor, rango));
  };

  const soltar = () => {
    if (!arrastre.current) return;
    arrastre.current = null;
    if (previa) onCambio(previa);
    setPrevia(null);
  };

  // Teclado: flechas para moverse y espacio para pintar o borrar la media hora.
  const tecla = (e: KeyboardEvent) => {
    const c = cursor ?? { dia: 0, fila: Math.round((9 * 60 - rango.desde) / MIN_CELDA) };
    const mov: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (mov[e.key]) {
      e.preventDefault();
      const [dx, dy] = mov[e.key];
      setCursor({ dia: Math.min(6, Math.max(0, c.dia + dx)), fila: Math.min(filas - 1, Math.max(0, c.fila + dy)) });
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      setCursor(c);
      onCambio(pintar(semana, c, c, !celdasDe(semana[c.dia], rango)[c.fila], rango));
    }
  };

  const alto = filas * ALTO_FILA;
  const y = (min: number) => ((min - rango.desde) / MIN_CELDA) * ALTO_FILA;
  const horas: number[] = [];
  for (let h = Math.ceil(rango.desde / 60); h * 60 <= rango.hasta; h += 2) horas.push(h);

  return (
    <div className="i-horario">
      <div className="i-horario-dias">
        <span />
        {LETRAS_DIA.map((l, i) => (
          <button
            key={l}
            type="button"
            className={`i-dia${visible[i].abierto ? '' : ' cerrado'}`}
            aria-pressed={visible[i].abierto}
            aria-label={`${NOMBRES_DIA[i]}: ${visible[i].abierto ? 'abierto, pulsa para cerrar' : 'cerrado, pulsa para abrir'}`}
            onClick={() => onCambio(alternarDia(semana, i))}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="i-horario-cuerpo">
        <div className="i-horas" style={{ height: alto }} aria-hidden="true">
          {horas.map((h) => <span key={h} style={{ top: y(h * 60) }}>{h}</span>)}
        </div>
        <div
          ref={lienzo}
          className={`i-lienzo${previa ? ' arrastrando' : ''}`}
          style={{ height: alto }}
          role="application"
          aria-label="Horario de la semana. Flechas para moverte, espacio para abrir o cerrar media hora."
          tabIndex={0}
          onPointerDown={empezar}
          onPointerMove={mover}
          onPointerUp={soltar}
          onPointerCancel={soltar}
          onKeyDown={tecla}
          onBlur={() => setCursor(null)}
        >
          {horas.map((h) => <div key={h} className="i-linea-hora" style={{ top: y(h * 60) }} />)}
          {visible.map((d, i) => (
            <div key={LETRAS_DIA[i]} className="i-col">
              {tramosDe(d).map(([ini, fin]) => (
                <div key={ini} className="i-tramo" style={{ top: y(ini), height: y(fin) - y(ini) }} />
              ))}
            </div>
          ))}
          {cursor ? (
            <div
              className="i-cursor"
              style={{ top: cursor.fila * ALTO_FILA, height: ALTO_FILA, left: `${(cursor.dia / 7) * 100}%`, width: `${100 / 7}%` }}
            />
          ) : null}
        </div>
      </div>
      <p className="i-resumen" aria-live="polite">{resumenSemana(visible)}</p>
    </div>
  );
}
