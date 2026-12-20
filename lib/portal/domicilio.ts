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
