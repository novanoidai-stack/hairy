// Piezas propias de Ajustes, encima de los atomos de components/ui/SettingsAtoms.tsx.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FieldRow, SettingsIcon } from '@/components/ui/SettingsAtoms';
import { ajusteDe, ajusteEnUso } from '@/lib/ajustes/registro';
import { usePerfilNegocio } from '@/lib/negocio/usePerfil';

if (typeof document !== 'undefined') {
  const id = 'ajustes-css';
  if (!document.getElementById(id)) {
    const style = document.createElement('style');
    style.id = id;
    style.textContent = `
      .aj-marco { flex: 1; width: 100%; height: 100%; overflow-y: auto; background: var(--m-fondo); }
      .aj { width: 100%; max-width: 720px; margin: 0 auto; padding: 40px 24px 120px; color: var(--m-tinta); }
      .aj.ancha { max-width: 880px; }
      .aj-atras { display: inline-flex; align-items: center; gap: 2px; min-height: 44px; margin: -10px 0 6px -6px; padding: 0 8px 0 0; border: 0; background: none; color: var(--m-tinta-2); font: inherit; font-size: 15px; cursor: pointer; }
      .aj-atras:hover { color: var(--m-tinta); }
      .aj h1 { margin: 0 0 28px; font-size: 28px; font-weight: 600; letter-spacing: -.015em; outline: none; }

      .aj-ancla { border-bottom: 1px solid var(--m-linea); transition: background 400ms var(--m-curva); scroll-margin-top: 120px; }
      .aj-ancla:last-child { border-bottom: 0; }
      .aj-ancla .sa-fila { border-bottom: 0; }
      .aj-ancla.aj-foco { background: var(--m-superficie); box-shadow: -12px 0 0 var(--m-superficie), 12px 0 0 var(--m-superficie); }
      .aj-nota { margin: -6px 0 0; padding: 0 0 12px; font-size: 13px; line-height: 1.4; color: var(--m-tinta); }
      .aj-nota.pendiente { color: var(--m-aviso); }

      .aj-fila { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 56px; padding: 12px 0; border: 0; border-bottom: 1px solid var(--m-linea); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
      .aj-fila:last-child { border-bottom: 0; }
      .aj-fila-texto { flex: 1; min-width: 0; }
      .aj-fila-titulo { display: block; font-size: 15px; line-height: 1.3; }
      .aj-fila-sub { display: block; margin-top: 3px; font-size: 13px; line-height: 1.4; color: var(--m-tinta-2); }
      .aj-fila-valor { flex-shrink: 0; max-width: 48%; overflow: hidden; font-size: 15px; color: var(--m-tinta-2); text-overflow: ellipsis; white-space: nowrap; }
      .aj-fila-valor.aviso { color: var(--m-aviso); }
      .aj-fila-flecha { flex-shrink: 0; display: inline-flex; color: var(--m-tinta-4); }
      .aj-fila.grande { padding: 18px 0; }
      .aj-fila.grande .aj-fila-titulo { font-size: 21px; font-weight: 600; letter-spacing: -.015em; }
      .aj-fila.grande .aj-fila-sub { font-size: 15px; }
      /* Solo con raton: en tactil el hover se queda pegado despues de tocar. */
      @media (hover: hover) {
        .aj-fila:hover .aj-fila-flecha { color: var(--m-tinta-2); }
        .aj-fila.grande:hover .aj-fila-titulo { color: var(--m-acento); }
      }

      .aj-plegable { margin: 0 0 40px; }
      .aj-plegable-boton { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 44px; padding: 0; border: 0; background: none; color: var(--m-tinta); font: inherit; font-size: 15px; font-weight: 500; text-align: left; cursor: pointer; }
      .aj-plegable-boton span:last-child { display: inline-flex; color: var(--m-pista); transition: transform 150ms var(--m-curva); }
      .aj-plegable-boton[aria-expanded="true"] span:last-child { transform: rotate(90deg); }

      .aj-opciones { width: 100%; }
      .aj-opcion { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 44px; padding: 8px 0; border: 0; background: none; color: var(--m-tinta); font: inherit; font-size: 15px; line-height: 1.3; text-align: left; cursor: pointer; }

      .aj-dia { display: flex; align-items: center; gap: 8px 12px; flex-wrap: wrap; padding: 10px 0; border-bottom: 1px solid var(--m-linea); }
      .aj-dia:last-child { border-bottom: 0; }
      .aj-dia-nombre { display: flex; align-items: center; gap: 10px; width: 136px; font-size: 15px; }
      .aj-dia-horas { display: flex; align-items: center; gap: 6px 12px; flex-wrap: wrap; flex: 1; min-width: 0; font-size: 13px; color: var(--m-tinta-2); }
      .aj-dia-tramo { display: flex; align-items: center; gap: 6px; }
      .aj-enlace { padding: 0; border: 0; background: none; color: var(--m-acento-encima); font: inherit; font-size: 13px; cursor: pointer; }
      .aj-enlace:hover { text-decoration: underline; }
      .aj-chips { display: flex; flex-wrap: wrap; gap: 8px; padding: 4px 0 12px; }
      .aj-chip { display: inline-flex; align-items: center; gap: 4px; min-height: 36px; padding: 0 6px 0 14px; border-radius: 980px; background: var(--m-superficie); font-size: 13px; }

      .aj-buscador { display: flex; align-items: center; gap: 10px; height: 44px; margin-bottom: 20px; padding: 0 14px; border-radius: 12px; background: var(--m-superficie); color: var(--m-tinta-2); box-shadow: inset 0 0 0 1px transparent; transition: box-shadow 150ms var(--m-curva); }
      .aj-buscador:focus-within { box-shadow: inset 0 0 0 2px var(--m-acento); }
      .aj-buscador input { flex: 1; min-width: 0; height: 44px; padding: 0; border: 0; color: var(--m-tinta); font: inherit; font-size: 15px; }
      .aj-buscador input::placeholder { color: var(--m-tinta-2); }
      .aj-activa .aj-fila-titulo { color: var(--m-acento-encima); }
      .aj-muestra-boton { flex-shrink: 0; white-space: nowrap; display: inline-flex; align-items: center; min-height: 34px; padding: 0 14px; border-radius: 980px; color: #fff; font-size: 13px; font-weight: 500; }
      .aj-colores { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .aj-color { width: 28px; height: 28px; padding: 0; border: 0; border-radius: 50%; cursor: pointer; }
      .aj-color[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--m-fondo), 0 0 0 4px var(--m-tinta); }

      .aj-mensaje { margin: 0 0 16px; font-size: 15px; line-height: 1.45; }
      .aj-area { display: block; width: 100%; min-height: 84px; padding: 10px 12px; border: 0; border-radius: 12px; background: var(--m-superficie) !important; color: var(--m-tinta); font: inherit; font-size: 15px; line-height: 1.45; resize: vertical; box-shadow: inset 0 0 0 1px transparent; transition: box-shadow 150ms var(--m-curva); }
      .aj-area:focus { box-shadow: inset 0 0 0 2px var(--m-acento); }

      .aj-estado { position: fixed; left: 16px; right: 16px; bottom: 24px; z-index: 600; display: flex; align-items: center; gap: 10px; width: fit-content; min-height: 40px; margin: 0 auto; padding: 9px 18px; border-radius: 20px; background: var(--m-tinta); color: var(--m-sobre-tinta); font-size: 15px; line-height: 1.4; box-shadow: var(--m-flota); animation: ajEntra 150ms var(--m-curva); }
      .aj-estado span { color: inherit; }
      .aj-estado button { flex-shrink: 0; padding: 0; border: 0; background: none; color: var(--m-sobre-tinta); font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer; }
      @keyframes ajEntra { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

      .aj-velo { position: fixed; inset: 0; z-index: 400; background: var(--m-velo-suave); animation: ajVelo 240ms var(--m-curva); }
      @keyframes ajVelo { from { opacity: 0; } to { opacity: 1; } }
      .aj-panel { position: fixed; top: 0; right: 0; bottom: 0; z-index: 401; display: flex; flex-direction: column; width: 480px; max-width: 100vw; background: var(--m-fondo); box-shadow: var(--m-flota); animation: ajPanel 240ms var(--m-curva); }
      @keyframes ajPanel { from { transform: translateX(32px); opacity: 0; } to { transform: none; opacity: 1; } }
      .aj-panel .aj-plegable { margin: 0; padding: 6px 0; border-bottom: 1px solid var(--m-linea); }
      .aj-panel-cabeza { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 24px; }
      .aj-panel-cabeza h2 { margin: 0; min-width: 0; font-size: 21px; font-weight: 600; letter-spacing: -.015em; overflow-wrap: anywhere; }
      .aj-panel-cuerpo { flex: 1; min-height: 0; overflow-y: auto; padding: 0 24px 24px; }
      .aj-panel-pie { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 24px; border-top: 1px solid var(--m-linea); }
      .aj-dialogo { position: fixed; left: 50%; top: 50%; z-index: 501; width: 420px; max-width: calc(100vw - 32px); padding: 24px; border-radius: 18px; background: var(--m-fondo); box-shadow: var(--m-flota); transform: translate(-50%, -50%); }
      .aj-dialogo h2 { margin: 0 0 8px; font-size: 21px; font-weight: 600; letter-spacing: -.015em; }
      .aj-dialogo p { margin: 0 0 16px; font-size: 15px; line-height: 1.45; color: var(--m-tinta-2); white-space: pre-line; }
      .aj-dialogo-botones { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 8px; }

      .aj-url { font-size: 15px; font-weight: 500; overflow-wrap: anywhere; user-select: all; }
      .aj-qr { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
      .aj-qr-imagen { flex-shrink: 0; width: 112px; height: 112px; }
      .aj-qr-imagen svg { display: block; width: 100%; height: 100%; }

      @media (max-width: 767px) {
        .aj { padding: 20px 16px 120px; }
        .aj h1 { margin-bottom: 20px; }
        .aj-fila.grande { padding: 14px 0; }
        .aj-fila-valor { max-width: 42%; }
        .aj-estado { bottom: 84px; }
        .aj-dia-nombre { width: 100%; }
        .aj-dia-horas { flex-basis: 100%; }
        .aj-panel { top: auto; left: 0; width: 100%; max-height: 92vh; border-radius: 18px 18px 0 0; animation-name: ajHoja; }
        @keyframes ajHoja { from { transform: translateY(32px); opacity: 0; } to { transform: none; opacity: 1; } }
        .aj-panel-cabeza, .aj-panel-cuerpo, .aj-panel-pie { padding-left: 16px; padding-right: 16px; }
      }
      @media (prefers-reduced-motion: reduce) {
        .aj-estado, .aj-velo, .aj-panel { animation: none; }
        .aj-ancla { transition: none; }
      }
    `;
    document.head.appendChild(style);
  }
}

