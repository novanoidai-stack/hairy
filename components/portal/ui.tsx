/** @jsxImportSource preact */
// Piezas de las paginas publicas. Sin cajas: tamano, aire y una linea fina (LENGUAJE.md).

import type { ComponentChildren, HTMLAttributes, InputHTMLAttributes, LooseInputHTMLAttributes, TextareaHTMLAttributes } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { formatearTelefono } from '@/lib/portal/telefono';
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
    <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}

const ESTRELLA = 'M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.6L12 17.5l-5.9 3.2 1.2-6.6L2.5 9.5l6.6-.9z';

export function Estrella({ tam = 16, llena = true }: { tam?: number; llena?: boolean }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24" aria-hidden="true" fill={llena ? 'currentColor' : 'none'} stroke="currentColor" stroke-width={llena ? 0 : 1.5} stroke-linejoin="round">
      <path d={ESTRELLA} />
    </svg>
  );
}

type PropsBoton = Omit<HTMLAttributes<HTMLButtonElement>, 'role'> & {
  variante?: 'principal' | 'secundario' | 'enlace' | 'peligro';
  cargando?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit';
  children: ComponentChildren;
};

export function Boton({ variante = 'principal', cargando, disabled, type = 'button', children, ...resto }: PropsBoton) {
  return (
    <button {...resto} type={type} class={`boton boton-${variante}`} disabled={disabled || cargando} aria-busy={cargando ? 'true' : undefined}>
      {children}
    </button>
  );
}

export function BotonEnlace({ href, variante = 'secundario', children, ...resto }: Omit<HTMLAttributes<HTMLAnchorElement>, 'role'> & { href: string; target?: string; rel?: string; variante?: 'principal' | 'secundario' | 'enlace'; children: ComponentChildren }) {
  return (
    <a {...resto} href={href} class={`boton boton-${variante}`}>
      {children}
    </a>
  );
}

type PropsCampo = LooseInputHTMLAttributes<HTMLInputElement> & {
  etiqueta: string;
  error?: string | null;
  pista?: string | null;
};

export function Campo({ etiqueta, error, pista, ...resto }: PropsCampo) {
  const id = useId();
  const nota = error || pista;
  return (
    <div class={error ? 'campo campo-con-error' : 'campo'}>
      <label for={id}>{etiqueta}</label>
      <input {...(resto as InputHTMLAttributes<HTMLInputElement>)} id={id} aria-invalid={error ? 'true' : undefined} aria-describedby={nota ? `${id}-nota` : undefined} />
      {nota ? <p id={`${id}-nota`} class={error ? 'nota nota-error' : 'nota'}>{nota}</p> : null}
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
    <div class={error ? 'campo campo-con-error' : 'campo'}>
      <label for={id}>{etiqueta}</label>
      <input
        ref={ref}
        id={id}
        type="tel"
        inputMode="tel"
        autocomplete="tel"
        placeholder="600 000 000"
        value={valor}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={nota ? `${id}-nota` : undefined}
        onInput={(e) => alCambiar(formatearTelefono(e.currentTarget.value))}
      />
      {nota ? <p id={`${id}-nota`} class={error ? 'nota nota-error' : 'nota'}>{nota}</p> : null}
    </div>
  );
}

export function Area({ etiqueta, error, ...resto }: TextareaHTMLAttributes<HTMLTextAreaElement> & { etiqueta: string; error?: string | null }) {
  const id = useId();
  return (
    <div class={error ? 'campo campo-con-error' : 'campo'}>
      <label for={id}>{etiqueta}</label>
      <textarea {...resto} id={id} aria-invalid={error ? 'true' : undefined} />
      {error ? <p class="nota nota-error">{error}</p> : null}
    </div>
  );
}

// El input es de verdad: quien va con teclado o lector de pantalla tiene que poder marcarlo.
export function Casilla({ marcada, alCambiar, error, children, clase }: {
  marcada: boolean;
  alCambiar: (v: boolean) => void;
  error?: string | null;
  children: ComponentChildren;
  clase?: string;
}) {
  return (
    <div class={clase}>
      <label class={error ? 'casilla casilla-con-error' : 'casilla'}>
        <input type="checkbox" checked={marcada} onChange={(e) => alCambiar(e.currentTarget.checked)} />
        <span class="casilla-marca" aria-hidden="true"><Icono nombre="check" tam={16} /></span>
        <span class="casilla-texto">{children}</span>
      </label>
      {error ? <p class="nota nota-error">{error}</p> : null}
    </div>
  );
}

