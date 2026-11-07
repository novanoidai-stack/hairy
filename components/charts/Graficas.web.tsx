// Graficas de numeros: sobrias, un color, y se leen sin leyenda larga. Las de antes eran varias
// tarjetas con un color por metrica; aqui la tinta es el dato, el gris es la referencia y el acento
// solo marca lo que esta pasando ahora.
//
// El SVG se dibuja a los pixeles reales del contenedor (ResizeObserver): con un viewBox estirado el
// texto del eje se deforma en cuanto cambia el ancho.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { alfa, DESIGN_TOKENS } from '@/lib/designTokens';
import { useThemeMode } from '@/lib/themeContext';

// Con variables: las graficas siguen al tema sin tocarlas.
const TINTA = DESIGN_TOKENS.text;
const TINTA_2 = 'var(--m-tinta-2)';
const GRIS = 'var(--m-tinta-4)';
const LINEA = 'var(--m-linea)';
const ACENTO = 'var(--m-acento)';
const FONDO = 'var(--m-fondo)';

/**
 * Que tinta se lee sobre un gris hecho con tinta y opacidad. El cruce esta en el gris medio, que no
 * es la misma opacidad sobre blanco que sobre negro. Por eso depende del tema.
 */
export function useTintaSobreGris() {
  const { isDark } = useThemeMode();
  return (opacidad: number) => (opacidad > (isDark ? 0.465 : 0.575) ? DESIGN_TOKENS.onText : TINTA);
}

function useAncho<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [ancho, setAncho] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setAncho(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setAncho(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, ancho };
}

/** Maximo redondeado hacia arriba a 1, 2 o 5 por potencia de diez: rejilla con numeros limpios. */
function techoBonito(max: number): number {
  if (max <= 0) return 1;
  const potencia = 10 ** Math.floor(Math.log10(max));
  const base = max / potencia;
  const paso = base <= 1 ? 1 : base <= 2 ? 2 : base <= 5 ? 5 : 10;
  return paso * potencia;
}

export type PuntoLinea = {
  /** Lo que se escribe en el eje. Vacio si ese punto no lleva marca. */
  eje: string;
  /** Lo que dice el tooltip: "martes 4 de noviembre". */
  titulo: string;
  valor: number | null;
  referencia?: number | null;
};