// Lo que flota va directo al <body>. El contenedor de la pantalla crea su propio contexto de apilado:
// sin esto, ningun z-index gana a las barras, y en movil la barra inferior tapaba el boton de guardar.
export function Flotante({ children }: { children: ReactNode }) {
  return typeof document === 'undefined' ? null : createPortal(children, document.body);
}

// Fila de un ajuste. Etiqueta y ayuda salen del registro: aqui solo se pone el control.
export function Ajuste({ id, children, efecto, full, disabled, action }: {
  id: string;
  children: ReactNode;
  efecto?: string | null;
  full?: boolean;
  disabled?: boolean;
  action?: ReactNode;
}) {
  const a = ajusteDe(id);
  // Un ajuste de un modulo que este negocio no usa no se pinta. El hook es para repintar al cambiarlo.
  usePerfilNegocio();
  if (!ajusteEnUso(a)) return null;
  return (
    <div className="aj-ancla" data-ajuste={id}>
      <FieldRow label={a?.etiqueta ?? id} hint={a?.ayuda} full={full} disabled={disabled} action={action}>
        {children}
      </FieldRow>
      {efecto ? <p className="aj-nota">{efecto}</p> : null}
      {a?.pendiente ? <p className="aj-nota pendiente">Aún no hace efecto: se guarda, pero todavía nada lo usa.</p> : null}
    </div>
  );
}

