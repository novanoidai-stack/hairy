// Atomos de formulario y de fila. Los usa Ajustes y muchas otras pantallas, asi que un cambio
// aqui se ve en toda la app. Las reglas visuales estan en docs/fase-b/LENGUAJE.md: sin cajas para
// agrupar, jerarquia con tamano y aire, y un solo acento.
//
// Nombres y props de los exports son un contrato: las pantallas de otros frentes dependen de el.

import {
  Children, createContext, isValidElement, useContext, useEffect, useId, useRef, useState,
  type KeyboardEvent as KeyboardEventReact, type ReactNode,
} from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { normalizarHora } from '@/lib/ajustes/horario';

// ---------------------------------------------------------------------------
// Estilos. Van en una hoja y no en linea para poder usar :hover, :focus-visible y media queries.
// ---------------------------------------------------------------------------
if (typeof document !== 'undefined') {
  const id = 'settings-atoms-css';
  if (!document.getElementById(id)) {
    const style = document.createElement('style');
    style.id = id;
    style.textContent = `
      .sa-seccion { margin: 0 0 40px; }
      .sa-seccion.densa { margin-bottom: 28px; }
      .sa-seccion.apagada { opacity: .55; }
      .sa-seccion-cabeza { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 6px; }
      .sa-seccion-cabeza > div:first-child { flex: 1 1 220px; min-width: 0; }
      .sa-seccion-cabeza h2 { display: flex; align-items: center; gap: 10px; margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -.015em; color: var(--m-tinta); }
      .sa-seccion-cabeza p { margin: 4px 0 0; max-width: 60ch; font-size: 15px; line-height: 1.45; color: var(--m-tinta-2); }

      .sa-fila { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px 24px; min-height: 56px; padding: 12px 0; border-bottom: 1px solid var(--m-linea); }
      .sa-fila:last-child { border-bottom: 0; }
      .sa-fila.apilada { grid-template-columns: minmax(0, 1fr); }
      .sa-fila.apagada { opacity: .5; }
      .sa-fila-etiqueta { display: block; font-size: 15px; line-height: 1.3; color: var(--m-tinta); }
      .sa-fila-ayuda { margin: 3px 0 0; font-size: 13px; line-height: 1.4; color: var(--m-tinta-2); }
      .sa-fila-control { display: flex; align-items: center; justify-content: flex-end; gap: 10px; flex-wrap: wrap; min-width: 0; max-width: 100%; }
      .sa-fila.apilada .sa-fila-control { justify-content: flex-start; }
      .sa-fila.apilada .sa-fila-control > * { max-width: 100%; }

      .sa-toggle { display: inline-flex; align-items: center; gap: 10px; min-height: 44px; margin: -9px 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
      .sa-toggle:disabled { cursor: not-allowed; opacity: .45; }
      .sa-toggle-pista { position: relative; flex-shrink: 0; width: 44px; height: 26px; border-radius: 980px; background: var(--m-pista-2); transition: background 150ms var(--m-curva); }
      .sa-toggle-pista[data-on="true"] { background: var(--m-acento); }
      .sa-toggle-bola { position: absolute; top: 2px; left: 2px; width: 22px; height: 22px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.2); transition: transform 150ms var(--m-curva); }
      .sa-toggle-pista[data-on="true"] .sa-toggle-bola { transform: translateX(18px); }
      .sa-toggle-texto b { display: block; font-size: 15px; font-weight: 400; color: var(--m-tinta); }
      .sa-toggle-texto small { display: block; margin-top: 1px; font-size: 13px; color: var(--m-tinta-2); }

      .sa-caja { display: inline-flex; align-items: center; min-height: 40px; border-radius: 12px; background: var(--m-superficie); box-shadow: inset 0 0 0 1px transparent; transition: box-shadow 150ms var(--m-curva); }
      .sa-caja:focus-within { box-shadow: inset 0 0 0 2px var(--m-acento); }
      .sa-caja.apagada { opacity: .5; }
      .sa-caja input { flex: 1; min-width: 0; width: 100%; height: 40px; padding: 0; border: 0; color: var(--m-tinta); font: inherit; font-size: 15px; letter-spacing: -.012em; }
      .sa-caja input::placeholder { color: var(--m-tinta-3); }
      /* El marco ya ensena el foco: sin esto, :focus-visible anade un segundo anillo al input. */
      .sa-caja input:focus-visible, .aj-buscador input:focus-visible, .aj-area:focus-visible { outline: none; }
      .sa-campo { padding: 0 12px; gap: 8px; }
      /* Una regla global pone todos los input transparentes con !important. */
      .sa-fondo { background: var(--m-superficie) !important; }
      .sa-mono input { font-variant-numeric: tabular-nums; }
      .sa-num { justify-content: space-between; padding: 0 2px; }
      .sa-num input { flex: 0 1 auto; text-align: right; font-variant-numeric: tabular-nums; -moz-appearance: textfield; }
      .sa-num input::-webkit-inner-spin-button, .sa-num input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
      .sa-num-unidad { padding: 0 2px 0 4px; font-size: 13px; color: var(--m-tinta-2); white-space: nowrap; }
      .sa-num-valor { display: flex; align-items: center; min-width: 0; }
      .sa-num-boton { flex-shrink: 0; display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 10px; background: none; color: var(--m-tinta); cursor: pointer; transition: background 150ms var(--m-curva); }
      .sa-num-boton:hover:not(:disabled) { background: rgb(var(--m-contra-rgb) / .06); }
      .sa-num-boton:disabled { color: var(--m-tinta-3); cursor: not-allowed; }

      .sa-select { position: relative; display: inline-block; max-width: 100%; }
      .sa-select-boton { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 40px; padding: 0 12px; border: 0; border-radius: 12px; background: var(--m-superficie); color: var(--m-tinta); font: inherit; font-size: 15px; text-align: left; cursor: pointer; transition: background 150ms var(--m-curva); }
      .sa-select-boton:hover:not(:disabled) { background: var(--m-superficie-2); }
      .sa-select-boton:disabled { opacity: .5; cursor: not-allowed; }
      .sa-select-boton span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .sa-select-boton.vacio span:first-child { color: var(--m-tinta-3); }
      .sa-select-lista { position: absolute; top: calc(100% + 6px); left: 0; min-width: 100%; max-height: 300px; overflow-y: auto; padding: 6px; border-radius: 12px; background: var(--m-fondo); box-shadow: var(--m-flota), 0 0 0 1px var(--m-linea); z-index: 1001; }
      .sa-select-opcion { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 40px; padding: 0 10px; border: 0; border-radius: 8px; background: none; color: var(--m-tinta); font: inherit; font-size: 15px; text-align: left; white-space: nowrap; cursor: pointer; }
      .sa-select-opcion:hover { background: var(--m-superficie); }
      .sa-select-opcion small { font-size: 13px; color: var(--m-tinta-2); }

      .sa-seg { display: inline-flex; flex-wrap: wrap; gap: 2px; max-width: 100%; padding: 2px; border-radius: 12px; background: var(--m-superficie); }
      .sa-seg.apagada { opacity: .5; }
      .sa-seg button { flex: 1 1 auto; min-height: 36px; padding: 0 14px; border: 0; border-radius: 10px; background: none; color: var(--m-tinta-2); font: inherit; font-size: 15px; white-space: nowrap; cursor: pointer; transition: background 150ms var(--m-curva), color 150ms var(--m-curva); }
      .sa-seg button:hover:not(:disabled) { color: var(--m-tinta); }
      .sa-seg button:disabled { cursor: not-allowed; }
      .sa-seg button[aria-checked="true"] { background: var(--m-elevado); color: var(--m-tinta); font-weight: 500; box-shadow: var(--m-sombra-boton); }

      .sa-dias { display: flex; flex-wrap: wrap; gap: 6px; }
      .sa-dias.apagada { opacity: .5; }
      .sa-dia { width: 40px; height: 40px; padding: 0; border: 0; border-radius: 50%; background: var(--m-superficie); color: var(--m-tinta-2); font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; transition: background 150ms var(--m-curva), color 150ms var(--m-curva); }
      .sa-dia:hover:not(:disabled):not([aria-pressed="true"]) { background: var(--m-superficie-2); }
      .sa-dia[aria-pressed="true"] { background: var(--m-tinta); color: var(--m-sobre-tinta) !important; }
      .sa-dia:disabled { cursor: not-allowed; }

      .sa-badge { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 980px; background: var(--m-superficie); font-size: 12px; font-weight: 500; line-height: 1.5; white-space: nowrap; }

      .sa-aviso-pronto { margin: 0 0 24px; }
      .sa-aviso-pronto h3 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 15px; font-weight: 500; color: var(--m-tinta); }
      .sa-aviso-pronto p { margin: 3px 0 0; max-width: 60ch; font-size: 13px; line-height: 1.4; color: var(--m-tinta-2); }

      .sa-dato-etiqueta { font-size: 13px; color: var(--m-tinta-2); }
      .sa-dato-valor { margin-top: 2px; font-size: 21px; font-weight: 600; letter-spacing: -.015em; }
      .sa-dato-sub { margin-top: 2px; font-size: 13px; color: var(--m-tinta-2); }

      .sa-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; max-width: 100%; padding: 0 16px; border: 0; border-radius: 980px; font: inherit; font-weight: 500; white-space: nowrap; cursor: pointer; transition: background 150ms var(--m-curva), color 150ms var(--m-curva); }
      .sa-btn.sm { min-height: 34px; font-size: 13px; padding: 0 14px; }
      .sa-btn.md { min-height: 40px; font-size: 15px; }
      .sa-btn:disabled { opacity: .45; cursor: not-allowed; }
      .sa-btn.primary { background: var(--m-acento); color: var(--m-sobre-acento); }
      .sa-btn.primary:hover:not(:disabled) { background: var(--m-acento-encima); }
      .sa-btn.soft, .sa-btn.ghost { background: var(--m-superficie); color: var(--m-tinta); }
      .sa-btn.soft:hover:not(:disabled), .sa-btn.ghost:hover:not(:disabled) { background: var(--m-superficie-2); }
      .sa-btn.danger { background: var(--m-superficie); color: var(--m-error); }
      .sa-btn.danger:hover:not(:disabled) { background: var(--m-superficie-2); }

      .sa-icono { position: relative; display: grid; place-items: center; padding: 0; border: 0; border-radius: 8px; background: none; cursor: pointer; transition: background 150ms var(--m-curva); }
      .sa-icono:hover:not(:disabled) { background: var(--m-superficie); }
      .sa-icono:disabled { opacity: .4; cursor: not-allowed; }
      .sa-icono.neutral { color: var(--m-tinta-2); }
      .sa-icono.primary { color: var(--m-acento); }
      /* Una papelera no es una alarma: en reposo es neutra y solo avisa al acercarse. */
      .sa-icono.danger { color: var(--m-tinta-2); }
      .sa-icono.danger:hover:not(:disabled) { color: var(--m-error); }

      .sa-chip { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 14px; border: 0; border-radius: 980px; background: var(--m-superficie); color: var(--m-tinta-2); font: inherit; font-size: 13px; white-space: nowrap; cursor: pointer; transition: background 150ms var(--m-curva), color 150ms var(--m-curva); }
      .sa-chip:hover:not([aria-pressed="true"]) { background: var(--m-superficie-2); color: var(--m-tinta); }
      .sa-chip[aria-pressed="true"], .sa-chip[aria-pressed="true"] * { background: var(--m-tinta); color: var(--m-sobre-tinta) !important; }
      .sa-chip-num { font-variant-numeric: tabular-nums; opacity: .7; }

      /* En tactil los controles pequenos conservan su tamano visual, pero no su zona de toque. */
      @media (pointer: coarse) {
        .sa-btn.sm { min-height: 44px; }
        .sa-icono::after { content: ''; position: absolute; inset: 50% auto auto 50%; width: 44px; height: 44px; transform: translate(-50%, -50%); }
        .sa-chip, .sa-seg button { min-height: 44px; }
        .sa-dia { width: 44px; height: 44px; }
      }
    `;
    document.head.appendChild(style);
  }
}

