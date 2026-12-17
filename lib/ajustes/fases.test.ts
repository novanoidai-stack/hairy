// Ejecutar: deno test --allow-read --allow-env --sloppy-imports --no-check lib/ajustes/fases.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  desajusteDeServicio, duracionesDeFases, faseNueva, fasesDeServicio, fasesParaGuardar, mismaSecuencia, problemaDeFases,
  reposoDeFases, siguienteTipo, totalDeFases, type Fase,
} from './fases';

const a = (min: number, etiqueta?: string): Fase => ({ tipo: 'activa', min, ...(etiqueta ? { etiqueta } : {}) });
const r = (min: number, etiqueta?: string): Fase => ({ tipo: 'reposo', min, ...(etiqueta ? { etiqueta } : {}) });

Deno.test('sin plantilla, la secuencia sale de los tres tiempos', () => {
  assertEquals(fasesDeServicio({ duracion_activa_min: 30 }), [a(30)]);
  assertEquals(fasesDeServicio({ duracion_activa_min: 20, duracion_espera_min: 35 }), [a(20), r(35)]);
  assertEquals(fasesDeServicio({ duracion_activa_min: 20, duracion_espera_min: 35, duracion_activa_extra_min: 15 }), [a(20), r(35), a(15)]);
});

Deno.test('sin reposo, activa y extra son un solo tramo', () => {
  assertEquals(fasesDeServicio({ duracion_activa_min: 20, duracion_activa_extra_min: 10 }), [a(30)]);
});

Deno.test('si hay plantilla manda ella, aunque los numeros digan otra cosa', () => {
  const fases = [a(10, 'Aplicar'), r(30, 'Exposición'), a(5), r(10), a(20, 'Peinar')];
  assertEquals(fasesDeServicio({ duracion_activa_min: 99, duracion_espera_min: 1, fases }), fases);
});

Deno.test('una plantilla ilegible no rompe: vuelve a los tres tiempos', () => {
  assertEquals(fasesDeServicio({ duracion_activa_min: 30, fases: 'no' }), [a(30)]);
  assertEquals(fasesDeServicio({ duracion_activa_min: 30, fases: [] }), [a(30)]);
  assertEquals(fasesDeServicio({ duracion_activa_min: 30, fases: [{ tipo: 'raro', min: 5 }, null] }), [a(30)]);
});

Deno.test('conserva el puesto de cada fase', () => {
  const con = [{ tipo: 'activa', min: 10, recurso_tipo: 'lavacabezas' }];
  assertEquals(fasesDeServicio({ fases: con })[0].recurso_tipo, 'lavacabezas');
});

Deno.test('los tres tiempos se derivan como en el servidor: espera es el primer reposo', () => {
  assertEquals(duracionesDeFases([a(30)]), { duracion_activa_min: 30, duracion_espera_min: 0, duracion_activa_extra_min: 0 });
  assertEquals(duracionesDeFases([a(20), r(35)]), { duracion_activa_min: 20, duracion_espera_min: 35, duracion_activa_extra_min: 0 });
  assertEquals(duracionesDeFases([a(10), r(30), a(5), r(10), a(20)]), { duracion_activa_min: 10, duracion_espera_min: 30, duracion_activa_extra_min: 35 });
});

Deno.test('lo derivado suma la duracion real de la cita', () => {
  for (const fases of [[a(30)], [a(20), r(35)], [a(10), r(30), a(5), r(10), a(20)], [a(5), a(10), r(5), { tipo: 'transicion' as const, min: 5 }]]) {
    const d = duracionesDeFases(fases);
    assertEquals(d.duracion_activa_min + d.duracion_espera_min + d.duracion_activa_extra_min, totalDeFases(fases));
  }
});

Deno.test('los reposos se suman todos para lo que queda libre', () => {
  assertEquals(reposoDeFases([a(10), r(30), a(5), r(10), a(20)]), 40);
});

