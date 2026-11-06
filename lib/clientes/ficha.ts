// Lo que se lee en la ficha de una clienta: su historia y su color.
//
// Una visita no es una fila de `citas`: un tinte y un corte el mismo dia son dos citas y una
// sola visita. Y una compra suelta no tiene cita pero es parte de su historia. Antes eran dos
// pestanas distintas (Historial y Productos) que habia que cruzar a mano.
// Modulo puro: `deno test lib/clientes/`.
import { claveDia, diasEntre } from './cartera.ts';

export interface CitaFicha {
  id: string;
  inicio: string;
  fin: string | null;
  estado: string | null;
  servicio_id: string | null;
  profesional_id: string | null;
  notas: string | null;
  importe_final: number | null;
  cobro_id: string | null;
  canal?: string | null;
  motivo_cancelacion?: string | null;
  formula_producto?: string | null;
  formula_tono?: string | null;
  formula_tiempo_min?: number | null;
  formula_resultado?: string | null;
  formula_notas?: string | null;
}

export interface CobroFicha {
  id: string;
  cita_id: string | null;
  cobrado_at: string | null;
  profesional_id: string | null;
  total_cents: number;
  propina_cents: number | null;
  lineas: { nombre: string; precio_cents: number; cantidad: number; tipo: string }[];
}

export interface NombreId { id: string; nombre: string; precio?: number | null }

export type EstadoVisita = 'hecha' | 'proxima' | 'no_vino' | 'cancelada';

export interface FilaHistorial {
  id: string;
  fecha: string;
  estado: EstadoVisita;
  titulo: string;
  profesional: string | null;
  /** Cobrado sin propina; si no hay cobro, lo que costaba. null si no se sabe. */
  importeCents: number | null;
  productos: { nombre: string; cantidad: number; cents: number }[];
  citas: CitaFicha[];
  /** Compra sin cita. */
  compraSuelta: boolean;
}

function estadoVisita(c: CitaFicha, ahora: Date): EstadoVisita {
  if (c.estado === 'cancelada') return 'cancelada';
  if (c.estado === 'no_presentada') return 'no_vino';
  if (c.estado === 'completada') return 'hecha';
  return new Date(c.inicio).getTime() > ahora.getTime() ? 'proxima' : 'hecha';
}

/** La historia de la clienta, de lo mas nuevo a lo mas antiguo. */
export function construirHistorial(
  citas: CitaFicha[],
  cobros: CobroFicha[],
  servicios: NombreId[],
  profesionales: NombreId[],
  ahora: Date,
): FilaHistorial[] {
  const servicio = new Map(servicios.map((s) => [s.id, s]));
  const profesional = new Map(profesionales.map((p) => [p.id, p.nombre]));
  const cobroPorCita = new Map<string, CobroFicha>();
  for (const co of cobros) if (co.cita_id) cobroPorCita.set(co.cita_id, co);

  const visitas = new Map<string, FilaHistorial>();
  const filas: FilaHistorial[] = [];
  const orden = [...citas].sort((a, b) => a.inicio.localeCompare(b.inicio));

  for (const c of orden) {
    const estado = estadoVisita(c, ahora);
    const nombreServicio = (c.servicio_id && servicio.get(c.servicio_id)?.nombre) || 'Servicio';
    const cobro = cobroPorCita.get(c.id);
    const cents = cobro
      ? cobro.total_cents - (cobro.propina_cents ?? 0)
      : c.importe_final != null
        ? Math.round(c.importe_final * 100)
        : estado === 'hecha' && c.servicio_id && servicio.get(c.servicio_id)?.precio != null
          ? Math.round((servicio.get(c.servicio_id)?.precio ?? 0) * 100)
          : null;
    const productos = (cobro?.lineas ?? [])
      .filter((l) => l.tipo === 'producto')
      .map((l) => ({ nombre: l.nombre, cantidad: l.cantidad, cents: l.precio_cents * l.cantidad }));

    // Dos citas del mismo dia y mismo desenlace son una visita. Las canceladas van aparte:
    // se ve cada una, que es lo que dice si avisa o falla.
    const clave = `${claveDia(c.inicio)}|${estado}`;
    const existente = estado === 'hecha' || estado === 'proxima' ? visitas.get(clave) : undefined;
    if (existente) {
      existente.citas.push(c);
      if (!existente.titulo.split(' + ').includes(nombreServicio)) existente.titulo += ` + ${nombreServicio}`;
      const otro = c.profesional_id ? profesional.get(c.profesional_id) ?? null : null;
      if (otro && existente.profesional && !existente.profesional.split(' y ').includes(otro)) existente.profesional += ` y ${otro}`;
      // Una visita con un cobro para las dos citas no suma dos veces el mismo ticket.
      const yaContado = cobro && existente.citas.some((x) => x.id !== c.id && cobroPorCita.get(x.id)?.id === cobro.id);
      if (cents !== null && !yaContado) existente.importeCents = (existente.importeCents ?? 0) + cents;
      existente.productos.push(...productos);
      continue;
    }
    const fila: FilaHistorial = {
      id: c.id,
      fecha: c.inicio,
      estado,
      titulo: nombreServicio,
      profesional: c.profesional_id ? profesional.get(c.profesional_id) ?? null : null,
      importeCents: cents,
      productos,
      citas: [c],
      compraSuelta: false,
    };
    filas.push(fila);
    if (estado === 'hecha' || estado === 'proxima') visitas.set(clave, fila);
  }

  for (const co of cobros) {
    if (co.cita_id) continue;
    const productos = co.lineas
      .filter((l) => l.tipo === 'producto')
      .map((l) => ({ nombre: l.nombre, cantidad: l.cantidad, cents: l.precio_cents * l.cantidad }));
    if (productos.length === 0) continue;
    filas.push({
      id: co.id,
      fecha: co.cobrado_at ?? '',
      estado: 'hecha',
      titulo: 'Compra',
      profesional: co.profesional_id ? profesional.get(co.profesional_id) ?? null : null,
      importeCents: co.total_cents - (co.propina_cents ?? 0),
      productos,
      citas: [],
      compraSuelta: true,
    });
  }

  return filas.sort((a, b) => b.fecha.localeCompare(a.fecha));
}

