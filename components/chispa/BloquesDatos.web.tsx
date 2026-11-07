// Los bloques que enseñan algo: texto, cifras, graficas y listas. Sin tarjetas: la cifra grande, su
// etiqueta y una linea fina. Las cifras vienen siempre calculadas del servidor, nunca del modelo.
import type { ReactNode } from 'react';
import type { Bloque, ChispaUnidad } from '@/lib/chispaBloques';
import { sinMarca } from '@/lib/buscador/etiquetas';
import { LineChartMini } from '@/components/charts/LineChartMini.web';
import { BarChartMini } from '@/components/charts/BarChartMini.web';

// Graficas de un color: el acento es para actuar, no para decorar datos.
const TINTA = 'var(--m-tinta)';

function enLinea(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return <code key={i}>{p.slice(1, -1)}</code>;
    // Cursivas de enfasis fuera: se quitan los asteriscos sueltos y queda el texto.
    return <span key={i}>{p.replace(/(^|\s)\*([^*\s][^*]*)\*(?=\s|$|[.,;:])/g, '$1$2')}</span>;
  });
}

export function TextoRico({ texto }: { texto: string }) {
  const piezas: ReactNode[] = [];
  let lista: string[] = [];
  const cerrarLista = () => {
    if (lista.length === 0) return;
    const items = lista;
    lista = [];
    piezas.push(<ul key={`u${piezas.length}`}>{items.map((l, i) => <li key={i}>{enLinea(l)}</li>)}</ul>);
  };
  for (const cruda of sinMarca(texto).split('\n')) {
    const l = cruda.trim();
    if (!l) { cerrarLista(); continue; }
    if (/^[•\-*]\s/.test(l)) { lista.push(l.slice(2)); continue; }
    cerrarLista();
    piezas.push(<p key={`p${piezas.length}`}>{enLinea(l)}</p>);
  }
  cerrarLista();
  return <div className="m-bloque-texto">{piezas}</div>;
}

export function fmtUnidad(unidad: ChispaUnidad): (n: number) => string {
  // 'always': en espanol, sin esto, 3250 se queda sin punto y cuesta leerlo junto a 12.500.
  if (unidad === 'eur') return (n) => `${n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' as unknown as boolean })} €`;
  if (unidad === 'pct') return (n) => `${Math.round(n)} %`;
  return (n) => `${n}`;
}

function Titulo({ texto }: { texto?: string }) {
  return texto ? <div className="m-bloque-titulo">{sinMarca(texto)}</div> : null;
}

export function BloqueGrafica({ bloque }: { bloque: Extract<Bloque, { tipo: 'grafica' }> }) {
  const serie = bloque.serie.map((p) => ({ fecha: new Date(`${p.fecha}T00:00:00`), valor: p.valor }));
  return (
    <div className="m-bloques">
      <Titulo texto={bloque.titulo} />
      <LineChartMini serie={serie} color={TINTA} fmt={fmtUnidad(bloque.unidad)} />
    </div>
  );
}

function variacion(actual: number, anterior: number): string {
  if (actual === anterior) return 'Igual';
  const pct = anterior > 0 ? Math.round(((actual - anterior) / anterior) * 100) : 100;
  return `${pct > 0 ? '+' : ''}${pct} %`;
}

export function BloqueComparativa({ bloque }: { bloque: Extract<Bloque, { tipo: 'comparativa' }> }) {
  const { actual, anterior, unidad, titulo } = bloque;
  const fmt = fmtUnidad(unidad);
  return (
    <div className="m-bloques">
      <Titulo texto={titulo} />
      <div className="m-bloque-cifras">
        <div>
          <div className="m-bloque-cifra-etiqueta">{actual.label}</div>
          <div className="m-bloque-cifra-valor">{fmt(actual.valor)}</div>
          <div className="m-bloque-cifra-nota">{variacion(actual.valor, anterior.valor)}</div>
        </div>
        <div>
          <div className="m-bloque-cifra-etiqueta">{anterior.label}</div>
          <div className="m-bloque-cifra-valor menor">{fmt(anterior.valor)}</div>
        </div>
      </div>
    </div>
  );
}

type Tarjeta = Extract<Bloque, { tipo: 'kpi' }>['tarjetas'][number];

function Cifra({ tarjeta: k }: { tarjeta: Tarjeta }) {
  const delta = typeof k.deltaPct === 'number' && k.deltaPct !== 0
    ? `${k.deltaPct > 0 ? '+' : ''}${Math.round(k.deltaPct)} %` : '';
  const nota = [delta, k.nota ?? ''].filter(Boolean).join(' · ');
  return (
    <div>
      <div className="m-bloque-cifra-etiqueta">{k.label}</div>
      <div className="m-bloque-cifra-valor">{fmtUnidad(k.unidad)(k.valor)}</div>
      {nota ? <div className="m-bloque-cifra-nota">{nota}</div> : null}
    </div>
  );
}

export function BloqueCifras({ bloque }: { bloque: Extract<Bloque, { tipo: 'kpi' }> }) {
  const tarjetas = bloque.tarjetas ?? [];
  return (
    <div className="m-bloques">
      <Titulo texto={bloque.titulo} />
      {tarjetas.length === 0 ? <div className="m-bloque-vacio">Sin cifras que mostrar ahora mismo.</div> : null}
      <div className="m-bloque-cifras">{tarjetas.map((k, i) => <Cifra key={i} tarjeta={k} />)}</div>
    </div>
  );
}

export function BloqueBarras({ bloque }: { bloque: Extract<Bloque, { tipo: 'barras' }> }) {
  const datos = bloque.datos ?? [];
  return (
    <div className="m-bloques">
      <Titulo texto={bloque.titulo} />
      {datos.length === 0
        ? <div className="m-bloque-vacio">Sin datos en este periodo.</div>
        : <BarChartMini datos={datos} color={TINTA} fmt={fmtUnidad(bloque.unidad)} />}
    </div>
  );
}

export function BloqueTabla({ bloque }: { bloque: Extract<Bloque, { tipo: 'tabla' }> }) {
  const cols = bloque.columnas ?? [];
  const celda = (key: string, v: string | number): string => {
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
  const fila = (datos: Record<string, string | number>) =>
    cols.map((c) => <td key={c.key} style={{ textAlign: lado(c.key) }}>{datos[c.key] != null ? celda(c.key, datos[c.key]) : ''}</td>);
  return (
    <div className="m-bloques m-bloque-tabla">
      <Titulo texto={bloque.titulo} />
      {bloque.filas.length === 0 ? <div className="m-bloque-vacio">No hay filas que mostrar.</div> : (
        <table>
          <thead><tr>{cols.map((c) => <th key={c.key} style={{ textAlign: lado(c.key) }}>{c.label}</th>)}</tr></thead>
          <tbody>{bloque.filas.map((datos, i) => <tr key={i}>{fila(datos)}</tr>)}</tbody>
          {bloque.total ? <tfoot><tr>{fila(bloque.total)}</tr></tfoot> : null}
        </table>
      )}
    </div>
  );
}

export function BloqueCronologia({ bloque }: { bloque: Extract<Bloque, { tipo: 'timeline' }> }) {
  return (
    <div className="m-bloques">
      <Titulo texto={bloque.titulo} />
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
