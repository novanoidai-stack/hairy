// Quien ve Inicio y donde empieza. Una sola funcion pura para todo: antes la decision
// estaba repartida entre la agenda, Chispa y la tarjeta de avisos, cada una con su copia.

import { PASOS, type Borrador, type PasoId } from './tipos';

export type EstadoInicio = 'en_curso' | 'terminado';

export interface DatosDecision {
  esDemo: boolean;
  negocioId: string | null;
  rol: string | null | undefined;
  // El salon puede trabajar: prueba viva o suscripcion activa.
  conAcceso: boolean;
  // Servicios, equipo, horarios y datos: lo que ya tiene un salon montado.
  nucleoListo: boolean;
  // Marca del asistente anterior. Quien lo vio no vuelve a pasar por aqui a la fuerza.
  bienvenidaVista: boolean;
  estado: EstadoInicio | null;
}

export type MotivoNo =
  | 'demo' | 'sin_negocio' | 'empleado' | 'sin_acceso' | 'terminado' | 'configurado' | 'ya_visto';

export type Decision = { ver: true } | { ver: false; motivo: MotivoNo };

const no = (motivo: MotivoNo): Decision => ({ ver: false, motivo });

export function decidirInicio(d: DatosDecision): Decision {
  // El orden importa: lo primero son las puertas que no se abren por ningun estado.
  if (d.esDemo || d.negocioId === 'demo_salon_001') return no('demo');
  if (!d.negocioId) return no('sin_negocio');
  if (d.rol !== 'owner' && d.rol !== 'admin') return no('empleado');
  if (!d.conAcceso) return no('sin_acceso');
  if (d.estado === 'terminado') return no('terminado');
  // Abandono a mitad: se vuelve donde se dejo, aunque el nucleo ya este completo. Puede
  // estarlo por un salon montado a medias que quiere terminar de traer sus clientas.
  if (d.estado === 'en_curso') return { ver: true };
  if (d.nucleoListo) return no('configurado');
  if (d.bienvenidaVista) return no('ya_visto');
  return { ver: true };
}

// Lo decidido queda recordado en el navegador para que quien ya tiene su salon montado
// no pague ni una consulta ni un parpadeo en cada carga.
export const motivoEsDefinitivo = (m: MotivoNo) => m === 'terminado' || m === 'configurado' || m === 'ya_visto' || m === 'empleado';

export const indicePaso = (p: PasoId) => PASOS.indexOf(p);

export function pasoSiguiente(p: PasoId): PasoId | null {
  return PASOS[indicePaso(p) + 1] ?? null;
}

export function pasoAnterior(p: PasoId): PasoId | null {
  return PASOS[indicePaso(p) - 1] ?? null;
}

export function esPaso(v: unknown): v is PasoId {
  return typeof v === 'string' && (PASOS as readonly string[]).includes(v);
}

// Lo que hay que decirle a quien vuelve. Si no ha contestado nada, es como la primera vez.
export function haContestadoAlgo(b: Borrador): boolean {
  return b.paso !== 'salon' || b.personas.length > 0 || b.servicios.length > 0;
}