/** Lo que mas se lleva a casa. Es lo que se recomienda sin pensar en el mostrador. */
export function productosFavoritos(cobros: CobroFicha[], limite = 3): { nombre: string; unidades: number }[] {
  const n = new Map<string, number>();
  for (const co of cobros) {
    for (const l of co.lineas) if (l.tipo === 'producto') n.set(l.nombre, (n.get(l.nombre) ?? 0) + l.cantidad);
  }
  return [...n.entries()]
    .map(([nombre, unidades]) => ({ nombre, unidades }))
    .sort((a, b) => b.unidades - a.unidades || a.nombre.localeCompare(b.nombre, 'es'))
    .slice(0, limite);
}

// --- Color ------------------------------------------------------------------

export const TIPOS_COLOR: Record<string, string> = {
  coloracion_global: 'Color global',
  color_raiz: 'Color de raíz',
  mechas: 'Mechas',
  balayage: 'Balayage',
  decoloracion: 'Decoloración',
  matiz: 'Matiz',
  bano_color: 'Baño de color',
  correccion_color: 'Corrección',
  color_fantasia: 'Color fantasía',
  otro: 'Otro',
};

export interface FichaColor {
  id: string;
  cita_id: string | null;
  profesional_id: string | null;
  tipo_servicio: string;
  marca_producto: string | null;
  // Lo normal es {numero, gramos}. Las fichas de la demo llevan {tono, partes}.
  formula: { numero?: string | null; gramos?: number | string | null; tono?: string | null; partes?: number | null }[] | null;
  oxidante_volumen: number | null;
  oxidante_proporcion: string | null;
  tiempo_exposicion_min: number | null;
  tecnica_aplicacion: string[] | null;
  base_natural: string | null;
  color_previo: string | null;
  porcentaje_canas: number | null;
  nivel_dano: number | null;
  resultado_color: string | null;
  resultado_satisfactorio: boolean | null;
  resultado_notas: string | null;
  incidencias: string | null;
  created_at: string;
}

/** Lo que guarda la prueba de color virtual no es una formula de verdad. */
export function esSimulacion(f: Pick<FichaColor, 'marca_producto'>): boolean {
  return (f.marca_producto ?? '').toLowerCase().startsWith('simulación');
}

