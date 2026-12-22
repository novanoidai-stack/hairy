// Las cuentas de la pantalla de Stock, en funciones puras: que falta, que hay que pedir, que se gasta
// y cuanto dinero hay en la estanteria.
//
// Lo que estos datos tienen de traicionero, y por eso esta aqui y no en la pantalla:
//  - El signo de una salida depende de quien la escribio: registrar_movimiento_inventario la guarda
//    en positivo; crear_cobro_walkin y cita_producto_add, en negativo.
//  - registrar_consumo_cita deja fila en movimientos Y en cita_consumos; descontar_consumo_formula,
//    solo en cita_consumos. Sumar las dos tablas a ciegas cuenta doble.
//  - Un producto en gramos guarda el stock en gramos y el precio por envase: multiplicar los dos da
//    un valor sesenta veces mayor del real.
//  - Un producto por unidades no tiene capacidad_envase, asi que su coste por unidad no sale de
//    coste_unidad_micros: es coste_envase_cents tal cual.
import { costeUnidadMicros, desgloseEnvases, UNIDAD_SIMBOLO, type UnidadMedida } from './escandallo.ts';
import { cantidadAReponer, proyectarComprasStock } from './proyeccionCompras.ts';

const DIA_MS = 24 * 60 * 60 * 1000;
const MICROS_POR_CENTIMO = 10_000;

/** Por debajo de estos dias de autonomia un producto cuenta como "a punto de acabarse". */
export const DIAS_PRONTO = 14;
/** Dias que tiene que aguantar un pedido una vez recibido. */
export const DIAS_COBERTURA = 30;
/** Plazo de entrega supuesto: el salon todavia no registra el de cada proveedor. */
export const DIAS_ENTREGA = 3;
/** Ventana con la que se mide el ritmo de consumo. */
export const VENTANA_RITMO_DIAS = 60;
/** Un stock que no se mueve en estos dias es dinero parado. */
export const DIAS_PARADO = 90;

export interface ProductoStock {
  id: string;
  nombre: string;
  descripcion?: string | null;
  categoria?: string | null;
  precio_cents: number;
  iva_porcentaje?: number | null;
  stock_minimo: number;
  stock_actual: number;
  stock_bajo?: boolean;
  ubicacion?: string | null;
  codigo_barras?: string | null;
  imagen_url?: string | null;
  proveedor?: string | null;
  activo?: boolean;
  ultima_modificacion?: string | null;
  unidad_medida?: UnidadMedida;
  capacidad_envase?: number | null;
  coste_envase_cents?: number | null;
}

export interface MovimientoStock {
  id: string;
  producto_id: string;
  producto_nombre?: string;
  tipo: 'entrada' | 'salida' | 'ajuste';
  unidades: number;
  motivo: string | null;
  referencia_id?: string | null;
  referencia_tipo?: string | null;
  notas?: string | null;
  creado_por?: string | null;
  created_at: string;
}

export interface ConsumoCita {
  producto_id: string;
  cantidad: number;
  coste_micros: number;
  created_at: string;
}

export type ClaseSalida = 'venta' | 'uso' | 'merma' | 'otro';

/** Motivo del movimiento contrario que apunta "Deshacer": no es consumo ni reposicion. */
export const MOTIVO_DESHACER = 'Deshacer';

export interface Salida {
  productoId: string;
  /** En unidad base. Negativa si devuelve lo que salio (un producto quitado de una cita). */
  cantidad: number;
  clase: ClaseSalida;
  fechaMs: number;
  /** Coste apuntado en el momento, si lo hay. Si no, se usa el coste actual del producto. */
  costeMicros: number | null;
}

/** Cuanto cambia el stock un movimiento, con su signo de verdad. */
export function variacionDe(m: Pick<MovimientoStock, 'tipo' | 'unidades'>): number {
  if (m.tipo === 'entrada') return Math.abs(m.unidades);
  if (m.tipo === 'salida') return -Math.abs(m.unidades);
  return m.unidades;
}

export function clasificarSalida(motivo?: string | null, referenciaTipo?: string | null): ClaseSalida {
  const m = (motivo ?? '').toLowerCase();
  if (referenciaTipo === 'cobro' || m.includes('venta')) return 'venta';
  if (/merma|rot[oau]|caduc|p[eé]rdid|regalo/.test(m)) return 'merma';
  if (/cabina|uso|usado|cita|consumo/.test(m)) return 'uso';
  return 'otro';
}

