import { assertEquals } from 'jsr:@std/assert';
import { decidirInicio, haContestadoAlgo, motivoEsDefinitivo, pasoAnterior, pasoSiguiente, type DatosDecision } from './decidir';
import { borradorVacio } from './borrador';

const nuevo: DatosDecision = {
  esDemo: false, negocioId: 'salon_1', rol: 'owner', conAcceso: true, nucleoListo: false, bienvenidaVista: false, estado: null,
};

Deno.test('una cuenta nueva lo ve', () => {
  assertEquals(decidirInicio(nuevo), { ver: true });
});

Deno.test('la demo no lo ve nunca', () => {
  assertEquals(decidirInicio({ ...nuevo, esDemo: true }), { ver: false, motivo: 'demo' });
  assertEquals(decidirInicio({ ...nuevo, negocioId: 'demo_salon_001' }), { ver: false, motivo: 'demo' });
  assertEquals(decidirInicio({ ...nuevo, negocioId: 'demo_salon_001', estado: 'en_curso' }), { ver: false, motivo: 'demo' });
});

Deno.test('un empleado invitado no ve lo del dueno, aunque el salon este a medias', () => {
  assertEquals(decidirInicio({ ...nuevo, rol: 'employee' }), { ver: false, motivo: 'empleado' });
  assertEquals(decidirInicio({ ...nuevo, rol: 'recepcion' }), { ver: false, motivo: 'empleado' });
  assertEquals(decidirInicio({ ...nuevo, rol: 'employee', estado: 'en_curso' }), { ver: false, motivo: 'empleado' });
  assertEquals(decidirInicio({ ...nuevo, rol: null }), { ver: false, motivo: 'empleado' });
});

Deno.test('un salon ya configurado no lo ve', () => {
  assertEquals(decidirInicio({ ...nuevo, nucleoListo: true }), { ver: false, motivo: 'configurado' });
});

Deno.test('quien ya paso por el asistente anterior no se lo encuentra otra vez', () => {
  assertEquals(decidirInicio({ ...nuevo, bienvenidaVista: true }), { ver: false, motivo: 'ya_visto' });
});

Deno.test('quien lo dejo a medias vuelve', () => {
  assertEquals(decidirInicio({ ...nuevo, estado: 'en_curso' }), { ver: true });
  assertEquals(decidirInicio({ ...nuevo, estado: 'en_curso', nucleoListo: true }), { ver: true });
  assertEquals(decidirInicio({ ...nuevo, estado: 'en_curso', bienvenidaVista: true }), { ver: true });
});

Deno.test('terminado es para siempre', () => {
  assertEquals(decidirInicio({ ...nuevo, estado: 'terminado' }), { ver: false, motivo: 'terminado' });
});

Deno.test('sin prueba ni suscripcion no se empieza nada que no se va a poder guardar', () => {
  assertEquals(decidirInicio({ ...nuevo, conAcceso: false }), { ver: false, motivo: 'sin_acceso' });
});

Deno.test('lo que puede cambiar no se recuerda', () => {
  assertEquals(motivoEsDefinitivo('terminado'), true);
  assertEquals(motivoEsDefinitivo('sin_acceso'), false);
  assertEquals(motivoEsDefinitivo('demo'), false);
});

Deno.test('los pasos van en orden y no se salen', () => {
  assertEquals(pasoSiguiente('salon'), 'equipo');
  assertEquals(pasoSiguiente('clientas'), null);
  assertEquals(pasoAnterior('salon'), null);
});

Deno.test('un borrador recien nacido no es «volver»', () => {
  assertEquals(haContestadoAlgo(borradorVacio()), false);
  assertEquals(haContestadoAlgo({ ...borradorVacio(), paso: 'horario' }), true);
});
