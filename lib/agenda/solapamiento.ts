// Cuanto deja este salon montar una cita sobre otra. Regla UNICA para crear, mover
// y soltar: el ajuste vive en `negocio_config.config.solapamiento` y la RPC
// `reglas_reserva` del portal ya lo lee igual (`nunca` apaga el reposo).
//
//   ajuste    encima de otra             dentro de un reposo
//   nunca     no deja                    no deja
//   reposo    no deja                    deja
//   siempre   deja forzar, con aviso     deja
//
// Sin clave en la config se lee `siempre`: el salon pidio poder forzar un solape con
// un aviso fuerte, y quien nunca ha tocado el ajuste conserva esa opcion. Lo que
// elige expresamente «Solo en reposo» o «Nunca» es lo que recorta.
//
// Hasta ahora el aviso salia siempre y se podia forzar en todos los salones, sin
// mirar el ajuste. Quien arrastra en la agenda tiene que preguntar aqui tambien:
// dos reglas para lo mismo es justo como se llega a que una cita se pueda crear
// en un sitio y no mover en otro.
import { chocaActivaActiva, fasesDe, type CitaRetraso, type Fases } from '../retrasos.ts';
import { leerAjustesAgenda, type Solapamiento } from './ajustes.ts';

export type ModoSolapamiento = Solapamiento;

/** El ajuste se lee en un solo sitio: `leerAjustesAgenda`, el mismo que usa la rejilla. */
export function modoSolapamiento(config?: Record<string, unknown> | null): ModoSolapamiento {
  return leerAjustesAgenda(config).solapamiento;
}

/**
 * Donde cae una cita respecto a las demas del profesional:
 *   libre   no toca a nadie.
 *   reposo  coincide en el tiempo, pero solo en un reposo (el suyo o el de la otra):
 *           el profesional puede atender a las dos.
 *   encima  dos trabajos a la vez.
 */
export type Ocupacion = 'libre' | 'reposo' | 'encima';

export function ocupacionDe(candidata: Fases, otras: Fases[]): Ocupacion {
  let enReposo = false;
  for (const otra of otras) {
    if (chocaActivaActiva(candidata, otra)) return 'encima';
    if (candidata.ini < otra.fin && otra.ini < candidata.fin) enReposo = true;
  }
  return enReposo ? 'reposo' : 'libre';
}

export interface CitaOcupante {
  id: string;
  profesional_id?: string | null;
  inicio: string;
  fin: string;
  fin_activa?: string | null;
  fin_espera?: string | null;
}

/** Fases de las citas de ese profesional, sin la que se esta colocando. */
export function fasesDeOtras(citas: CitaOcupante[], profesionalId: string, excluirId?: string): Fases[] {
  return citas
    .filter((c) => c.profesional_id === profesionalId && c.id !== excluirId)
    .map((c) => fasesDe(c as unknown as CitaRetraso));
}

export interface Veredicto {
  /** Se puede guardar sin preguntar. */
  permitido: boolean;
  /** No se puede sin mas, pero una persona puede aceptarlo tras un aviso. */
  forzable: boolean;
}

export function veredictoSolape(modo: ModoSolapamiento, ocupacion: Ocupacion): Veredicto {
  if (ocupacion === 'libre') return { permitido: true, forzable: false };
  if (ocupacion === 'reposo') return { permitido: modo !== 'nunca', forzable: false };
  return { permitido: false, forzable: modo === 'siempre' };
}

/** Por que no, dicho para quien esta delante. null si no hay nada que decir. */
export function mensajeSolape(
  modo: ModoSolapamiento,
  ocupacion: Ocupacion,
  nombreProf: string,
  sufijo = '',
): string | null {
  if (ocupacion === 'libre') return null;
  if (ocupacion === 'reposo') {
    return modo === 'nunca'
      ? `Esa hora cae en un reposo de ${nombreProf}${sufijo} y tu salón no permite citas dentro de un reposo.`
      : null;
  }
  const base = `${nombreProf}${sufijo} ya tiene otra clienta a esa hora.`;
  if (modo === 'siempre') return base;
  return modo === 'nunca'
    ? `${base} Tu salón no permite solapar citas.`
    : `${base} Tu salón solo deja encajar citas dentro de un reposo.`;
}
