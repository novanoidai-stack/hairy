// Pinta los bloques de una respuesta. Un solo sitio decide como se ve cada tipo; anadir uno nuevo es
// anadir un caso aqui y en lib/chispaBloques.ts. Lo usan la ventana "Busca o pide algo" y la ayuda de
// cada pantalla, asi que aqui no hay burbujas ni tarjetas: texto, cifras grandes y lineas finas.
import { useState, type ReactNode } from 'react';
import { useRouter } from 'expo-router';
import type { Bloque, ChispaUnidad, CampoFormulario } from '@/lib/chispaBloques';
import { etiquetaConfirmar, lineasDeAccion, sinMarca } from '@/lib/buscador/etiquetas';
import { LineChartMini } from '@/components/charts/LineChartMini.web';
import { BarChartMini } from '@/components/charts/BarChartMini.web';
import './busca.css';

// Graficas de un color: el acento es para actuar, no para decorar datos.
const TINTA = '#1D1D1F';

export type AccionEstado = 'pendiente' | 'aplicando' | 'aplicada' | 'cancelada';

export interface BloqueRendererProps {
  bloque: Bloque;
  accionEstado?: AccionEstado;
  onConfirmar?: (accion?: any) => void | Promise<void>;
  onCancelar?: () => void;
  isMobile?: boolean;
  respuestasInteractivas?: Record<string, unknown>;
  onRespuestaInteractiva?: (bloque: Bloque, payload: unknown) => void;
  anchoAmplio?: boolean;
  // Avisa de que se ha salido a otra pantalla: la ventana que lo contiene tiene que cerrarse.
  onNavegar?: () => void;
}

function enLinea(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return <code key={i}>{p.slice(1, -1)}</code>;
    // Cursivas de enfasis fuera: se quitan los asteriscos sueltos y queda el texto.
    return <span key={i}>{p.replace(/(^|\s)\*([^*\s][^*]*)\*(?=\s|$|[.,;:])/g, '$1$2')}</span>;
  });
}

export function TextoRico({ texto }: { texto: string }) {
  const lineas = sinMarca(texto).split('\n');
  const piezas: ReactNode[] = [];
  let lista: string[] = [];
  const cerrarLista = () => {
    if (lista.length === 0) return;
    const items = lista;
    lista = [];
    piezas.push(<ul key={`u${piezas.length}`}>{items.map((l, i) => <li key={i}>{enLinea(l)}</li>)}</ul>);
  };
  for (const cruda of lineas) {
    const l = cruda.trim();
    if (!l) { cerrarLista(); continue; }
    if (/^[•\-*]\s/.test(l)) { lista.push(l.slice(2)); continue; }
    cerrarLista();
    piezas.push(<p key={`p${piezas.length}`}>{enLinea(l)}</p>);
  }
  cerrarLista();
  return <div className="m-bloque-texto">{piezas}</div>;
}

function fmtUnidad(unidad: ChispaUnidad): (n: number) => string {
  // 'always': en espanol, sin esto, 3250 se queda sin punto y cuesta leerlo junto a 12.500.
  if (unidad === 'eur') return (n) => `${n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' as unknown as boolean })} €`;
  if (unidad === 'pct') return (n) => `${Math.round(n)} %`;
  return (n) => `${n}`;
}

function tieneSolapa(accion: unknown): boolean {
  return !!accion && typeof accion === 'object' && 'solapa' in accion && (accion as { solapa?: boolean }).solapa === true;
}

