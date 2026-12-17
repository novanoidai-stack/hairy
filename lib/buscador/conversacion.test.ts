// Ejecutar: deno test --allow-read --allow-env --sloppy-imports --no-check lib/buscador
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { falloAlAplicar, historial, mensajeDeFallo, textoDeBloques } from './conversacion.ts';
import { decidirHueco } from './hueco.ts';
import type { PropuestaMover } from './ordenes.ts';

Deno.test('historial: pregunta y respuesta en texto neutro, sin la ultima respuesta', () => {
  const h = historial([
    { pregunta: 'hola', bloques: [{ tipo: 'texto', texto: 'buenas' }, { tipo: 'enlace', ruta: '/x', label: 'Caja' }] },
    { pregunta: 'y ahora', bloques: [] },
  ]);
  assertEquals(h, [
    { role: 'user', content: 'hola' },
    { role: 'assistant', content: 'buenas\n(sugeri un acceso a Caja)' },
    { role: 'user', content: 'y ahora' },
  ]);
});

Deno.test('historial: un turno sin pregunta no se inventa una imagen', () => {
  const h = historial([
    { pregunta: 'mueve a marta', bloques: [{ tipo: 'texto', texto: 'cual' }] },
    { pregunta: '', bloques: [{ tipo: 'texto', texto: 'listo' }] },
    { pregunta: 'gracias', bloques: [] },
  ]);
  assert(!JSON.stringify(h).includes('Imagen adjunta'));
  assertEquals(h.map((m) => m.role), ['user', 'assistant', 'assistant', 'user']);
});

Deno.test('historial: la foto va solo con la pregunta que la lleva', () => {
  const con = historial([{ pregunta: 'mira', imagen: 'data:x', bloques: [] }]);
  assert(Array.isArray(con[0].content));
  const despues = historial([{ pregunta: 'mira', imagen: 'data:x', bloques: [{ tipo: 'texto', texto: 'ya' }] }, { pregunta: 'y esto', bloques: [] }]);
  assertEquals(despues[0].content, 'mira');
});

Deno.test('historial: se queda en los ultimos treinta mensajes', () => {
  const muchos = Array.from({ length: 40 }, (_, i) => ({ pregunta: `p${i}`, bloques: [{ tipo: 'texto' as const, texto: `r${i}` }] }));
  const h = historial(muchos);
  assertEquals(h.length, 30);
  assertEquals(h[h.length - 1].content, 'p39');
});

Deno.test('los bloques se resumen sin su sintaxis', () => {
  assertEquals(textoDeBloques([{ tipo: 'kpi', titulo: 'Caja', tarjetas: [] }]), '(mostre Caja)');
});

Deno.test('los fallos dicen que hacer', async () => {
  const con = (status: number, cuerpo: unknown) => ({ context: new Response(JSON.stringify(cuerpo), { status }) });
  assert((await mensajeDeFallo(con(402, { codigo: 'addon_ia_insuficiente' }))).includes('Plan'));
  assert((await mensajeDeFallo(con(402, { codigo: 'suscripcion_inactiva' }))).includes('suscripción'));
  assert((await mensajeDeFallo(con(429, {}))).includes('límite'));
  assert((await mensajeDeFallo(new Error('red'))).includes('conexión'));
  assertEquals(falloAlAplicar('conflicting key value violates exclusion constraint "citas_solape_profesional_excl"'), 'Ese hueco se acaba de ocupar. Prueba con otra hora.');
});

const hora = (h: number, m = 0) => new Date(2026, 10, 6, h, m).toISOString();
const propuesta = (h: number, m = 0, fin = 30): PropuestaMover => ({
  tipo: 'reagendar_cita', cita_id: 'x', resumen: '', solapa: false,
  nuevo_inicio: hora(h, m), nuevo_fin: new Date(new Date(hora(h, m)).getTime() + fin * 60000).toISOString(),
  nuevo_fin_activa: null, nuevo_fin_espera: null,
});
const ahora = new Date(2026, 10, 6, 9, 0).getTime();

Deno.test('hueco: libre si no hay nada', () => {
  assertEquals(decidirHueco(propuesta(17), 'x', 'p', [], ahora), { libre: true });
});

Deno.test('hueco: pisar otra cita no vale y se ofrece el mas cercano', () => {
  const otra = { id: 'o', inicio: hora(17), fin: hora(17, 30), fin_activa: hora(17, 30), fin_espera: hora(17, 30) };
  const r = decidirHueco(propuesta(17), 'x', 'p', [otra], ahora);
  assertEquals(r.libre, false);
  if (r.libre) return;
  assert(r.alternativa);
  const minutos = Math.abs(r.alternativa.getTime() - new Date(hora(17)).getTime()) / 60000;
  assert(minutos >= 30 && minutos <= 45, `a ${minutos} min`);
});

Deno.test('hueco: dentro del reposo de otra cita cabe', () => {
  const tinte = { id: 't', inicio: hora(16), fin: hora(18), fin_activa: hora(16, 30), fin_espera: hora(17, 45) };
  assertEquals(decidirHueco(propuesta(17), 'x', 'p', [tinte], ahora), { libre: true });
});

Deno.test('hueco: la propia cita no estorba', () => {
  const misma = { id: 'x', inicio: hora(16, 45), fin: hora(17, 15), fin_activa: hora(17, 15), fin_espera: hora(17, 15) };
  assertEquals(decidirHueco(propuesta(17), 'x', 'p', [misma], ahora), { libre: true });
});
