// Lo que ensenan la tienda y la pagina de barberos con `?ejemplo=1`. Asi las abre el recorrido cuando el negocio todavia
// no tiene nada que vender ni a nadie que mandar. Se descarga aparte: en la pagina de verdad no hay nada inventado, ni
// en el codigo. Una tira arriba dice siempre que es un ejemplo.
import type { MarcaNegocio } from '@/lib/negocio/enlaces';
import type { Barbero } from './redDomicilio';
import type { Apartado, Producto, TiendaPublica } from './tienda';

/** La tira de arriba. Los botones de reservar con alguien inventado no llevan a ningun sitio, y tambien lo dice. */
export function avisar(texto: string): void {
  if (document.querySelector('.tira-ejemplo')) return;
  const tira = document.createElement('p');
  tira.className = 'tira-ejemplo';
  tira.setAttribute('role', 'status');
  tira.textContent = texto;
  document.body.prepend(tira);
  document.addEventListener('click', (e) => {
    if (!(e.target as Element | null)?.closest?.('a[href*="red=1"]')) return;
    e.preventDefault();
    tira.textContent = 'Es un ejemplo. De verdad, aquí se abre su agenda y se elige la hora.';
  }, true);
}

const dentroDe = (dias: number, hora: number) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  d.setHours(hora, 0, 0, 0);
  return d.toISOString();
};

export function barberosDeEjemplo(slug: string): { barberos: Barbero[] } {
  const uno = (nombre: string, viaje: number, corte: number, dia: number, hora: number, valoracion: number | null, resenas: number): Barbero => ({
    slug, nombre, foto: null, propia: false, viaje, hueco: dentroDe(dia, hora), valoracion, resenas,
    servicios: [{ nombre: 'Corte', precio: corte, min: 40 }, { nombre: 'Corte y barba', precio: corte + 7, min: 60 }],
  });
  return { barberos: [uno('Dani', 4, 18, 1, 11, 4.9, 23), uno('Nico', 0, 22, 1, 17, 4.7, 9), uno('Yassin', 5, 16, 2, 10, null, 0)] };
}

// Una carta dibujada: sin fotos de nadie ni marcas ajenas.
const carta = (a: string, b: string, figura: string) => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="200" height="200" fill="#17171a"/><g transform="rotate(-6 100 100)"><rect x="50" y="26" width="100" height="148" rx="10" fill="#f4efe4"/><rect x="58" y="36" width="84" height="84" rx="5" fill="url(#g)"/>${figura}<rect x="58" y="130" width="60" height="7" rx="3.5" fill="#17171a" opacity=".65"/><rect x="58" y="144" width="84" height="5" rx="2.5" fill="#17171a" opacity=".25"/><rect x="58" y="154" width="70" height="5" rx="2.5" fill="#17171a" opacity=".25"/></g></svg>`)}`;
const ESTRELLA = '<path d="M100 48l9 19 21 3-15 14 4 21-19-10-19 10 4-21-15-14 21-3z" fill="#fff" opacity=".92"/>';
const RAYO = '<path d="M106 46L80 84h17l-6 28 29-40h-18z" fill="#fff" opacity=".92"/>';
const LUNA = '<path d="M112 50a30 30 0 1 0 14 44 25 25 0 0 1-14-44z" fill="#fff" opacity=".92"/>';

export const PRODUCTOS: Producto[] = ([
  ['Sobre de 10 cartas', 'Sobres', 550, 6, null, carta('#ff9f0a', '#d4380d', ESTRELLA)],
  ['Sobre especial de 20 cartas', 'Sobres', 990, 4, null, carta('#5e5ce6', '#bf5af2', LUNA)],
  ['Caja de 36 sobres', 'Cajas', 14900, 1, 'Sin abrir', carta('#30d158', '#0b7a4b', ESTRELLA)],
  ['Carta brillante', 'Cartas sueltas', 1200, 1, 'Muy buen estado', carta('#64d2ff', '#0a58ca', RAYO)],
  ['Carta de primera edición', 'Cartas sueltas', 3500, 0, 'Con funda rígida', carta('#ffd60a', '#b8860b', LUNA)],
  ['Archivador de 9 huecos', 'Accesorios', 1400, 3, null, carta('#8e8e93', '#3a3a3c', RAYO)],
] as const).map(([nombre, categoria, precio_cents, quedan, nota, imagen], i) => (
  { id: `00000000-0000-4000-8000-00000000000${i}`, nombre, categoria, precio_cents, quedan, nota, imagen, detalle: null }));

// Hasta cuando se guarda: lo que diga la tienda de verdad, para que la ficha y el resguardo cuenten lo mismo.
let hasta = dentroDe(1, 21);

export function tiendaDeEjemplo(suya: TiendaPublica | null, marca: MarcaNegocio | null): TiendaPublica | null {
  const base = suya ?? marca;
  if (!base) return null;
  hasta = suya?.tienda.hasta ?? hasta;
  return {
    ...base,
    tienda: suya?.tienda ?? { nombre: 'Cartas', nota: null, por_persona: 3, hasta },
    zona: suya?.zona ?? 'Europe/Madrid',
    captcha_site_key: null,
    fichas_por_euro: suya?.fichas_por_euro ?? null,
    productos: PRODUCTOS,
  };
}

let apartados: Apartado[] = [];

export function apartarDeEjemplo(productoId: string, unidades: number): Apartado {
  const p = PRODUCTOS.find((x) => x.id === productoId) ?? PRODUCTOS[0];
  const nuevo: Apartado = {
    id: crypto.randomUUID(), codigo: 'EJ-24', producto: p.nombre, producto_id: p.id, precio_cents: p.precio_cents, unidades,
    hasta, estado: 'apartado',
  };
  apartados = [...apartados, nuevo];
  return nuevo;
}

export const misApartadosDeEjemplo = () => apartados;

export function soltarDeEjemplo(id: string): Apartado | { error: 'apartado' } {
  apartados = apartados.map((a) => (a.id === id ? { ...a, estado: 'soltado' } : a));
  return apartados.find((a) => a.id === id) ?? { error: 'apartado' };
}