export function salidasDe(movimientos: MovimientoStock[], consumos: ConsumoCita[]): Salida[] {
  const salidas: Salida[] = [];
  for (const m of movimientos) {
    const fechaMs = Date.parse(m.created_at);
    if (m.tipo === 'salida') {
      if (m.motivo === 'Consumo en cita') continue; // ya esta en cita_consumos, con su coste
      if (m.motivo === MOTIVO_DESHACER) continue; // retira una entrada equivocada: no se ha gastado nada
      salidas.push({ productoId: m.producto_id, cantidad: Math.abs(m.unidades), clase: clasificarSalida(m.motivo, m.referencia_tipo), fechaMs, costeMicros: null });
    } else if (m.tipo === 'entrada' && (m.motivo === 'Quitado de cita' || m.motivo === MOTIVO_DESHACER)) {
      // Se resta de donde se conto al salir: una venta anulada, de las ventas; un vale del club devuelto, de los regalos.
      const clase = m.referencia_tipo === 'cobro' ? 'venta' : m.referencia_tipo === 'vale' ? 'merma' : 'uso';
      salidas.push({ productoId: m.producto_id, cantidad: -Math.abs(m.unidades), clase, fechaMs, costeMicros: null });
    }
  }
  for (const c of consumos) {
    salidas.push({
      productoId: c.producto_id, cantidad: Number(c.cantidad), clase: 'uso',
      fechaMs: Date.parse(c.created_at), costeMicros: c.coste_micros > 0 ? c.coste_micros : null,
    });
  }
  return salidas;
}

export function enUnidades(p: Pick<ProductoStock, 'unidad_medida'>): boolean {
  return (p.unidad_medida ?? 'unidades') === 'unidades';
}

/** Lo que trae un envase en unidad base. Lo que se cuenta por unidades trae una. */
export function capacidadDe(p: Pick<ProductoStock, 'unidad_medida' | 'capacidad_envase'>): number {
  if (enUnidades(p)) return 1;
  return p.capacidad_envase && p.capacidad_envase > 0 ? p.capacidad_envase : 1;
}

/** Coste de una unidad base en micros. null si el salon no lo ha puesto: nunca un cero. */
export function costeBaseMicros(p: ProductoStock): number | null {
  const coste = p.coste_envase_cents;
  if (coste == null || coste <= 0) return null;
  if (enUnidades(p)) return coste * MICROS_POR_CENTIMO;
  return costeUnidadMicros({
    id: p.id, nombre: p.nombre, unidad_medida: p.unidad_medida as UnidadMedida,
    capacidad_envase: p.capacidad_envase, coste_envase_cents: coste,
  });
}

export function microsACentimos(micros: number): number {
  return Math.round(micros / MICROS_POR_CENTIMO);
}

export function textoCantidad(p: Pick<ProductoStock, 'unidad_medida'>, cantidad: number): string {
  const n = Math.round(cantidad * 10) / 10;
  return `${String(n).replace('.', ',')} ${UNIDAD_SIMBOLO[p.unidad_medida ?? 'unidades']}`;
}

/** Como lo cuenta quien abre el armario: botes sin abrir y lo que queda del empezado. */
export function textoEnvases(p: ProductoStock): string | null {
  if (enUnidades(p)) return null;
  const d = desgloseEnvases(p.stock_actual, p.capacidad_envase);
  if (!d) return null;
  const u = UNIDAD_SIMBOLO[p.unidad_medida ?? 'gramos'];
  return `${d.cerrados} sin abrir${d.abierto > 0 ? ` + ${d.abierto} ${u}` : ''}`;
}

export interface Ritmo {
  consumoDiario: number;
  diasConSalida: number;
  /** Con menos de tres dias distintos una fecha de agotamiento seria adivinar. */
  fiable: boolean;
}

