import { assertEquals } from 'jsr:@std/assert';
import { columnasDuracion, conTramos, proponerTramos, propuestaATramos } from './reposo';
import { servicioNuevo } from './lectura';

Deno.test('un tinte se reparte sin cambiar la duracion de la carta', () => {
  const t = proponerTramos('Tinte de raíz', 90);
  assertEquals(t !== null, true);
  assertEquals(t!.antes + t!.reposo + t!.despues, 90);
  assertEquals(t!.reposo > 0, true);
});

Deno.test('sin duracion en la carta se usa la referencia del sector', () => {
  assertEquals(proponerTramos('Mechas'), { antes: 50, reposo: 35, despues: 30 });
});

Deno.test('un corte no tiene reposo', () => {
  assertEquals(proponerTramos('Corte de mujer', 45), null);
  assertEquals(proponerTramos('Peinado', 30), null);
});

Deno.test('lo que suena a color pero no reposa no se toca', () => {
  for (const n of ['Tinte de cejas', 'Tinte de pestañas', 'Esmaltado color', 'Manicura color', 'Color de barba', 'Asesoría de color', 'Uñas de color']) {
    assertEquals(proponerTramos(n, 60), null, n);
  }
});

Deno.test('«una» dentro de otra palabra no apaga el reposo', () => {
  assertEquals(proponerTramos('Mechas Luna', 120) !== null, true);
});

Deno.test('una duracion imposible para ese servicio no se reparte', () => {
  assertEquals(proponerTramos('Mechas', 30), null);
});

Deno.test('las tildes y mayusculas dan igual', () => {
  assertEquals(proponerTramos('DECOLORACIÓN', 120) !== null, true);
  assertEquals(proponerTramos('tinte raiz', 75) !== null, true);
});

Deno.test('la secuencia de la IA manda sobre los dos numeros', () => {
  const t = propuestaATramos({
    id: 'x', duracion_activa_min: 99, duracion_espera_min: 99,
    fases: [{ tipo: 'activa', min: 25 }, { tipo: 'reposo', min: 35 }, { tipo: 'activa', min: 15 }],
  }, 75);
  assertEquals(t, { antes: 25, reposo: 35, despues: 15 });
});

Deno.test('los tramos de la IA nunca alargan la cita', () => {
  const t = propuestaATramos({ id: 'x', duracion_activa_min: 30, duracion_espera_min: 40 }, 90);
  assertEquals(t, { antes: 30, reposo: 40, despues: 20 });
  assertEquals(propuestaATramos({ id: 'x', duracion_activa_min: 60, duracion_espera_min: 60 }, 90), null);
});

Deno.test('sin reposo la IA no propone tramos', () => {
  assertEquals(propuestaATramos({ id: 'x', duracion_activa_min: 30, duracion_espera_min: 0 }, 30), null);
});

Deno.test('las columnas suman la duracion: es lo que usa el portal para el hueco', () => {
  const s = conTramos(servicioNuevo({ nombre: 'Tinte', minutos: 75 }), { antes: 25, reposo: 35, despues: 15 }, 'plantilla');
  assertEquals(columnasDuracion(s), { duracion_activa_min: 25, duracion_espera_min: 35, duracion_activa_extra_min: 15 });
  assertEquals(columnasDuracion(servicioNuevo({ nombre: 'Corte', minutos: 30 })), {
    duracion_activa_min: 30, duracion_espera_min: 0, duracion_activa_extra_min: 0,
  });
});
