// Piezas comunes del inspector y del compositor. Una sola forma de cada cosa.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
// @ts-ignore
import { createPortal } from 'react-dom';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { claseForma, etiquetaForma, partesAlergia } from '@/lib/agenda/presentacionCita';
import type { FaseCita } from '@/lib/agenda/estadoCita';
import { tarifaDe } from '@/lib/portal/domicilio';
import './cita.css';

const SVG = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const IconoCerrar = () => <svg {...SVG}><path d="M6 6l12 12M18 6L6 18" /></svg>;
export const IconoAtras = () => <svg {...SVG}><path d="M15 5l-7 7 7 7" /></svg>;
export const IconoMas = () => <svg {...SVG}><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></svg>;
export const IconoFlecha = () => <svg {...SVG} width={14} height={14}><path d="M9 5l7 7-7 7" /></svg>;
export const IconoAviso = () => <svg {...SVG}><path d="M12 4l9 16H3L12 4z" /><path d="M12 10v4M12 17.5v.01" /></svg>;
export const IconoCheck = () => <svg {...SVG} width={18} height={18}><path d="M5 12.5l4.5 4.5L19 7" /></svg>;

export function Forma({ fase }: { fase: FaseCita }) {
  return <span className={claseForma(fase)}>{etiquetaForma(fase)}</span>;
}

export function Boton({
  variante = 'secundario',
  cargando,
  children,
  ...resto
}: {
  variante?: 'principal' | 'secundario' | 'peligro';
  cargando?: boolean;
  children: ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...resto} className={`ci-boton ci-boton--${variante}`} disabled={resto.disabled || cargando}>
      {children}
    </button>
  );
}

export function Aviso({ tono = 'aviso', children }: { tono?: 'aviso' | 'error' | 'bien' | 'info'; children: ReactNode }) {
  return <p className={`ci-aviso ci-aviso--${tono}`} role={tono === 'error' ? 'alert' : undefined}>{children}</p>;
}

/** La alergia de la clienta: lo que tiene se lee de un vistazo y el detalle va debajo. */
export function Alergia({ texto, estilo }: { texto: string; estilo?: CSSProperties }) {
  const { titular, resto } = partesAlergia(texto);
  return (
    <p className="ci-alergia" role="alert" style={estilo}>
      <IconoAviso />
      <span><strong>{titular}</strong>{resto ? ` ${resto}` : ''}</span>
    </p>
  );
}