export function mezclaTexto(f: Pick<FichaColor, 'formula'>): string {
  return (Array.isArray(f.formula) ? f.formula : [])
    .map((x) => ({ tono: `${x.numero ?? x.tono ?? ''}`.trim(), gramos: `${x.gramos ?? ''}`.trim(), partes: x.partes ?? null }))
    .filter((x) => x.tono || x.gramos)
    .map((x) => {
      if (x.gramos) return `${x.tono || 'Sin tono'} · ${x.gramos} g`;
      if (x.partes) return `${x.tono} · ${x.partes} ${x.partes === 1 ? 'parte' : 'partes'}`;
      return x.tono;
    })
    .join(' + ');
}

/** La formula en una linea: lo que se mira en el mostrador antes de mezclar. */
export function formulaEnUnaLinea(f: FichaColor): string {
  return [
    mezclaTexto(f),
    f.oxidante_volumen != null ? `${f.oxidante_volumen} vol` : '',
    f.tiempo_exposicion_min != null ? `${f.tiempo_exposicion_min} min` : '',
  ].filter(Boolean).join(' · ');
}

export interface FormulaAntigua {
  id: string;
  fecha: string;
  producto: string | null;
  tono: string | null;
  tiempo: number | null;
  resultado: string | null;
  notas: string | null;
  servicio_id: string | null;
  profesional_id: string | null;
}

/** Las formulas que se apuntaban en la propia cita, antes de existir las fichas de color. */
export function formulasAntiguas(citas: CitaFicha[]): FormulaAntigua[] {
  return citas
    .filter((c) => (c.formula_producto ?? '').trim() || (c.formula_tono ?? '').trim() || c.formula_tiempo_min != null
      || (c.formula_resultado ?? '').trim() || (c.formula_notas ?? '').trim())
    .map((c) => ({
      id: c.id,
      fecha: c.inicio,
      producto: c.formula_producto ?? null,
      tono: c.formula_tono ?? null,
      tiempo: c.formula_tiempo_min ?? null,
      resultado: c.formula_resultado ?? null,
      notas: c.formula_notas ?? null,
      servicio_id: c.servicio_id,
      profesional_id: c.profesional_id,
    }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
}

export function formulaAntiguaEnUnaLinea(f: FormulaAntigua): string {
  return [f.producto, f.tono, f.tiempo != null ? `${f.tiempo} min` : ''].filter(Boolean).join(' · ');
}

// --- Prueba de alergia ------------------------------------------------------

export interface PruebaAlergia {
  id: string;
  solicitada_at: string;
  realizada_at: string | null;
  resultado: string | null;
  nota: string | null;
}

export type EstadoPrueba = 'sin_prueba' | 'pendiente' | 'negativa' | 'positiva' | 'no_concluyente';

/** La ultima prueba manda: es la que dice si hoy se puede aplicar color. */
export function estadoPrueba(pruebas: PruebaAlergia[]): { estado: EstadoPrueba; prueba: PruebaAlergia | null } {
  const ultima = [...pruebas].sort((a, b) => b.solicitada_at.localeCompare(a.solicitada_at))[0] ?? null;
  if (!ultima) return { estado: 'sin_prueba', prueba: null };
  if (!ultima.resultado) return { estado: 'pendiente', prueba: ultima };
  return { estado: ultima.resultado as EstadoPrueba, prueba: ultima };
}

/** Cuantas horas lleva la prueba hecha: el tinte espera 48 h. */
export function horasDesdePrueba(p: PruebaAlergia | null, ahora: Date): number | null {
  const desde = p?.realizada_at ?? p?.solicitada_at;
  if (!desde) return null;
  return Math.floor((ahora.getTime() - new Date(desde).getTime()) / 3600000);
}

// --- Bonos ------------------------------------------------------------------

export interface BonoFicha {
  id: string;
  sesiones_totales: number;
  sesiones_disponibles: number;
  precio_cents: number;
  fecha_caducidad: string | null;
  estado: string;
  servicio: string | null;
}

export function bonoTexto(b: BonoFicha, hoy: Date): string {
  const usadas = b.sesiones_totales - b.sesiones_disponibles;
  const base = `${usadas} de ${b.sesiones_totales} sesiones usadas`;
  if (b.estado === 'caducado') return `${base} · caducado`;
  if (b.sesiones_disponibles <= 0) return `${base} · terminado`;
  if (!b.fecha_caducidad) return base;
  const dias = diasEntre(hoy, b.fecha_caducidad);
  if (dias < 0) return `${base} · caducado`;
  return dias <= 30 ? `${base} · caduca en ${dias} días` : base;
}
