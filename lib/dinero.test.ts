import { assertEquals } from 'jsr:@std/assert@0.224.0';
import { aCentimos, centimosATexto, contar, formatEUR, formatEuros, formatNumero, formatPct } from './dinero.ts';

const espacios = (s: string) => s.replace(/ /g, ' ');

Deno.test('formatEUR: coma decimal, punto de miles y espacio antes del simbolo', () => {
  assertEquals(espacios(formatEUR(17600)), '176,00 €');
  assertEquals(espacios(formatEUR(123450)), '1.234,50 €');
  assertEquals(espacios(formatEUR(0)), '0,00 €');
});

Deno.test('formatEUR: el espacio es duro para que el simbolo no salte de linea', () => {
  assertEquals(formatEUR(100).includes(' '), true);
});

Deno.test('formatEUR: decimales auto solo cuando hay centimos', () => {
  assertEquals(espacios(formatEUR(4500, { decimales: 'auto' })), '45 €');
  assertEquals(espacios(formatEUR(4550, { decimales: 'auto' })), '45,50 €');
  assertEquals(espacios(formatEUR(4550, { decimales: 'nunca' })), '46 €');
});

Deno.test('formatEUR: signo solo a peticion y nunca doble en negativos', () => {
  assertEquals(espacios(formatEUR(500, { signo: true })), '+5,00 €');
  assertEquals(espacios(formatEUR(-500, { signo: true })).replace('−', '-'), '-5,00 €');
});

Deno.test('formatEUR: sin dato no se inventa un cero', () => {
  assertEquals(formatEUR(null), '—');
  assertEquals(formatEUR(undefined), '—');
  assertEquals(formatEUR(Number.NaN), '—');
});

Deno.test('formatEuros acepta euros con coma flotante sin arrastrar el error', () => {
  assertEquals(espacios(formatEuros(0.1 + 0.2)), '0,30 €');
});

Deno.test('formatNumero y formatPct', () => {
  assertEquals(formatNumero(1234), '1.234');
  assertEquals(espacios(formatPct(12.4)), '12 %');
  assertEquals(espacios(formatPct(12.44, 1)), '12,4 %');
});

Deno.test('contar', () => {
  assertEquals(contar(1, 'cita'), '1 cita');
  assertEquals(contar(3, 'cita'), '3 citas');
  assertEquals(contar(2, 'cobro pendiente', 'cobros pendientes'), '2 cobros pendientes');
});

Deno.test('aCentimos entiende lo que se teclea en un mostrador', () => {
  assertEquals(aCentimos('45'), 4500);
  assertEquals(aCentimos('45,5'), 4550);
  assertEquals(aCentimos('45.50'), 4550);
  assertEquals(aCentimos('1.234,50'), 123450);
  assertEquals(aCentimos(' 12,00 € '), 1200);
  assertEquals(aCentimos(',5'), 50);
  assertEquals(aCentimos('12.'), 1200);
  assertEquals(aCentimos(''), null);
  assertEquals(aCentimos('abc'), null);
  assertEquals(aCentimos('1,2,3'), null);
});

Deno.test('aCentimos: un punto con tres cifras justas es de miles', () => {
  assertEquals(aCentimos('1.250'), 125000);
  assertEquals(aCentimos('12.500 €'), 1250000);
  assertEquals(aCentimos('1.250.000'), 125000000);
  assertEquals(aCentimos('-1.250'), -125000);
  // Estos no: son decimales, o no son de nadie.
  assertEquals(aCentimos('1.25'), 125);
  assertEquals(aCentimos('0.500'), 50);
  assertEquals(aCentimos('1234.500'), 123450);
  assertEquals(aCentimos('1.25.000'), null);
});

Deno.test('centimosATexto es el inverso de aCentimos', () => {
  assertEquals(centimosATexto(4500), '45');
  assertEquals(centimosATexto(4550), '45,50');
  assertEquals(aCentimos(centimosATexto(1999)), 1999);
});
