// Piezas de la interfaz del destino Clientes, con el lenguaje de docs/fase-b/LENGUAJE.md.
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
// @ts-ignore: react-dom no trae tipos en este proyecto
import { createPortal } from 'react-dom';
import { CSS_CLIENTES } from './estilos.web';

/** Mete los estilos una sola vez, aunque haya varias pantallas o hojas montadas. */
export function Estilos() {
  useEffect(() => {
    if (document.getElementById('mc-estilos')) return;
    const s = document.createElement('style');
    s.id = 'mc-estilos';
    s.textContent = CSS_CLIENTES;
    document.head.appendChild(s);
  }, []);
  return null;
}

// --- Iconos: de linea, monocromos, un solo grosor ---------------------------

const TRAZOS: Record<string, ReactNode> = {
  buscar: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  cerrar: <path d="M6 6l12 12M18 6 6 18" />,
  mas: <path d="M12 5v14M5 12h14" />,
  atras: <path d="m15 5-7 7 7 7" />,
  puntos: <><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></>,
  telefono: <path d="M21 16.5v3a2 2 0 0 1-2.2 2 18 18 0 0 1-7.9-2.8 17.7 17.7 0 0 1-5.5-5.5A18 18 0 0 1 2.6 5.2 2 2 0 0 1 4.6 3h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.4 2.1L8.5 10.7a14 14 0 0 0 5.5 5.5l1.3-1.3a2 2 0 0 1 2.1-.4c.8.3 1.7.5 2.6.6a2 2 0 0 1 1 1.4Z" />,
  mensaje: <path d="M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.4A8.5 8.5 0 1 1 21 12Z" />,
  microfono: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
};

export function Icono({ nombre, tam = 18 }: { nombre: keyof typeof TRAZOS | string; tam?: number }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {TRAZOS[nombre]}
    </svg>
  );
}

// --- Botones ----------------------------------------------------------------

type TipoBoton = 'primario' | 'secundario' | 'texto' | 'peligro' | 'peligro-texto';

export function Boton({ tipo = 'secundario', pequeno, className, children, ...resto }: ButtonHTMLAttributes<HTMLButtonElement> & { tipo?: TipoBoton; pequeno?: boolean }) {
  return (
    <button type="button" className={`mc-btn mc-btn-${tipo}${pequeno ? ' mc-btn-pequeno' : ''}${className ? ` ${className}` : ''}`} {...resto}>
      {children}
    </button>
  );
}

