// Que hay por cobrar y en que orden se ensena. Antes Caja traia todas las citas con cobrada=false,
// futuras incluidas, en una sola lista: en la demo eran 516 filas y 512 ya estaban cobradas.
//
// Tres grupos, porque piden cosas distintas:
//   ahora      ya han empezado hoy: es lo que hay que cobrar ya.
//   luegoHoy   siguen en la agenda de hoy: se cobraran cuando pasen.
//   anteriores dias pasados: es deuda o despiste, y no debe tapar el dia.

export const SENAL_PAGADA = ['completado', 'pagado', 'succeeded', 'paid'];

/** Estados de una cita que aun se puede cobrar. */
export const ESTADOS_COBRABLES = ['pendiente', 'confirmada', 'completada', 'finalizada'];

export type CitaPendiente = {
  id: string;
  inicio: string;
  clienteId: string | null;
  clienteNombre: string | null;
  profesionalNombre: string | null;
  servicioNombre: string | null;
  precioCents: number;
  senalCents: number;
  pendienteCents: number;
  grupoId: string | null;
  ordenEnGrupo: number | null;
};

export type FilaCitaBD = {
  id: string;
  inicio: string;
  estado?: string | null;
  cobrada?: boolean | null;
  cobro_id?: string | null;
  cliente_id?: string | null;
  grupo_id?: string | null;
  orden_en_grupo?: number | null;
  clientes?: { nombre?: string | null } | Array<{ nombre?: string | null }> | null;
  profesionales?: { nombre?: string | null } | Array<{ nombre?: string | null }> | null;
  servicios?: { nombre?: string | null; precio?: number | null } | Array<{ nombre?: string | null; precio?: number | null }> | null;
  pagos?: Array<{ tipo?: string | null; importe_cents?: number | null; estado?: string | null }> | null;
  cobros?: Array<{ estado?: string | null }> | null;
};

const una = <X,>(v: X | X[] | null | undefined): X | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

/**
 * Una cita esta por cobrar si nadie la ha cobrado, mire donde se mire. `citas.cobrada` puede quedar
 * en false con un cobro completado detras (la demo tiene 512 asi): el libro de cobros manda.
 */
export function estaPorCobrar(c: FilaCitaBD): boolean {
  if (c.cobrada) return false;
  if (c.estado && !ESTADOS_COBRABLES.includes(c.estado)) return false;
  return !(c.cobros ?? []).some((b) => b.estado === 'completado');
}

/** Importes siempre en centimos; servicios.precio viene en euros. */
export function aPendiente(c: FilaCitaBD): CitaPendiente {
  const servicio = una(c.servicios);
  const precioCents = Math.round(Number(servicio?.precio ?? 0) * 100);
  const senalCents = (c.pagos ?? [])
    .filter((p) => p.tipo === 'senal' && SENAL_PAGADA.includes(p.estado ?? ''))
    .reduce((s, p) => s + (p.importe_cents ?? 0), 0);
  return {
    id: c.id,
    inicio: c.inicio,
    clienteId: c.cliente_id ?? null,
    clienteNombre: una(c.clientes)?.nombre ?? null,
    profesionalNombre: una(c.profesionales)?.nombre ?? null,
    servicioNombre: servicio?.nombre ?? null,
    precioCents,
    senalCents,
    pendienteCents: Math.max(0, precioCents - senalCents),
    grupoId: c.grupo_id ?? null,
    ordenEnGrupo: c.orden_en_grupo ?? null,
  };
}

export type Concepto = {
  clave: string;
  clienteNombre: string | null;
  items: CitaPendiente[];
  inicio: string;
  pendienteCents: number;
  senalCents: number;
};

const diaLocal = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/**
 * Lo que se cobra de una vez: una cadena, o lo de una misma clienta en un mismo dia. Sin el dia,
 * una clienta con deuda antigua salia como un solo concepto de 65 servicios y 2.100 EUR.
 */
export function agruparConceptos(citas: CitaPendiente[]): Concepto[] {
  const mapa = new Map<string, CitaPendiente[]>();
  for (const c of citas) {
    const clave = c.grupoId
      ? `grupo:${c.grupoId}`
      : c.clienteId
        ? `cli:${c.clienteId}:${diaLocal(c.inicio)}`
        : `solo:${c.id}`;
    const lista = mapa.get(clave);
    if (lista) lista.push(c);
    else mapa.set(clave, [c]);
  }
  return Array.from(mapa.entries()).map(([clave, items]) => {
    const orden = [...items].sort((a, b) =>
      clave.startsWith('grupo:')
        ? (a.ordenEnGrupo ?? 0) - (b.ordenEnGrupo ?? 0)
        : a.inicio.localeCompare(b.inicio));
    return {
      clave,
      clienteNombre: orden[0].clienteNombre,
      items: orden,
      inicio: orden[0].inicio,
      pendienteCents: orden.reduce((s, i) => s + i.pendienteCents, 0),
      senalCents: orden.reduce((s, i) => s + i.senalCents, 0),
    };
  });
}

export type Pendientes = {
  ahora: Concepto[];
  luegoHoy: Concepto[];
  anteriores: Concepto[];
  totalHoyCents: number;
  totalAnterioresCents: number;
  citasAnteriores: number;
};

export function clasificarPendientes(citas: CitaPendiente[], ahora: Date): Pendientes {
  const inicioHoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
  const finHoy = inicioHoy + 86400000;
  const t = ahora.getTime();

  const conceptos = agruparConceptos(citas);
  const ahoraLista: Concepto[] = [];
  const luegoHoy: Concepto[] = [];
  const anteriores: Concepto[] = [];
  for (const c of conceptos) {
    const ts = new Date(c.inicio).getTime();
    if (ts < inicioHoy) anteriores.push(c);
    else if (ts <= t) ahoraLista.push(c);
    else if (ts < finHoy) luegoHoy.push(c);
    // Lo de manana en adelante no es de Caja: se cobra cuando llegue.
  }
  // Lo ultimo que ha pasado arriba: es la clienta que esta delante del mostrador.
  ahoraLista.sort((a, b) => b.inicio.localeCompare(a.inicio));
  luegoHoy.sort((a, b) => a.inicio.localeCompare(b.inicio));
  anteriores.sort((a, b) => b.inicio.localeCompare(a.inicio));

  const suma = (l: Concepto[]) => l.reduce((s, c) => s + c.pendienteCents, 0);
  return {
    ahora: ahoraLista,
    luegoHoy,
    anteriores,
    totalHoyCents: suma(ahoraLista) + suma(luegoHoy),
    totalAnterioresCents: suma(anteriores),
    citasAnteriores: anteriores.reduce((s, c) => s + c.items.length, 0),
  };
}
