import { assertEquals } from 'jsr:@std/assert';
import { borrarLocal, borradorVacio, elegirBorrador, escribirLocal, leerLocal, paraElServidor, sanearBorrador } from './borrador';
import { clientaNueva } from './lectura';

function almacen(inicial: Record<string, string> = {}) {
  const m = new Map(Object.entries(inicial));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
}

Deno.test('lo escrito se recupera tal cual', () => {
  const a = almacen();
  const b = { ...borradorVacio(), paso: 'horario' as const, actualizado: 5 };
  escribirLocal('n1', b, a);
  assertEquals(leerLocal('n1', a), b);
  assertEquals(leerLocal('otro', a), null, 'un salon no ve el borrador de otro');
  borrarLocal('n1', a);
  assertEquals(leerLocal('n1', a), null);
});

Deno.test('un borrador roto no tumba la pantalla', () => {
  assertEquals(leerLocal('n1', almacen({ 'mecha-inicio-borrador:n1': '{no es json' })), null);
  assertEquals(sanearBorrador({ version: 99, paso: 'salon' }), null);
  assertEquals(sanearBorrador(null), null);
  assertEquals(sanearBorrador({ version: 1, paso: 'salon', horario: [] })?.horario.length, 7);
});

Deno.test('sin almacen disponible no pasa nada', () => {
  const roto = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
  assertEquals(leerLocal('n1', roto), null);
  escribirLocal('n1', borradorVacio(), roto);
  borrarLocal('n1', roto);
  assertEquals(leerLocal('n1', null), null);
});

Deno.test('los datos de las clientas no viajan a la copia del servidor', () => {
  const b = { ...borradorVacio(), clientas: [clientaNueva({ nombre: 'Ana', telefono: '+34600111222' })] };
  assertEquals('clientas' in paraElServidor(b), false);
  assertEquals('citas' in paraElServidor(b), false);
});

Deno.test('manda la copia mas reciente', () => {
  const viejo = { ...borradorVacio(), actualizado: 1, paso: 'equipo' as const };
  const nuevo = { ...borradorVacio(), actualizado: 2, paso: 'horario' as const };
  assertEquals(elegirBorrador(viejo, nuevo)?.paso, 'horario');
  assertEquals(elegirBorrador(nuevo, viejo)?.paso, 'horario');
  assertEquals(elegirBorrador(null, nuevo)?.paso, 'horario');
  assertEquals(elegirBorrador(viejo, null)?.paso, 'equipo');
  assertEquals(elegirBorrador(null, null), null);
});

Deno.test('si gana la copia del servidor no se pierden las clientas de esta', () => {
  const local = { ...borradorVacio(), actualizado: 1, clientas: [clientaNueva({ nombre: 'Ana' })] };
  const remoto = { ...borradorVacio(), actualizado: 2, paso: 'clientas' as const };
  const r = elegirBorrador(local, remoto);
  assertEquals(r?.paso, 'clientas');
  assertEquals(r?.clientas.length, 1);
});