export function Avatar({ nombre, tam = 36 }: { nombre: string; tam?: number }) {
  const iniciales = (nombre || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return <span className="mc-avatar" style={{ width: tam, height: tam, fontSize: Math.round(tam * 0.36) }} aria-hidden="true">{iniciales}</span>;
}

// --- Estructura -------------------------------------------------------------

export function Seccion({ id, titulo, nota, acciones, children, refCaja }: {
  id?: string; titulo: string; nota?: ReactNode; acciones?: ReactNode; children: ReactNode; refCaja?: (el: HTMLElement | null) => void;
}) {
  return (
    <section id={id} className="mc-seccion" ref={refCaja}>
      <div className="mc-seccion-cabeza">
        <h2>{titulo}{nota !== undefined && nota !== null && nota !== '' ? <small>{nota}</small> : null}</h2>
        {acciones ? <div className="mc-seccion-acciones">{acciones}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** Etiqueta a la izquierda, valor a la derecha, linea fina debajo. */
export function Fila({ etiqueta, children, accion, onClick, sinLinea, titulo }: {
  etiqueta: ReactNode; children?: ReactNode; accion?: ReactNode; onClick?: () => void; sinLinea?: boolean; titulo?: string;
}) {
  const clase = `mc-fila${sinLinea ? ' mc-sinlinea' : ''}`;
  const dentro = (
    <>
      <span className="mc-fila-etiqueta">{etiqueta}</span>
      <span className="mc-fila-valor">{children}</span>
      {accion ? <span className="mc-fila-accion">{accion}</span> : null}
    </>
  );
  if (onClick) return <button type="button" className={clase} onClick={onClick} title={titulo}>{dentro}</button>;
  return <div className={clase} title={titulo}>{dentro}</div>;
}

export function Banda({ tipo = 'neutra', children }: { tipo?: 'error' | 'aviso' | 'bien' | 'neutra'; children: ReactNode }) {
  return <div className={`mc-banda mc-banda-${tipo}`} role={tipo === 'error' ? 'alert' : undefined}>{children}</div>;
}

export function Pista({ children }: { children: ReactNode }) {
  return <p className="mc-pista">{children}</p>;
}

// --- Hoja: el inspector de formularios --------------------------------------

export function Hoja({ titulo, subtitulo, onCerrar, children, pie, ancha, bloqueada }: {
  titulo: ReactNode; subtitulo?: ReactNode; onCerrar: () => void; children: ReactNode; pie?: ReactNode; ancha?: boolean;
  /** Mientras guarda no se cierra por accidente. */
  bloqueada?: boolean;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const idTitulo = useId();
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  const bloqueo = useRef(bloqueada);
  bloqueo.current = bloqueada;

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    // El foco entra en la hoja para que el teclado y el lector de pantalla sigan el hilo.
    // En el movil no: abriria el teclado y taparia media hoja.
    const tactil = window.matchMedia?.('(pointer: coarse)').matches;
    const primero = tactil ? null : caja.current?.querySelector<HTMLElement>('input:not([type="file"]), textarea');
    (primero ?? caja.current)?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !bloqueo.current) { e.stopPropagation(); cerrar.current(); }
    };
    document.addEventListener('keydown', tecla, true);
    return () => {
      document.removeEventListener('keydown', tecla, true);
      previo?.focus?.();
    };
  }, []);

  return createPortal(
    <div className="mc">
      <Estilos />
      <div className="mc-velo" onClick={() => { if (!bloqueada) onCerrar(); }} />
      <div ref={caja} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={idTitulo} className={`mc-hoja${ancha ? ' mc-hoja-ancha' : ''}`} style={{ outline: 'none' }}>
        <div className="mc-hoja-cabeza">
          <div style={{ minWidth: 0 }}>
            <h2 id={idTitulo}>{titulo}</h2>
            {subtitulo ? <p className="mc-segundo" style={{ marginTop: 2 }}>{subtitulo}</p> : null}
          </div>
          <button type="button" className="mc-btn mc-btn-texto mc-btn-icono" aria-label="Cerrar" onClick={onCerrar} disabled={bloqueada}>
            <Icono nombre="cerrar" />
          </button>
        </div>
        <div className="mc-hoja-cuerpo">{children}</div>
        {pie ? <div className="mc-hoja-pie">{pie}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

// --- Campos -----------------------------------------------------------------

export function Campo({ etiqueta, ayuda, children }: { etiqueta: string; ayuda?: ReactNode; children: ReactNode }) {
  return (
    <label className="mc-campo">
      <span>{etiqueta}</span>
      {children}
      {ayuda ? <small>{ayuda}</small> : null}
    </label>
  );
}

export function Interruptor({ activo, onCambio, etiqueta, disabled }: { activo: boolean; onCambio: () => void; etiqueta: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={activo} aria-label={etiqueta} className="mc-interruptor" onClick={onCambio} disabled={disabled} />;
}

export function Opciones<T extends string | number>({ valor, opciones, onCambio, etiqueta }: {
  valor: T | null; opciones: { id: T; etiqueta: string }[]; onCambio: (v: T | null) => void; etiqueta: string;
}) {
  return (
    <div className="mc-opciones" role="group" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button key={String(o.id)} type="button" className="mc-opcion" aria-pressed={valor === o.id} onClick={() => onCambio(valor === o.id ? null : o.id)}>
          {o.etiqueta}
        </button>
      ))}
    </div>
  );
}

// --- Menu -------------------------------------------------------------------

export function Menu({ etiqueta, children, disparador }: { etiqueta: string; children: (cerrar: () => void) => ReactNode; disparador?: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setAbierto(false); } };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc, true); };
  }, [abierto]);
  return (
    <div className="mc-menu-caja" ref={caja}>
      {disparador ? (
        <button type="button" className="mc-filtro" aria-expanded={abierto} aria-label={etiqueta} onClick={() => setAbierto((v) => !v)}>{disparador}</button>
      ) : (
        <button type="button" className="mc-btn mc-btn-secundario mc-btn-icono" aria-expanded={abierto} aria-label={etiqueta} onClick={() => setAbierto((v) => !v)}>
          <Icono nombre="puntos" />
        </button>
      )}
      {abierto ? <div className="mc-menu" role="menu">{children(() => setAbierto(false))}</div> : null}
    </div>
  );
}

// --- Avisos flotantes -------------------------------------------------------

type Tostada = { texto: string; deshacer?: () => void };
const ContextoTostada = createContext<(t: Tostada) => void>(() => {});

export function useTostada() {
  return useContext(ContextoTostada);
}

export function ProveedorTostadas({ children }: { children: ReactNode }) {
  const [tostada, setTostada] = useState<Tostada | null>(null);
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avisar = useCallback((t: Tostada) => {
    if (reloj.current) clearTimeout(reloj.current);
    setTostada(t);
    reloj.current = setTimeout(() => setTostada(null), t.deshacer ? 6000 : 3000);
  }, []);
  useEffect(() => () => { if (reloj.current) clearTimeout(reloj.current); }, []);
  const valor = useMemo(() => avisar, [avisar]);
  return (
    <ContextoTostada.Provider value={valor}>
      {children}
      {tostada ? (
        <div className="mc-tostada" role="status">
          <span>{tostada.texto}</span>
          {tostada.deshacer ? <button type="button" onClick={() => { tostada.deshacer?.(); setTostada(null); }}>Deshacer</button> : null}
        </div>
      ) : null}
    </ContextoTostada.Provider>
  );
}
