// El fichaje como un gesto: que se puede hacer ahora y como se dice. Va en funciones puras porque
// lo que se pulsa aqui deja un asiento legal que no se borra.
import type { EstadoJornada, MarcaHoy, TipoMarca } from './jornadaTypes';

export type AccionFichaje = {
  clave: 'empezar' | 'pausa' | 'volver' | 'terminar' | 'cerrar_y_empezar';
  etiqueta: string;
  /** Lo que se le manda al servidor, en orden. */
  marcas: TipoMarca[];
  /** Para confirmar en pasado: "Entrada registrada". */
  hecho: string;
};

export type Gesto = {
  /** olvidada: sigue abierta una jornada de otro dia. */
  fase: 'fuera' | 'terminada' | 'trabajando' | 'en_pausa' | 'olvidada';
  principal: AccionFichaje;
  secundaria: AccionFichaje | null;
};

const EMPEZAR: AccionFichaje = { clave: 'empezar', etiqueta: 'Empezar jornada', marcas: ['entrada'], hecho: 'Entrada registrada' };
const OTRO_TURNO: AccionFichaje = { ...EMPEZAR, etiqueta: 'Empezar otro turno' };
const PAUSA: AccionFichaje = { clave: 'pausa', etiqueta: 'Pausa', marcas: ['pausa_inicio'], hecho: 'Pausa registrada' };
const VOLVER: AccionFichaje = { clave: 'volver', etiqueta: 'Volver', marcas: ['pausa_fin'], hecho: 'Vuelta registrada' };
const TERMINAR: AccionFichaje = { clave: 'terminar', etiqueta: 'Terminar jornada', marcas: ['salida'], hecho: 'Salida registrada' };
// Una pausa sin fin de pausa queda como tramo abierto en jornada_tramos, y ese dia saldria con una
// incidencia falsa aunque la salida este fichada. Por eso, desde la pausa, se cierran las dos.
const TERMINAR_DESDE_PAUSA: AccionFichaje = { ...TERMINAR, marcas: ['pausa_fin', 'salida'] };
const CERRAR_Y_EMPEZAR: AccionFichaje = {
  clave: 'cerrar_y_empezar', etiqueta: 'Empezar jornada', marcas: ['salida', 'entrada'], hecho: 'Entrada registrada',
};

/** Pasadas estas horas abierta y en otro dia, no es un turno largo: es una salida olvidada. */
const HORAS_OLVIDO = 12;

const diaEn = (ms: number, zona: string) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: zona });

/**
 * En produccion hay jornadas de 23 horas: quien olvida fichar la salida la ficha a la manana
 * siguiente, porque el servidor no deja entrar con otra abierta. Hay que verlo antes de pulsar.
 */
export function jornadaOlvidada(desde: string | null | undefined, ahoraMs: number, zona: string): boolean {
  if (!desde) return false;
  const inicio = new Date(desde).getTime();
  if (Number.isNaN(inicio)) return false;
  return ahoraMs - inicio >= HORAS_OLVIDO * 3600000 && diaEn(inicio, zona) !== diaEn(ahoraMs, zona);
}

export function gestoDe(
  jornada: { estado: EstadoJornada; desde?: string | null; marcas: MarcaHoy[] },
  ahoraMs: number,
  zona: string,
): Gesto | null {
  const { estado, desde, marcas } = jornada;
  if (estado === 'sin_ficha') return null;
  if (estado === 'fuera') {
    return marcas.length > 0
      ? { fase: 'terminada', principal: OTRO_TURNO, secundaria: null }
      : { fase: 'fuera', principal: EMPEZAR, secundaria: null };
  }
  if (jornadaOlvidada(desde, ahoraMs, zona)) return { fase: 'olvidada', principal: CERRAR_Y_EMPEZAR, secundaria: null };
  if (estado === 'en_pausa') return { fase: 'en_pausa', principal: VOLVER, secundaria: TERMINAR_DESDE_PAUSA };
  // Quien ya ha descansado hoy lo mas probable es que vaya a terminar.
  const yaDescanso = marcas.some((m) => m.tipo === 'pausa_inicio');
  return yaDescanso
    ? { fase: 'trabajando', principal: TERMINAR, secundaria: PAUSA }
    : { fase: 'trabajando', principal: PAUSA, secundaria: TERMINAR };
}

/** Lo trabajado hoy mientras la pantalla sigue abierta: lo del servidor mas lo que ha pasado. */
export function minutosAhora(minutosServidor: number, estado: EstadoJornada, cargadoEnMs: number, ahoraMs: number): number {
  if (estado !== 'trabajando') return minutosServidor;
  return minutosServidor + Math.max(0, Math.floor((ahoraMs - cargadoEnMs) / 60000));
}

const NOMBRE_MARCA: Record<TipoMarca, string> = { entrada: 'Entrada', salida: 'Salida', pausa_inicio: 'Pausa', pausa_fin: 'Vuelta' };
export const nombreMarca = (tipo: TipoMarca) => NOMBRE_MARCA[tipo];

/**
 * Lo que ve de dinero quien esta delante. Con un solo correo el servidor ve siempre al jefe y lo
 * deja ver todo, asi que lo que el salon ha apagado para el equipo se respeta aqui.
 */
export function dineroVisible(
  servidor: { importes: boolean; comision: boolean },
  rolIdentidad: string | null | undefined,
  config: Record<string, unknown> | null | undefined,
): { importes: boolean; comision: boolean } {
  const delEquipo = rolIdentidad === 'employee' || rolIdentidad === 'recepcion';
  if (!delEquipo) return servidor;
  return {
    importes: servidor.importes && config?.mi_jornada_mostrar_importes !== false,
    comision: servidor.comision && config?.mi_jornada_mostrar_comision === true,
  };
}
