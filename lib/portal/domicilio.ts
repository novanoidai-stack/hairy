// Citas a domicilio: lo que comparten la pagina de reservas y el programa. Puro, sin imports: lo
// compila tambien el portal, que no puede traer nada de la app.
//
// La regla de verdad vive en el servidor (config_domicilio y crear_cita_publica_domicilio): esto
// solo evita mandar algo que de antemano se sabe que va a rechazar.

/** Un codigo postal como lo compara el servidor: sin espacios y en mayusculas. */
export function normalizarCodigoPostal(texto: string): string {
  return texto.replace(/\s/g, '').toUpperCase();
}

/** «28001, 28002 28003» -> ['28001', '28002', '28003'], sin repetidos ni vacios. */
export function leerCodigosPostales(texto: string): string[] {
  const vistos = new Set<string>();
  for (const trozo of texto.split(/[,;\n\s]+/)) {
    const cp = normalizarCodigoPostal(trozo);
    if (cp) vistos.add(cp);
  }
  return [...vistos];
}

/** Lo que el servidor acepta como codigo postal. */
export function codigoPostalValido(cp: string): boolean {
  return /^[0-9A-Z-]{3,10}$/.test(normalizarCodigoPostal(cp));
}

/** Lista vacia: el salon va a cualquier sitio. */
export function llegaA(cp: string, codigos: readonly string[] | null | undefined): boolean {
  if (!codigos || codigos.length === 0) return true;
  return codigos.map(normalizarCodigoPostal).includes(normalizarCodigoPostal(cp));
}

/** Una direccion con algo dentro: el servidor pide al menos 5 caracteres y como mucho 240. */
export function direccionValida(direccion: string): boolean {
  const limpia = direccion.trim().replace(/\s+/g, ' ');
  return limpia.length >= 5 && limpia.length <= 240;
}

