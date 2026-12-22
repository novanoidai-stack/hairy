// Piezas de las paginas publicas. Sin cajas: tamano, aire y una linea fina (LENGUAJE.md).

import { useEffect, useId, useRef, useState } from 'react';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';
import { formatearTelefono } from '@/lib/portal/telefono';
import { urlNegocio, type MarcaNegocio } from '@/lib/negocio/enlaces';
import { useAjustes } from './base';

const TRAZOS = {
  check: 'M20 6 9 17l-5-5',
  mas: 'M12 5v14M5 12h14',
  izquierda: 'm15 18-6-6 6-6',
  derecha: 'm9 18 6-6-6-6',
  cerrar: 'M18 6 6 18M6 6l12 12',
  buscar: 'm21 21-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  candado: 'M7 11V7a5 5 0 0 1 10 0v4M5 11h14a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1Z',
} as const;

export function Icono({ nombre, tam = 20 }: { nombre: keyof typeof TRAZOS; tam?: number }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}

const ESTRELLA = 'M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.6L12 17.5l-5.9 3.2 1.2-6.6L2.5 9.5l6.6-.9z';

export function Estrella({ tam = 16, llena = true }: { tam?: number; llena?: boolean }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24" aria-hidden="true" fill={llena ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={llena ? 0 : 1.5} strokeLinejoin="round">
      <path d={ESTRELLA} />
    </svg>
  );
}

type PropsBoton = ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: 'principal' | 'secundario' | 'enlace' | 'peligro';
  cargando?: boolean;
  type?: 'button' | 'submit';
  children: ReactNode;
};

export function Boton({ variante = 'principal', cargando, disabled, type = 'button', children, ...resto }: PropsBoton) {
  return (
    <button {...resto} type={type} className={`boton boton-${variante}`} disabled={disabled || cargando} aria-busy={cargando ? 'true' : undefined}>
      {children}
    </button>
  );
}

export function BotonEnlace({ href, variante = 'secundario', children, ...resto }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; variante?: 'principal' | 'secundario' | 'enlace'; children: ReactNode }) {
  return (
    <a {...resto} href={href} className={`boton boton-${variante}`}>
      {children}
    </a>
  );
}

type PropsCampo = InputHTMLAttributes<HTMLInputElement> & {
  etiqueta: string;
  error?: string | null;
  pista?: string | null;
};

export function Campo({ etiqueta, error, pista, ...resto }: PropsCampo) {
  const id = useId();
  const nota = error || pista;
  return (
    <div className={error ? 'campo campo-con-error' : 'campo'}>
      <label htmlFor={id}>{etiqueta}</label>
      <input {...resto} id={id} aria-invalid={error ? 'true' : undefined} aria-describedby={nota ? `${id}-nota` : undefined} />
      {nota ? <p id={`${id}-nota`} className={error ? 'nota nota-error' : 'nota'}>{nota}</p> : null}
    </div>
  );
}

export function CampoTelefono({ valor, alCambiar, etiqueta, error, pista, inputRef, autoFocus }: {
  valor: string;
  alCambiar: (v: string) => void;
  etiqueta: string;
  error?: string | null;
  pista?: string | null;
  inputRef?: { current: HTMLInputElement | null };
  autoFocus?: boolean;
}) {
  const id = useId();
  const nota = error || pista;
  const propio = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? propio;
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, []);
  return (
    <div className={error ? 'campo campo-con-error' : 'campo'}>
      <label htmlFor={id}>{etiqueta}</label>
      <input
        ref={ref}
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="600 000 000"
        value={valor}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={nota ? `${id}-nota` : undefined}
        onInput={(e) => alCambiar(formatearTelefono(e.currentTarget.value))}
      />
      {nota ? <p id={`${id}-nota`} className={error ? 'nota nota-error' : 'nota'}>{nota}</p> : null}
    </div>
  );
}

export function Area({ etiqueta, error, ...resto }: TextareaHTMLAttributes<HTMLTextAreaElement> & { etiqueta: string; error?: string | null }) {
  const id = useId();
  return (
    <div className={error ? 'campo campo-con-error' : 'campo'}>
      <label htmlFor={id}>{etiqueta}</label>
      <textarea {...resto} id={id} aria-invalid={error ? 'true' : undefined} />
      {error ? <p className="nota nota-error">{error}</p> : null}
    </div>
  );
}

// El input es de verdad: quien va con teclado o lector de pantalla tiene que poder marcarlo.
export function Casilla({ marcada, alCambiar, error, children, clase }: {
  marcada: boolean;
  alCambiar: (v: boolean) => void;
  error?: string | null;
  children: ReactNode;
  clase?: string;
}) {
  return (
    <div className={clase}>
      <label className={error ? 'casilla casilla-con-error' : 'casilla'}>
        <input type="checkbox" checked={marcada} onChange={(e) => alCambiar(e.currentTarget.checked)} />
        <span className="casilla-marca" aria-hidden="true"><Icono nombre="check" tam={16} /></span>
        <span className="casilla-texto">{children}</span>
      </label>
      {error ? <p className="nota nota-error">{error}</p> : null}
    </div>
  );
}

