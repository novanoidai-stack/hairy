// Volver a reservar al cobrar: cuando proponer la proxima cita de una persona.
//
// El ritmo sale de sus visitas, no de una tabla de servicios: una barberia ve a sus clientes
// cada dos o tres semanas y un tinte vuelve a las seis u ocho, y la misma persona no siempre
// hace lo mismo. Puro y sin red, para poder probarlo y reutilizarlo (informes, avisos).

const DIA_MS = 86_400_000;
/** Dos visitas a menos de esto son una misma tanda (un retoque), no el ritmo. */
const HUECO_MIN_DIAS = 5;
/** Mas de esto es una ausencia, no el ritmo: no se le propone volver dentro de un semestre. */
const HUECO_MAX_DIAS = 182;
/** Cuantos intervalos recientes cuentan: el ritmo de hace dos anos ya no es el suyo. */
const HUECOS_RECIENTES = 6;

export interface PropuestaProxima {
  /** Semanas de su ritmo, o null si no hay historia suficiente para afirmarlo. */
  ritmo: number | null;
  /** Las opciones que se ofrecen, en semanas y de menos a mas. */
  opciones: number[];
}

function diaLocal(iso: string): number | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Semanas entre visitas, por la mediana de los ultimos intervalos. Hacen falta tres visitas en
 * dias distintos (dos intervalos) para hablar de ritmo: con una sola vuelta es una casualidad.
 */
export function ritmoEnSemanas(visitas: string[]): number | null {
  const dias = [...new Set(visitas.map(diaLocal).filter((d): d is number => d !== null))].sort((a, b) => a - b);
  const huecos: number[] = [];
  for (let i = 1; i < dias.length; i++) {
    const n = Math.round((dias[i] - dias[i - 1]) / DIA_MS);
    if (n >= HUECO_MIN_DIAS && n <= HUECO_MAX_DIAS) huecos.push(n);
  }
  const recientes = huecos.slice(-HUECOS_RECIENTES).sort((a, b) => a - b);
  if (recientes.length < 2) return null;
  const m = recientes.length >> 1;
  const mediana = recientes.length % 2 ? recientes[m] : (recientes[m - 1] + recientes[m]) / 2;
  return Math.min(26, Math.max(1, Math.round(mediana / 7)));
}

export function proponerProxima(visitas: string[]): PropuestaProxima {
  const ritmo = ritmoEnSemanas(visitas);
  if (ritmo === null) return { ritmo: null, opciones: [2, 4, 6] };
  // Su ritmo y una a cada lado, para quien prefiera adelantar o espaciar.
  const paso = ritmo >= 8 ? 2 : 1;
  const opciones = [...new Set([Math.max(1, ritmo - paso), ritmo, ritmo + paso])].sort((a, b) => a - b);
  return { ritmo, opciones };
}

/** Mismo dia de la semana y misma hora de reloj, N semanas despues (aguanta el cambio de hora). */
export function fechaDentroDe(inicio: string, semanas: number): Date {
  const d = new Date(inicio);
  d.setDate(d.getDate() + semanas * 7);
  return d;
}
