// Ejecutar: deno test --no-check --sloppy-imports lib/portal/redDomicilio.test.ts
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { codigosALaVista, cpCompleto, cpDeLaDireccion, enlaceEntrar, enlaceReserva, fraseCuota, limpiarCp } from './redDomicilio.ts';

Deno.test('un codigo postal se queda en sus cinco numeros, venga como venga', () => {
  assertEquals(limpiarCp('28 021'), '28021');
  assertEquals(limpiarCp(' 28021 Madrid'), '28021');
  assertEquals(limpiarCp('280215'), '28021');
  assertEquals(limpiarCp('Madrid'), '');
  assertEquals(cpCompleto('28021'), true);
  // El de Alava empieza por cero: es un texto, no un numero.
  assertEquals(cpCompleto('01001'), true);
  assertEquals(cpCompleto('2802'), false);
  assertEquals(cpCompleto(''), false);
});

Deno.test('la direccion solo busca sola con un codigo entero', () => {
  assertEquals(cpDeLaDireccion('?cp=28021'), '28021');
  assertEquals(cpDeLaDireccion('?cp=28+021&red=1'), '28021');
  assertEquals(cpDeLaDireccion('?cp=280'), null);
  assertEquals(cpDeLaDireccion('?cp='), null);
  assertEquals(cpDeLaDireccion(''), null);
});

Deno.test('no se ensena una lista interminable de codigos', () => {
  const muchos = Array.from({ length: 40 }, (_, i) => String(28001 + i));
  assertEquals(codigosALaVista(muchos).length, 12);
  assertEquals(codigosALaVista(['28021']), ['28021']);
  assertEquals(codigosALaVista([]), []);
});

Deno.test('los enlaces dicen de quien, donde y que es de la red', () => {
  assertEquals(enlaceReserva({ slug: 'dani-prueba' }, '01001'), '/app/r/dani-prueba?red=1&cp=01001');
  assertEquals(enlaceEntrar('un-negocio'), 'https://www.mechaa.es/acceso.html?next=red&negocio=un-negocio#signup');
});

Deno.test('la cuota se dice como es: nada, desde el principio o cuando ya han llegado clientes', () => {
  const red = { admite: true, prueba_cents: 4900, cuota_cents: 2900, cuota_desde_cliente: 3 };
  assertEquals(fraseCuota(red), 'b_cuota_tras_n');
  assertEquals(fraseCuota({ ...red, cuota_desde_cliente: 1 }), 'b_cuota_tras_1');
  assertEquals(fraseCuota({ ...red, cuota_desde_cliente: 0 }), 'b_cuota_texto');
  assertEquals(fraseCuota({ ...red, cuota_cents: 0 }), 'b_cuota_nada');
});
