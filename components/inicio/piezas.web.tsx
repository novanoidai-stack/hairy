// Las piezas que comparten los pasos de Inicio.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { PuertoInicio } from '@/lib/inicio/puerto';
import type { LecturaDocumento } from '@/lib/inicio/tipos';

export function Flecha() {
  return (
    <svg width="9" height="15" viewBox="0 0 9 15" fill="none" aria-hidden="true">
      <path d="M1.5 1.5 7.5 7.5l-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Cruz({ tam = 12 }: { tam?: number }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="m1.5 1.5 9 9m0-9-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function Marca() {
  return (
    <svg width="15" height="12" viewBox="0 0 15 12" fill="none" aria-hidden="true">
      <path d="m1.5 6.5 4 4 8-9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Iniciales({ nombre }: { nombre: string }) {
  const letras = nombre.trim().split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase();
  return <span className="i-iniciales" aria-hidden="true">{letras}</span>;
}

// El titulo se enfoca al cambiar de pregunta: quien usa lector de pantalla oye la
// pregunta nueva, y el teclado sigue desde ahi.
export function Titulo({ antes, children, sinFoco }: { antes?: string; children: ReactNode; sinFoco?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (!sinFoco) ref.current?.focus({ preventScroll: true }); }, [sinFoco]);
  return (
    <h1 ref={ref} tabIndex={-1} className="i-titulo">
      {antes ? <span>{antes}</span> : null}
      {children}
    </h1>
  );
}

export function Pie({ texto, onClick, desactivado, secundario, legal }: {
  texto: string;
  onClick: () => void;
  desactivado?: boolean;
  secundario?: { texto: string; onClick: () => void };
  legal?: ReactNode;
}) {
  return (
    <div className="i-pie">
      <div className="i-pie-fila">
        <button type="button" className="i-boton" onClick={onClick} disabled={desactivado}>{texto}</button>
        {secundario ? <button type="button" className="i-enlace" onClick={secundario.onClick}>{secundario.texto}</button> : null}
      </div>
      {legal ? <p className="i-legal">{legal}</p> : null}
    </div>
  );
}

// Quien tiene una camara a mano hace la foto; quien esta en el ordenador, la sube.
export const esTactil = () => typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches;

export const ACEPTA_ARCHIVOS = 'image/*,.pdf,.xlsx,.xls,.csv,.tsv,.docx,.txt';

// Una fila que abre el selector de archivos y admite soltar encima. En el movil, el
// sistema ya ofrece hacer la foto al momento.
export function SubirArchivo({ titulo, detalle, onArchivo }: { titulo: string; detalle: string; onArchivo: (f: File) => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [encima, setEncima] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`i-opcion${encima ? ' arrastrando' : ''}`}
        onClick={() => entrada.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setEncima(true); }}
        onDragLeave={() => setEncima(false)}
        onDrop={(e) => {
          e.preventDefault();
          setEncima(false);
          const f = e.dataTransfer.files?.[0];
          if (f) onArchivo(f);
        }}
      >
        <span>
          <strong>{titulo}</strong>
          <small>{detalle}</small>
        </span>
        <Flecha />
      </button>
      <input
        ref={entrada}
        type="file"
        accept={ACEPTA_ARCHIVOS}
        hidden
        aria-label={titulo}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onArchivo(f);
        }}
      />
    </>
  );
}

export interface EstadoLectura {
  leyendo: boolean;
  miniatura: string | null;
  error: string;
  leer: (f: File) => Promise<LecturaDocumento | null>;
  cancelar: () => void;
}

const MENSAJE_ILEGIBLE = 'No he podido leer nada. Haz la foto de frente y con luz, o usa otra forma.';

export function useLectura(puerto: PuertoInicio, intencion: 'carta' | 'clientas'): EstadoLectura {
  const [leyendo, setLeyendo] = useState(false);
  const [miniatura, setMiniatura] = useState<string | null>(null);
  const [error, setError] = useState('');
  const turno = useRef(0);

  useEffect(() => () => { if (miniatura) URL.revokeObjectURL(miniatura); }, [miniatura]);

  const leer = useCallback(async (f: File) => {
    const mio = ++turno.current;
    setError('');
    setLeyendo(true);
    setMiniatura(f.type.startsWith('image/') ? URL.createObjectURL(f) : null);
    const r = await puerto.leerDocumento(f, intencion);
    if (mio !== turno.current) return null; // Cancelada mientras leia.
    setLeyendo(false);
    if (r.estado === 'bien') return r;
    setError(r.estado === 'ilegible' ? MENSAJE_ILEGIBLE : r.mensaje ?? MENSAJE_ILEGIBLE);
    return null;
  }, [puerto, intencion]);

  const cancelar = useCallback(() => {
    turno.current++;
    setLeyendo(false);
  }, []);

  return { leyendo, miniatura, error, leer, cancelar };
}

export function Leyendo({ texto, miniatura, onCancelar }: { texto: string; miniatura: string | null; onCancelar: () => void }) {
  return (
    <div className="i-leyendo" role="status" aria-live="polite">
      {miniatura ? <div className="i-miniatura"><img src={miniatura} alt="" /></div> : <span className="i-giro" />}
      <div>
        <div>{texto}</div>
        <button type="button" className="i-enlace" onClick={onCancelar}>Cancelar</button>
      </div>
    </div>
  );
}

export function BarraTiempo({ antes, reposo, despues }: { antes: number; reposo: number; despues: number }) {
  return (
    <div className="i-barra" aria-hidden="true">
      <i style={{ flexGrow: antes }} />
      <i className="reposo" style={{ flexGrow: reposo }} />
      {despues > 0 ? <i style={{ flexGrow: despues }} /> : null}
    </div>
  );
}