/** Lo que cuesta ir, o 0 si no se cobra. Acepta lo que venga de la BD (numeric llega como texto). */
export function tarifaDe(valor: unknown): number {
  const n = typeof valor === 'string' ? Number(valor.replace(',', '.')) : Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

export interface DefectosDomicilio {
  /** Minutos de ida y de vuelta que se proponen al marcar una cita a domicilio. */
  ida: number;
  vuelta: number;
  /** Lo que se cobra por ir. 0: nada. */
  tarifa: number;
}

function minutosDe(v: unknown, defecto: number): number {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? Math.min(n, 240) : defecto;
}

/** Lo mismo que lee config_domicilio() en el servidor, desde negocio_config.config. */
export function defectosDomicilio(cfg: Record<string, unknown> | null | undefined): DefectosDomicilio {
  const c = cfg ?? {};
  return {
    ida: minutosDe(c.domicilioIdaMin, 20),
    vuelta: minutosDe(c.domicilioVueltaMin, 20),
    tarifa: Math.min(tarifaDe(c.domicilioTarifa), 1000),
  };
}

// --- Quien va a donde y que se hace en casa -----------------------------------------------------

/** Donde atiende cada profesional cuando el salon va a domicilio. Sin decir nada: en los dos. */
export type DondeAtiende = 'salon' | 'ambos' | 'domicilio';

const DONDE: readonly DondeAtiende[] = ['salon', 'ambos', 'domicilio'];

/**
 * negocio_config.config.domicilioEquipo, limpio: solo valores que se entienden. «ambos» no hace falta
 * guardarlo, asi que no se devuelve. Lo mismo que lee config_domicilio() en el servidor.
 */
export function leerEquipoDomicilio(valor: unknown): Record<string, DondeAtiende> {
  const limpio: Record<string, DondeAtiende> = {};
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return limpio;
  for (const [id, donde] of Object.entries(valor as Record<string, unknown>)) {
    if (DONDE.includes(donde as DondeAtiende) && donde !== 'ambos') limpio[id] = donde as DondeAtiende;
  }
  return limpio;
}

/** Los servicios que el salon no hace a domicilio, de negocio_config.config.domicilioSinServicios. */
export function leerSinServicios(valor: unknown): string[] {
  return Array.isArray(valor) ? [...new Set(valor.filter((x): x is string => typeof x === 'string' && x !== ''))] : [];
}

export interface ReglasEquipo {
  /** Donde atiende esa persona. Con el modulo apagado, todos en los dos sitios. */
  donde: (profesionalId: string | null | undefined) => DondeAtiende;
  /** Los nombres de la lista que no se hacen a domicilio. */
  sinDomicilio: readonly string[];
}

/** Las reglas del salon leidas de su configuracion. `activo`: el modulo domicilio encendido. */
export function reglasEquipo(cfg: Record<string, unknown> | null | undefined, activo: boolean): ReglasEquipo {
  const equipo = activo ? leerEquipoDomicilio(cfg?.domicilioEquipo) : {};
  return {
    donde: (id) => (id ? equipo[id] ?? 'ambos' : 'ambos'),
    sinDomicilio: activo ? leerSinServicios(cfg?.domicilioSinServicios) : [],
  };
}

/**
 * Quien atiende en ese lugar, de una lista. El mismo criterio que slots_portal en el servidor: a
 * domicilio no va quien es solo del salon, y en el salon no esta quien solo va a domicilio.
 */
export function atiendenEn<T extends { id: string }>(
  lista: readonly T[],
  lugar: 'salon' | 'domicilio',
  fuera: { soloSalon?: readonly string[] | null; soloDomicilio?: readonly string[] | null },
): T[] {
  const excluidos = new Set((lugar === 'domicilio' ? fuera.soloSalon : fuera.soloDomicilio) ?? []);
  return lista.filter((p) => !excluidos.has(p.id));
}

/** De una lista de servicios, los que el salon no hace a domicilio. */
export function noVanADomicilio(ids: readonly string[], sin: readonly string[] | null | undefined): string[] {
  if (!sin || sin.length === 0) return [];
  const fuera = new Set(sin);
  return ids.filter((id) => fuera.has(id));
}

// --- Zonas con otro precio y otro trayecto ----------------------------------------------------

/** Una zona: unos codigos postales con su propio precio y su propio trayecto. */
export interface ZonaDomicilio {
  nombre: string;
  codigos: string[];
  tarifa: number;
  ida: number;
  vuelta: number;
}

/** Lo que vale ir a un codigo postal, o null si el salon no va ahi. */
export interface ViajeA {
  tarifa: number;
  ida: number;
  vuelta: number;
  /** Nombre de la zona, o null si es el precio general. */
  zona: string | null;
}

/**
 * negocio_config.config.domicilioZonas, limpio: lo mismo que devuelve config_domicilio() en el servidor.
 * Lo que una zona no apunta (precio, ida o vuelta) es lo general. Sin codigos no es zona.
 */
export function leerZonas(valor: unknown, general: DefectosDomicilio = { ida: 20, vuelta: 20, tarifa: 0 }): ZonaDomicilio[] {
  if (!Array.isArray(valor)) return [];
  const zonas: ZonaDomicilio[] = [];
  for (const z of valor) {
    if (!z || typeof z !== 'object' || Array.isArray(z)) continue;
    const o = z as Record<string, unknown>;
    const codigos = Array.isArray(o.codigos)
      ? [...new Set(o.codigos.filter((x) => typeof x === 'string' || typeof x === 'number').map((x) => normalizarCodigoPostal(String(x))).filter(Boolean))]
      : [];
    if (codigos.length === 0) continue;
    const sinPrecio = o.tarifa === undefined || o.tarifa === null || o.tarifa === '';
    zonas.push({
      nombre: typeof o.nombre === 'string' ? o.nombre.trim().slice(0, 40) : '',
      codigos,
      tarifa: sinPrecio ? general.tarifa : Math.min(tarifaDe(o.tarifa), 1000),
      ida: minutosDe(o.ida, general.ida),
      vuelta: minutosDe(o.vuelta, general.vuelta),
    });
  }
  return zonas;
}

/**
 * Lo que cuesta ir a ese codigo postal. Manda la primera zona que lo tenga; si ninguna, el precio
 * general, siempre que el salon vaya ahi («Donde vas» vacio = a cualquier sitio). Fuera: null.
 */
export function viajeA(cp: string, general: DefectosDomicilio, codigos: readonly string[] | null | undefined, zonas: readonly ZonaDomicilio[]): ViajeA | null {
  const limpio = normalizarCodigoPostal(cp);
  const zona = zonas.find((z) => z.codigos.includes(limpio));
  if (zona) return { tarifa: zona.tarifa, ida: zona.ida, vuelta: zona.vuelta, zona: zona.nombre || null };
  if (!llegaA(limpio, codigos)) return null;
  return { tarifa: general.tarifa, ida: general.ida, vuelta: general.vuelta, zona: null };
}

/** Un codigo postal escrito dentro de una direccion («Calle Mayor 1, 28013 Madrid»). */
export function codigoPostalDe(direccion: string): string | null {
  const m = direccion.match(/\b(\d{5})\b/);
  return m ? m[1] : null;
}