function CampoControl({ campo, valor, disabled, onChange }: {
  campo: CampoFormulario;
  valor: string | number | undefined;
  disabled?: boolean;
  onChange: (v: string | number) => void;
}) {
  const v = valor ?? '';
  if (campo.tipo === 'select') {
    return (
      <select value={String(v)} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {(campo.opciones ?? []).map((o) => <option key={o.valor} value={o.valor}>{o.label}</option>)}
      </select>
    );
  }
  const tipos: Partial<Record<CampoFormulario['tipo'], string>> = { hora: 'time', fecha: 'date', numero: 'number', euro: 'number', tel: 'tel' };
  return (
    <input
      type={tipos[campo.tipo] ?? 'text'}
      inputMode={campo.tipo === 'tel' ? 'tel' : undefined}
      step={campo.tipo === 'euro' ? 0.5 : undefined}
      value={String(v)}
      disabled={disabled}
      required={campo.requerido}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function BloqueFormulario({ bloque, respondido, anchoAmplio, onEnviar }: {
  bloque: Extract<Bloque, { tipo: 'formulario' }>;
  respondido?: Record<string, string | number>;
  anchoAmplio?: boolean;
  onEnviar: (valores: Record<string, string | number>) => void;
}) {
  const [valores, setValores] = useState<Record<string, string | number>>(() =>
    Object.fromEntries(bloque.campos.map((c) => [c.key, c.valor ?? ''])));
  const enviado = !!respondido;
  const datos = respondido ?? valores;
  const falta = !enviado && bloque.campos.some((c) => c.requerido && (valores[c.key] === '' || valores[c.key] == null));
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!falta && !enviado) onEnviar(valores); }}>
      {bloque.titulo ? <div className="m-bloque-titulo">{sinMarca(bloque.titulo)}</div> : null}
      <div className={`m-bloque-form${anchoAmplio ? ' amplio' : ''}`}>
        {bloque.campos.map((campo) => (
          <label key={campo.key}>
            {campo.label}
            <CampoControl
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

function BloqueOpciones({ bloque, respondido, onEnviar }: {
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

function BloqueAccion({ accion, estado, onConfirmar, onCancelar }: {
  accion: Extract<Bloque, { tipo: 'accion' }>['accion'];
  estado: AccionEstado;
  onConfirmar?: BloqueRendererProps['onConfirmar'];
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
        <ul className="m-bloque-filas">{lineas.map((l, i) => <li key={i}><span style={{ minWidth: 0, flexShrink: 1, color: 'var(--m-tinta)', fontSize: 15 }}>{l}</span></li>)}</ul>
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

export function BloqueRenderer({ bloque, accionEstado = 'pendiente', onConfirmar, onCancelar, anchoAmplio, respuestasInteractivas, onRespuestaInteractiva, onNavegar }: BloqueRendererProps) {
  const router = useRouter();

  if (bloque.tipo === 'texto') return <div className="m-bloques"><TextoRico texto={bloque.texto} /></div>;

  if (bloque.tipo === 'enlace') {
    const label = sinMarca(bloque.descripcion ? `${bloque.descripcion}: ${bloque.label}` : bloque.label);
    return (
      <button type="button" className="m-bloque-enlace" onClick={() => { router.push(bloque.ruta as never); onNavegar?.(); }}>
        {label}
        <span aria-hidden="true">→</span>
      </button>
    );
  }

  if (bloque.tipo === 'grafica') {
    const serie = bloque.serie.map((p) => ({ fecha: new Date(`${p.fecha}T00:00:00`), valor: p.valor }));
    return (
      <div className="m-bloques">
        <div className="m-bloque-titulo">{sinMarca(bloque.titulo)}</div>
        <LineChartMini serie={serie} color={TINTA} fmt={fmtUnidad(bloque.unidad)} />
      </div>
    );
  }

  if (bloque.tipo === 'comparativa') {
    const { actual, anterior, unidad, titulo } = bloque;
    const fmt = fmtUnidad(unidad);
    const igual = actual.valor === anterior.valor;
    const pct = anterior.valor > 0
      ? Math.round(((actual.valor - anterior.valor) / anterior.valor) * 100)
      : (actual.valor > 0 ? 100 : 0);
    return (
      <div className="m-bloques">
        <div className="m-bloque-titulo">{sinMarca(titulo)}</div>
        <div className="m-bloque-cifras">
          <div>
            <div className="m-bloque-cifra-etiqueta">{actual.label}</div>
            <div className="m-bloque-cifra-valor">{fmt(actual.valor)}</div>
            <div className="m-bloque-cifra-nota">{igual ? 'Igual' : `${pct > 0 ? '+' : ''}${pct} %`}</div>
          </div>
          <div>
            <div className="m-bloque-cifra-etiqueta">{anterior.label}</div>
            <div className="m-bloque-cifra-valor menor">{fmt(anterior.valor)}</div>
          </div>
        </div>
      </div>
    );
  }

  if (bloque.tipo === 'kpi') {
    const tarjetas = bloque.tarjetas ?? [];
    return (
      <div className="m-bloques">
        {bloque.titulo ? <div className="m-bloque-titulo">{sinMarca(bloque.titulo)}</div> : null}
        {tarjetas.length === 0 ? <div className="m-bloque-vacio">Sin cifras que mostrar ahora mismo.</div> : null}
        <div className="m-bloque-cifras">
          {tarjetas.map((k, i) => {
            const hayDelta = typeof k.deltaPct === 'number' && k.deltaPct !== 0;
            const nota = [hayDelta ? `${(k.deltaPct as number) > 0 ? '+' : ''}${Math.round(k.deltaPct as number)} %` : '', k.nota ?? ''].filter(Boolean).join(' · ');
            return (
              <div key={i}>
                <div className="m-bloque-cifra-etiqueta">{k.label}</div>
                <div className="m-bloque-cifra-valor">{fmtUnidad(k.unidad)(k.valor)}</div>
                {nota ? <div className="m-bloque-cifra-nota">{nota}</div> : null}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (bloque.tipo === 'barras') {
    const datos = bloque.datos ?? [];
    return (
      <div className="m-bloques">
        <div className="m-bloque-titulo">{sinMarca(bloque.titulo)}</div>
        {datos.length === 0
          ? <div className="m-bloque-vacio">Sin datos en este periodo.</div>
          : <BarChartMini datos={datos} color={TINTA} fmt={fmtUnidad(bloque.unidad)} />}
      </div>
    );
  }

  if (bloque.tipo === 'tabla') {
    const cols = bloque.columnas ?? [];
    const fmtCol = (key: string, v: string | number): string => {
      const col = cols.find((c) => c.key === key);
      if (col?.unidad && typeof v === 'number') return fmtUnidad(col.unidad)(v);
      return v == null ? '' : String(v);
    };
    // Numeros a la derecha, salvo que la columna diga otra cosa.
    const lado = (key: string): 'left' | 'right' => {
      const col = cols.find((c) => c.key === key);
      if (col?.alinear) return col.alinear === 'der' ? 'right' : 'left';
      return col?.unidad ? 'right' : 'left';
    };
    return (
      <div className="m-bloques m-bloque-tabla">
        {bloque.titulo ? <div className="m-bloque-titulo">{sinMarca(bloque.titulo)}</div> : null}
        {bloque.filas.length === 0 ? <div className="m-bloque-vacio">No hay filas que mostrar.</div> : (
          <table>
            <thead><tr>{cols.map((c) => <th key={c.key} style={{ textAlign: lado(c.key) }}>{c.label}</th>)}</tr></thead>
            <tbody>
              {bloque.filas.map((fila, i) => (
                <tr key={i}>{cols.map((c) => <td key={c.key} style={{ textAlign: lado(c.key) }}>{fmtCol(c.key, fila[c.key])}</td>)}</tr>
              ))}
            </tbody>
            {bloque.total ? (
              <tfoot>
                <tr>{cols.map((c) => <td key={c.key} style={{ textAlign: lado(c.key) }}>{bloque.total?.[c.key] != null ? fmtCol(c.key, bloque.total[c.key]) : ''}</td>)}</tr>
              </tfoot>
            ) : null}
          </table>
        )}
      </div>
    );
  }

  if (bloque.tipo === 'formulario') {
    const respondido = respuestasInteractivas && bloque.id in respuestasInteractivas
      ? (respuestasInteractivas[bloque.id] as Record<string, string | number>) : undefined;
    return (
      <div className="m-bloques">
        <BloqueFormulario bloque={bloque} respondido={respondido} anchoAmplio={anchoAmplio} onEnviar={(v) => onRespuestaInteractiva?.(bloque, v)} />
      </div>
    );
  }

  if (bloque.tipo === 'opciones') {
    const respondido = respuestasInteractivas && bloque.id in respuestasInteractivas
      ? (respuestasInteractivas[bloque.id] as string[]) : undefined;
    return (
      <div className="m-bloques">
        <BloqueOpciones bloque={bloque} respondido={respondido} onEnviar={(s) => onRespuestaInteractiva?.(bloque, s)} />
      </div>
    );
  }

  if (bloque.tipo === 'progreso') {
    return <div className="m-bloques m-bloque-progreso">{bloque.etiqueta ?? `Paso ${bloque.paso} de ${bloque.total}`}</div>;
  }

  if (bloque.tipo === 'accion') {
    return (
      <div className="m-bloques">
        <BloqueAccion accion={bloque.accion} estado={accionEstado} onConfirmar={onConfirmar} onCancelar={onCancelar} />
      </div>
    );
  }

  if (bloque.tipo === 'timeline') {
    return (
      <div className="m-bloques">
        <div className="m-bloque-titulo">{sinMarca(bloque.titulo)}</div>
        {bloque.eventos.length === 0 ? <div className="m-bloque-vacio">No hay nada en este periodo.</div> : (
          <ul className="m-bloque-filas">
            {bloque.eventos.map((ev, i) => (
              <li key={ev.id || i}>
                <span>{ev.fecha}</span>
                <span>{ev.titulo}{ev.descripcion ? <small>{ev.descripcion}</small> : null}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  // Tipo desconocido (una version futura del edge): no romper.
  return null;
}

export default BloqueRenderer;
