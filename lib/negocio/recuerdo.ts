// La marca del negocio, recordada: se pide una vez para todas las pantallas y se guarda en este
// navegador. Asi un enlace sale a la primera, sin esperar y sin cambiar a la vista, y abrir cinco
// pantallas no son cinco consultas. Aparte de miNegocio.ts para probarlo sin red ni React.
import type { MarcaNegocio } from './enlaces.ts';

export interface Ficha {
  marca: MarcaNegocio | null;
  // Ya se puede ensenar un enlace: estaba recordada, se ha leido, o no ha habido forma de leerla.
  sabida: boolean;
}

type Caja = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const FRESCA_MS = 10 * 60_000;
const POR_SABER: Ficha = { marca: null, sabida: false };
const clave = (negocioId: string) => `mecha:negocio:${negocioId}`;

export function crearRecuerdo({ pedir, caja, ahora = Date.now }: {
  pedir: () => Promise<MarcaNegocio | null>;
  caja: () => Caja | null | undefined;
  ahora?: () => number;
}) {
  const fichas = new Map<string, Ficha>();
  const leidas = new Map<string, number>();
  const enVuelo = new Map<string, Promise<MarcaNegocio | null | undefined>>();
  const oyentes = new Set<() => void>();

  const recordada = (id: string): Ficha => {
    try {
      const m = JSON.parse(caja()?.getItem(clave(id)) ?? 'null') as MarcaNegocio | null;
      return m && typeof m.slug === 'string' && m.slug ? { marca: m, sabida: true } : POR_SABER;
    } catch { return POR_SABER; }
  };

  const ficha = (id: string | null | undefined): Ficha => {
    if (!id) return POR_SABER;
    let f = fichas.get(id);
    if (!f) fichas.set(id, (f = recordada(id)));
    return f;
  };

  const poner = (id: string, f: Ficha) => {
    const antes = ficha(id);
    if (antes.sabida === f.sabida && JSON.stringify(antes.marca) === JSON.stringify(f.marca)) return;
    fichas.set(id, f);
    for (const fn of oyentes) fn();
  };

  const fijar = (id: string, marca: MarcaNegocio | null) => {
    leidas.set(id, ahora());
    poner(id, { marca, sabida: true });
    try {
      if (marca) caja()?.setItem(clave(id), JSON.stringify(marca));
      else caja()?.removeItem(clave(id));
    } catch { /* sin almacen: vale para esta visita */ }
  };

  /** Undefined si no se ha podido leer: lo recordado se queda como esta. */
  const refrescar = (id: string): Promise<MarcaNegocio | null | undefined> => {
    const ya = enVuelo.get(id);
    if (ya) return ya;
    const p = pedir()
      .then(
        (m) => { fijar(id, m); return m; },
        () => { if (!ficha(id).sabida) poner(id, { marca: null, sabida: true }); return undefined; },
      )
      .finally(() => enVuelo.delete(id));
    enVuelo.set(id, p);
    return p;
  };

  return {
    ficha,
    fijar,
    refrescar,
    refrescarSiToca(id: string) {
      if (ahora() - (leidas.get(id) ?? -Infinity) >= FRESCA_MS) void refrescar(id);
    },
    suscribir(fn: () => void) {
      oyentes.add(fn);
      return () => { oyentes.delete(fn); };
    },
  };
}