const COLOR_TONO = {
  neutral: 'var(--m-tinta-2)',
  primary: 'var(--m-acento-encima)',
  success: 'var(--m-bien)',
  warning: 'var(--m-aviso)',
  danger: 'var(--m-error)',
} as const;

// ---------------------------------------------------------------------------
// Iconos: nombres cortos del diseno original, resueltos a Ionicons de linea.
// ---------------------------------------------------------------------------
const ICON_MAP: Record<string, string> = {
  building: 'business-outline',
  clock: 'time-outline',
  scissors: 'cut-outline',
  calendar: 'calendar-outline',
  percent: 'stats-chart-outline',
  card: 'card-outline',
  bell: 'notifications-outline',
  shield: 'shield-outline',
  globe: 'globe-outline',
  plus: 'add',
  edit: 'create-outline',
  trash: 'trash-outline',
  x: 'close',
  check: 'checkmark',
  chevR: 'chevron-forward',
  chevD: 'chevron-down',
  chevU: 'chevron-up',
  search: 'search-outline',
  upload: 'cloud-upload-outline',
  info: 'information-circle-outline',
  warning: 'warning-outline',
  lock: 'lock-closed-outline',
  link: 'link-outline',
  mail: 'mail-outline',
  phone: 'call-outline',
  map: 'location-outline',
  copy: 'copy-outline',
  eye: 'eye-outline',
  eyeOff: 'eye-off-outline',
  external: 'open-outline',
  refresh: 'refresh-outline',
  star: 'star-outline',
  image: 'image-outline',
  gift: 'gift-outline',
  users: 'people-outline',
  reorderFour: 'reorder-four-outline',
  pricetag: 'pricetag-outline',
  chevronBack: 'chevron-back',
  sparkles: 'star-outline',
  zap: 'flash-outline',
};