// Fila que lleva a otro sitio: etiqueta, valor actual y flecha.
export function FilaIr({ titulo, sub, valor, aviso, grande, onClick }: {
  titulo: string;
  sub?: ReactNode;
  valor?: ReactNode;
  aviso?: boolean;
  grande?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`aj-fila${grande ? ' grande' : ''}`} onClick={onClick}>
      <span className="aj-fila-texto">
        <span className="aj-fila-titulo">{titulo}</span>
        {sub ? <span className="aj-fila-sub">{sub}</span> : null}
      </span>
      {valor ? <span className={`aj-fila-valor${aviso ? ' aviso' : ''}`}>{valor}</span> : null}
      <span className="aj-fila-flecha"><SettingsIcon name="chevR" size={18} /></span>
    </button>
  );
}

// Lo avanzado, a un gesto. Si el buscador apunta a algo de dentro, se abre solo.
export function Plegable({ titulo, abierto: inicial = false, foco, ids, children }: {
  titulo: string;
  abierto?: boolean;
  foco?: string | null;
  ids?: string[];
  children: ReactNode;
}) {
  const contiene = Boolean(foco && ids?.includes(foco));
  const [abierto, setAbierto] = useState(inicial || contiene);
  useEffect(() => { if (contiene) setAbierto(true); }, [contiene]);
  return (
    <div className="aj-plegable">
      <button type="button" className="aj-plegable-boton" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
        <span>{titulo}</span>
        <span><SettingsIcon name="chevR" size={16} /></span>
      </button>
      {abierto ? <div>{children}</div> : null}
    </div>
  );
}

