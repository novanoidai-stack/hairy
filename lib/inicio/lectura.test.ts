import { assertEquals } from 'jsr:@std/assert';
import {
  encontrarPorNombre, fusionarClientas, fusionarPersonas, fusionarServicios, interpretarLectura, LIMITE_EQUIPO,
  nombresDeTexto, personaNueva, porCategoria, servicioNuevo, serviciosSinPrecio,
} from './lectura';

const HOY = '2026-11-06';

Deno.test('una foto ilegible se dice como tal, no como una lista vacia', () => {
  const r = interpretarLectura({ resumen: 'No se ve nada', servicios: [], clientes: [], profesionales: [], citas: [] }, HOY);
  assertEquals(r.estado, 'ilegible');
  assertEquals(interpretarLectura(null, HOY).estado, 'ilegible');
});

Deno.test('un precio 0 significa que la carta no lo decia', () => {
  const r = interpretarLectura({ servicios: [{ nombre: 'Corte', precio: 0, duracion_min: 30 }, { nombre: 'Peinado', precio: 20 }] }, HOY);
  assertEquals(r.servicios[0].precio, null);
  assertEquals(r.servicios[1].precio, 20);
  assertEquals(serviciosSinPrecio(r.servicios), 1);
});

Deno.test('el color llega con su reposo puesto', () => {
  const r = interpretarLectura({ servicios: [{ nombre: 'Mechas', precio: 70, duracion_min: 120 }] }, HOY);
  assertEquals((r.servicios[0].reposo ?? 0) > 0, true);
  assertEquals(r.servicios[0].reposoOrigen, 'heuristica');
  assertEquals(r.servicios[0].minutos, 120);
});

Deno.test('los datos basura no llegan a la revision', () => {
  const r = interpretarLectura({ servicios: [{ nombre: 'x' }, null, 'hola', { nombre: 'Corte', precio: 'abc', duracion_min: 9999 }] }, HOY);
  assertEquals(r.servicios.length, 1);
  assertEquals(r.servicios[0].minutos, 30);
  assertEquals(r.servicios[0].precio, null);
});

Deno.test('lo pasado se queda fuera y se cuenta', () => {
  const r = interpretarLectura({
    citas: [
      { cliente_nombre: 'Ana', servicio_nombre: 'Corte', fecha: '2026-11-07', hora_inicio: '10:00' },
      { cliente_nombre: 'Eva', servicio_nombre: 'Corte', fecha: '2026-10-01', hora_inicio: '10:00' },
    ],
  }, HOY);
  assertEquals(r.citas.length, 1);
  assertEquals(r.avisos.length, 1);
});

Deno.test('una agenda sin ficha de clientas saca las clientas de sus citas', () => {
  const r = interpretarLectura({
    clientes: [{ nombre: 'Eva Ruiz', telefono: '600111222' }],
    citas: [
      { cliente_nombre: 'Ana Gil', cliente_telefono: '600333444', servicio_nombre: 'Corte', fecha: '2026-11-07', hora_inicio: '10:00' },
      { cliente_nombre: 'Eva Ruiz', cliente_telefono: '600111222', servicio_nombre: 'Corte', fecha: '2026-11-07', hora_inicio: '11:00' },
    ],
  }, HOY);
  assertEquals(r.clientas.map((c) => c.nombre), ['Eva Ruiz', 'Ana Gil']);
  assertEquals(r.clientas[1].telefono, '+34600333444');
});

Deno.test('los repetidos se quitan sin mirar tildes', () => {
  const r = interpretarLectura({ servicios: [{ nombre: 'Tinte raíz', precio: 30 }, { nombre: 'TINTE RAIZ', precio: 31 }] }, HOY);
  assertEquals(r.servicios.length, 1);
});

Deno.test('lo escrito a mano gana a lo leido', () => {
  const a = [servicioNuevo({ nombre: 'Corte', precio: 20 })];
  const r = fusionarServicios(a, [servicioNuevo({ nombre: 'corte', precio: 99 }), servicioNuevo({ nombre: 'Peinado', precio: 15 })]);
  assertEquals(r.map((s) => s.precio), [20, 15]);
});

Deno.test('una clienta con el mismo telefono no entra dos veces', () => {
  const r = interpretarLectura({ clientes: [{ nombre: 'Eva', telefono: '600111222' }] }, HOY);
  const s = interpretarLectura({ clientes: [{ nombre: 'Eva Ruiz', telefono: '600 111 222' }] }, HOY);
  assertEquals(fusionarClientas(r.clientas, s.clientas).length, 1);
});

Deno.test('los nombres se pegan como salen de un grupo de WhatsApp', () => {
  assertEquals(nombresDeTexto('Ana, Marta y Luis'), ['Ana', 'Marta', 'Luis']);
  assertEquals(nombresDeTexto('1. Ana\n2. Marta\n- Luis\n'), ['Ana', 'Marta', 'Luis']);
});

Deno.test('no entran mas personas de las que admite la agenda', () => {
  const quince = Array.from({ length: LIMITE_EQUIPO }, (_, i) => personaNueva(`Persona ${i}`));
  assertEquals(fusionarPersonas(quince, ['Una mas']).length, LIMITE_EQUIPO);
  assertEquals(fusionarPersonas([personaNueva('Ana')], ['ana', 'Eva']).map((p) => p.nombre), ['Ana', 'Eva']);
});

Deno.test('la carta se agrupa y lo que no se ha clasificado va al final', () => {
  const g = porCategoria([
    servicioNuevo({ nombre: 'A', categoria: 'General' }),
    servicioNuevo({ nombre: 'B', categoria: 'Color' }),
    servicioNuevo({ nombre: 'C', categoria: 'Color' }),
  ]);
  assertEquals(g.map((x) => x.categoria), ['Color', 'General']);
});

Deno.test('una cita encuentra su servicio aunque se escriba distinto', () => {
  const lista = [servicioNuevo({ nombre: 'Tinte de raíz' }), servicioNuevo({ nombre: 'Corte de mujer' })];
  assertEquals(encontrarPorNombre(lista, 'TINTE')?.nombre, 'Tinte de raíz');
  assertEquals(encontrarPorNombre(lista, 'corte de mujer')?.nombre, 'Corte de mujer');
  assertEquals(encontrarPorNombre(lista, 'Masaje'), null);
  assertEquals(encontrarPorNombre(lista, ''), null);
});
