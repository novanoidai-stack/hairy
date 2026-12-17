import { assertEquals } from 'jsr:@std/assert';
import { calcularFalta, nucleoListo, type HechosSalon } from './falta';

const recien: HechosSalon = {
  servicios: 12, personas: 1, personasSinHorario: 0, horarioSalon: true, nombre: true, direccion: true, telefono: true,
  enlaceActivo: true, slug: 'salon-ana', citas: 0, clientas: 0, conAcceso: 0, modoCompartido: false, fiscal: false, enlaceCompartido: false,
};

const ids = (h: HechosSalon) => calcularFalta(h).map((i) => i.id);

Deno.test('recien terminado, lo primero es la primera cita', () => {
  assertEquals(ids(recien), ['cita', 'enlace', 'clientas', 'fiscal']);
});

Deno.test('cada cosa desaparece sola al hacerse', () => {
  assertEquals(ids({ ...recien, citas: 1 }), ['clientas', 'fiscal']);
  assertEquals(ids({ ...recien, citas: 1, clientas: 3 }), ['fiscal']);
  assertEquals(ids({ ...recien, citas: 1, clientas: 3, fiscal: true }), []);
});

Deno.test('compartir el enlace se puede dar por hecho antes de la primera cita', () => {
  assertEquals(ids({ ...recien, enlaceCompartido: true }), ['cita', 'clientas', 'fiscal']);
});

Deno.test('si algo se deshace, vuelve', () => {
  assertEquals(ids({ ...recien, citas: 1, clientas: 3, fiscal: true, servicios: 0 }), ['servicios']);
});

Deno.test('sin servicios no se manda a apuntar citas', () => {
  const l = ids({ ...recien, servicios: 0 });
  assertEquals(l[0], 'servicios');
  assertEquals(l.includes('cita'), false);
  assertEquals(l.includes('enlace'), false);
});

Deno.test('un salon de una sola persona no tiene que dar accesos', () => {
  assertEquals(ids({ ...recien, personas: 1 }).includes('accesos'), false);
  assertEquals(ids({ ...recien, personas: 4 }).includes('accesos'), true);
  assertEquals(ids({ ...recien, personas: 4, conAcceso: 1 }).includes('accesos'), false);
  assertEquals(ids({ ...recien, personas: 4, modoCompartido: true }).includes('accesos'), false);
});

Deno.test('alguien sin horario no genera huecos, y eso va delante', () => {
  assertEquals(ids({ ...recien, personasSinHorario: 1 })[0], 'horario');
});

Deno.test('el nucleo es lo que ya tiene un salon montado', () => {
  assertEquals(nucleoListo(recien), true);
  assertEquals(nucleoListo({ ...recien, direccion: false }), false);
  assertEquals(nucleoListo({ ...recien, personasSinHorario: 2 }), false);
});
