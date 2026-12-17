import { assertEquals } from 'jsr:@std/assert';
import { cartaDe, tipoProbable, tiposEnOrden, TIPOS_SALON } from './plantillas';

Deno.test('el nombre del salon adelanta el tipo', () => {
  assertEquals(tipoProbable('Barbería Sol'), 'barberia');
  assertEquals(tipoProbable('Nails by Eva'), 'unas');
  assertEquals(tipoProbable('Centro de Estética Luz'), 'estetica');
  assertEquals(tipoProbable('Peluquería Ana'), 'peluqueria');
  assertEquals(tipoProbable('Studio Norte'), null);
});

Deno.test('lo probable va primero y no se pierde ninguna opcion', () => {
  assertEquals(tiposEnOrden('unas')[0].id, 'unas');
  assertEquals(tiposEnOrden('unas').length, TIPOS_SALON.length);
  assertEquals(tiposEnOrden(null).map((t) => t.id), TIPOS_SALON.map((t) => t.id));
});

Deno.test('toda plantilla se puede guardar tal cual', () => {
  for (const t of TIPOS_SALON) {
    const carta = cartaDe(t.id);
    assertEquals(carta.length > 0, true, t.id);
    assertEquals(new Set(carta.map((s) => s.nombre)).size, carta.length, `${t.id}: nombres repetidos`);
    for (const s of carta) {
      assertEquals((s.precio ?? 0) > 0, true, s.nombre);
      assertEquals(s.minutos > 0, true, s.nombre);
      if (s.reposo) assertEquals((s.antes ?? 0) + s.reposo + (s.despues ?? 0), s.minutos, `${s.nombre}: los tramos no suman`);
    }
  }
});
