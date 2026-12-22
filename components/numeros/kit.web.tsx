// Piezas comunes de las pantallas de numeros (Caja, Salon, Equipo, Jornada, Stock, Presupuestos).
// Una sola forma de hacer cada cosa: antes cada pantalla traia sus TOKENS, sus iconos en SVG
// incrustado y sus tarjetas. Las reglas estan en docs/fase-b/LENGUAJE.md y el aspecto en
// numeros.css; aqui no hay estilos en linea salvo lo que depende de un dato.
import './numeros.css';
import {
  useCallback, useEffect, useId, useRef, useState,
  type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { Ionicons } from '@expo/vector-icons';
import { formatNumero, formatPct } from '@/lib/dinero';

const clases = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');

// ---------------------------------------------------------------------------
// Lienzo
// ---------------------------------------------------------------------------
export function Pagina({ children, ancho, onScroll }: {
  children: ReactNode;
  /** 'estrecho' para lectura y formularios, 'ancho' para tablas. */
  ancho?: 'estrecho' | 'ancho';
  onScroll?: () => void;
}) {
  return (
    <main className="n-pagina" onScroll={onScroll}>
      <div className={clases('n-lienzo', ancho)}>{children}</div>
    </main>
  );
}

export function Cabecera({ titulo, detalle, atras, acciones }: {
  titulo: ReactNode;
  detalle?: ReactNode;
  /** Vuelta al destino padre: Salon no vive en la barra como pestana propia de cada apartado. */
  atras?: { etiqueta: string; onPress: () => void };
  acciones?: ReactNode;
}) {
  return (
    <>
      {atras ? (
        <button type="button" className="n-atras" onClick={atras.onPress}>
          <Ionicons name="chevron-back" size={18} color="currentColor" />
          {atras.etiqueta}
        </button>
      ) : null}
      <header className="n-cabeza">
        <div style={{ minWidth: 0 }}>
          <h1>{titulo}</h1>
          {detalle ? <div className="n-cabeza-detalle">{detalle}</div> : null}
        </div>
        {acciones ? <div className="n-cabeza-acciones">{acciones}</div> : null}
      </header>
    </>
  );
}

export function Seccion({ titulo, nota, texto, accion, id, children }: {
  titulo?: ReactNode;
  nota?: ReactNode;
  texto?: ReactNode;
  accion?: ReactNode;
  id?: string;
  children?: ReactNode;
}) {
  return (
    <section className="n-seccion" id={id}>
      {titulo || accion ? (
        <div className="n-seccion-cabeza">
          <h2>{titulo}</h2>
          {nota ? <span className="n-seccion-nota">{nota}</span> : null}
          {accion ? <span className="n-seccion-accion">{accion}</span> : null}
        </div>
      ) : null}
      {texto ? <p className="n-seccion-texto">{texto}</p> : null}
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Fila: etiqueta a la izquierda, valor o control a la derecha, linea fina debajo.
// ---------------------------------------------------------------------------
export function Fila({ titulo, detalle, valor, cifra, nota, tono, importe, grande, inicio, onPress, flecha, marcada, accion, ...resto }: {
  titulo: ReactNode;
  detalle?: ReactNode;
  valor?: ReactNode;
  /** Lo que se mira primero en esta fila: grande y a la derecha. Sustituye a `valor`. */
  cifra?: ReactNode;
  /** Lo que aclara la cifra, debajo y en pequeno. */
  nota?: ReactNode;
  /** Color de la cifra. Solo si avisa o falla: lo normal va en tinta. */
  tono?: 'aviso' | 'error' | 'bien';
  /** El valor es dinero en una lista: un punto mas grande que el titulo, para bajar por la columna. */
  importe?: boolean;
  /** La fila es un destino, no un dato: titulo grande y mas aire. */
  grande?: boolean;
  /** Lo que va delante del titulo: un avatar, una casilla. */
  inicio?: ReactNode;
  onPress?: () => void;
  flecha?: boolean;
  marcada?: boolean;
  /** Control a la derecha que no debe disparar onPress. */
  accion?: ReactNode;
  [dato: `data-${string}`]: string | undefined;
}) {
  const dentro = (
    <>
      {inicio}
      <span className="n-fila-principal">
        <span className="n-fila-titulo">{titulo}</span>
        {detalle ? <span className="n-fila-detalle">{detalle}</span> : null}
      </span>
      {cifra !== undefined && cifra !== null ? <span className={clases('n-fila-cifra', tono)}>{cifra}{nota ? <small>{nota}</small> : null}</span> : null}
      {valor !== undefined && valor !== null ? <span className={clases('n-fila-valor', importe && 'importe')}>{valor}</span> : null}
      {accion}
      {flecha ? <span className="n-fila-flecha"><Ionicons name="chevron-forward" size={17} color="currentColor" /></span> : null}
    </>
  );
  const clase = clases('n-fila', marcada && 'marcada', grande && 'grande');
  // Un control dentro de un boton no es HTML valido: con accion la fila es un div.
  if (onPress && !accion) return <button type="button" className={clase} onClick={onPress} {...resto}>{dentro}</button>;
  if (!onPress) return <div className={clase} {...resto}>{dentro}</div>;
  return (
    <div
      className={clase} role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={onPress}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onPress(); } }}
      {...resto}
    >
      {dentro}
    </div>
  );
}

