// La visita que se esta montando: un servicio principal y lo que se le anade.

export const MAX_SERVICIOS = 4; // `crear_cita_publica_cadena` rechaza mas: mejor no dejar llegar.

export interface ServicioCesta {
  id: string;
  nombre: string;
  precio: number;
  duracion: number;
  prepago?: boolean | null;
}

export function duracionTotal(cesta: ServicioCesta[]): number {
  return cesta.reduce((n, s) => n + (s.duracion || 0), 0);
}

export function precioTotal(cesta: ServicioCesta[]): number {
  return cesta.reduce((n, s) => n + (Number(s.precio) || 0), 0);
}

export function nombreVisita(cesta: ServicioCesta[]): string {
  return cesta.map((s) => s.nombre).join(' + ');
}

export function pideSenal(cesta: ServicioCesta[]): boolean {
  return cesta.some((s) => !!s.prepago);
}

export function cabeOtro(cesta: ServicioCesta[]): boolean {
  return cesta.length < MAX_SERVICIOS;
}

export function alternar(cesta: ServicioCesta[], servicio: ServicioCesta): ServicioCesta[] {
  if (cesta.some((s) => s.id === servicio.id)) return cesta.filter((s) => s.id !== servicio.id);
  return cabeOtro(cesta) ? [...cesta, servicio] : cesta;
}

// Un precio entero se escribe sin decimales. Lo pide el ojo: «52 €», no «52,00 €».
export function fmtPrecio(euros: number, loc: string): string {
  const entero = Number.isInteger(euros);
  return new Intl.NumberFormat(loc, {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: entero ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(euros);
}

export function fmtCentimos(centimos: number, loc: string): string {
  return fmtPrecio(centimos / 100, loc);
}