export function Fila({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  // Un texto largo a la derecha se lee mal: baja a su propia linea.
  const larga = typeof children === 'string' && children.length > 30;
  return (
    <div className={`ci-fila${larga ? ' ci-fila--larga' : ''}`}>
      <span className="ci-fila-et">{etiqueta}</span>
      <span className="ci-fila-valor">{children}</span>
    </div>
  );
}

export function FilaBoton({
  etiqueta,
  valor,
  disabled,
  onClick,
}: {
  etiqueta: string;
  valor: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className="ci-fila ci-fila--boton" disabled={disabled} onClick={onClick}>
      <span className="ci-fila-et">{etiqueta}</span>
      <span className="ci-fila-valor">{valor}{!disabled && <IconoFlecha />}</span>
    </button>
  );
}

export function Interruptor({
  etiqueta,
  activo,
  onChange,
  disabled,
}: {
  etiqueta: ReactNode;
  activo: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="ci-interruptor">
      <span>{etiqueta}</span>
      <input type="checkbox" checked={activo} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="ci-interruptor-pista" />
    </label>
  );
}

// Euros con coma o con punto, sin perder lo que se esta escribiendo («7,» camino de «7,50»).
export function CampoEuros({ valor, onCambio, etiqueta }: { valor: number; onCambio: (v: number) => void; etiqueta: string }) {
  const comoTexto = (n: number) => (n ? String(n).replace('.', ',') : '');
  const [texto, setTexto] = useState(() => comoTexto(valor));
  // Si cambia desde fuera (al marcar domicilio llega la tarifa del salon), se ve; si es lo mismo, no se toca.
  useEffect(() => { setTexto((t) => (tarifaDe(t) === valor ? t : comoTexto(valor))); }, [valor]);
  return (
    <input
      className="ci-campo"
      style={{ width: 84, textAlign: 'right' }}
      inputMode="decimal"
      value={texto}
      placeholder="0"
      aria-label={etiqueta}
      onChange={(e) => {
        setTexto(e.target.value);
        onCambio(Math.min(1000, tarifaDe(e.target.value)));
      }}
    />
  );
}

export function Pasos({
  valor,
  texto,
  onCambio,
  paso = 5,
  min = 0,
  max = 480,
  etiqueta,
}: {
  valor: number;
  texto: string;
  onCambio: (v: number) => void;
  paso?: number;
  min?: number;
  max?: number;
  etiqueta: string;
}) {
  return (
    <span className="ci-pasos">
      <button type="button" aria-label={`Quitar ${paso} minutos a ${etiqueta}`} disabled={valor <= min} onClick={() => onCambio(Math.max(min, valor - paso))}>−</button>
      <span>{texto}</span>
      <button type="button" aria-label={`Añadir ${paso} minutos a ${etiqueta}`} disabled={valor >= max} onClick={() => onCambio(Math.min(max, valor + paso))}>+</button>
    </span>
  );
}

const leerZoom = () => {
  if (typeof document === 'undefined') return 1;
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--mecha-zoom')) || 1;
};

/** Alto de la barra superior, para no meterse debajo. */
export function altoBarra(): number {
  if (typeof document === 'undefined') return 52;
  const b = document.querySelector('.m-barra')?.getBoundingClientRect().bottom ?? 0;
  return Math.max(0, Math.round(b / leerZoom()));
}

// Cambiar de cita con el inspector abierto lo vuelve a montar (la agenda le pone
// `key`). Sin esto, cada clic en otra cita repetiria la entrada del panel.
let ultimoCierre = 0;

export const ANCHO_INSPECTOR = 420;

/**
 * El marco del inspector: fijo a la derecha y sin velo, para que la agenda siga
 * viva detras. En movil, una hoja desde abajo que se cierra arrastrando.
 *
 * Publica su ancho en `--m-inspector-ancho`: la agenda puede reservar ese hueco
 * para que el panel no le tape la ultima columna.
 */
export function PanelLateral({
  children,
  etiqueta,
  ancho = ANCHO_INSPECTOR,
  autoFoco = true,
  onCerrar,
}: {
  children: ReactNode;
  etiqueta: string;
  ancho?: number;
  /** El compositor pone el foco en lo que hay que escribir. */
  autoFoco?: boolean;
  onCerrar: () => void;
}) {
  const { isMobile } = useResponsive();
  const [quieto] = useState(() => Date.now() - ultimoCierre < 120);
  const [arriba] = useState(altoBarra);
  const [arrastre, setArrastre] = useState<number | null>(null);
  const inicioToque = useRef(0);
  const marco = useRef<HTMLDivElement | null>(null);

  // El foco entra en el panel: Intro y Esc hablan con el, y un lector de pantalla
  // lee lo que se acaba de abrir.
  useEffect(() => {
    if (!autoFoco) return;
    marco.current?.focus({ preventScroll: true });
  }, [autoFoco]);

  // En un movil el teclado tapa lo fijo abajo: la hoja sube para que lo que se escribe
  // y sus resultados sigan a la vista.
  useEffect(() => {
    const vv = window.visualViewport;
    const el = marco.current;
    if (!isMobile || !vv || !el) return;
    const medir = () => {
      const tapado = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      el.style.setProperty('--ci-teclado', `${tapado}px`);
    };
    medir();
    vv.addEventListener('resize', medir);
    vv.addEventListener('scroll', medir);
    return () => {
      vv.removeEventListener('resize', medir);
      vv.removeEventListener('scroll', medir);
    };
  }, [isMobile]);

  useEffect(() => {
    const raiz = document.documentElement;
    raiz.style.setProperty('--m-inspector-ancho', isMobile ? '0px' : `${ancho}px`);
    return () => {
      ultimoCierre = Date.now();
      raiz.style.removeProperty('--m-inspector-ancho');
    };
  }, [ancho, isMobile]);

  const contenido = isMobile ? (
    <>
      <div className="ci-velo" onClick={onCerrar} />
      <div
        ref={marco}
        tabIndex={-1}
        className={`ci ci-hoja${arrastre !== null ? ' ci-hoja--arrastrando' : ''}`}
        role="dialog"
        aria-label={etiqueta}
        style={arrastre ? { transform: `translateY(${arrastre}px)` } : undefined}
      >
        <div
          className="ci-asa"
          onTouchStart={(e) => {
            inicioToque.current = e.touches[0].clientY;
            setArrastre(0);
          }}
          onTouchMove={(e) => setArrastre(Math.max(0, e.touches[0].clientY - inicioToque.current))}
          onTouchEnd={() => {
            if ((arrastre ?? 0) > 96) onCerrar();
            setArrastre(null);
          }}
        />
        {children}
      </div>
    </>
  ) : (
    <div
      ref={marco}
      tabIndex={-1}
      className={`ci ci-panel${quieto ? ' ci-panel--quieto' : ''}`}
      role="dialog"
      aria-label={etiqueta}
      style={{ width: ancho, top: arriba }}
    >
      {children}
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(contenido, document.body) : contenido;
}

/** Abierta o plegada, se recuerda mientras dura la sesion: quien mira la formula en una cita la quiere ver en la siguiente. */
const seccionesAbiertas = new Set<string>();

export function Seccion({
  id,
  titulo,
  resumen,
  abiertaAlInicio,
  forzarAbierta,
  children,
}: {
  id: string;
  titulo: string;
  resumen?: ReactNode;
  abiertaAlInicio?: boolean;
  /** Cambia a true para abrirla desde fuera. */
  forzarAbierta?: boolean;
  children: ReactNode;
}) {
  const [abierta, setAbierta] = useState(() => !!abiertaAlInicio || seccionesAbiertas.has(id));
  useEffect(() => {
    if (forzarAbierta) setAbierta(true);
  }, [forzarAbierta]);
  return (
    <section className={`ci-seccion${abierta ? ' ci-seccion--abierta' : ''}`} data-seccion={id}>
      <button
        type="button"
        className="ci-seccion-boton"
        aria-expanded={abierta}
        onClick={() => {
          const v = !abierta;
          if (v) seccionesAbiertas.add(id);
          else seccionesAbiertas.delete(id);
          setAbierta(v);
        }}
      >
        <span className="ci-seccion-titulo">{titulo}</span>
        <span className="ci-seccion-resumen">{resumen}</span>
        <span className="ci-seccion-flecha"><IconoFlecha /></span>
      </button>
      {abierta && <div className="ci-seccion-cuerpo">{children}</div>}
    </section>
  );
}