export function Lista({ children, sinLinea, entera }: {
  children: ReactNode;
  sinLinea?: boolean;
  /** El detalle se lee entero aunque ocupe dos lineas: condiciones, precios, lo que falta. */
  entera?: boolean;
}) {
  return <div className={clases('n-lista', sinLinea && 'sin-linea', entera && 'entera')}>{children}</div>;
}

// ---------------------------------------------------------------------------
// Cifras
// ---------------------------------------------------------------------------
export function Cifra({ etiqueta, valor, nota, grande, derecha }: {
  etiqueta: ReactNode;
  valor: ReactNode;
  nota?: ReactNode;
  grande?: boolean;
  /** Pegada al borde derecho: la segunda cifra de una cabecera. */
  derecha?: boolean;
}) {
  return (
    <div className={clases('n-cifra', grande && 'grande', derecha && 'derecha')}>
      <div className="n-cifra-etiqueta">{etiqueta}</div>
      <div className="n-cifra-valor">{valor}</div>
      {nota ? <div className="n-cifra-nota">{nota}</div> : null}
    </div>
  );
}

export function Cifras({ children }: { children: ReactNode }) {
  return <div className="n-cifras">{children}</div>;
}

/**
 * Variacion contra el periodo anterior: verde si es buena, rojo si es mala. `bueno` lo dice quien la
 * pinta, porque subir no siempre es bueno: mas gastos o mas cancelaciones van en rojo.
 */
export function Delta({ pct, puntos, sufijo, bueno = 'sube' }: { pct?: number | null; puntos?: number | null; sufijo?: string; bueno?: 'sube' | 'baja' | 'ninguno' }) {
  const v = pct ?? puntos;
  if (v == null || !Number.isFinite(v)) return null;
  const redondeado = Math.round(Math.abs(v));
  if (redondeado === 0) return <span className="n-delta">Igual{sufijo ? ` ${sufijo}` : ''}</span>;
  const flecha = v > 0 ? '↑' : '↓';
  const texto = pct != null ? formatPct(Math.abs(pct)) : `${formatNumero(Math.abs(v))} ${redondeado === 1 ? 'punto' : 'puntos'}`;
  const tono = bueno === 'ninguno' ? undefined : (v > 0) === (bueno === 'sube') ? 'bien' : 'mal';
  return <span className="n-delta" data-tono={tono}>{flecha} {texto}{sufijo ? ` ${sufijo}` : ''}</span>;
}

// ---------------------------------------------------------------------------
// Botones y controles
// ---------------------------------------------------------------------------
type TipoBoton = 'principal' | 'secundario' | 'tinta' | 'quieto' | 'peligro';

