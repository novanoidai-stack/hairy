// Guardar la cita en el calendario de la clienta. Se bloquea la visita entera, no solo el primer
// servicio: si no, la tarde le cuadra sobre el papel y luego no.

export interface EventoCita {
  titulo: string;
  salon: string;
  inicioISO: string;
  minutos: number;
  direccion?: string | null;
}

const compacto = (d: Date) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

function limites(e: EventoCita) {
  const inicio = new Date(e.inicioISO);
  return { inicio, fin: new Date(inicio.getTime() + e.minutos * 60000) };
}

export function enlaceGoogle(e: EventoCita): string {
  const { inicio, fin } = limites(e);
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${e.titulo} · ${e.salon}`,
    dates: `${compacto(inicio)}/${compacto(fin)}`,
    details: `Cita en ${e.salon}`,
  });
  if (e.direccion) p.set('location', e.direccion);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

// RFC 5545: coma, punto y coma y barra van escapados, o un «Corte, peinado» rompe el evento.
function textoIcs(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
}

export function contenidoIcs(e: EventoCita, uid: string, ahora: Date = new Date()): string {
  const { inicio, fin } = limites(e);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Portal de reservas//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${compacto(ahora)}`,
    `DTSTART:${compacto(inicio)}`,
    `DTEND:${compacto(fin)}`,
    `SUMMARY:${textoIcs(`${e.titulo} · ${e.salon}`)}`,
    `DESCRIPTION:${textoIcs(`Cita en ${e.salon}`)}`,
    e.direccion ? `LOCATION:${textoIcs(e.direccion)}` : '',
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');
}

export function enlaceMapa(direccion: string, ciudad?: string | null): string {
  const q = [direccion, ciudad].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
