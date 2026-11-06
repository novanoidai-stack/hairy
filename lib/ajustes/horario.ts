// Logica pura de horas y del horario del salon. Sin React ni Supabase: asi se prueba sola.

// Convierte lo que escribe una persona en "HH:MM". Devuelve null si no es una hora, y '' si el
// campo se ha vaciado (que es valido: un cierre de mediodia sin poner).
export function normalizarHora(entrada: string): string | null {
  const texto = entrada.trim();
  if (!texto) return '';
  const partes = texto.match(/^(\d{1,2})(?:[:.,h ](\d{1,2}))?$/);
  const digitos = texto.match(/^(\d{3,4})$/);
  let horas: number;
  let minutos: number;
  if (digitos) {
    const d = digitos[1].padStart(4, '0');
    horas = Number(d.slice(0, 2));
    minutos = Number(d.slice(2));
  } else if (partes) {
    horas = Number(partes[1]);
    // "9:5" es 09:05, no 09:50: se lee como lo escribiria un reloj.
    minutos = partes[2] ? Number(partes[2]) : 0;
  } else {
    return null;
  }
  if (horas > 23 || minutos > 59) return null;
  return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`;
}

export function minutosDeHora(hora: string): number | null {
  const n = normalizarHora(hora.slice(0, 5));
  if (!n) return null;
  return Number(n.slice(0, 2)) * 60 + Number(n.slice(3));
}

export interface DiaHorario {
  abierto: boolean;
  apertura: string;
  cierre: string;
  pausa_inicio: string;
  pausa_fin: string;
}

// Lo que esta mal en un dia, dicho para quien lo tiene que arreglar. null si esta bien.
export function problemaDelDia(d: DiaHorario): string | null {
  if (!d.abierto) return null;
  const abre = minutosDeHora(d.apertura);
  const cierra = minutosDeHora(d.cierre);
  if (abre === null || cierra === null) return 'Pon la hora de apertura y la de cierre.';
  if (cierra <= abre) return 'La hora de cierre tiene que ser posterior a la de apertura.';
  const hayPausa = Boolean(d.pausa_inicio || d.pausa_fin);
  if (!hayPausa) return null;
  const pi = minutosDeHora(d.pausa_inicio);
  const pf = minutosDeHora(d.pausa_fin);
  if (pi === null || pf === null) return 'Completa las dos horas del cierre de mediodía, o bórralas.';
  if (pf <= pi) return 'El cierre de mediodía tiene que acabar después de empezar.';
  if (pi < abre || pf > cierra) return 'El cierre de mediodía tiene que quedar dentro del horario.';
  return null;
}

export function minutosAbiertoDelDia(d: DiaHorario): number {
  if (!d.abierto || problemaDelDia(d)) return 0;
  const total = (minutosDeHora(d.cierre) ?? 0) - (minutosDeHora(d.apertura) ?? 0);
  const pausa = d.pausa_inicio && d.pausa_fin
    ? (minutosDeHora(d.pausa_fin) ?? 0) - (minutosDeHora(d.pausa_inicio) ?? 0)
    : 0;
  return total - pausa;
}

// "Abre 6 días, 52 h a la semana." Es lo que se ve en la fila, sin entrar.
export function resumenHorario(dias: Record<number, DiaHorario>): string {
  const lista = Object.values(dias);
  const abiertos = lista.filter((d) => d.abierto);
  if (abiertos.length === 0) return 'Cerrado toda la semana';
  const minutos = lista.reduce((suma, d) => suma + minutosAbiertoDelDia(d), 0);
  const horas = Math.round((minutos / 60) * 2) / 2;
  const texto = String(horas).replace('.', ',');
  return `Abre ${abiertos.length} ${abiertos.length === 1 ? 'día' : 'días'}, ${texto} h a la semana`;
}