export function SettingsIcon({ name, size = 16, color }: { name: string; size?: number; color?: string }) {
  const mapped = ICON_MAP[name] || name;
  return <Ionicons name={mapped as any} size={size} color={color || 'currentColor'} />;
}

// ---------------------------------------------------------------------------
// Campo: la fila le da su etiqueta a lo que lleve dentro, para que ningun control se quede sin
// nombre para un lector de pantalla aunque quien lo usa no se acuerde de ponerselo.
// ---------------------------------------------------------------------------
const CampoContext = createContext<{ id: string; etiquetaId: string } | null>(null);

// ===================================================================
//  ESTRUCTURA
// ===================================================================

interface SectionProps {
  title: string;
  desc?: string;
  action?: ReactNode;
  soon?: boolean;
  disabled?: boolean;
  children: ReactNode;
  dense?: boolean;
  id?: string;
}

export function Section({ title, desc, action, soon, disabled, children, dense, id }: SectionProps) {
  return (
    <section id={id} className={`sa-seccion${dense ? ' densa' : ''}${disabled ? ' apagada' : ''}`}>
      <header className="sa-seccion-cabeza">
        <div>
          <h2>{title}{soon && <SoonBadge />}</h2>
          {desc && <p>{desc}</p>}
        </div>
        {action && <div style={{ maxWidth: '100%' }}>{action}</div>}
      </header>
      <div>{children}</div>
    </section>
  );
}