export function MensajeError({ children }: { children: ReactNode }) {
  return <p className="mensaje-error" role="alert">{children}</p>;
}

export function Aviso({ children }: { children: ReactNode }) {
  return <p className="aviso" role="status">{children}</p>;
}

// Hoja desde abajo en el movil y panel lateral en escritorio. <dialog> ya trae el foco atrapado,
// Esc y la capa superior, y eso es accesibilidad que no hay que escribir.
export function Hoja({ abierta, alCerrar, titulo, children }: {
  abierta: boolean;
  alCerrar: () => void;
  titulo: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useAjustes();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // Algun webview antiguo no trae showModal: la hoja se abre igual, sin capa de fondo.
    if (abierta && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    }
    if (!abierta && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
    }
  }, [abierta]);
  return (
    <dialog
      ref={ref}
      className="hoja"
      aria-label={titulo}
      onClose={alCerrar}
      onClick={(e) => {
        if (e.target === ref.current) alCerrar();
      }}
    >
      <div className="hoja-cuerpo">
        <div className="hoja-cabecera">
          <h2>{titulo}</h2>
          <button type="button" className="boton-icono" aria-label={t('cerrar')} onClick={alCerrar}><Icono nombre="cerrar" /></button>
        </div>
        {abierta ? children : null}
      </div>
    </dialog>
  );
}

export function Enlace({ href, children }: { href: string; children: ReactNode }) {
  return <a className="enlace" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}

// Pantalla de una sola idea: un titular, una frase y lo que se puede hacer.
export function Pantalla({ titulo, texto, children, bien }: {
  titulo: string;
  texto?: string | null;
  children?: ReactNode;
  bien?: boolean;
}) {
  return (
    <section className="pantalla">
      {bien ? <span className="marca-bien" aria-hidden="true"><Icono nombre="check" tam={28} /></span> : null}
      <h1 className="titular" tabIndex={-1}>{titulo}</h1>
      {texto ? <p className="entradilla">{texto}</p> : null}
      {children ? <div className="acciones">{children}</div> : null}
    </section>
  );
}

// Identidad del salon en las paginas que no son el flujo de reserva.
export function MarcoSimple({ nombre, logo, marca, children }: { nombre?: string | null; logo?: string | null; marca?: MarcaNegocio | null; children: ReactNode }) {
  const { t } = useAjustes();
  return (
    <div className="simple">
      {marca?.paginas.inicio && logo ? (
        <header className="simple-cabecera"><a className="sitio-logo" href={urlNegocio(marca, 'inicio')}><Logo src={logo} alt={nombre ?? ''} /></a></header>
      ) : (
        <header className="simple-cabecera">
          <Logo src={logo} />
          {nombre ? <span className="simple-nombre">{nombre}</span> : null}
        </header>
      )}
      <main className="simple-cuerpo">{children}</main>
      <footer className="simple-pie"><a href="/privacidad.html" target="_blank" rel="noopener noreferrer">{t('privacidad')}</a></footer>
    </div>
  );
}

// Las imagenes de la demo vienen con el dominio escrito: relativas, valen igual en produccion y
// en el espejo local, donde la cabecera CORP de produccion las bloquearia.
export function urlPropia(src: string): string {
  return src.replace(/^https:\/\/(www\.)?mechaa\.es(?=\/)/, '');
}

// Si el logo no carga, mejor sin logo que con el icono de imagen rota.
export function Logo({ src, alt = '' }: { src?: string | null; alt?: string }) {
  const [roto, setRoto] = useState(false);
  if (!src || roto) return alt ? <span className="sitio-nombre">{alt}</span> : null;
  return <img className="logo" src={urlPropia(src)} alt={alt} onError={() => setRoto(true)} />;
}

export function Cargando() {
  const { t } = useAjustes();
  return (
    <div className="esqueleto" role="status" aria-label={t('cargando')}>
      <i className="esq esq-titulo" /><i className="esq" /><i className="esq" /><i className="esq" />
    </div>
  );
}

// Dato de una cita: etiqueta a la izquierda, valor a la derecha, linea fina debajo.
export function Dato({ etiqueta, children, fuerte }: { etiqueta: string; children: ReactNode; fuerte?: boolean }) {
  return (
    <div className={fuerte ? 'dato dato-fuerte' : 'dato'}>
      <span className="dato-etiqueta">{etiqueta}</span>
      <span className="dato-valor">{children}</span>
    </div>
  );
}

export function EntradaEstrellas({ valor, alCambiar, etiqueta, tam = 28 }: { valor: number; alCambiar: (n: number) => void; etiqueta: string; tam?: number }) {
  const { t } = useAjustes();
  return (
    <div className="estrellas-entrada" role="radiogroup" aria-label={etiqueta}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={valor === n} aria-label={t('rs_estrellas', { n })} className={n <= valor ? 'estrella-boton activa' : 'estrella-boton'} onClick={() => alCambiar(n)}>
          <Estrella tam={tam} llena={n <= valor} />
        </button>
      ))}
    </div>
  );
}