export function MensajeError({ children }: { children: ComponentChildren }) {
  return <p class="mensaje-error" role="alert">{children}</p>;
}

export function Aviso({ children }: { children: ComponentChildren }) {
  return <p class="aviso" role="status">{children}</p>;
}

// Hoja desde abajo en el movil y panel lateral en escritorio. <dialog> ya trae el foco atrapado,
// Esc y la capa superior, y eso es accesibilidad que no hay que escribir.
export function Hoja({ abierta, alCerrar, titulo, children }: {
  abierta: boolean;
  alCerrar: () => void;
  titulo: string;
  children: ComponentChildren;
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
      class="hoja"
      aria-label={titulo}
      onClose={alCerrar}
      onClick={(e) => {
        if (e.target === ref.current) alCerrar();
      }}
    >
      <div class="hoja-cuerpo">
        <div class="hoja-cabecera">
          <h2>{titulo}</h2>
          <button type="button" class="boton-icono" aria-label={t('cerrar')} onClick={alCerrar}><Icono nombre="cerrar" /></button>
        </div>
        {abierta ? children : null}
      </div>
    </dialog>
  );
}

export function Enlace({ href, children }: { href: string; children: ComponentChildren }) {
  return <a class="enlace" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}

// Pantalla de una sola idea: un titular, una frase y lo que se puede hacer.
export function Pantalla({ titulo, texto, children, bien }: {
  titulo: string;
  texto?: string | null;
  children?: ComponentChildren;
  bien?: boolean;
}) {
  return (
    <section class="pantalla">
      {bien ? <span class="marca-bien" aria-hidden="true"><Icono nombre="check" tam={28} /></span> : null}
      <h1 class="titular" tabIndex={-1}>{titulo}</h1>
      {texto ? <p class="entradilla">{texto}</p> : null}
      {children ? <div class="acciones">{children}</div> : null}
    </section>
  );
}

// Identidad del salon en las paginas que no son el flujo de reserva.
export function MarcoSimple({ nombre, logo, children }: { nombre?: string | null; logo?: string | null; children: ComponentChildren }) {
  const { t } = useAjustes();
  return (
    <div class="simple">
      <header class="simple-cabecera">
        <Logo src={logo} />
        {nombre ? <span class="simple-nombre">{nombre}</span> : null}
      </header>
      <main class="simple-cuerpo">{children}</main>
      <footer class="simple-pie"><a href="/privacidad.html" target="_blank" rel="noopener noreferrer">{t('privacidad')}</a></footer>
    </div>
  );
}

// Las imagenes de la demo vienen con el dominio escrito: relativas, valen igual en produccion y
// en el espejo local, donde la cabecera CORP de produccion las bloquearia.
export function urlPropia(src: string): string {
  return src.replace(/^https:\/\/(www\.)?mechaa\.es(?=\/)/, '');
}

// Si el logo no carga, mejor sin logo que con el icono de imagen rota.
export function Logo({ src }: { src?: string | null }) {
  const [roto, setRoto] = useState(false);
  if (!src || roto) return null;
  return <img class="logo" src={urlPropia(src)} alt="" onError={() => setRoto(true)} />;
}

export function Cargando() {
  const { t } = useAjustes();
  return (
    <div class="esqueleto" role="status" aria-label={t('cargando')}>
      <i class="esq esq-titulo" /><i class="esq" /><i class="esq" /><i class="esq" />
    </div>
  );
}

// Dato de una cita: etiqueta a la izquierda, valor a la derecha, linea fina debajo.
export function Dato({ etiqueta, children, fuerte }: { etiqueta: string; children: ComponentChildren; fuerte?: boolean }) {
  return (
    <div class={fuerte ? 'dato dato-fuerte' : 'dato'}>
      <span class="dato-etiqueta">{etiqueta}</span>
      <span class="dato-valor">{children}</span>
    </div>
  );
}

export function EntradaEstrellas({ valor, alCambiar, etiqueta, tam = 28 }: { valor: number; alCambiar: (n: number) => void; etiqueta: string; tam?: number }) {
  const { t } = useAjustes();
  return (
    <div class="estrellas-entrada" role="radiogroup" aria-label={etiqueta}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={valor === n} aria-label={t('rs_estrellas', { n })} class={n <= valor ? 'estrella-boton activa' : 'estrella-boton'} onClick={() => alCambiar(n)}>
          <Estrella tam={tam} llena={n <= valor} />
        </button>
      ))}
    </div>
  );
}