Deno.test('problemaDeFases dice lo mismo que el CHECK de la tabla', () => {
  assertEquals(problemaDeFases([a(30)]), null);
  assertEquals(problemaDeFases([a(10), r(30), a(5), r(10), a(20)]), null);
  assertEquals(problemaDeFases([]), 'Añade al menos una fase.');
  assertEquals(problemaDeFases(Array.from({ length: 13 }, () => a(5))), 'Un servicio admite hasta 12 fases.');
  assertEquals(problemaDeFases([a(10), r(5), r(5)]), 'Dos reposos seguidos son uno solo: júntalos.');
  assertEquals(problemaDeFases([a(0)]), 'Cada fase va de 1 a 300 minutos.');
  assertEquals(problemaDeFases([a(301)]), 'Cada fase va de 1 a 300 minutos.');
  assertEquals(problemaDeFases([a(1.5)]), 'Cada fase va de 1 a 300 minutos.');
  assertEquals(problemaDeFases([a(300), a(300), a(1)]), 'Un servicio no puede pasar de 10 horas.');
  assertEquals(problemaDeFases([a(10, 'x'.repeat(41))]), 'El nombre de una fase no puede pasar de 40 letras.');
});

Deno.test('empezar por un reposo no tiene sentido y dejaria el tiempo activo en cero', () => {
  assertEquals(problemaDeFases([r(10), a(10)]), 'La primera fase tiene que ser de trabajo.');
});

Deno.test('una secuencia que los tres tiempos ya describen se guarda sin plantilla', () => {
  assertEquals(fasesParaGuardar([a(30)]), null);
  assertEquals(fasesParaGuardar([a(20), r(35)]), null);
  assertEquals(fasesParaGuardar([a(20), r(35), a(15)]), null);
});

Deno.test('con detalle se guarda la plantilla, limpia', () => {
  assertEquals(fasesParaGuardar([a(20, '  Aplicar '), r(35)]), [{ tipo: 'activa', min: 20, etiqueta: 'Aplicar' }, { tipo: 'reposo', min: 35 }]);
  const cinco = [a(10), r(30), a(5), r(10), a(20)];
  assertEquals(fasesParaGuardar(cinco)?.length, 5);
  assertEquals(fasesParaGuardar([{ tipo: 'activa', min: 10, recurso_tipo: 'cabina' }]), [{ tipo: 'activa', min: 10, recurso_tipo: 'cabina' }]);
});

Deno.test('mismaSecuencia ignora espacios y detecta cualquier cambio', () => {
  assert(mismaSecuencia([a(10, 'x ')], [a(10, 'x')]));
  assert(!mismaSecuencia([a(10)], [a(15)]));
  assert(!mismaSecuencia([a(10), r(5)], [a(10)]));
  assert(!mismaSecuencia([a(10)], [{ tipo: 'transicion', min: 10 }]));
});

Deno.test('detecta cuando la plantilla no suma lo que dura la cita', () => {
  // Caso real: cinco fases que suman 140 en una cita de 120.
  const fases = [a(40), r(25), a(30), r(20), a(25)];
  assertEquals(desajusteDeServicio({ duracion_activa_min: 95, duracion_espera_min: 25, duracion_activa_extra_min: 0, fases }), { cita: 120, fases: 140 });
  assertEquals(desajusteDeServicio({ duracion_activa_min: 40, duracion_espera_min: 25, duracion_activa_extra_min: 75, fases }), null);
  assertEquals(desajusteDeServicio({ duracion_activa_min: 30 }), null);
});

Deno.test('la fase nueva alterna, y el tipo da la vuelta', () => {
  assertEquals(faseNueva([a(10)]).tipo, 'reposo');
  assertEquals(faseNueva([a(10), r(5)]).tipo, 'activa');
  assertEquals(siguienteTipo('activa'), 'reposo');
  assertEquals(siguienteTipo('reposo'), 'transicion');
  assertEquals(siguienteTipo('transicion'), 'activa');
});