// Queda por compatibilidad. La ayuda de una fila ya no se esconde en un globo: se lee.
export function InfoHint({ text }: { text: string }) {
  return (
    <span title={text} style={{ display: 'inline-flex', color: 'var(--m-tinta-3)', cursor: 'help' }}>
      <SettingsIcon name="info" size={16} />
    </span>
  );
}

interface FieldRowProps {
  label: string;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
  full?: boolean;
  disabled?: boolean;
  action?: ReactNode;
}

export function FieldRow({ label, hint, htmlFor, children, full, disabled, action }: FieldRowProps) {
  const { isMobile } = useResponsive();
  const base = useId();
  const campo = { id: htmlFor ?? `${base}-campo`, etiquetaId: `${base}-etiqueta` };
  // En movil lo ancho baja debajo de la etiqueta, pero un interruptor o un numero caben al lado:
  // apilarlos haria la pantalla el doble de larga sin ganar nada.
  const cabeAlLado = Children.toArray(children).every(
    (c) => isValidElement(c) && (c.type === Toggle || c.type === NumberInput || c.type === TimeInput),
  );
  const apilada = full || (isMobile && !cabeAlLado);
  return (
    <div className={`sa-fila${apilada ? ' apilada' : ''}${disabled ? ' apagada' : ''}`}>
      <div style={{ minWidth: 0 }}>
        <label id={campo.etiquetaId} htmlFor={campo.id} className="sa-fila-etiqueta">{label}</label>
        {hint && <p className="sa-fila-ayuda">{hint}</p>}
      </div>
      <div className="sa-fila-control">
        <CampoContext.Provider value={campo}>{children}</CampoContext.Provider>
        {action}
      </div>
    </div>
  );
}