const COLOR_MENSAJE = { neutro: 'var(--m-tinta-2)', bien: 'var(--m-bien)', aviso: 'var(--m-aviso)', error: 'var(--m-error)' };

export function Mensaje({ tono = 'neutro', children }: { tono?: keyof typeof COLOR_MENSAJE; children: ReactNode }) {
  return <p className="aj-mensaje" role={tono === 'error' ? 'alert' : undefined} style={{ color: COLOR_MENSAJE[tono] }}>{children}</p>;
}

export function CampoLargo({ value, onChange, placeholder, maxLength, etiqueta }: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  etiqueta?: string;
}) {
  return (
    <textarea
      className="aj-area"
      value={value}
      maxLength={maxLength}
      placeholder={placeholder}
      aria-label={etiqueta ?? placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function BotonArchivo({ children, onArchivos, multiple, disabled }: {
  children: ReactNode;
  onArchivos: (archivos: FileList | null) => void;
  multiple?: boolean;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="sa-btn soft sm" disabled={disabled} onClick={() => ref.current?.click()}>{children}</button>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        multiple={multiple}
        hidden
        onChange={(e) => { onArchivos(e.target.files); e.target.value = ''; }}
      />
    </>
  );
}

// Para opciones que necesitan una frase entera: en un selector segmentado no caben.
export function ListaOpciones<T extends string>({ value, onChange, opciones, etiqueta }: {
  value: T;
  onChange: (v: T) => void;
  opciones: { value: T; label: string }[];
  etiqueta: string;
}) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className="aj-opciones">
      {opciones.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className="aj-opcion" onClick={() => onChange(o.value)}>
          <span>{o.label}</span>
          {o.value === value ? <SettingsIcon name="check" size={18} color="var(--m-acento)" /> : null}
        </button>
      ))}
    </div>
  );
}

// Panel lateral en escritorio, hoja desde abajo en movil. Sustituye a los modales grandes.
export function PanelLateral({ titulo, onCerrar, pie, children }: {
  titulo: string;
  onCerrar: () => void;
  pie?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const alTeclear = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    window.addEventListener('keydown', alTeclear);
    return () => { window.removeEventListener('keydown', alTeclear); previo?.focus?.(); };
    // Solo al abrir: `onCerrar` cambia en cada render y devolveria el foco a mitad de escribir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Flotante>
      <div className="aj-velo" onClick={onCerrar} />
      <div ref={ref} className="aj-panel" role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1} style={{ outline: 'none' }}>
        <div className="aj-panel-cabeza">
          <h2>{titulo}</h2>
          <button type="button" className="sa-icono neutral" style={{ width: 36, height: 36 }} aria-label="Cerrar" onClick={onCerrar}>
            <SettingsIcon name="x" size={20} />
          </button>
        </div>
        <div className="aj-panel-cuerpo">{children}</div>
        {pie ? <div className="aj-panel-pie">{pie}</div> : null}
      </div>
    </Flotante>
  );
}

// Un QR que se puede imprimir. El SVG sale de la libreria, con datos nuestros, no de una clienta.
export function BloqueQr({ svg, texto, archivo }: { svg: string; texto: string; archivo: string }) {
  const descargar = () => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = archivo;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };
  return (
    <div className="aj-qr">
      <div className="aj-qr-imagen" dangerouslySetInnerHTML={{ __html: svg }} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8, maxWidth: 240 }}>
        <span style={{ fontSize: 13, lineHeight: 1.4, color: 'var(--m-tinta-2)' }}>{texto}</span>
        <button type="button" className="sa-btn soft sm" onClick={descargar}>Descargar QR</button>
      </div>
    </div>
  );
}
