// PostgREST corta en 1000 filas sin decir nada. Un informe anual de un salon con movimiento se
// quedaba en el primer millar y sumaba de menos. Esto pide por tramos hasta acabar.
const TRAMO = 1000;

type Respuesta<T> = { data: T[] | null; error: unknown };

export async function todasLasFilas<T>(
  pedir: (desde: number, hasta: number) => PromiseLike<Respuesta<T>>,
  tope = 30000,
): Promise<{ filas: T[]; error: unknown; recortado: boolean }> {
  const filas: T[] = [];
  for (let desde = 0; desde < tope; desde += TRAMO) {
    const { data, error } = await pedir(desde, desde + TRAMO - 1);
    if (error) return { filas, error, recortado: false };
    const lote = data ?? [];
    filas.push(...lote);
    if (lote.length < TRAMO) return { filas, error: null, recortado: false };
  }
  return { filas, error: null, recortado: true };
}