export function ritmosDeConsumo(salidas: Salida[], ahoraMs: number, ventanaDias = VENTANA_RITMO_DIAS): Map<string, Ritmo> {
  const desde = ahoraMs - ventanaDias * DIA_MS;
  const porProducto = new Map<string, { total: number; dias: Set<string>; primera: number }>();
  for (const s of salidas) {
    if (s.fechaMs < desde || s.fechaMs > ahoraMs) continue;
    const a = porProducto.get(s.productoId) ?? { total: 0, dias: new Set<string>(), primera: s.fechaMs };
    a.total += s.cantidad;
    if (s.cantidad > 0) a.dias.add(new Date(s.fechaMs).toISOString().slice(0, 10));
    a.primera = Math.min(a.primera, s.fechaMs);
    porProducto.set(s.productoId, a);
  }
  const ritmos = new Map<string, Ritmo>();
  for (const [id, a] of porProducto) {
    // Un producto que empezo a gastarse hace diez dias no se divide entre sesenta, pero tampoco se
    // extrapola desde dos dias sueltos: el suelo son dos semanas.
    const dias = Math.min(ventanaDias, Math.max(14, Math.ceil((ahoraMs - a.primera) / DIA_MS)));
    const consumoDiario = Math.max(0, a.total) / dias;
    ritmos.set(id, { consumoDiario, diasConSalida: a.dias.size, fiable: a.dias.size >= 3 && consumoDiario > 0 });
  }
  return ritmos;
}

export type Nivel = 'agotado' | 'bajo' | 'pronto' | 'ok';

export interface EstadoProducto {
  producto: ProductoStock;
  nivel: Nivel;
  ritmo: Ritmo | null;
  /** null si no hay consumo fiable: no se dice nada que no se pueda calcular. */
  diasRestantes: number | null;
  fechaFinISO: string | null;
}

export function estadoDe(p: ProductoStock, ritmo: Ritmo | null, ahoraMs: number): EstadoProducto {
  const fiable = ritmo?.fiable ? ritmo : null;
  const proyeccion = fiable
    ? proyectarComprasStock({
      productoId: p.id, nombreProducto: p.nombre, stockActual: p.stock_actual,
      unidadesConsumidasUltimos30Dias: fiable.consumoDiario * 30, diasDemoraProveedor: DIAS_ENTREGA,
    }, ahoraMs)
    : null;
  const diasRestantes = proyeccion?.diasAutonomiaRestantes ?? null;
  const bajo = p.stock_actual < p.stock_minimo;
  let nivel: Nivel = 'ok';
  if (p.stock_actual <= 0 && (p.stock_minimo > 0 || fiable)) nivel = 'agotado';
  else if (bajo) nivel = 'bajo';
  else if (diasRestantes != null && diasRestantes <= DIAS_PRONTO) nivel = 'pronto';
  return { producto: p, nivel, ritmo: fiable, diasRestantes, fechaFinISO: proyeccion?.fechaProyectadaAgotamientoISO ?? null };
}

const PESO_NIVEL: Record<Nivel, number> = { agotado: 0, bajo: 1, pronto: 2, ok: 3 };

/** Lo que falta, lo mas urgente primero. */
export function loQueFalta(estados: EstadoProducto[]): EstadoProducto[] {
  const ratio = (e: EstadoProducto) => (e.producto.stock_minimo > 0 ? e.producto.stock_actual / e.producto.stock_minimo : 1);
  return estados
    .filter((e) => e.nivel !== 'ok')
    .sort((a, b) => PESO_NIVEL[a.nivel] - PESO_NIVEL[b.nivel]
      || (a.diasRestantes ?? 9999) - (b.diasRestantes ?? 9999)
      || ratio(a) - ratio(b)
      || a.producto.nombre.localeCompare(b.producto.nombre, 'es'));
}

export interface LineaPedido {
  productoId: string;
  nombre: string;
  codigo: string | null;
  proveedor: string | null;
  /** Envases enteros, que es lo que se compra. */
  envases: number;
  /** Lo que entra al stock por cada envase. */
  capacidad: number;
  unidad: UnidadMedida;
  costeEnvaseCents: number | null;
  porConsumo: boolean;
}

export interface GrupoPedido {
  proveedor: string | null;
  lineas: LineaPedido[];
}

