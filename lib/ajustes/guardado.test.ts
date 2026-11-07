// Ejecutar: deno test --allow-read --allow-env --sloppy-imports --no-check lib/ajustes/guardado.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { ColaDeGuardado } from './guardado';

function falsoServidor(inicial: Record<string, unknown> | null = {}) {
  const s = {
    fila: inicial,
    portal: {} as Record<string, unknown>,
    lecturas: 0,
    escrituras: [] as Record<string, unknown>[],
    fallar: false,
    destinos: {
      leerConfig: async () => { s.lecturas++; return s.fila; },
      escribirConfig: async (config: Record<string, unknown>) => {
        if (s.fallar) throw new Error('sin red');
        // Una espera real: sin ella, dos guardados nunca se cruzarian y el test no probaria nada.
        await new Promise((r) => setTimeout(r, 5));
        s.fila = config;
        s.escrituras.push(config);
      },
      escribirPortal: async (cambios: Record<string, unknown>) => {
        if (s.fallar) throw new Error('sin red');
        Object.assign(s.portal, cambios);
      },
    },
  };
  return s;
}

Deno.test('solo escribe lo tocado', async () => {
  const s = falsoServidor({ notifRecordatorioHoras: 48 });
  const cola = new ColaDeGuardado(s.destinos);
  cola.anotarConfig({ notifResenaActiva: false });
  await cola.vaciar();
  assertEquals(s.fila, { notifRecordatorioHoras: 48, notifResenaActiva: false });
  assert(!('confirmacionModo' in (s.fila ?? {})));
});

Deno.test('relee la fila: conserva lo que otra pantalla escribio despues de abrir Ajustes', async () => {
  const s = falsoServidor({ a: 1 });
  const cola = new ColaDeGuardado(s.destinos);
  s.fila = { a: 1, bienvenidaVista: true };
  cola.anotarConfig({ b: 2 });
  await cola.vaciar();
  assertEquals(s.fila, { a: 1, bienvenidaVista: true, b: 2 });
});

Deno.test('dos guardados seguidos no se pisan', async () => {
  const s = falsoServidor({});
  const cola = new ColaDeGuardado(s.destinos);
  cola.anotarConfig({ a: 1 });
  const primero = cola.vaciar();
  cola.anotarConfig({ b: 2 });
  const segundo = cola.vaciar();
  await Promise.all([primero, segundo]);
  assertEquals(s.fila, { a: 1, b: 2 });
  assertEquals(s.escrituras.length, 2);
});

Deno.test('sin nada pendiente no toca el servidor', async () => {
  const s = falsoServidor({});
  await new ColaDeGuardado(s.destinos).vaciar();
  assertEquals(s.lecturas, 0);
});

Deno.test('si falla no se pierde nada y reintentar lo manda', async () => {
  const s = falsoServidor({});
  const fallos: unknown[] = [];
  const cola = new ColaDeGuardado(s.destinos, { alFallar: (e) => fallos.push(e) });
  s.fallar = true;
  cola.anotarConfig({ a: 1 });
  cola.anotarPortal({ web: 'x' });
  await cola.vaciar();
  assertEquals(fallos.length, 1);
  assert(cola.hayPendientes());
  s.fallar = false;
  await cola.vaciar();
  assertEquals(s.fila, { a: 1 });
  assertEquals(s.portal, { web: 'x' });
  assertEquals(cola.hayPendientes(), false);
});

Deno.test('lo tocado mientras fallaba manda sobre lo que se reintenta', async () => {
  const s = falsoServidor({});
  const cola = new ColaDeGuardado(s.destinos);
  s.fallar = true;
  cola.anotarConfig({ a: 1 });
  const envio = cola.vaciar();
  cola.anotarConfig({ a: 2 });
  await envio;
  s.fallar = false;
  await cola.vaciar();
  assertEquals(s.fila, { a: 2 });
});

Deno.test('avisa de empezar y de terminar', async () => {
  const s = falsoServidor({});
  const eventos: string[] = [];
  const cola = new ColaDeGuardado(s.destinos, { alEmpezar: () => eventos.push('empieza'), alTerminar: () => eventos.push('termina') });
  cola.anotarConfig({ a: 1 });
  await cola.vaciar();
  assertEquals(eventos, ['empieza', 'termina']);
});

Deno.test('una vez descartado no hay nada que escribir', async () => {
  const s = falsoServidor({});
  const cola = new ColaDeGuardado(s.destinos);
  cola.anotarConfig({ a: 1 });
  cola.descartar();
  await cola.vaciar();
  assertEquals(s.escrituras.length, 0);
});
