// «Anadir a la tienda»: varias fotos de golpe, y cada una acaba siendo un producto en la web. Son tres
// pasos por fila (subir la foto, crear el producto, ponerlo en la web) y cualquiera puede fallar con la
// red de un local. Cada fila recuerda hasta donde llego: las demas se guardan, y reintentar sigue desde
// ahi sin crear nada dos veces.
import { aCentimos, contar } from '../dinero.ts';

export type EstadoFila = 'preparando' | 'ilegible' | 'lista' | 'subiendo' | 'fallo' | 'hecha';

export interface FilaSubida {
  // Nombra la foto en el almacen. No cambia al reintentar: es lo que deja encontrar el producto.
  id: string;
  nombre: string;
  precio: string;
  unidades: number;
  estado: EstadoFila;
  error: string | null;
  foto: string | null;
  productoId: string | null;
  // Se pidio crearlo y no llego la respuesta: puede que exista. Antes de crear otro, se busca.
  enDuda: boolean;
}

export const NOMBRE_MAXIMO = 120;
export const UNIDADES_MAXIMAS = 999;

export const filaNueva = (id: string): FilaSubida => ({
  id, nombre: '', precio: '', unidades: 1, estado: 'preparando', error: null, foto: null, productoId: null, enDuda: false,
});

export interface Faltas { nombre?: string; precio?: string }

/** Lo que le falta para poder venderse. A cero euros no se puede cobrar en caja: no se deja publicar. */
export function faltasDe(f: Pick<FilaSubida, 'nombre' | 'precio'>): Faltas | null {
  const cents = aCentimos(f.precio);
  const faltas: Faltas = {};
  if (!f.nombre.trim()) faltas.nombre = 'Ponle nombre.';
  if (!f.precio.trim()) faltas.precio = 'Ponle precio.';
  else if (cents == null || cents <= 0) faltas.precio = 'Escríbelo así: 12,50';
  return faltas.nombre || faltas.precio ? faltas : null;
}

/** Lo ya enviado no se toca: cambiarlo aqui no cambiaria el producto que se acaba de crear. */
export const seEdita = (f: FilaSubida) => !f.productoId && !f.enDuda && f.estado !== 'subiendo' && f.estado !== 'hecha';
export const porSubir = (f: FilaSubida) => f.estado === 'lista' || f.estado === 'fallo';

export interface Puertos {
  /** Devuelve la direccion publica, o null si no se guarda foto (la demo). */
  subirFoto: (id: string) => Promise<string | null>;
  buscarPorFoto: (foto: string) => Promise<string | null>;
  crear: (d: { nombre: string; precioCents: number; unidades: number; categoria: string; foto: string | null }) => Promise<string>;
  publicar: (productoId: string) => Promise<void>;
  /** El fallo es de la red y no una negativa del servidor: no se sabe si llego a hacerse. */
  esDeRed: (e: unknown) => boolean;
  mensaje: (e: unknown) => string;
}

/**
 * `parada`: se ha pedido parar. Lo que ya se esta creando se acaba y sale a la web; lo que aun iba por la foto, no empieza.
 */
export async function subirFila(
  f: FilaSubida, categoria: string, p: Puertos, avanzar: (cambio: Partial<FilaSubida>) => void, parada: () => boolean = () => false,
): Promise<boolean> {
  avanzar({ estado: 'subiendo', error: null });
  try {
    let foto = f.foto;
    if (!foto) {
      foto = await p.subirFoto(f.id);
      avanzar({ foto });
    }
    let productoId = f.productoId;
    if (!productoId && f.enDuda && foto) productoId = await p.buscarPorFoto(foto);
    if (!productoId) {
      if (parada()) { avanzar({ estado: 'lista', enDuda: false }); return false; }
      avanzar({ enDuda: true });
      try {
        productoId = await p.crear({ nombre: f.nombre.trim(), precioCents: aCentimos(f.precio) ?? 0, unidades: f.unidades, categoria, foto });
      } catch (e) {
        // Si el servidor ha dicho que no, no hay nada creado: la fila se puede corregir.
        if (!p.esDeRed(e)) avanzar({ enDuda: false });
        throw e;
      }
    }
    avanzar({ productoId, enDuda: false });
    await p.publicar(productoId);
    avanzar({ estado: 'hecha' });
    return true;
  } catch (e) {
    avanzar({ estado: 'fallo', error: p.mensaje(e) });
    return false;
  }
}

/** De tres en tres: de una en una es lento, y todas a la vez ahogan la subida de un movil. */
export async function enTandas<T>(cosas: T[], hacer: (c: T) => Promise<unknown>, aLaVez = 3): Promise<void> {
  const cola = [...cosas];
  await Promise.all(Array.from({ length: Math.min(aLaVez, cola.length) }, async () => {
    while (cola.length) await hacer(cola.shift() as T);
  }));
}

/** Ya hay algo en camino hacia el catalogo: salir ahora seria publicarlo sin que nadie lo viera. */
export const seEstaCreando = (f: FilaSubida) => f.estado === 'subiendo' && (f.enDuda || !!f.productoId);

export interface Marcador { total: number; hechas: number; subiendo: number; fallidas: number; listas: number; preparando: number; ilegibles: number }

export function marcadorDe(filas: FilaSubida[]): Marcador {
  const n = (e: EstadoFila) => filas.filter((f) => f.estado === e).length;
  return { total: filas.length, hechas: n('hecha'), subiendo: n('subiendo'), fallidas: n('fallo'), listas: n('lista'), preparando: n('preparando'), ilegibles: n('ilegible') };
}

/** El boton dice lo que va a pasar. Sin `viva` (la tienda cerrada, o el portal apagado) se guardan, pero nadie los ve aun. */
export function textoBoton(m: Marcador, trabajando: boolean, viva: boolean): string {
  if (trabajando) return `Subiendo ${Math.min(m.hechas + m.fallidas + 1, m.total)} de ${m.total}…`;
  if (m.preparando > 0) return 'Preparando las fotos…';
  if (m.fallidas > 0 && m.listas === 0) return m.fallidas === 1 ? 'Reintentar la que falta' : `Reintentar las ${m.fallidas} que faltan`;
  const n = m.listas + m.fallidas;
  if (n === 0) return viva ? 'Poner en la web' : 'Guardar';
  return viva ? `Poner ${n === 1 ? 'uno' : n} en la web` : `Guardar ${contar(n, 'producto')}`;
}
