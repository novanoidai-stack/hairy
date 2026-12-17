// Que citas arrastra cada operacion sobre una cadena.
//
// lib/agenda/cadena.ts avisaba de que DetalleCitaModal tenia cuatro copias mas de
// estos filtros, con dos variantes. Aqui se unifican y, de paso, se arreglan dos
// cosas que hacian dano:
//   - Cancelar arrastraba por `.eq('cliente_id', cita.cliente_id)`. Con una cita
//     sin clienta eso no casa con nada y la cadena se quedaba a medias.
//   - Cancelar arrastraba tambien lo ya cobrado o terminado: anular una cita podia
//     dejar sin efecto un servicio ya hecho y pagado.
import { sigueViva, sinCarrilPropio } from '../constants.ts';
import { eslabonesParaOperar, esReservaGrupo, type CitaEncadenable } from './cadena.ts';

export interface CitaOperable extends CitaEncadenable {
  cobrada?: boolean | null;
  fin?: string | null;
}

/** Los tramos de la misma visita: mismo grupo y misma clienta (o las dos sin ella). */
function mismaVisita<T extends CitaOperable>(cita: T, todas: T[]): T[] {
  if (!cita.grupo_id) return [cita];
  if (esReservaGrupo(cita.grupo_id, todas)) return [cita];
  return todas.filter(
    (c) => c.grupo_id === cita.grupo_id && (c.cliente_id ?? null) === (cita.cliente_id ?? null),
  );
}

/**
 * A que citas afecta un cambio de estado. Tocar el PRIMER tramo arrastra a toda la
 * cadena: si la clienta no viene, no viene a ninguno. Tocar uno intermedio afecta
 * solo a ese, porque puede hacerse el color y dejarse el peinado.
 */
export function idsParaEstado(
  cita: CitaEncadenable,
  todas: CitaEncadenable[] | null | undefined,
): string[] {
  const cadena = eslabonesParaOperar(cita, todas);
  if (cadena.length > 0 && cadena[0].id === cita.id) return cadena.map((c) => c.id);
  return [cita.id];
}

/** Al cancelar se va la visita entera, salvo lo que ya esta hecho o cobrado. */
export function idsParaCancelar<T extends CitaOperable>(cita: T, todas: T[] | null | undefined): string[] {
  if (!cita.grupo_id || !todas) return [cita.id];
  const ids = mismaVisita(cita, todas)
    .filter((c) => c.id === cita.id || (sigueViva(c.estado) && !c.cobrada))
    .map((c) => c.id);
  return ids.includes(cita.id) ? ids : [cita.id, ...ids];
}

/** Al restaurar vuelve lo que se cancelo con ella. */
export function idsParaRestaurar<T extends CitaOperable>(cita: T, todas: T[] | null | undefined): string[] {
  if (!cita.grupo_id || !todas) return [cita.id];
  const ids = mismaVisita(cita, todas)
    .filter((c) => c.id === cita.id || c.estado === 'cancelada')
    .map((c) => c.id);
  return ids.includes(cita.id) ? ids : [cita.id, ...ids];
}

/** Si no viene, no viene a ningun tramo de esa visita que siga en pie. */
export function idsParaNoVino<T extends CitaOperable>(cita: T, todas: T[] | null | undefined): string[] {
  if (!cita.grupo_id || !todas) return [cita.id];
  const ids = mismaVisita(cita, todas)
    .filter((c) => c.id === cita.id || !sinCarrilPropio(c.estado))
    .map((c) => c.id);
  return ids.includes(cita.id) ? ids : [cita.id, ...ids];
}

/** Los tramos de la cadena en orden, sin lo anulado. */
export function tramosDeLaCadena<T extends CitaOperable>(cita: T, todas: T[] | null | undefined): T[] {
  if (!cita.grupo_id || !todas) return [cita];
  return todas
    .filter((c) => c.grupo_id === cita.grupo_id)
    .sort(
      (a, b) =>
        (a.orden_en_grupo ?? 0) - (b.orden_en_grupo ?? 0) ||
        new Date(a.inicio).getTime() - new Date(b.inicio).getTime(),
    );
}

/** A que hora empezaria un servicio añadido al final de la cadena. */
export function inicioTrasCadena<T extends CitaOperable>(cita: T, todas: T[] | null | undefined): Date {
  const tramos = tramosDeLaCadena(cita, todas).filter((c) => !sinCarrilPropio(c.estado));
  const ultimo = tramos[tramos.length - 1] ?? cita;
  return new Date((ultimo.fin ?? cita.fin) as string);
}

/** El orden que le toca a un tramo nuevo. */
export function siguienteOrden<T extends CitaOperable>(cita: T, todas: T[] | null | undefined): number {
  if (!cita.grupo_id || !todas) return 1;
  const ordenes = todas.filter((c) => c.grupo_id === cita.grupo_id).map((c) => c.orden_en_grupo ?? 0);
  return Math.max(0, ...ordenes) + 1;
}

/** Eslabon 2 o posterior de una visita: la clienta ya esta dentro. */
export function esEslabonPosterior<T extends CitaOperable>(cita: T, todas: T[] | null | undefined): boolean {
  if (!cita.grupo_id || !todas || esReservaGrupo(cita.grupo_id, todas)) return false;
  const tramos = tramosDeLaCadena(cita, todas).filter((c) => !sinCarrilPropio(c.estado));
  return tramos.length > 1 && tramos[0].id !== cita.id;
}