export function FieldStack({ children }: { children: ReactNode }) {
  return <div>{children}</div>;
}

// ===================================================================
//  FORMULARIO
// ===================================================================

interface ToggleProps {
  on: boolean;
  onChange?: (v: boolean) => void;
  disabled?: boolean;
  label?: string;
  sub?: string;
  accent?: string;
}

export function Toggle({ on, onChange, disabled, label, sub, accent }: ToggleProps) {
  const campo = useContext(CampoContext);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={label ? undefined : campo?.etiquetaId}
      id={campo?.id}
      disabled={disabled}
      className="sa-toggle"
      onClick={() => { if (!disabled && onChange) onChange(!on); }}
    >
      <span className="sa-toggle-pista" data-on={on} style={on && accent ? { background: accent } : undefined}>
        <span className="sa-toggle-bola" />
      </span>
      {(label || sub) && (
        <span className="sa-toggle-texto">
          {label && <b>{label}</b>}
          {sub && <small>{sub}</small>}
        </span>
      )}
    </button>
  );
}

interface NumberInputProps {
  value: number | string;
  onChange: (v: number | string) => void;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  width?: number;
  disabled?: boolean;
  mono?: boolean;
}

export function NumberInput({ value, onChange, unit, min = 0, max = 9999, step = 1, width = 140, disabled }: NumberInputProps) {
  const campo = useContext(CampoContext);
  const actual = Number(value) || 0;
  const dentro = (n: number) => Math.max(min, Math.min(max, n));
  // Los decimales de 0,5 h se pierden si se suma en coma flotante sin redondear.
  const sumar = (d: number) => onChange(dentro(Math.round((actual + d) * 100) / 100));
  // Escribir se deja libre mientras se escribe ("1" camino de "15"); al salir se corrige.
  const alSalir = () => {
    if (value === '' || Number.isNaN(Number(value))) onChange(min);
    else if (Number(value) !== dentro(Number(value))) onChange(dentro(Number(value)));
  };
  return (
    <div className={`sa-caja sa-num${disabled ? ' apagada' : ''}`} style={{ minWidth: Math.min(width, 148) }}>
      <button type="button" className="sa-num-boton" aria-label="Restar" disabled={disabled || actual <= min} onClick={() => sumar(-step)}>
        <Ionicons name="remove" size={16} color="currentColor" />
      </button>
      <span className="sa-num-valor">
        <input
          type="number"
          inputMode="decimal"
          id={campo?.id}
          aria-labelledby={campo?.etiquetaId}
          disabled={disabled}
          value={value}
          min={min}
          max={max}
          step={step}
          style={{ width: `${Math.max(String(value).length, 2) + 1}ch` }}
          onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
          onBlur={alSalir}
        />
        {unit && <span className="sa-num-unidad">{unit}</span>}
      </span>
      <button type="button" className="sa-num-boton" aria-label="Sumar" disabled={disabled || actual >= max} onClick={() => sumar(step)}>
        <Ionicons name="add" size={16} color="currentColor" />
      </button>
    </div>
  );
}

interface TextInputProps {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  width?: number | string;
  disabled?: boolean;
  leadingIcon?: string;
  mono?: boolean;
  type?: string;
}

