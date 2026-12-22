// Los barberos a domicilio de un negocio, sin red ni pantalla: que se ha buscado y que se dice de cada
// uno. Lo que pide datos esta en buscarDomicilio.ts. Quien va, cuanto cobra y cuando puede lo contesta
// red_buscar (migraciones red_a_domicilio y web_propia).

import { rutaNegocio, ORIGEN_GENERAL, type MarcaNegocio } from '@/lib/negocio/enlaces';

export interface Barbero {
  slug: string;
  nombre: string | null;
  foto: string | null;
  // La propia barberia, que tambien va a casas.
  propia: boolean;
  // Tres como mucho, con el corte primero.
  servicios: { nombre: string; precio: number; min: number }[] | null;
  // Lo que cobra por ir. Cero: no cobra.
  viaje: number | null;
  // Su primera hora libre. Null: ninguna en dos semanas.
  hueco: string | null;
  valoracion: number | null;
  resenas: number;
}

// Lo que pide el negocio a un barbero para darle su sello.
export interface CondicionesRed {
  admite: boolean;
  cuota_cents: number;
  // La cuota empieza cuando le han llegado estos clientes.
  cuota_desde_cliente: number;
  prueba_cents: number;
}

export interface DatosDomicilio extends MarcaNegocio {
  red: CondicionesRed | null;
  // A que codigos postales va alguien ahora mismo.
  codigos: string[];
}

export type ErrorBusqueda = 'cp' | 'limite' | 'red';

const CODIGOS_A_LA_VISTA = 12;

/** Lo que se ha escrito, sin espacios ni letras: «28 021» vale. */
export function limpiarCp(texto: string): string {
  return texto.replace(/\D/g, '').slice(0, 5);
}

export const cpCompleto = (cp: string): boolean => /^\d{5}$/.test(cp);

/** El que trae la direccion: la portada manda aqui con `?cp=`. */
export function cpDeLaDireccion(consulta: string): string | null {
  const cp = limpiarCp(new URLSearchParams(consulta).get('cp') ?? '');
  return cpCompleto(cp) ? cp : null;
}

/** Los codigos que se ensenan para tocar. Con muchos serian una lista de numeros, no una ayuda. */
export function codigosALaVista(codigos: string[]): string[] {
  return codigos.slice(0, CODIGOS_A_LA_VISTA);
}

/** Cual de las frases de la cuota toca. Se empieza a pagar cuando la red ya ha traido clientes, o desde el primer dia. */
export function fraseCuota(red: CondicionesRed): 'b_cuota_nada' | 'b_cuota_texto' | 'b_cuota_tras_1' | 'b_cuota_tras_n' {
  if (red.cuota_cents <= 0) return 'b_cuota_nada';
  if (red.cuota_desde_cliente > 1) return 'b_cuota_tras_n';
  return red.cuota_desde_cliente === 1 ? 'b_cuota_tras_1' : 'b_cuota_texto';
}

/** La reserva con esa persona ya sabe que es en casa y donde (Reserva.tsx, `deLaRed`). */
export function enlaceReserva(b: Pick<Barbero, 'slug'>, cp: string): string {
  return `${rutaNegocio(b, 'reservar', false)}?red=1&cp=${encodeURIComponent(cp)}`;
}

/** Quien quiere trabajar con su sello abre su cuenta en el programa. */
export function enlaceEntrar(slug: string): string {
  return `${ORIGEN_GENERAL}/acceso.html?next=red&negocio=${encodeURIComponent(slug)}#signup`;
}
