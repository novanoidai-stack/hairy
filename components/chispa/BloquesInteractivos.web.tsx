// Los bloques en los que se contesta: formulario, opciones y la accion que espera confirmacion.
//
// PR-12: nada se escribe sin que alguien pulse. Por eso el boton de una accion dice exactamente lo
// que va a pasar (lib/buscador/etiquetas.ts) y no "Aceptar".
import { useEffect, useRef, useState } from 'react';
import type { Bloque, CampoFormulario } from '@/lib/chispaBloques';
import { etiquetaConfirmar, lineasDeAccion, sinMarca } from '@/lib/buscador/etiquetas';

export type AccionEstado = 'pendiente' | 'aplicando' | 'aplicada' | 'cancelada';

const TIPOS_CAMPO: Partial<Record<CampoFormulario['tipo'], string>> = { hora: 'time', fecha: 'date', numero: 'number', euro: 'number', tel: 'tel' };

function Control({ campo, valor, disabled, onChange }: {
  campo: CampoFormulario;
  valor: string | number | undefined;
  disabled?: boolean;
  onChange: (v: string | number) => void;
}) {
  const v = String(valor ?? '');
  if (campo.tipo === 'select') {
    return (
      <select value={v} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {(campo.opciones ?? []).map((o) => <option key={o.valor} value={o.valor}>{o.label}</option>)}
      </select>
    );
  }
  return (
    <input
      type={TIPOS_CAMPO[campo.tipo] ?? 'text'}
      inputMode={campo.tipo === 'tel' ? 'tel' : undefined}
      step={campo.tipo === 'euro' ? 0.5 : undefined}
      value={v}
      disabled={disabled}
      required={campo.requerido}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function BloqueFormulario({ bloque, respondido, anchoAmplio, enfocar, onEnviar }: {
  bloque: Extract<Bloque, { tipo: 'formulario' }>;
  respondido?: Record<string, string | number>;
  anchoAmplio?: boolean;
  // Quien acaba de pedirlo quiere escribir ya: el foco va al primer campo que falta.
  enfocar?: boolean;
  onEnviar: (valores: Record<string, string | number>) => void;
}) {
  const [valores, setValores] = useState<Record<string, string | number>>(() =>
    Object.fromEntries(bloque.campos.map((c) => [c.key, c.valor ?? ''])));
  const raiz = useRef<HTMLFormElement>(null);
  const enviado = !!respondido;
  const datos = respondido ?? valores;
  const falta = !enviado && bloque.campos.some((c) => c.requerido && (valores[c.key] === '' || valores[c.key] == null));

  useEffect(() => {
    if (!enfocar || enviado || !raiz.current) return;
    const controles = Array.from(raiz.current.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select'));
    (controles.find((c) => !c.value) ?? controles[0])?.focus();
    // Solo al aparecer: si vuelve a pintarse mientras se escribe no hay que mover el foco.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <form ref={raiz} onSubmit={(e) => { e.preventDefault(); if (!falta && !enviado) onEnviar(valores); }}>
      {bloque.titulo ? <div className="m-bloque-titulo">{sinMarca(bloque.titulo)}</div> : null}
      <div className={`m-bloque-form${anchoAmplio ? ' amplio' : ''}`}>
        {bloque.campos.map((campo) => (
          <label key={campo.key}>
            {campo.label}
            <Control
              campo={campo}
              valor={datos[campo.key]}
              disabled={enviado}
              onChange={(v) => setValores((prev) => ({ ...prev, [campo.key]: v }))}
            />
          </label>
        ))}
      </div>
      {enviado ? null : (
        <div className="m-bloque-botones" style={{ marginTop: 12 }}>
          <button type="submit" className="m-boton principal" disabled={falta}>{bloque.enviarLabel || 'Seguir'}</button>
        </div>
      )}
    </form>
  );
}

export function BloqueOpciones({ bloque, respondido, onEnviar }: {
  bloque: Extract<Bloque, { tipo: 'opciones' }>;
  respondido?: string[];
  onEnviar: (seleccion: string[]) => void;
}) {
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const enviado = !!respondido;
  const activos = respondido ?? seleccion;
  const pulsar = (valor: string) => {
    if (enviado) return;
    if (bloque.multiple) setSeleccion((p) => (p.includes(valor) ? p.filter((v) => v !== valor) : [...p, valor]));
    else onEnviar([valor]);
  };
  return (
    <div>
      {bloque.titulo ? <div className="m-bloque-titulo">{sinMarca(bloque.titulo)}</div> : null}
      {bloque.opciones.map((o) => (
        <button key={o.valor} type="button" className="m-bloque-opcion" aria-pressed={activos.includes(o.valor)} disabled={enviado} onClick={() => pulsar(o.valor)}>
          {o.label}
          {o.descripcion ? <small>{o.descripcion}</small> : null}
        </button>
      ))}
      {bloque.multiple && !enviado ? (
        <div className="m-bloque-botones" style={{ marginTop: 12 }}>
          <button type="button" className="m-boton principal" disabled={seleccion.length === 0} onClick={() => onEnviar(seleccion)}>
            {seleccion.length === 1 ? 'Elegir esta' : `Elegir ${seleccion.length}`}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function tieneSolapa(accion: unknown): boolean {
  return !!accion && typeof accion === 'object' && 'solapa' in accion && (accion as { solapa?: boolean }).solapa === true;
}

export function BloqueAccion({ accion, estado, onConfirmar, onCancelar }: {
  accion: Extract<Bloque, { tipo: 'accion' }>['accion'];
  estado: AccionEstado;
  onConfirmar?: (accion?: any) => void | Promise<void>;
  onCancelar?: () => void;
}) {
  const resuelta = estado === 'aplicada' || estado === 'cancelada';
  const aplicando = estado === 'aplicando';
  const etiqueta = etiquetaConfirmar(accion);
  const resumen = sinMarca((accion as { resumen?: string }).resumen ?? '');
  const lineas = lineasDeAccion(accion);
  return (
    <div className="m-bloque-accion">
      {resumen && resumen !== etiqueta ? <div className="m-bloque-accion-resumen">{resumen}</div> : null}
      {lineas.length > 0 && !resuelta ? (
        <ul className="m-bloque-lineas">{lineas.map((l, i) => <li key={i}>{l}</li>)}</ul>
      ) : null}
      {tieneSolapa(accion) && !resuelta ? <div className="m-bloque-accion-aviso">Esta franja se solapa con otra cita.</div> : null}
      {resuelta ? (
        <div className="m-bloque-hecho">{estado === 'aplicada' ? `${etiqueta}: hecho` : 'Sin aplicar'}</div>
      ) : (
        <div className="m-bloque-botones">
          <button type="button" className="m-boton principal" disabled={aplicando} onClick={() => onConfirmar?.(accion)}>
            {aplicando ? 'Aplicando…' : etiqueta}
          </button>
          <button type="button" className="m-boton" disabled={aplicando} onClick={() => onCancelar?.()}>Cancelar</button>
        </div>
      )}
    </div>
  );
}