export function Boton({ tipo = 'secundario', ancho, compacto, grande, icono, children, ...resto }: {
  tipo?: TipoBoton;
  ancho?: boolean;
  compacto?: boolean;
  grande?: boolean;
  icono?: keyof typeof Ionicons.glyphMap;
  children?: ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement> & { [dato: `data-${string}`]: string | undefined }) {
  return (
    <button
      type="button"
      {...resto}
      className={clases('n-btn', tipo, ancho && 'ancho', compacto && 'compacto', grande && 'grande', resto.className)}
    >
      {icono ? <Ionicons name={icono} size={compacto ? 15 : 17} color="currentColor" /> : null}
      {children}
    </button>
  );
}

export function Enlace({ neutro, children, ...resto }: { neutro?: boolean; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...resto} className={clases('n-enlace', neutro && 'neutro', resto.className)}>{children}</button>;
}

export function Segmento<V extends string>({ opciones, valor, onCambio, ancho, alto, etiqueta }: {
  opciones: Array<{ valor: V; etiqueta: ReactNode }>;
  valor: V;
  onCambio: (v: V) => void;
  ancho?: boolean;
  alto?: boolean;
  etiqueta?: string;
}) {
  return (
    <div className={clases('n-segmento', ancho && 'ancho', alto && 'alto')} role="tablist" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button key={o.valor} type="button" role="tab" aria-selected={o.valor === valor} onClick={() => onCambio(o.valor)}>
          {o.etiqueta}
        </button>
      ))}
    </div>
  );
}

export function Pestanas<V extends string>({ opciones, valor, onCambio, etiqueta }: {
  opciones: Array<{ valor: V; etiqueta: ReactNode; [dato: `data-${string}`]: string | undefined }>;
  valor: V;
  onCambio: (v: V) => void;
  etiqueta?: string;
}) {
  return (
    <div className="n-pestanas" role="tablist" aria-label={etiqueta}>
      {opciones.map(({ valor: v, etiqueta: texto, ...datos }) => (
        <button key={v} type="button" role="tab" aria-selected={v === valor} onClick={() => onCambio(v)} {...datos}>
          {texto}
        </button>
      ))}
    </div>
  );
}

export function Interruptor({ activo, onCambio, etiqueta, disabled }: {
  activo: boolean;
  onCambio: (v: boolean) => void;
  etiqueta: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button" role="switch" aria-checked={activo} aria-label={etiqueta} disabled={disabled}
      className="n-interruptor" onClick={() => onCambio(!activo)}
    />
  );
}