export function lineasDePedido(faltan: EstadoProducto[]): LineaPedido[] {
  const lineas: LineaPedido[] = [];
  for (const e of faltan) {
    const p = e.producto;
    const capacidad = capacidadDe(p);
    const r = cantidadAReponer({
      stockActual: p.stock_actual, stockMinimo: p.stock_minimo, capacidadEnvase: capacidad,
      consumoDiario: e.ritmo?.consumoDiario ?? null, diasCobertura: DIAS_COBERTURA, diasDemoraProveedor: DIAS_ENTREGA,
    });
    if (r.envases <= 0) continue;
    lineas.push({
      productoId: p.id, nombre: p.nombre, codigo: p.codigo_barras ?? null,
      proveedor: (p.proveedor ?? '').trim() || null, envases: r.envases, capacidad,
      unidad: p.unidad_medida ?? 'unidades',
      costeEnvaseCents: p.coste_envase_cents != null && p.coste_envase_cents > 0 ? p.coste_envase_cents : null,
      porConsumo: r.porConsumo,
    });
  }
  return lineas;
}

/** Por proveedor, cada uno con su pedido. Lo que no tiene proveedor va al final. */
export function agruparPorProveedor(lineas: LineaPedido[]): GrupoPedido[] {
  const grupos = new Map<string, GrupoPedido>();
  for (const l of lineas) {
    const clave = (l.proveedor ?? '').toLowerCase();
    const g = grupos.get(clave) ?? { proveedor: l.proveedor, lineas: [] };
    g.lineas.push(l);
    grupos.set(clave, g);
  }
  return [...grupos.values()].sort((a, b) => {
    if (!a.proveedor) return 1;
    if (!b.proveedor) return -1;
    return a.proveedor.localeCompare(b.proveedor, 'es');
  });
}

export function costePedido(lineas: LineaPedido[]): { cents: number; sinCoste: number } {
  let cents = 0;
  let sinCoste = 0;
  for (const l of lineas) {
    if (l.envases <= 0) continue;
    if (l.costeEnvaseCents == null) sinCoste += 1;
    else cents += l.costeEnvaseCents * l.envases;
  }
  return { cents, sinCoste };
}

function descripcionCantidad(l: LineaPedido): string {
  if (l.unidad === 'unidades') return `${l.envases} ×`;
  return `${l.envases} × envase de ${l.capacidad} ${UNIDAD_SIMBOLO[l.unidad]} ·`;
}

/** Listo para pegar en un WhatsApp o un correo al proveedor. Sin costes: esos son del salon. */
export function textoPedido(g: GrupoPedido, salon: string, fecha: string): string {
  const cabecera = g.proveedor ? `Pedido para ${g.proveedor}` : 'Pedido';
  const lineas = g.lineas
    .filter((l) => l.envases > 0)
    .map((l) => `${descripcionCantidad(l)} ${l.nombre}${l.codigo ? ` (${l.codigo})` : ''}`);
  return [cabecera, `${salon} · ${fecha}`, '', ...lineas].join('\n');
}

