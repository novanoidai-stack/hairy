import { assertEquals, assertMatch } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { fijarPerfil, perfilPorDefecto } from '../negocio/perfil.ts';
import { contarEsperan } from './claves.ts';
import { ejemploBarberia, ejemploBarbero } from './ejemplo.ts';
import {
  comoVa, cuandoSePaga, cuotaParaBarberia, cuotaParaBarbero, dia, enlaceDePago, enlaceParaPedir, espera, fraseDe, porZona, precioCuota,
  type BarberoDeLaRed, type Condiciones, type Cuota,
} from './red.ts';

fijarPerfil(perfilPorDefecto('barberia'));

const COND: Condiciones = { nombre: 'Barbería', cuota_cents: 2900, cuota_desde_cliente: 3, prueba_cents: 4900, normas: null };
const cuota = (c: Partial<Cuota>): Cuota => ({ estado: 'gratis', empieza: null, paga_desde: null, corta_el: null, ...c });
const barbero = (b: Partial<BarberoDeLaRed>): BarberoDeLaRed => ({ ...ejemploBarberia().barberos[2], ...b });
// El espacio de «29 €» es duro: se compara como lo leeria una persona.
const leido = (t: string) => t.replace(/\s/g, ' ');

Deno.test('la cuota se dice con su IVA y desde cuando', () => {
  assertEquals(leido(precioCuota(2900)), '29 € al mes + IVA');
  assertEquals(precioCuota(0), 'Sin cuota');
  assertEquals(cuandoSePaga(COND), 'Gratis hasta que la red te traiga 3 clientes nuevos.');
  assertEquals(cuandoSePaga({ ...COND, cuota_desde_cliente: 1 }), 'Gratis hasta que la red te traiga 1 cliente nuevo.');
  assertEquals(cuandoSePaga({ ...COND, cuota_desde_cliente: 0 }), 'Se paga desde que tienes el sello.');
  assertEquals(cuandoSePaga({ ...COND, cuota_cents: 0 }), 'No se paga cuota.');
});

Deno.test('un dia sin hora no se corre al anterior', () => {
  assertEquals(dia('2027-01-14'), '14 de enero');
  assertEquals(dia(null), '');
  assertEquals(dia('no es una fecha'), '');
});

Deno.test('cada estado de la cuota se cuenta a los dos lados', () => {
  assertEquals(cuotaParaBarberia(cuota({}), 2, COND), 'Gratis: lleva 2 de 3 clientes nuevos');
  assertEquals(cuotaParaBarberia(cuota({ estado: 'toca', empieza: '2027-02-03' }), 3, COND), 'Le toca pagar desde el 3 de febrero');
  assertEquals(cuotaParaBarberia(cuota({ estado: 'sin_pagar', corta_el: '2027-03-01' }), 5, COND), 'No ha pagado. Deja de salir el 1 de marzo');
  assertEquals(leido(cuotaParaBarbero(cuota({ estado: 'toca' }), 3, COND)), 'Ya te ha traído 3 clientes nuevos. Desde ahora son 29 € al mes + IVA.');
  assertMatch(cuotaParaBarbero(cuota({ estado: 'sin_pagar', corta_el: '2027-03-01' }), 5, COND), /dejas de salir en la página el 1 de marzo/);
});

Deno.test('la lista dice por que alguien no sale', () => {
  assertEquals(comoVa(barbero({ sale: true })), 'Sale en la página');
  assertEquals(comoVa(barbero({ sale: false, visible: false })), 'Ha elegido no salir');
  assertEquals(comoVa(barbero({ sale: false, falta: ['horario'] })), 'No sale: le falta poner su horario');
  assertEquals(comoVa(barbero({ sale: false, falta: ['zona', 'horario', 'servicio'] })), 'No sale: le falta decir a qué códigos postales va y 2 cosas más');
  assertEquals(comoVa(barbero({ sale: false, falta: [], cuota: cuota({ estado: 'sin_pagar' }) })), 'No sale: no ha pagado');
});

Deno.test('esperan respuesta quien pide entrar y quien pide la prueba', () => {
  assertEquals(ejemploBarberia().barberos.filter(espera).map((b) => b.id), ['e1', 'e2']);
  assertEquals(espera({ estado: 'formacion', prueba_pedida_en: null }), false);
});

Deno.test('los avisos se juntan por codigo postal, primero donde mas gente espera', () => {
  assertEquals(porZona(ejemploBarberia().avisos).map((z) => [z.cp, z.pendientes]), [['28041', 2], ['28053', 1]]);
  assertEquals(porZona([]), []);
});

Deno.test('el enlace de pago solo puede ser https, y en Stripe lleva el correo', () => {
  assertEquals(enlaceDePago('https://buy.stripe.com/abc', 'a@b.es'), 'https://buy.stripe.com/abc?prefilled_email=a%40b.es');
  assertEquals(enlaceDePago('https://otra.es/pagar', 'a@b.es'), 'https://otra.es/pagar');
  assertEquals(enlaceDePago('javascript:alert(1)', 'a@b.es'), null);
  assertEquals(enlaceDePago('no es un enlace', null), null);
  assertEquals(enlaceDePago(null, 'a@b.es'), null);
});

Deno.test('se pide barbero en la web de quien da el sello, y si no la tiene en la de todos', () => {
  const pedir = (marca: Parameters<typeof enlaceParaPedir>[1], cp?: string) => enlaceParaPedir('https://www.mechaa.es', marca, cp);
  assertEquals(pedir(null, '28021'), 'https://www.mechaa.es/barberos-a-domicilio?cp=28021');
  assertEquals(pedir({ slug: 'x', dominio: null }), 'https://www.mechaa.es/barberos-a-domicilio');
  assertEquals(pedir({ slug: 'x', dominio: 'x.mechaa.es' }, '28021'), 'https://x.mechaa.es/domicilio?cp=28021');
  // Aun sin nadie que vaya: alli se apunta quien quiera el aviso.
  assertEquals(pedir({ slug: 'x', dominio: 'x.mechaa.es', paginas: { domicilio: false } }), 'https://x.mechaa.es/domicilio');
});

Deno.test('los fallos del servidor se leen, y lo que no es de la red se deja a los demas', () => {
  assertEquals(fraseDe({ message: 'red_sin_sitio' }), 'Has llegado al máximo de barberos. Escríbenos y lo ampliamos.');
  assertEquals(fraseDe({ message: 'permission denied' }), null);
  assertEquals(fraseDe(null), null);
});

Deno.test('el ejemplo ensena cada caso: esperar, pagar, tocar y faltar algo', () => {
  const b = ejemploBarberia();
  assertEquals(new Set(b.barberos.map((x) => x.cuota.estado)), new Set(['gratis', 'paga', 'toca']));
  assertEquals(b.red.pagan, b.barberos.filter((x) => x.cuota.estado === 'paga').length);
  assertEquals(b.red.pagan_cents, b.red.pagan * b.red.cuota_cents);
  const mio = ejemploBarbero();
  assertEquals(mio.cuota.clientes, mio.reservas.filter((r) => r.de_la_red && r.estado === 'completada').length);
});

Deno.test('Salon avisa de cuantos esperan, y calla si no espera nadie', () => {
  assertEquals(contarEsperan({ papel: 'barberia', esperan: 1 }), '1 barbero espera tu respuesta');
  assertEquals(contarEsperan({ papel: 'barberia', esperan: 2 }), '2 barberos esperan tu respuesta');
  assertEquals(contarEsperan({ papel: 'barbero' }), null);
  assertEquals(contarEsperan(null), null);
});