/** Menos, numero, mas. Para contar billetes o pedir unidades sin teclado. */
export function Paso({ valor, onCambio, minimo = 0, maximo, etiqueta }: {
  valor: number;
  onCambio: (v: number) => void;
  minimo?: number;
  maximo?: number;
  etiqueta: string;
}) {
  const fijar = (v: number) => {
    const acotado = Math.max(minimo, maximo != null ? Math.min(maximo, v) : v);
    onCambio(acotado);
  };
  return (
    <span className="n-paso">
      <button type="button" aria-label={`Quitar uno de ${etiqueta}`} disabled={valor <= minimo} onClick={() => fijar(valor - 1)}>−</button>
      <input
        inputMode="numeric" aria-label={etiqueta} value={valor === 0 ? '' : String(valor)} placeholder="0"
        onChange={(e) => fijar(parseInt(e.target.value.replace(/\D/g, ''), 10) || 0)}
      />
      <button type="button" aria-label={`Sumar uno a ${etiqueta}`} disabled={maximo != null && valor >= maximo} onClick={() => fijar(valor + 1)}>+</button>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Formularios
// ---------------------------------------------------------------------------
export function Campo({ etiqueta, ayuda, error, children }: {
  etiqueta: ReactNode;
  ayuda?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="n-campo">
      <span className="n-campo-etiqueta">{etiqueta}</span>
      {children}
      {error ? <span className="n-campo-ayuda n-error-texto">{error}</span> : ayuda ? <span className="n-campo-ayuda">{ayuda}</span> : null}
    </label>
  );
}

export function Entrada({ importe, ...resto }: { importe?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  return <input {...resto} className={clases('n-entrada', importe && 'importe', resto.className)} inputMode={resto.inputMode ?? (importe ? 'decimal' : undefined)} />;
}

export function Selector({ children, ...resto }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...resto} className={clases('n-selector', resto.className)}>{children}</select>;
}

export function Area(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={clases('n-area', props.className)} />;
}

export function Buscador({ valor, onCambio, placeholder = 'Buscar', etiqueta }: {
  valor: string;
  onCambio: (v: string) => void;
  placeholder?: string;
  etiqueta?: string;
}) {
  return (
    <label className="n-buscador">
      <Ionicons name="search-outline" size={16} color="currentColor" />
      <input
        className="n-entrada" type="search" value={valor} placeholder={placeholder} aria-label={etiqueta ?? placeholder}
        onChange={(e) => onCambio(e.target.value)}
      />
    </label>
  );
}

// ---------------------------------------------------------------------------
// Avisos
// ---------------------------------------------------------------------------
export function Aviso({ tono, titulo, texto, acciones, children }: {
  tono?: 'aviso' | 'error' | 'bien';
  titulo?: ReactNode;
  texto?: ReactNode;
  acciones?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={clases('n-aviso', tono)} role={tono === 'error' ? 'alert' : 'status'}>
      <span className="n-aviso-marca" />
      <span className="n-aviso-texto">
        {titulo ? <strong>{titulo}</strong> : null}
        {texto ? <small>{texto}</small> : null}
        {children}
      </span>
      {acciones ? <span className="n-aviso-acciones">{acciones}</span> : null}
    </div>
  );
}

export function Marca({ tono, children }: { tono?: 'aviso' | 'error' | 'bien' | 'acento'; children: ReactNode }) {
  return <span className={clases('n-marca', tono)}>{children}</span>;
}

/** Abierto o cerrado, de un vistazo y sin depender del color: relleno o contorno. */
export function Punto({ abierto, tono }: { abierto?: boolean; tono?: 'aviso' | 'bien' }) {
  return <span className={clases('n-punto', abierto && 'abierto', tono)} aria-hidden />;
}

export function Vacio({ titulo, children }: { titulo?: ReactNode; children?: ReactNode }) {
  return (
    <div className="n-vacio">
      {titulo ? <strong>{titulo}</strong> : null}
      {children}
    </div>
  );
}

export function Cargando({ lineas = 5 }: { lineas?: number }) {
  return (
    <div className="n-cargando" aria-busy="true" aria-label="Cargando">
      <div className="n-hueso alto" />
      {Array.from({ length: lineas }, (_, i) => (
        <div key={i} className="n-hueso" style={{ width: `${92 - (i % 3) * 14}%` }} />
      ))}
    </div>
  );
}

export function Avatar({ nombre, foto, tamano = 32 }: { nombre: string; foto?: string | null; tamano?: number }) {
  const iniciales = nombre.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <span className="n-avatar" style={{ width: tamano, height: tamano, fontSize: Math.round(tamano * 0.38) }}>
      {foto ? <img src={foto} alt="" /> : iniciales}
    </span>
  );
}

export function Barra({ pct, acento }: { pct: number; acento?: boolean }) {
  const ancho = Math.max(0, Math.min(100, pct));
  return <div className={clases('n-barra', acento && 'acento')}><i style={{ width: `${ancho}%` }} /></div>;
}

export function Pliegue({ titulo, nota, abierto, children }: {
  titulo: ReactNode;
  nota?: ReactNode;
  abierto?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="n-pliegue" open={abierto}>
      <summary>
        <span style={{ minWidth: 0 }}>{titulo}</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          {nota ? <span className="n-suave n-t13" style={{ fontWeight: 400 }}>{nota}</span> : null}
          <Ionicons name="chevron-forward" size={17} color="var(--m-tinta-4)" />
        </span>
      </summary>
      <div className="n-pliegue-cuerpo">{children}</div>
    </details>
  );
}

// ---------------------------------------------------------------------------
// Hoja: inspector a la derecha en escritorio, desde abajo en movil.
// ---------------------------------------------------------------------------
export function Hoja({ titulo, detalle, onCerrar, pie, tamano, alta, velo = true, children, ...datos }: {
  titulo: ReactNode;
  detalle?: ReactNode;
  onCerrar: () => void;
  pie?: ReactNode;
  tamano?: 'ancha' | 'muy-ancha';
  /** En movil ocupa toda la altura aunque el contenido sea corto. */
  alta?: boolean;
  /** Sin velo no se oscurece lo de detras: para consultar sin perder el sitio. */
  velo?: boolean;
  children: ReactNode;
  [dato: `data-${string}`]: string | undefined;
}) {
  const marco = useRef<HTMLDivElement | null>(null);
  const idTitulo = useId();

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    marco.current?.focus();
    return () => { previo?.focus?.(); };
  }, []);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onCerrar(); return; }
      // Con velo, el foco no se sale de la hoja: el teclado no debe acabar detras de ella.
      if (e.key !== 'Tab' || !velo || !marco.current) return;
      const foco = marco.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])');
      if (foco.length === 0) return;
      const primero = foco[0];
      const ultimo = foco[foco.length - 1];
      const activo = document.activeElement;
      if (e.shiftKey && (activo === primero || activo === marco.current)) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && activo === ultimo) { e.preventDefault(); primero.focus(); }
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onCerrar, velo]);

  return createPortal(
    <>
      {velo ? <div className="n-velo" onClick={onCerrar} /> : null}
      <div
        ref={marco} tabIndex={-1} role="dialog" aria-modal={velo} aria-labelledby={idTitulo}
        className={clases('n-hoja', tamano, alta && 'alta')} style={{ outline: 'none' }} {...datos}
      >
        <span className="n-agarre" />
        <div className="n-hoja-cabeza">
          <div style={{ minWidth: 0 }}>
            <h2 className="n-hoja-titulo" id={idTitulo}>{titulo}</h2>
            {detalle ? <div className="n-hoja-detalle">{detalle}</div> : null}
          </div>
          <button type="button" className="n-hoja-cerrar" aria-label="Cerrar" onClick={onCerrar}>
            <Ionicons name="close" size={21} color="currentColor" />
          </button>
        </div>
        <div className="n-hoja-cuerpo">{children}</div>
        {pie ? <div className="n-hoja-pie">{pie}</div> : null}
      </div>
    </>,
    document.body,
  );
}