export function STextInput({ value, onChange, placeholder, width, disabled, leadingIcon, mono, type = 'text' }: TextInputProps) {
  const campo = useContext(CampoContext);
  return (
    <div
      className={`sa-caja sa-campo${mono ? ' sa-mono' : ''}${disabled ? ' apagada' : ''}`}
      style={{ width: width || '100%', maxWidth: '100%' }}
    >
      {leadingIcon && (
        <span style={{ display: 'inline-flex', color: 'var(--m-tinta-3)' }}>
          <SettingsIcon name={leadingIcon} size={15} />
        </span>
      )}
      <input
        id={campo?.id}
        type={type}
        disabled={disabled}
        value={value || ''}
        placeholder={placeholder}
        aria-label={campo ? undefined : placeholder}
        aria-labelledby={campo?.etiquetaId}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

interface SelectOption {
  value: string | number;
  label: string;
  hint?: string;
  dot?: string;
}

interface SelectProps {
  value: string | number;
  onChange: (v: any) => void;
  options: SelectOption[];
  width?: number | string;
  disabled?: boolean;
  placeholder?: string;
}

export function SSelect({ value, onChange, options, width = 200, disabled, placeholder = 'Selecciona...' }: SelectProps) {
  const campo = useContext(CampoContext);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const fuera = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [open]);

  const current = options.find((o) => o.value === value);
  const alTeclear = (e: KeyboardEventReact) => {
    if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); }
  };

  return (
    <div ref={ref} className="sa-select" style={{ width, zIndex: open ? 1000 : undefined }} onKeyDown={alTeclear}>
      <button
        type="button"
        id={campo?.id}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={campo ? `${campo.etiquetaId} ${campo.id}` : undefined}
        className={`sa-select-boton${current ? '' : ' vacio'}`}
        onClick={() => setOpen((o) => !o)}
      >
        <span>{current?.label || placeholder}</span>
        <span style={{ display: 'inline-flex', color: 'var(--m-tinta-2)' }}>
          <Ionicons name="chevron-down" size={14} color="currentColor" />
        </span>
      </button>
      {open && (
        <div className="sa-select-lista" role="listbox">
          {options.map((o) => {
            const active = o.value === value;
            return (
              <button
                key={String(o.value)}
                type="button"
                role="option"
                aria-selected={active}
                className="sa-select-opcion"
                onClick={() => { onChange(o.value); setOpen(false); }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {o.dot && <span style={{ width: 8, height: 8, borderRadius: '50%', background: o.dot }} />}
                  <span>{o.label}</span>
                  {o.hint && <small>{o.hint}</small>}
                </span>
                {active && <Ionicons name="checkmark" size={15} color="var(--m-acento)" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface SegmentedOption {
  value: string | number;
  label: string;
}

interface SegmentedProps {
  value: string | number;
  onChange: (v: any) => void;
  options: SegmentedOption[];
  disabled?: boolean;
}

export function Segmented({ value, onChange, options, disabled }: SegmentedProps) {
  const campo = useContext(CampoContext);
  return (
    <div role="radiogroup" aria-labelledby={campo?.etiquetaId} className={`sa-seg${disabled ? ' apagada' : ''}`}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

interface DayPickerProps {
  value: number[];
  onChange: (v: number[]) => void;
  disabled?: boolean;
}

export function DayPicker({ value, onChange, disabled }: DayPickerProps) {
  const days = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const labels = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  return (
    <div className={`sa-dias${disabled ? ' apagada' : ''}`}>
      {days.map((d, i) => {
        const on = value.includes(i);
        return (
          <button
            key={i}
            type="button"
            className="sa-dia"
            disabled={disabled}
            aria-label={labels[i]}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== i) : [...value, i].sort())}
          >
            {d}
          </button>
        );
      })}
    </div>
  );
}

interface TimeInputProps {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}

// Campo de texto y no <input type="time">: ese pinta "09:00 AM" segun el idioma del navegador y
// se sale del ancho. Se escribe libre ("930", "9.30") y al salir queda en HH:MM.
export function TimeInput({ value, onChange, disabled }: TimeInputProps) {
  const campo = useContext(CampoContext);
  const [texto, setTexto] = useState((value || '').slice(0, 5));
  useEffect(() => { setTexto((value || '').slice(0, 5)); }, [value]);
  const fijar = () => {
    const hora = normalizarHora(texto);
    if (hora === null) { setTexto((value || '').slice(0, 5)); return; }
    setTexto(hora);
    if (hora !== (value || '').slice(0, 5)) onChange(hora);
  };
  return (
    <div className={`sa-caja sa-campo sa-mono${disabled ? ' apagada' : ''}`} style={{ width: 72, padding: '0 6px' }}>
      <input
        id={campo?.id}
        inputMode="numeric"
        disabled={disabled}
        value={texto}
        placeholder="--:--"
        aria-label={campo ? undefined : 'Hora'}
        aria-labelledby={campo?.etiquetaId}
        style={{ textAlign: 'center' }}
        onChange={(e) => setTexto(e.target.value.replace(/[^\d:.,h ]/g, '').slice(0, 5))}
        onBlur={fijar}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      />
    </div>
  );
}

// ===================================================================
//  LECTURA
// ===================================================================

type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'violet' | 'soon';

interface BadgeProps {
  children: ReactNode;
  tone?: BadgeTone;
}

const COLOR_BADGE: Record<BadgeTone, string> = {
  neutral: COLOR_TONO.neutral,
  primary: COLOR_TONO.primary,
  success: COLOR_TONO.success,
  warning: COLOR_TONO.warning,
  danger: COLOR_TONO.danger,
  violet: COLOR_TONO.neutral,
  soon: COLOR_TONO.neutral,
};

export function Badge({ children, tone = 'neutral' }: BadgeProps) {
  return <span className="sa-badge" style={{ color: COLOR_BADGE[tone] ?? COLOR_TONO.neutral }}>{children}</span>;
}

export function SoonBadge() {
  return <span className="sa-badge" style={{ color: COLOR_TONO.neutral }}>Próximamente</span>;
}

interface SoonBannerProps {
  icon: string;
  title: string;
  desc: string;
}

export function SoonBanner({ title, desc }: SoonBannerProps) {
  return (
    <div className="sa-aviso-pronto">
      <h3>{title}<SoonBadge /></h3>
      <p>{desc}</p>
    </div>
  );
}

interface StatBoxProps {
  label: string;
  value: string;
  sub: string;
  accent?: string;
}

export function StatBox({ label, value, sub, accent }: StatBoxProps) {
  return (
    <div>
      <div className="sa-dato-etiqueta">{label}</div>
      <div className="sa-dato-valor" style={{ color: accent || 'var(--m-tinta)' }}>{value}</div>
      <div className="sa-dato-sub">{sub}</div>
    </div>
  );
}

// ===================================================================
//  ACCION
// ===================================================================

type BtnVariant = 'ghost' | 'primary' | 'danger' | 'soft';
type BtnSize = 'sm' | 'md';

interface BtnProps {
  children: ReactNode;
  variant?: BtnVariant;
  size?: BtnSize;
  icon?: string;
  onClick?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit';
  title?: string;
}

export function Btn({ children, variant = 'ghost', size = 'md', icon, onClick, disabled, type = 'button', title }: BtnProps) {
  return (
    <button type={type} disabled={disabled} onClick={onClick} title={title} className={`sa-btn ${variant} ${size}`}>
      {icon && <SettingsIcon name={icon} size={size === 'sm' ? 14 : 16} />}
      {children}
    </button>
  );
}

type IconBtnTone = 'neutral' | 'primary' | 'danger';

interface IconBtnProps {
  icon: string;
  onClick?: () => void;
  tone?: IconBtnTone;
  size?: number;
  title?: string;
  disabled?: boolean;
}

export function IconBtn({ icon, onClick, tone = 'neutral', size = 30, title, disabled }: IconBtnProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      disabled={disabled}
      className={`sa-icono ${tone}`}
      style={{ width: size, height: size }}
    >
      <SettingsIcon name={icon} size={Math.round(size * 0.55)} />
    </button>
  );
}

interface ScopeChipProps {
  label: string;
  active: boolean;
  onClick: () => void;
  color?: string;
  badge?: number | null;
  initials?: string;
  icon?: string;
  hint?: string;
}

// El color y las iniciales del profesional sobran aqui: el nombre ya dice quien es.
export function ScopeChip({ label, active, onClick, badge }: ScopeChipProps) {
  return (
    <button type="button" className="sa-chip" aria-pressed={active} onClick={onClick}>
      <span>{label}</span>
      {badge != null && badge > 0 && <span className="sa-chip-num">{badge}</span>}
    </button>
  );
}