const celda = (v: string | number) => {
  const s = String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV con punto y coma: es lo que Excel en español abre en columnas. */
export function csvPedido(g: GrupoPedido): string {
  const filas: Array<Array<string | number>> = [['Proveedor', 'Producto', 'Código', 'Cantidad', 'Envase', 'Coste estimado por envase', 'Coste estimado']];
  const euros = (cents: number | null) => (cents == null ? '' : (cents / 100).toFixed(2).replace('.', ','));
  for (const l of g.lineas) {
    if (l.envases <= 0) continue;
    filas.push([
      g.proveedor ?? '', l.nombre, l.codigo ?? '', l.envases,
      l.unidad === 'unidades' ? 'unidad' : `${l.capacidad} ${UNIDAD_SIMBOLO[l.unidad]}`,
      euros(l.costeEnvaseCents), euros(l.costeEnvaseCents == null ? null : l.costeEnvaseCents * l.envases),
    ]);
  }
  return filas.map((f) => f.map(celda).join(';')).join('\r\n');
}

export interface Periodo {
  desdeMs: number;
  hastaMs: number;
}

/**
 * El mes que se mira y con que se compara. Un mes en curso se compara con los mismos dias del
 * anterior: el dia 6 contra un mes entero siempre saldria a la baja.
 */
export function periodosMes(ahoraMs: number, mesesAtras: 0 | 1): { actual: Periodo; anterior: Periodo } {
  const ahora = new Date(ahoraMs);
  const inicio = (atras: number) => new Date(ahora.getFullYear(), ahora.getMonth() - atras, 1).getTime();
  if (mesesAtras === 1) {
    return { actual: { desdeMs: inicio(1), hastaMs: inicio(0) }, anterior: { desdeMs: inicio(2), hastaMs: inicio(1) } };
  }
  const ultimoDiaAnterior = new Date(ahora.getFullYear(), ahora.getMonth(), 0).getDate();
  const mismoMomento = new Date(
    ahora.getFullYear(), ahora.getMonth() - 1, Math.min(ahora.getDate(), ultimoDiaAnterior),
    ahora.getHours(), ahora.getMinutes(), ahora.getSeconds(),
  ).getTime();
  return { actual: { desdeMs: inicio(0), hastaMs: ahoraMs }, anterior: { desdeMs: inicio(1), hastaMs: mismoMomento } };
}

export interface LineaConsumo {
  id: string;
  nombre: string;
  categoria: string;
  /** Unidad base del producto. */
  cantidad: number;
  /** Envases equivalentes: lo unico que se puede sumar entre gramos y unidades. */
  envases: number;
  costeCents: number | null;
  producto: ProductoStock;
}

export interface ResumenConsumo {
  lineas: LineaConsumo[];
  categorias: Array<{ categoria: string; envases: number; costeCents: number; sinCoste: number }>;
  unidades: number;
  costeCents: number;
  /** Productos gastados de los que no se sabe el coste. No suman: se dicen. */
  sinCoste: number;
  porClase: Record<ClaseSalida, number>;
  unidadesAnterior: number;
  costeAnteriorCents: number;
  variacionPct: number | null;
}

function acumular(productos: Map<string, ProductoStock>, salidas: Salida[], periodo: Periodo) {
  const lineas = new Map<string, { micros: number; cantidad: number; sinCoste: boolean; porClase: Record<ClaseSalida, number> }>();
  for (const s of salidas) {
    if (s.fechaMs < periodo.desdeMs || s.fechaMs >= periodo.hastaMs) continue;
    const p = productos.get(s.productoId);
    if (!p) continue;
    const a = lineas.get(p.id) ?? { micros: 0, cantidad: 0, sinCoste: false, porClase: { venta: 0, uso: 0, merma: 0, otro: 0 } };
    a.cantidad += s.cantidad;
    a.porClase[s.clase] += s.cantidad;
    const unitario = costeBaseMicros(p);
    if (s.costeMicros != null) a.micros += s.costeMicros;
    else if (unitario != null) a.micros += unitario * s.cantidad;
    else a.sinCoste = true;
    lineas.set(p.id, a);
  }
  return lineas;
}

export function resumenConsumo(
  productosLista: ProductoStock[], salidas: Salida[], periodo: Periodo, anterior: Periodo,
): ResumenConsumo {
  const productos = new Map(productosLista.map((p) => [p.id, p]));
  const lineas: LineaConsumo[] = [];
  const porClase: Record<ClaseSalida, number> = { venta: 0, uso: 0, merma: 0, otro: 0 };
  const categorias = new Map<string, { categoria: string; envases: number; costeCents: number; sinCoste: number }>();
  let unidades = 0;
  let costeCents = 0;
  let sinCoste = 0;

  for (const [id, a] of acumular(productos, salidas, periodo)) {
    if (a.cantidad <= 0) continue;
    const p = productos.get(id) as ProductoStock;
    const envases = a.cantidad / capacidadDe(p);
    const coste = a.sinCoste ? null : microsACentimos(a.micros);
    const categoria = (p.categoria ?? '').trim() || 'general';
    lineas.push({ id, nombre: p.nombre, categoria, cantidad: a.cantidad, envases, costeCents: coste, producto: p });
    unidades += envases;
    if (coste == null) sinCoste += 1;
    else costeCents += coste;
    for (const clase of Object.keys(porClase) as ClaseSalida[]) porClase[clase] += a.porClase[clase] / capacidadDe(p);
    const c = categorias.get(categoria) ?? { categoria, envases: 0, costeCents: 0, sinCoste: 0 };
    c.envases += envases;
    if (coste == null) c.sinCoste += 1;
    else c.costeCents += coste;
    categorias.set(categoria, c);
  }

  let unidadesAnterior = 0;
  let costeAnteriorCents = 0;
  for (const [id, a] of acumular(productos, salidas, anterior)) {
    if (a.cantidad <= 0) continue;
    unidadesAnterior += a.cantidad / capacidadDe(productos.get(id) as ProductoStock);
    if (!a.sinCoste) costeAnteriorCents += microsACentimos(a.micros);
  }

  // Se compara en unidades: los euros cambian segun cuantos productos tengan coste puesto cada mes.
  const variacionPct = unidadesAnterior > 0 ? ((unidades - unidadesAnterior) / unidadesAnterior) * 100 : null;

  lineas.sort((x, y) => (y.costeCents ?? -1) - (x.costeCents ?? -1) || y.envases - x.envases);
  return {
    lineas, categorias: [...categorias.values()].sort((x, y) => y.costeCents - x.costeCents || y.envases - x.envases),
    unidades, costeCents, sinCoste, porClase, unidadesAnterior, costeAnteriorCents, variacionPct,
  };
}

export interface ValorStock {
  /** A coste, solo de los productos que lo tienen puesto. */
  costeCents: number;
  /** Productos con existencias y sin coste: no suman. */
  sinCoste: number;
  conExistencias: number;
  pvpCents: number;
  /** null si el salon no registra salidas: sin eso todo pareceria parado. */
  paradoCents: number | null;
  paradoProductos: number;
}

export function valorStock(productos: ProductoStock[], salidas: Salida[], ahoraMs: number, diasParado = DIAS_PARADO): ValorStock {
  const limite = ahoraMs - diasParado * DIA_MS;
  const conSalida = new Set(salidas.filter((s) => s.fechaMs >= limite && s.cantidad > 0).map((s) => s.productoId));
  const haySalidas = conSalida.size > 0;
  let costeCents = 0;
  let sinCoste = 0;
  let conExistencias = 0;
  let pvpCents = 0;
  let paradoCents = 0;
  let paradoProductos = 0;
  for (const p of productos) {
    const stock = Math.max(0, p.stock_actual);
    if (stock <= 0) continue;
    conExistencias += 1;
    pvpCents += Math.round((p.precio_cents * stock) / capacidadDe(p));
    const unitario = costeBaseMicros(p);
    if (unitario == null) sinCoste += 1;
    const valor = unitario == null ? 0 : microsACentimos(unitario * stock);
    costeCents += valor;
    const tocado = p.ultima_modificacion ? Date.parse(p.ultima_modificacion) >= limite : false;
    if (haySalidas && !conSalida.has(p.id) && !tocado) {
      paradoProductos += 1;
      paradoCents += valor;
    }
  }
  return { costeCents, sinCoste, conExistencias, pvpCents, paradoCents: haySalidas ? paradoCents : null, paradoProductos };
}

/**
 * Si casi todo sale bajo minimo y el minimo es el mismo en todos, el problema es el minimo: el valor
 * por defecto de 5 convierte en urgencia una estanteria normal de 2 o 3 unidades por referencia.
 */
export function minimoSospechoso(productos: ProductoStock[]): { minimo: number; afectados: number } | null {
  if (productos.length < 10) return null;
  const bajos = productos.filter((p) => p.stock_actual < p.stock_minimo);
  if (bajos.length / productos.length < 0.6) return null;
  const cuenta = new Map<number, number>();
  for (const p of bajos) cuenta.set(p.stock_minimo, (cuenta.get(p.stock_minimo) ?? 0) + 1);
  const [minimo, afectados] = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0];
  return afectados / bajos.length >= 0.8 ? { minimo, afectados } : null;
}

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function coincideBusqueda(p: ProductoStock, texto: string): boolean {
  const q = normalizar(texto.trim());
  if (!q) return true;
  return [p.nombre, p.descripcion, p.categoria, p.proveedor, p.codigo_barras, p.ubicacion]
    .some((campo) => campo != null && normalizar(campo).includes(q));
}

const NOMBRES_CATEGORIA: Record<string, string> = {
  general: 'General', shampoo: 'Champú', color: 'Coloración', tratamiento: 'Tratamiento',
  accesorios: 'Accesorios', venta: 'Venta', cabina: 'Cabina',
};

export function nombreCategoria(categoria?: string | null): string {
  const c = (categoria ?? '').trim() || 'general';
  return NOMBRES_CATEGORIA[c.toLowerCase()] ?? c.charAt(0).toUpperCase() + c.slice(1);
}