/** Confirmacion de lo que no tiene vuelta. Sustituye a window.confirm, que no respeta nada. */
export function Dialogo({ titulo, texto, confirmar, cancelar = 'Cancelar', peligro, ocupado, onConfirmar, onCancelar, children }: {
  titulo: ReactNode;
  texto?: ReactNode;
  confirmar: string;
  cancelar?: string;
  peligro?: boolean;
  ocupado?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
  children?: ReactNode;
}) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancelar(); };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onCancelar]);

  return createPortal(
    <div className="n-dialogo-marco" onClick={onCancelar}>
      <div className="n-dialogo" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h2>{titulo}</h2>
        {texto ? <p>{texto}</p> : null}
        {children}
        <div className="n-dialogo-acciones">
          <Boton tipo="secundario" onClick={onCancelar} disabled={ocupado}>{cancelar}</Boton>
          <Boton tipo={peligro ? 'tinta' : 'principal'} onClick={onConfirmar} disabled={ocupado} autoFocus>{confirmar}</Boton>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------------------
// Aviso breve: confirma algo que ya ha pasado, y se va solo.
// ---------------------------------------------------------------------------
type Breve = { texto: string; error?: boolean; accion?: { etiqueta: string; onPress: () => void } };

export function useBreve() {
  const [breve, setBreve] = useState<Breve | null>(null);
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mostrar = useCallback((texto: string, opciones: Omit<Breve, 'texto'> = {}) => {
    if (reloj.current) clearTimeout(reloj.current);
    setBreve({ texto, ...opciones });
    reloj.current = setTimeout(() => setBreve(null), opciones.error ? 6000 : 3500);
  }, []);

  useEffect(() => () => { if (reloj.current) clearTimeout(reloj.current); }, []);

  const nodo = breve
    ? createPortal(
      <div className={clases('n-breve', breve.error && 'error')} role={breve.error ? 'alert' : 'status'}>
        <span>{breve.texto}</span>
        {breve.accion ? <button type="button" onClick={() => { breve.accion?.onPress(); setBreve(null); }}>{breve.accion.etiqueta}</button> : null}
      </div>,
      document.body,
    )
    : null;

  return { mostrar, nodo };
}
