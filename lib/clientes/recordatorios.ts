// A quien llamar hoy.
//
// Antes habia tres insignias (Fuga, Recompra, Inactiva) repartidas por una tabla: en la demo salian
// 201 clientas "en fuga" de 281, que es lo mismo que no decir nada. Un numero que nunca baja se deja
// de mirar. Esto convierte la cartera en una cola corta, ordenada por lo que mas merece la pena, y
// quien ya ha recibido un mensaje sale de ella unos dias.
// Modulo puro: `deno test lib/clientes/`.
import { diasEntre, ritmoFiable, type ClienteCartera } from './cartera.ts';
import { telefonoParaWhatsapp } from './telefono.ts';

export type MotivoRecordatorio = 'cumple' | 'le_toca' | 'se_va' | 'nueva';

export const MOTIVOS: { id: MotivoRecordatorio; titulo: string }[] = [
  { id: 'cumple', titulo: 'Cumplen años' },
  { id: 'le_toca', titulo: 'Les toca volver' },
  { id: 'nueva', titulo: 'Vinieron una vez' },
  { id: 'se_va', titulo: 'Se están yendo' },
];

export interface ContactoReciente {
  cliente_id: string;
  created_at: string;
  posponer_hasta?: string | null;
}

export interface Recordatorio {
  cliente: ClienteCartera;
  motivo: MotivoRecordatorio;
  detalle: string;
}

/** Tras escribir a una clienta, cuantos dias se la deja tranquila. */
export const DIAS_SILENCIO = 14;
/** La segunda visita decide si se queda: entre estas fechas es cuando hay que escribirle. */
export const NUEVA_DESDE_DIAS = 21;
export const NUEVA_HASTA_DIAS = 75;
/** Cumpleanos con esta antelacion. */
export const CUMPLE_DIAS = 7;

function silenciada(c: ClienteCartera, contactos: Map<string, ContactoReciente>, hoy: Date): boolean {
  const ultimo = contactos.get(c.id);
  if (!ultimo) return false;
  if (ultimo.posponer_hasta && diasEntre(hoy, ultimo.posponer_hasta) > 0) return true;
  return diasEntre(ultimo.created_at, hoy) < DIAS_SILENCIO;
}

/** Vale como destinataria de un recordatorio: con quien hablar y sin motivo para no hacerlo. */
function contactable(c: ClienteCartera): boolean {
  return !c.bloqueado && !!telefonoParaWhatsapp(c.telefono) && c.nombre !== 'Cliente anonimizado';
}

function motivoDe(c: ClienteCartera): MotivoRecordatorio | null {
  if (c.cumpleEn !== null && c.cumpleEn <= CUMPLE_DIAS) return 'cumple';
  if (c.proxima_inicio) return null;
  if (c.momento === 'le_toca') return 'le_toca';
  if (c.momento === 'se_va') return 'se_va';
  if (c.visitas === 1 && c.dias !== null && c.dias >= NUEVA_DESDE_DIAS && c.dias <= NUEVA_HASTA_DIAS) return 'nueva';
  return null;
}

function detalleDe(c: ClienteCartera, motivo: MotivoRecordatorio): string {
  const f = ritmoFiable(c.frecuencia_dias);
  if (motivo === 'cumple') {
    if (c.cumpleEn === 0) return 'Hoy';
    return c.cumpleEn === 1 ? 'Mañana' : `En ${c.cumpleEn} días`;
  }
  if (motivo === 'nueva') return `Vino hace ${c.dias} días y no ha vuelto`;
  return `Lleva ${c.dias} días, suele venir cada ${f}`;
}

/** Lo que vale una clienta para ordenar la cola: gasta mas o viene mas, va primero. */
function valor(c: ClienteCartera): number {
  return (c.ticket_medio_cents ?? 0) * Math.max(c.visitas, 1);
}

function ordenDe(motivo: MotivoRecordatorio) {
  return (a: Recordatorio, b: Recordatorio): number => {
    if (motivo === 'cumple') return (a.cliente.cumpleEn ?? 0) - (b.cliente.cumpleEn ?? 0);
    // A quien se le acaba de pasar la fecha es a quien mas facil se recupera.
    if (motivo === 'le_toca') return (a.cliente.dias ?? 0) / (a.cliente.frecuencia_dias || 1) - (b.cliente.dias ?? 0) / (b.cliente.frecuencia_dias || 1);
    return valor(b.cliente) - valor(a.cliente);
  };
}

export function construirRecordatorios(
  clientes: ClienteCartera[],
  hoy: Date,
  contactos: ContactoReciente[] = [],
): Record<MotivoRecordatorio, Recordatorio[]> {
  // De cada clienta, su ultimo contacto.
  const ultimos = new Map<string, ContactoReciente>();
  for (const c of contactos) {
    const previo = ultimos.get(c.cliente_id);
    if (!previo || c.created_at > previo.created_at) ultimos.set(c.cliente_id, c);
  }

  const cola: Record<MotivoRecordatorio, Recordatorio[]> = { cumple: [], le_toca: [], se_va: [], nueva: [] };
  for (const c of clientes) {
    if (!contactable(c) || silenciada(c, ultimos, hoy)) continue;
    const motivo = motivoDe(c);
    if (motivo) cola[motivo].push({ cliente: c, motivo, detalle: detalleDe(c, motivo) });
  }
  for (const m of MOTIVOS) cola[m.id].sort(ordenDe(m.id));
  return cola;
}

export function totalRecordatorios(cola: Record<MotivoRecordatorio, Recordatorio[]>): number {
  return MOTIVOS.reduce((n, m) => n + cola[m.id].length, 0);
}

/** Cuantas se ensenan por motivo. */
export const POR_MOTIVO = 5;

/**
 * Lo abarcable hoy. La demo tiene 228 clientas en cola: ese numero no invita a nada y no baja
 * nunca, que es como se deja de mirar. Cinco de cada motivo se hacen en un rato.
 */
export function paraHoy(cola: Record<MotivoRecordatorio, Recordatorio[]>): number {
  return MOTIVOS.reduce((n, m) => n + Math.min(cola[m.id].length, POR_MOTIVO), 0);
}

/**
 * Lo que dio de si escribir: cuantas de las contactadas han vuelto despues.
 * Es la cuenta que le dice al dueno si esto merece el rato que le dedica.
 */
export function resultadoContactos(
  contactos: ContactoReciente[],
  clientes: ClienteCartera[],
): { escritas: number; volvieron: number } {
  const porId = new Map(clientes.map((c) => [c.id, c]));
  const primero = new Map<string, string>();
  for (const c of contactos) {
    const previo = primero.get(c.cliente_id);
    if (!previo || c.created_at < previo) primero.set(c.cliente_id, c.created_at);
  }
  let volvieron = 0;
  for (const [id, fecha] of primero) {
    const c = porId.get(id);
    if (!c) continue;
    const vino = !!c.ultima_visita && diasEntre(fecha, c.ultima_visita) >= 0;
    if (vino || (c.proxima_inicio && c.proxima_inicio > fecha)) volvieron++;
  }
  return { escritas: primero.size, volvieron };
}
