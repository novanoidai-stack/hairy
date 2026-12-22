// Lo que no depende de React en la conversacion: que se le manda al asistente y como se cuenta lo que
// sale mal. "Un error dice que hacer" (LENGUAJE.md), asi que aqui no se deja pasar nada en crudo.
import type { Bloque } from '@/lib/chispaBloques';
import { mensajeDeError } from '@/lib/errores';
import { local } from '../negocio/local';

// El servidor corta en 100 mensajes. Con treinta sobra para seguir el hilo y cada pregunta cuesta menos.
const MAX_HISTORIAL = 30;

export interface TurnoHistorial {
  pregunta: string;
  imagen?: string | null;
  bloques: Bloque[];
}

export type MensajeAsistente = { role: 'user' | 'assistant'; content: unknown };

// En texto neutro: si se manda con la sintaxis de los bloques, el modelo la imita.
export function textoDeBloques(bloques: Bloque[]): string {
  return bloques.map((b) => {
    if (b.tipo === 'texto') return b.texto;
    if (b.tipo === 'enlace') return `(sugeri un acceso a ${b.label})`;
    if (b.tipo === 'accion') return `(propuse una accion: ${(b.accion as { resumen?: string }).resumen ?? ''})`;
    if ('titulo' in b && b.titulo) return `(mostre ${b.titulo})`;
    return '';
  }).filter(Boolean).join('\n');
}

export function historial(turnos: TurnoHistorial[]): MensajeAsistente[] {
  const mensajes: MensajeAsistente[] = [];
  turnos.forEach((t, i) => {
    const ultimo = i === turnos.length - 1;
    // Hay turnos sin pregunta: lo que sigue a elegir una opcion o rellenar un formulario.
    if (t.pregunta || t.imagen) {
      // La foto va solo con la pregunta que la lleva: repetirla en cada turno es pagarla otra vez.
      mensajes.push({
        role: 'user',
        content: t.imagen && ultimo
          ? [{ type: 'text', text: t.pregunta || 'Imagen adjunta' }, { type: 'image_url', image_url: { url: t.imagen } }]
          : (t.pregunta || 'Imagen adjunta'),
      });
    }
    const respuesta = textoDeBloques(t.bloques);
    if (!ultimo && respuesta) mensajes.push({ role: 'assistant', content: respuesta });
  });
  return mensajes.slice(-MAX_HISTORIAL);
}

// La edge responde 402 con un codigo que invoke esconde en error.context.
export async function mensajeDeFallo(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response })?.context;
  if (ctx && typeof ctx.clone === 'function') {
    const cuerpo = await ctx.clone().json().catch(() => null) as { codigo?: string } | null;
    if (cuerpo?.codigo === 'addon_ia_insuficiente') return 'Tu plan no incluye el asistente. Puedes añadirlo en Ajustes, en Plan.';
    if (cuerpo?.codigo === 'suscripcion_inactiva') return local('La suscripción del salón no está activa. Revísala en Ajustes, en Plan.');
    if (ctx.status === 429) return 'Has llegado al límite de preguntas de esta hora. Prueba dentro de un rato.';
  }
  return 'No he podido contestar. Comprueba la conexión y vuelve a preguntar.';
}

// Lo que llega de ejecutarAccion es el mensaje crudo de Postgres. Si alguien ha cogido el hueco entre
// proponer y confirmar, la restriccion de la BD lo rechaza: eso hay que decirlo en cristiano.
export function falloAlAplicar(error: string): string {
  if (/citas_solape_profesional_excl|exclusion constraint/i.test(error)) return 'Ese hueco se acaba de ocupar. Prueba con otra hora.';
  return mensajeDeError({ message: error }, 'No se ha podido aplicar. Vuelve a intentarlo.');
}
