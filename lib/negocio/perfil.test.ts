import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  enUso, fijarPerfil, mismaVoz, mismoPerfil, perfilActual, perfilDesdeConfig, perfilPorDefecto, reconciliarPerfil, usaModulo,
} from './perfil.ts';
import { voz } from './voz.ts';

Deno.test('sin nada guardado es una peluqueria con todo encendido', () => {
  const p = perfilDesdeConfig(null);
  assertEquals(p, { tipo: 'peluqueria', tratamiento: 'clientas', modulos: { color: true, fases: true, presupuestos: true, domicilio: false } });
  assertEquals(mismoPerfil(p, perfilPorDefecto()), true);
});

Deno.test('la barberia habla de clientes y nace sin color, reposos ni presupuestos', () => {
  const p = perfilDesdeConfig({ tipoSalon: 'barberia' });
  assertEquals(p.tratamiento, 'clientes');
  assertEquals(p.modulos, { color: false, fases: false, presupuestos: false, domicilio: false });
});

Deno.test('estetica y unas no pierden nada por decir que tipo de local son', () => {
  for (const tipo of ['estetica', 'unas']) {
    const p = perfilDesdeConfig({ tipoSalon: tipo });
    assertEquals(p.tratamiento, 'clientas');
    assertEquals(p.modulos, { color: true, fases: true, presupuestos: true, domicilio: false });
  }
});

Deno.test('lo que el salon elige a mano manda sobre lo de su tipo', () => {
  const p = perfilDesdeConfig({ tipoSalon: 'barberia', tratamiento: 'clientas', modulos: { color: true } });
  assertEquals(p.tratamiento, 'clientas');
  assertEquals(p.modulos, { color: true, fases: false, presupuestos: false, domicilio: false });
});

Deno.test('las citas a domicilio se encienden a mano, en cualquier tipo de local', () => {
  assertEquals(perfilDesdeConfig({ tipoSalon: 'barberia', modulos: { domicilio: true } }).modulos.domicilio, true);
  assertEquals(perfilDesdeConfig({ tipoSalon: 'peluqueria', modulos: { domicilio: true } }).modulos.domicilio, true);
  assertEquals(perfilDesdeConfig({ tipoSalon: 'estetica' }).modulos.domicilio, false);
});

Deno.test('lo que no se entiende cae al valor del tipo', () => {
  const p = perfilDesdeConfig({ tipoSalon: 'ferreteria', tratamiento: 'auto', modulos: { color: 'si', otro: false } });
  assertEquals(p, perfilPorDefecto('peluqueria'));
  assertEquals(perfilDesdeConfig({ tipoSalon: 'barberia', modulos: ['color'] }), perfilPorDefecto('barberia'));
});

Deno.test('cambiar un modulo no es cambiar de voz', () => {
  const a = perfilPorDefecto('barberia');
  const b = perfilDesdeConfig({ tipoSalon: 'barberia', modulos: { color: true } });
  assertEquals(mismaVoz(a, b), true);
  assertEquals(mismoPerfil(a, b), false);
  assertEquals(mismaVoz(a, perfilPorDefecto('peluqueria')), false);
});

Deno.test('voz elige la forma del negocio y usaModulo lee su perfil', () => {
  const antes = perfilActual();
  try {
    fijarPerfil(perfilPorDefecto('peluqueria'));
    assertEquals(voz('Sin clienta', 'Sin cliente'), 'Sin clienta');
    assertEquals(usaModulo('color'), true);
    fijarPerfil(perfilPorDefecto('barberia'));
    assertEquals(voz('Sin clienta', 'Sin cliente'), 'Sin cliente');
    assertEquals(usaModulo('color'), false);
  } finally {
    fijarPerfil(antes);
  }
});

Deno.test('fijarPerfil no deja a nadie una referencia a su propio estado', () => {
  const antes = perfilActual();
  try {
    const mio = perfilPorDefecto('barberia');
    fijarPerfil(mio);
    mio.modulos.color = true;
    assertEquals(usaModulo('color'), false);
  } finally {
    fijarPerfil(antes);
  }
});

Deno.test('reconciliar: lo de la cuenta manda y dice si hay que recargar', () => {
  fijarPerfil(perfilPorDefecto('peluqueria'));
  // Nada que cambiar.
  assertEquals(reconciliarPerfil({ tipoSalon: 'peluqueria' }), 'igual');
  assertEquals(reconciliarPerfil(null), 'igual');
  // Solo modulos: se aplica sin recargar.
  assertEquals(reconciliarPerfil({ tipoSalon: 'peluqueria', modulos: { presupuestos: false } }), 'modulos');
  assertEquals(usaModulo('presupuestos'), false);
  // Cambia el vocabulario. Aqui no hay navegador donde guardarlo, asi que NO se pide recargar:
  // recargar sin haber guardado arrancaria con lo viejo y volveria a recargar sin fin.
  assertEquals(reconciliarPerfil({ tipoSalon: 'barberia' }), 'modulos');
  assertEquals(perfilActual().tratamiento, 'clientes');
  assertEquals(usaModulo('color'), false);
  fijarPerfil(perfilPorDefecto('peluqueria'));
});

Deno.test('enUso: sin modulo vale para todos; con el, solo para quien lo usa', () => {
  fijarPerfil(perfilPorDefecto('barberia'));
  assertEquals(enUso({}), true);
  assertEquals(enUso(null), true);
  assertEquals(enUso({ modulo: 'color' }), false);
  fijarPerfil(perfilPorDefecto('peluqueria'));
  assertEquals(enUso({ modulo: 'color' }), true);
});
