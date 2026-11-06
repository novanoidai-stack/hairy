// Los mensajes que el salon le escribe a una clienta desde la ficha o desde la cola.
//
// Salen por WhatsApp desde el propio movil u ordenador del salon: se abre la conversacion con el
// texto escrito y la persona lo revisa y lo envia. Asi funciona hoy, sin plantillas aprobadas por
// Meta ni motor de envio, y no se manda nada que nadie haya mirado.
// Modulo puro: `deno test lib/clientes/`.
import { telefonoParaWhatsapp } from './telefono.ts';

export type TipoMensaje = 'le_toca' | 'se_va' | 'nueva' | 'cumple' | 'hueco' | 'libre';

export const TIPOS_MENSAJE: { id: TipoMensaje; etiqueta: string }[] = [
  { id: 'le_toca', etiqueta: 'Le toca' },
  { id: 'hueco', etiqueta: 'Ofrecer hueco' },
  { id: 'se_va', etiqueta: 'La echamos de menos' },
  { id: 'nueva', etiqueta: 'Segunda visita' },
  { id: 'cumple', etiqueta: 'Cumpleaños' },
  { id: 'libre', etiqueta: 'En blanco' },
];

export interface DatosMensaje {
  nombre: string;
  salon?: string | null;
  servicio?: string | null;
  profesional?: string | null;
  /** "mañana a las 11:30" */
  hueco?: string | null;
  recompensa?: string | null;
}

/** Solo el nombre de pila: nadie firma "Hola Maria del Carmen Garcia Lopez". */
export function nombreDePila(nombre: string | null | undefined): string {
  const limpio = (nombre ?? '').trim();
  if (!limpio) return '';
  const primero = limpio.split(/\s+/)[0];
  return primero === primero.toUpperCase() && primero.length > 2
    ? primero[0] + primero.slice(1).toLowerCase()
    : primero;
}

export function textoMensaje(tipo: TipoMensaje, d: DatosMensaje): string {
  const hola = `Hola ${nombreDePila(d.nombre)}`.trim();
  const firma = d.salon?.trim() ? `\n\n${d.salon.trim()}` : '';
  const servicio = d.servicio?.trim().toLowerCase();
  const con = d.profesional?.trim() ? ` con ${d.profesional.trim()}` : '';
  switch (tipo) {
    case 'le_toca':
      return `${hola}, ya te va tocando${servicio ? ` ${servicio}` : ''}. ¿Te busco un hueco${con}?${firma}`;
    case 'hueco':
      return d.hueco
        ? `${hola}, tengo un hueco ${d.hueco}${con}${servicio ? ` para ${servicio}` : ''}. ¿Te lo guardo?${firma}`
        : `${hola}, me ha quedado un hueco libre${con}. ¿Te viene bien pasarte?${firma}`;
    case 'se_va':
      return d.recompensa?.trim()
        ? `${hola}, hace tiempo que no te vemos. Te guardamos ${d.recompensa.trim()} para tu próxima visita. ¿Te busco un hueco?${firma}`
        : `${hola}, hace tiempo que no te vemos y queríamos saber cómo estás. ¿Te busco un hueco?${firma}`;
    case 'nueva':
      return `${hola}, ¿qué tal te fue${servicio ? ` el ${servicio}` : ''}? Si quieres repetir, te busco un hueco cuando te venga bien.${firma}`;
    case 'cumple':
      return `${hola}, ¡feliz cumpleaños! Esperamos verte pronto.${firma}`;
    case 'libre':
      return `${hola}, `;
  }
}

/** Enlace que abre WhatsApp con el texto escrito. No envia nada por si solo. */
export function enlaceWhatsapp(telefono: string | null | undefined, texto: string): string | null {
  const numero = telefonoParaWhatsapp(telefono);
  if (!numero) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

/** "hoy a las 17:00", "mañana a las 11:30", "el jueves 12 a las 10:00". */
export function huecoTexto(inicio: string | Date, ahora: Date): string {
  const d = new Date(inicio);
  const hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const a = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dias = Math.round((b - a) / 86400000);
  if (dias === 0) return `hoy a las ${hora}`;
  if (dias === 1) return `mañana a las ${hora}`;
  const dia = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' }).replace(',', '');
  return `el ${dia} a las ${hora}`;
}