export function GraficaLinea({ puntos, formato, alto = 220, etiquetaValor, etiquetaReferencia, resumen }: {
  puntos: PuntoLinea[];
  formato: (v: number) => string;
  alto?: number;
  etiquetaValor?: string;
  etiquetaReferencia?: string;
  /** Texto para lectores de pantalla: la grafica no se ve, esto si. */
  resumen?: string;
}) {
  const { ref, ancho } = useAncho<HTMLDivElement>();
  const [activo, setActivo] = useState<number | null>(null);

  const margen = { arriba: 22, derecha: 8, abajo: 26, izquierda: 8 };
  const valores = puntos.flatMap((p) => [p.valor ?? 0, p.referencia ?? 0]);
  const techo = techoBonito(Math.max(...valores, 0));
  const anchoUtil = Math.max(ancho - margen.izquierda - margen.derecha, 1);
  const altoUtil = alto - margen.arriba - margen.abajo;
  const x = (i: number) => margen.izquierda + (puntos.length > 1 ? (i / (puntos.length - 1)) * anchoUtil : anchoUtil / 2);
  const y = (v: number) => margen.arriba + altoUtil - (v / techo) * altoUtil;

  const trazar = (clave: 'valor' | 'referencia') => {
    let d = '';
    let abierto = false;
    puntos.forEach((p, i) => {
      const v = p[clave];
      if (v == null) { abierto = false; return; }
      d += `${abierto ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
      abierto = true;
    });
    return d;
  };

  const hayReferencia = puntos.some((p) => p.referencia != null);
  // Ultimo punto con dato: es el "hoy" de un periodo en curso.
  const ultimo = useMemo(() => {
    for (let i = puntos.length - 1; i >= 0; i -= 1) if (puntos[i].valor != null) return i;
    return -1;
  }, [puntos]);

  const mover = (clientX: number, marco: DOMRect) => {
    const rel = clientX - marco.left - margen.izquierda;
    const i = puntos.length > 1 ? Math.round((rel / anchoUtil) * (puntos.length - 1)) : 0;
    setActivo(Math.max(0, Math.min(puntos.length - 1, i)));
  };

  const elegido = activo != null ? puntos[activo] : null;
  const izquierdaTip = activo != null ? Math.min(Math.max(x(activo) - 90, 0), Math.max(ancho - 180, 0)) : 0;

  return (
    <div ref={ref} style={{ position: 'relative', width: '100%' }}>
      {ancho > 0 ? (
        <svg
          width={ancho} height={alto} role="img" aria-label={resumen ?? 'Gráfica'} style={{ display: 'block', touchAction: 'pan-y' }}
          onMouseMove={(e) => mover(e.clientX, e.currentTarget.getBoundingClientRect())}
          onMouseLeave={() => setActivo(null)}
          onTouchStart={(e) => mover(e.touches[0].clientX, e.currentTarget.getBoundingClientRect())}
          onTouchMove={(e) => mover(e.touches[0].clientX, e.currentTarget.getBoundingClientRect())}
        >
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={margen.izquierda} x2={ancho - margen.derecha} y1={y(techo * f)} y2={y(techo * f)} stroke={LINEA} />
              {f > 0 ? <text x={margen.izquierda} y={y(techo * f) - 5} fontSize={12} fill={TINTA_2}>{formato(techo * f)}</text> : null}
            </g>
          ))}
          {puntos.map((p, i) => (p.eje ? (
            <text key={i} x={x(i)} y={alto - 7} fontSize={12} fill={TINTA_2} textAnchor={i === 0 ? 'start' : i === puntos.length - 1 ? 'end' : 'middle'}>{p.eje}</text>
          ) : null))}
          {hayReferencia ? <path d={trazar('referencia')} fill="none" stroke={GRIS} strokeWidth={2} strokeDasharray="3 4" strokeLinecap="round" strokeLinejoin="round" /> : null}
          <path d={trazar('valor')} fill="none" stroke={TINTA} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          {ultimo >= 0 && activo == null ? (
            <circle cx={x(ultimo)} cy={y(puntos[ultimo].valor ?? 0)} r={4} fill={ACENTO} stroke={FONDO} strokeWidth={2} />
          ) : null}
          {activo != null ? (
            <>
              <line x1={x(activo)} x2={x(activo)} y1={margen.arriba} y2={alto - margen.abajo} stroke={GRIS} />
              {elegido?.valor != null ? <circle cx={x(activo)} cy={y(elegido.valor)} r={4} fill={TINTA} stroke={FONDO} strokeWidth={2} /> : null}
              {elegido?.referencia != null ? <circle cx={x(activo)} cy={y(elegido.referencia)} r={4} fill={GRIS} stroke={FONDO} strokeWidth={2} /> : null}
            </>
          ) : null}
        </svg>
      ) : <div style={{ height: alto }} />}

      {elegido ? (
        <div style={{
          position: 'absolute', top: 0, left: izquierdaTip, width: 180, padding: '8px 11px', borderRadius: 12, background: FONDO,
          boxShadow: 'var(--m-flota), 0 0 0 1px var(--m-linea)', fontSize: 13, lineHeight: 1.35, pointerEvents: 'none',
        }}>
          <div style={{ color: TINTA_2 }}>{elegido.titulo}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
            <span style={{ color: TINTA_2 }}>{etiquetaValor}</span>
            <strong style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: TINTA }}>{elegido.valor != null ? formato(elegido.valor) : '—'}</strong>
          </div>
          {hayReferencia ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ color: TINTA_2 }}>{etiquetaReferencia}</span>
              <span style={{ fontVariantNumeric: 'tabular-nums', color: TINTA_2 }}>{elegido.referencia != null ? formato(elegido.referencia) : '—'}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {hayReferencia ? (
        <div style={{ display: 'flex', gap: 16, marginTop: 6, fontSize: 13, color: TINTA_2 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <svg width="16" height="4" aria-hidden="true"><line x1="1" x2="15" y1="2" y2="2" stroke={TINTA} strokeWidth="2" strokeLinecap="round" /></svg>
            {etiquetaValor}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <svg width="16" height="4" aria-hidden="true"><line x1="1" x2="15" y1="2" y2="2" stroke={GRIS} strokeWidth="2" strokeDasharray="3 4" strokeLinecap="round" /></svg>
            {etiquetaReferencia}
          </span>
        </div>
      ) : null}
    </div>
  );
}

export type BarraColumna = { eje: string; titulo?: string; valor: number; destacada?: boolean };

/** Columnas verticales: dias de la semana, horas. La barra mas alta es la que se mira. */
export function GraficaColumnas({ barras, formato, alto = 150, resumen }: {
  barras: BarraColumna[];
  formato: (v: number) => string;
  alto?: number;
  resumen?: string;
}) {
  const { ref, ancho } = useAncho<HTMLDivElement>();
  const [activa, setActiva] = useState<number | null>(null);
  const max = Math.max(...barras.map((b) => b.valor), 0);
  const techo = max > 0 ? max : 1;
  const abajo = 22;
  const util = alto - abajo - 18;
  const paso = ancho / Math.max(barras.length, 1);
  const grueso = Math.max(Math.min(paso - 2, 28), 3);

  return (
    <div ref={ref} style={{ position: 'relative', width: '100%' }}>
      {ancho > 0 ? (
        <svg width={ancho} height={alto} role="img" aria-label={resumen ?? 'Gráfica de columnas'} style={{ display: 'block' }} onMouseLeave={() => setActiva(null)}>
          <line x1={0} x2={ancho} y1={alto - abajo} y2={alto - abajo} stroke={LINEA} />
          {barras.map((b, i) => {
            const h = Math.max((b.valor / techo) * util, b.valor > 0 ? 2 : 0);
            const cx = i * paso + paso / 2;
            const encendida = activa === i;
            return (
              <g key={i} onMouseEnter={() => setActiva(i)} onTouchStart={() => setActiva(i)}>
                <rect x={i * paso} y={0} width={paso} height={alto} fill="transparent" />
                <path
                  d={`M${cx - grueso / 2} ${alto - abajo} V${alto - abajo - h + Math.min(4, h)} Q${cx - grueso / 2} ${alto - abajo - h} ${cx - grueso / 2 + Math.min(4, grueso / 2)} ${alto - abajo - h} H${cx + grueso / 2 - Math.min(4, grueso / 2)} Q${cx + grueso / 2} ${alto - abajo - h} ${cx + grueso / 2} ${alto - abajo - h + Math.min(4, h)} V${alto - abajo} Z`}
                  fill={b.destacada ? ACENTO : encendida ? TINTA : GRIS}
                />
                {b.eje ? <text x={cx} y={alto - 6} fontSize={12} fill={TINTA_2} textAnchor="middle">{b.eje}</text> : null}
                {encendida ? (
                  <text x={Math.min(Math.max(cx, 30), ancho - 30)} y={Math.max(alto - abajo - h - 6, 12)} fontSize={13} fontWeight={600} fill={TINTA} textAnchor="middle">{formato(b.valor)}</text>
                ) : null}
              </g>
            );
          })}
        </svg>
      ) : <div style={{ height: alto }} />}
    </div>
  );
}

/** Ranking: nombre, barra fina y valor. Es una lista, no una grafica con ejes. */
export function BarrasLista({ filas, formato }: {
  filas: Array<{ id: string; etiqueta: ReactNode; valor: number; nota?: ReactNode }>;
  formato: (v: number) => string;
}) {
  const max = Math.max(...filas.map((f) => f.valor), 1);
  return (
    <div>
      {filas.map((f) => (
        <div key={f.id} style={{ padding: '9px 0', borderBottom: `1px solid ${LINEA}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 15, color: TINTA }}>{f.etiqueta}</span>
            <span style={{ flexShrink: 0, fontSize: 15, fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: TINTA }}>
              {f.nota ? <span style={{ marginRight: 10, fontWeight: 400, fontSize: 13, color: TINTA_2 }}>{f.nota}</span> : null}
              {formato(f.valor)}
            </span>
          </div>
          <div style={{ marginTop: 6, height: 4, borderRadius: 2, background: 'var(--m-superficie)' }}>
            <div style={{ width: `${(f.valor / max) * 100}%`, height: '100%', borderRadius: 2, background: TINTA }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Dias por franjas: cuanto mas oscuro, mas lleno. Un solo tono, de claro a oscuro. */
export function MapaCalor({ columnas, filas, valor, texto, titulo }: {
  columnas: string[];
  filas: string[];
  /** Entre 0 y 100. */
  valor: (fila: number, columna: number) => number;
  /** Lo que se lee dentro de la celda. */
  texto: (fila: number, columna: number) => string;
  titulo: (fila: number, columna: number) => string;
}) {
  const tintaEncima = useTintaSobreGris();
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `52px repeat(${columnas.length}, minmax(0, 1fr))`, gap: 3, fontSize: 12, color: TINTA_2 }}>
      <span />
      {columnas.map((c) => <span key={c} style={{ textAlign: 'center', paddingBottom: 3 }}>{c}</span>)}
      {filas.map((f, i) => (
        <div key={f} style={{ display: 'contents' }}>
          <span style={{ alignSelf: 'center' }}>{f}</span>
          {columnas.map((c, j) => {
            const v = valor(i, j);
            return (
              <div
                key={c}
                title={titulo(i, j)}
                style={{
                  height: 30, borderRadius: 6, display: 'grid', placeItems: 'center', fontVariantNumeric: 'tabular-nums',
                  background: alfa(TINTA, 0.04 + (Math.min(v, 100) / 100) * 0.86),
                  color: tintaEncima(0.04 + (Math.min(v, 100) / 100) * 0.86),
                }}
              >
                {texto(i, j)}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
