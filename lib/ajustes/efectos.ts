// Frases que ensenan el efecto de un ajuste con sus valores de ahora. Un porcentaje no dice nada;
// «por 50 € cobrados, 6,20 € para quien lo hace» se entiende sin manual.

import { voz } from '../negocio/voz';

export function euros(n: number): string {
  const redondeado = Math.round(n * 100) / 100;
  const texto = Number.isInteger(redondeado) ? String(redondeado) : redondeado.toFixed(2).replace('.', ',');
  return `${texto} €`;
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const hora = (minutos: number) => {
  const m = ((minutos % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

// El ejemplo es siempre un jueves a las 17:00: un dia y una hora que no dan lugar a dudas.
export function efectoRecordatorio(horas: number): string {
  const h = Math.max(0, Number(horas) || 0);
  const cita = 4 * 1440 + 17 * 60;
  const aviso = cita - h * 60;
  const dia = Math.floor(aviso / 1440);
  const cuando = dia === 4 ? `ese mismo día a las ${hora(aviso)}` : `el ${DIAS[((dia % 7) + 7) % 7]} a las ${hora(aviso)}`;
  return `Una cita del jueves a las 17:00 recibe el aviso ${cuando}.`;
}

export function efectoNoMolestar(inicio: string, fin: string): string {
  return `Lo que toque entre las ${inicio} y las ${fin} sale a las ${fin}.`;
}

// `comision_de_fichas` quita el IVA del salon, no un 21 fijo.
export function efectoComision(pct: number, base: string, iva = 21): string {
  const cobrado = 50;
  const importe = base === 'bruto' ? cobrado : cobrado / (1 + (Number(iva) || 0) / 100);
  return `Por ${euros(cobrado)} cobrados, ${euros((importe * (Number(pct) || 0)) / 100)} para quien lo hace.`;
}

export function efectoPropinas(sugeridas: number[]): string {
  const importe = 40;
  const lista = sugeridas.map((p) => euros((importe * (Number(p) || 0)) / 100));
  const ultima = lista.pop();
  return `Sobre ${euros(importe)}: ${lista.length ? `${lista.join(', ')} o ${ultima}` : ultima}.`;
}

export function efectoSenal(factor: number, fiable: number, alto: number): string {
  const base = 10;
  return `Con una señal de ${euros(base)}: nada tras ${fiable} ${fiable === 1 ? 'cita' : 'citas'} sin fallar, `
    + `${euros(base * (Number(factor) || 1))} si ha fallado y todo el servicio a partir de ${alto} ${alto === 1 ? 'fallo' : 'fallos'}.`;
}

export function efectoListaEspera(ventanaMin: number, topeHoras: number): string {
  const ventana = Math.max(1, Number(ventanaMin) || 1);
  const candidatas = Math.max(1, Math.floor(((Number(topeHoras) || 0) * 60) / ventana));
  return candidatas === 1
    ? voz('Da tiempo a ofrecer el hueco a una sola clienta.', 'Da tiempo a ofrecer el hueco a un solo cliente.')
    : voz(`Da tiempo a ofrecer el hueco a ${candidatas} clientas, una detrás de otra.`, `Da tiempo a ofrecer el hueco a ${candidatas} clientes, uno detrás de otro.`);
}

export function efectoIntervalo(minutos: number): string {
  return minutos === 30 ? 'El portal ofrece las 10:00, las 10:30, las 11:00…' : 'El portal ofrece las 10:00, las 10:15, las 10:30…';
}

export function efectoAntelacion(minutos: number): string {
  const m = Number(minutos) || 0;
  if (m <= 0) return 'Se puede reservar hasta el último momento.';
  const base = 10 * 60;
  if (base + m >= 1440) {
    const dias = Math.floor((base + m) / 1440);
    return `A las 10:00, la primera hora libre es ${dias === 1 ? 'la de mañana' : `dentro de ${dias} días`} a las ${hora(base + m)}.`;
  }
  return `A las 10:00, la primera hora que se puede reservar es las ${hora(base + m)}.`;
}

// Contraste del blanco sobre un color. Por debajo de 4,5, un boton con texto blanco no se lee bien.
export function contrasteConBlanco(hex: string): number {
  const limpio = hex.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(limpio)) return 21;
  const canal = (i: number) => {
    const c = parseInt(limpio.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luz = 0.2126 * canal(0) + 0.7152 * canal(2) + 0.0722 * canal(4);
  return 1.05 / (luz + 0.05);
}
