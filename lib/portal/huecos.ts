// Lo que se hace con los huecos que devuelve el servidor antes de pintarlos. No decide que hueco
// es valido, eso es de `slots_portal`: aqui solo se ordena y se resume lo que ha llegado.

import { franjaDe, type Franja, ZONA_POR_DEFECTO } from './tiempo';

export interface Hueco {
  profesional_id: string;
  profesional_nombre: string;
  slot: string; // ISO timestamptz
  en_reposo: boolean;
  reposo_disponible_min: number | null;
}

// Una fila por hora. Si a la misma hora hay un profesional libre y otro en reposo, gana el libre:
// el hueco de reposo solo se ofrece cuando es la unica opcion. Sin esto, acertar dependia del
// orden alfabetico en el que llegaban los nombres.
export function horasUnicas(huecos: Hueco[]): Hueco[] {
  const porHora = new Map<string, Hueco>();
  for (const h of huecos) {
    const previo = porHora.get(h.slot);
    if (!previo || (previo.en_reposo && !h.en_reposo)) porHora.set(h.slot, h);
  }
  return [...porHora.values()].sort((a, b) => a.slot.localeCompare(b.slot));
}

export function agruparPorFranja(huecos: Hueco[], zona: string = ZONA_POR_DEFECTO): { franja: Franja; horas: Hueco[] }[] {
  const orden: Franja[] = ['manana', 'tarde', 'noche'];
  return orden
    .map((franja) => ({ franja, horas: huecos.filter((h) => franjaDe(h.slot, zona) === franja) }))
    .filter((g) => g.horas.length > 0);
}

// La misma hora con la misma persona. Sirve para conservar la eleccion cuando cambia la cesta:
// si el hueco aguanta la duracion nueva, nadie tiene que volver a elegir.
export function mismoHueco(a: Hueco | null | undefined, b: Hueco | null | undefined): boolean {
  return !!a && !!b && a.slot === b.slot && a.profesional_id === b.profesional_id;
}

export function buscarHueco(huecos: Hueco[], elegido: Hueco | null | undefined): Hueco | null {
  return huecos.find((h) => mismoHueco(h, elegido)) ?? null;
}

// Cuando una hora se esfuma se ofrecen las mas cercanas, no la lista entera desde el principio.
export function horasCercanas(huecos: Hueco[], isoPerdida: string, cuantas = 3): Hueco[] {
  const objetivo = new Date(isoPerdida).getTime();
  return horasUnicas(huecos)
    .map((h) => ({ h, distancia: Math.abs(new Date(h.slot).getTime() - objetivo) }))
    .sort((a, b) => a.distancia - b.distancia)
    .slice(0, cuantas)
    .map((x) => x.h)
    .sort((a, b) => a.slot.localeCompare(b.slot));
}

// --- Reserva de grupo -------------------------------------------------------------------------
// Todas empiezan a la vez y `crear_cita_publica_grupo` rechaza a dos personas con la misma
// profesional a la misma hora. Hay que repartir: cada persona, una profesional distinta que tenga
// esa hora libre. Es un emparejamiento pequeno (6 personas como mucho), por eso basta con probar.
export interface PersonaGrupo {
  huecos: Hueco[]; // lo que el servidor le ofrece a ESTA persona ese dia
}

function repartir(opciones: string[][], i: number, usados: Set<string>, elegidos: string[]): boolean {
  if (i === opciones.length) return true;
  for (const prof of opciones[i]) {
    if (usados.has(prof)) continue;
    usados.add(prof);
    elegidos[i] = prof;
    if (repartir(opciones, i + 1, usados, elegidos)) return true;
    usados.delete(prof);
  }
  return false;
}

export interface HoraDeGrupo {
  slot: string;
  profesionales: string[]; // en el orden de las personas
}

export function horasDeGrupo(personas: PersonaGrupo[]): HoraDeGrupo[] {
  if (personas.length === 0) return [];
  const todas = new Set(personas.flatMap((p) => p.huecos.map((h) => h.slot)));
  const salida: HoraDeGrupo[] = [];
  for (const slot of todas) {
    const opciones = personas.map((p) => p.huecos.filter((h) => h.slot === slot).map((h) => h.profesional_id));
    if (opciones.some((o) => o.length === 0)) continue;
    const elegidos: string[] = [];
    if (repartir(opciones, 0, new Set(), elegidos)) salida.push({ slot, profesionales: elegidos });
  }
  return salida.sort((a, b) => a.slot.localeCompare(b.slot));
}
