import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { CLAVES, hayIdioma, makeT, traerIdioma } from './portalI18n.ts';

// Lo primero: despues ya esta bajado para las demas.
Deno.test('textos del portal: el ingles se baja aparte y hasta entonces se habla en espanol', async () => {
  const t = makeT('en');
  assertEquals([hayIdioma('es'), hayIdioma(null), hayIdioma('en')], [true, true, false]);
  assertEquals(t('cerrar'), 'Cerrar');
  await traerIdioma('en');
  assertEquals([hayIdioma('en'), t('cerrar')], [true, 'Close']);
});

// El directorio de Mecha se llama «salones» en todas partes.
const DEL_DIRECTORIO = ['volver_salones', 'notfound_accion'];

Deno.test('textos del portal: a una barberia no se la llama salon, en ningun texto y en los dos idiomas', () => {
  for (const idioma of ['es', 'en']) {
    const t = makeT(idioma, 'barberia');
    for (const k of CLAVES) {
      if (DEL_DIRECTORIO.includes(k)) continue;
      assert(!/sal[oó]n/i.test(t(k)), `${idioma} ${k}: ${t(k)}`);
      // Ni mezclas de genero al cambiar la palabra.
      assert(!/\b(el|al|del|este|un) barbería|barbería (cerrado|abierto)/i.test(t(k)), `${idioma} ${k}: ${t(k)}`);
    }
  }
});

Deno.test('textos del portal: los demas negocios siguen siendo salones', () => {
  for (const tipo of [undefined, null, 'peluqueria', 'unas']) assertEquals(makeT('es', tipo)('pago_salon'), 'Pagas en el salón el día de la cita.');
  assertEquals(makeT('es', 'barberia')('pago_salon'), 'Pagas en la barbería el día de la cita.');
  assertEquals(makeT('en', 'barberia')('pago_salon'), 'You pay at the barbershop on the day.');
});

Deno.test('textos del portal: lo que escribe la persona no se toca', () => {
  assertEquals(makeT('es', 'barberia')('donde_no_va_uno', { servicio: 'Lavado del salón' }), 'Lavado del salón no se hace a domicilio: solo en la barbería.');
});
