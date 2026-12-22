// Ejecutar: deno test --no-check --sloppy-imports lib/portal/club.test.ts
import { assert, assertAlmostEquals, assertEquals, assertMatch } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  alNoAbrir, anguloDe, boteSiAcierta, casillasGanadoras, colorDe, crearTurno, diasHasta, elegirAcceso, EN_EL_HUECO, EN_LA_PISTA, enEspera,
  estadoPremio, frenoAlPoner, frenoDe, gananciaMaxima, guardarPendiente, leerPendiente, lineasDe, maximoPosible, multiplicador, nuevaClave,
  olvidarPendiente, paga, pendienteVivo, pestanasDe, premioDe, proximoPremio, RUEDA, saldoAlDescubrir, sinAlmohadilla, totalDe, trazarGiro,
  type EstadoClub, type Movimiento, type Pendiente, type Premio,
} from './club.ts';
import { svgConTamano } from './svg.ts';
import { EN, ES } from './textos/club.ts';

const TODAS = [
  ...RUEDA.map((n) => `N${n}`), 'D1', 'D2', 'D3', 'C1', 'C2', 'C3', 'rojo', 'negro', 'par', 'impar', 'bajo', 'alto',
];

// Escrita como en la base de datos (club_ruleta_paga), para que las dos cuentas se comparen de verdad.
function pagaSegunElServidor(casilla: string, n: number): number {
  const rojos = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
  if (/^N[0-9]{1,2}$/.test(casilla)) return Number(casilla.slice(1)) === n ? 36 : 0;
  if (n === 0) return 0;
  if (/^D[1-3]$/.test(casilla)) return Math.ceil(n / 12) === Number(casilla[1]) ? 3 : 0;
  if (/^C[1-3]$/.test(casilla)) return ((n - 1) % 3) + 1 === Number(casilla[1]) ? 3 : 0;
  switch (casilla) {
    case 'rojo': return rojos.includes(n) ? 2 : 0;
    case 'negro': return rojos.includes(n) ? 0 : 2;
    case 'par': return n % 2 === 0 ? 2 : 0;
    case 'impar': return n % 2 === 1 ? 2 : 0;
    case 'bajo': return n <= 18 ? 2 : 0;
    case 'alto': return n >= 19 ? 2 : 0;
    default: return 0;
  }
}

Deno.test('ruleta: cada casilla paga lo mismo que en el servidor', () => {
  for (const casilla of TODAS) for (const n of RUEDA) assertEquals(paga(casilla, n), pagaSegunElServidor(casilla, n), `${casilla} con el ${n}`);
  assertEquals(paga('inventada', 7), 0);
});

Deno.test('ruleta: la rueda tiene los 37 numeros una vez y alterna rojo y negro', () => {
  assertEquals([...RUEDA].sort((a, b) => a - b), Array.from({ length: 37 }, (_, i) => i));
  assertEquals(RUEDA.filter((n) => colorDe(n) === 'rojo').length, 18);
  for (let i = 1; i < 36; i++) assert(colorDe(RUEDA[i]) !== colorDe(RUEDA[i + 1]), `el ${RUEDA[i]} y el ${RUEDA[i + 1]}`);
});

Deno.test('ruleta: en cualquier casilla la casa se queda un 2,7 %', () => {
  for (const casilla of TODAS) {
    const devuelto = RUEDA.reduce((s, n) => s + paga(casilla, n), 0);
    assertEquals(devuelto, 36, casilla);
  }
});

Deno.test('ruleta: lo que se puede ganar es el mejor numero, no la suma de todo', () => {
  assertEquals(maximoPosible({ rojo: 20 }), 40);
  assertEquals(maximoPosible({ rojo: 20, negro: 20 }), 40);
  // El 17 es negro e impar, de la segunda docena y de la segunda columna.
  assertEquals(maximoPosible({ N17: 20, D2: 10, negro: 10 }), 20 * 36 + 10 * 3 + 10 * 2);
  assertEquals(maximoPosible({ N0: 5, rojo: 50 }), 180);
  assertEquals(totalDe({ N17: 20, D2: 10, negro: 10 }), 40);
  assertEquals(premioDe({ N17: 20, D2: 10, rojo: 10 }, 0), 0);
});

Deno.test('ruleta: lo que se puede ganar no cuenta lo apostado', () => {
  assertEquals(gananciaMaxima({ rojo: 10 }), 10);
  assertEquals(gananciaMaxima({ N17: 10 }), 350);
  // Con rojo y el 4, lo mejor es el 4: 360 fichas de las que 20 ya eran suyas.
  assertEquals(gananciaMaxima({ rojo: 10, N4: 10 }), 340);
  // Cubriendolo casi todo no se gana con ningun numero, y no se promete nada.
  assertEquals(gananciaMaxima({ rojo: 10, negro: 10 }), 0);
});

Deno.test('ruleta: se iluminan justo las casillas que pagan', () => {
  for (const n of RUEDA) assertEquals(new Set(casillasGanadoras(n)), new Set(TODAS.filter((c) => paga(c, n) > 0)), `con el ${n}`);
  assertEquals(casillasGanadoras(0), ['N0']);
  assertEquals(casillasGanadoras(33).length, 6);
});

Deno.test('ruleta: los topes frenan antes de girar', () => {
  const mesa = { tope_tirada: 100, tope_numero: 20, tope_dia: 1000, ganado_hoy: 0 };
  assertEquals(frenoAlPoner({}, 'N17', 20, 500, mesa), null);
  assertEquals(frenoAlPoner({ N17: 20 }, 'N17', 5, 500, mesa), 'tope_numero');
  assertEquals(frenoAlPoner({ rojo: 95 }, 'negro', 5, 500, mesa), null);
  assertEquals(frenoAlPoner({ rojo: 95 }, 'negro', 10, 500, mesa), 'tope_tirada');
  assertEquals(frenoAlPoner({ rojo: 45 }, 'negro', 10, 50, mesa), 'saldo');
  assertEquals(frenoAlPoner({}, 'rojo', 5, 500, { ...mesa, ganado_hoy: 1000 }), 'tope_dia');
  // Repetir la ultima cuando ya no llega.
  assertEquals(frenoDe({ rojo: 50, N5: 10 }, 40, mesa), 'saldo');
  assertEquals(frenoDe({ rojo: 50, N5: 10 }, 60, mesa), null);
});

const vuelta = (a: number) => ((a % 360) + 360) % 360;

Deno.test('giro: la bola acaba en el hueco del numero, salga de donde salga', () => {
  for (const numero of RUEDA) {
    for (const ms of [0, 137, 1290, 8803]) {
      const desde = enEspera({ rueda: 41, bola: 250, radio: EN_LA_PISTA }, ms);
      const giro = trazarGiro(numero, desde);
      const fin = giro.en(giro.duracion);
      const falta = vuelta(fin.bola - fin.rueda - anguloDe(numero));
      assertAlmostEquals(Math.min(falta, 360 - falta), 0, 1e-6, `el ${numero} a los ${ms}`);
      assertEquals(fin.radio, EN_EL_HUECO);
    }
  }
});

Deno.test('giro: no da saltos, ni al llegar la respuesta ni al caer la bola', () => {
  for (const numero of [0, 17, 26, 32]) {
    const desde = enEspera({ rueda: 0, bola: 0, radio: EN_LA_PISTA }, 730);
    const giro = trazarGiro(numero, desde);
    assertEquals(giro.en(0), desde);
    let antes = giro.en(0);
    for (let ms = 4; ms <= giro.duracion; ms += 4) {
      const p = giro.en(ms);
      assert(Math.abs(p.bola - antes.bola) < 4, `la bola salta a los ${ms} con el ${numero}`);
      assert(Math.abs(p.rueda - antes.rueda) < 1.2, `la rueda salta a los ${ms}`);
      assert(Math.abs(p.radio - antes.radio) < 0.6, `la bola cambia de sitio a los ${ms}`);
      assert(p.radio >= EN_EL_HUECO - 1e-9 && p.radio <= EN_LA_PISTA + 1.5);
      antes = p;
    }
  }
});

Deno.test('giro: los golpes van en orden y dentro del giro', () => {
  const giro = trazarGiro(8, { rueda: 0, bola: 0, radio: EN_LA_PISTA });
  const ms = giro.golpes.map((g) => g.ms);
  assertEquals(ms, [...ms].sort((a, b) => a - b));
  assert(ms[0] > 0 && ms[ms.length - 1] < giro.duracion);
  for (const g of giro.golpes) assertAlmostEquals(giro.en(g.ms).radio, EN_EL_HUECO, 1e-6);
});

Deno.test('cartas: el multiplicador es el del servidor, sin errores de decimales', () => {
  // trunc(0.96 * 13 / n, 2) para n de 1 a 12, calculado con numeric en la base de datos.
  const porBuenas = [12.48, 6.24, 4.16, 3.12, 2.49, 2.08, 1.78, 1.56, 1.38, 1.24, 1.13, 1.04];
  for (let n = 1; n <= 12; n++) {
    assertEquals(multiplicador(13 - n, 'mayor'), porBuenas[n - 1]);
    assertEquals(multiplicador(n + 1, 'menor'), porBuenas[n - 1]);
  }
  assertEquals(multiplicador(13, 'mayor'), 0);
  assertEquals(multiplicador(1, 'menor'), 0);
});

Deno.test('cartas: acertar nunca regala de media', () => {
  for (let c = 1; c <= 13; c++) {
    assert((multiplicador(c, 'mayor') * (13 - c)) / 13 <= 0.96 + 1e-9);
    assert((multiplicador(c, 'menor') * (c - 1)) / 13 <= 0.96 + 1e-9);
  }
});

Deno.test('cartas: el bote se redondea hacia abajo y no pasa del tope del dia', () => {
  assertEquals(boteSiAcierta(20, 11, 'mayor', 1000), 124);
  assertEquals(boteSiAcierta(25, 4, 'mayor', 1000), 34);
  assertEquals(boteSiAcierta(100, 12, 'mayor', 1000), 1000);
  assertEquals(boteSiAcierta(5, 1, 'mayor', 1000), 5);
});

const premio = (p: Partial<Premio>): Premio => ({
  id: 'x', nombre: 'Algo', detalle: null, tipo: 'otro', fichas: 100, por_persona: 1, llevas: 0, al_mes: null, quedan: null, ...p,
});

Deno.test('premios: primero lo que no se arregla juntando fichas', () => {
  assertEquals(estadoPremio(premio({}), 100), 'puede');
  assertEquals(estadoPremio(premio({}), 99), 'faltan');
  assertEquals(estadoPremio(premio({ llevas: 1 }), 0), 'llevado');
  assertEquals(estadoPremio(premio({ al_mes: 10, quedan: 0 }), 500), 'agotado');
  assertEquals(estadoPremio(premio({ por_persona: 2, llevas: 1, al_mes: 10, quedan: 1 }), 500), 'puede');
});

Deno.test('premios: el proximo es el mas barato al que no llega, y no uno agotado', () => {
  const lista = [premio({ id: 'a', fichas: 100 }), premio({ id: 'b', fichas: 300, al_mes: 5, quedan: 0 }), premio({ id: 'd', fichas: 900 }), premio({ id: 'c', fichas: 600 })];
  assertEquals(proximoPremio(lista, 150)?.id, 'c');
  assertEquals(proximoPremio(lista, 20)?.id, 'a');
  assertEquals(proximoPremio(lista, 5000), null);
  assertEquals(proximoPremio([], 0), null);
});

const estado = (e: Partial<EstadoClub>) => ({
  gana: { sobres: false }, premios: [], vales: [], sobres: [], coleccion: null, mesa: null, sin_mesa: null, ...e,
}) as unknown as EstadoClub;

Deno.test('pestanas: solo las que existen para esa persona', () => {
  assertEquals(pestanasDe(estado({})), ['inicio']);
  // La mesa le dice que hacer a quien no se ha confirmado, y a un menor no se le nombra.
  assertEquals(pestanasDe(estado({ sin_mesa: 'sin_confirmar' })), ['inicio', 'mesa']);
  assertEquals(pestanasDe(estado({ premios: [premio({})], sobres: [{ id: 's', caduca: '' }] })), ['inicio', 'sobres', 'premios']);
  assertEquals(pestanasDe(estado({ mesa: {} as EstadoClub['mesa'], gana: { sobres: true } as EstadoClub['gana'], premios: [premio({})] })), ['inicio', 'mesa', 'sobres', 'premios']);
});

Deno.test('pestanas: sin sobres, la coleccion solo la ve quien ya tiene alguna carta', () => {
  // El servidor manda la coleccion en cuanto el negocio ha hecho sus cartas, tambien si aun no da sobres.
  const con = (tengo: boolean) => ({ cartas: [{ id: 'a', nombre: 'Navaja', detalle: null, imagen: null, tengo }], premio: 'Un corte' });
  assertEquals(pestanasDe(estado({ coleccion: con(false) })), ['inicio']);
  assertEquals(pestanasDe(estado({ coleccion: con(true) })), ['inicio', 'sobres']);
  assertEquals(pestanasDe(estado({ coleccion: con(false), gana: { sobres: true } as EstadoClub['gana'] })), ['inicio', 'sobres']);
});

const mov = (motivo: string, fichas: number, cuando: string, nota: string | null = null): Movimiento => ({ motivo, fichas, cuando, nota });

Deno.test('movimientos: las jugadas seguidas del mismo dia van en una linea', () => {
  const lineas = lineasDe([
    mov('mesa', -20, '2026-12-22T18:03:00Z'), mov('mesa', 700, '2026-12-22T18:02:00Z'), mov('mesa', -20, '2026-12-22T18:01:00Z'),
    mov('canje', -100, '2026-12-22T17:00:00Z', 'Un refresco'),
    mov('mesa', -5, '2026-12-22T16:00:00Z'), mov('mesa', -5, '2026-12-21T16:00:00Z'),
    mov('cobro', 150, '2026-12-20T10:00:00Z'), mov('cobro', 100, '2026-12-20T09:00:00Z'),
  ]);
  assertEquals(lineas.map((l) => [l.clave, l.fichas, l.veces]), [
    ['mov_mesa', 660, 3], ['mov_canje', -100, 1], ['mov_mesa', -5, 1], ['mov_mesa', -5, 1], ['mov_cobro', 150, 1], ['mov_cobro', 100, 1],
  ]);
  assertEquals(lineas[1].nota, 'Un refresco');
});

Deno.test('movimientos: el dia lo marca el reloj del local', () => {
  // Las 23:30 y las 0:30 de Madrid son dias distintos aunque en UTC sean el mismo.
  assertEquals(lineasDe([mov('mesa', 5, '2026-12-22T23:30:00Z'), mov('mesa', 5, '2026-12-22T22:30:00Z')]).length, 2);
});

Deno.test('movimientos: un motivo nuevo no rompe la lista, y todos tienen texto', () => {
  assertEquals(lineasDe([mov('lo_que_venga', 5, '2026-12-22T10:00:00Z')])[0].clave, 'mov_ajuste');
  for (const m of ['cobro', 'tienda', 'reserva', 'bienvenida', 'amigo', 'amigo_nuevo', 'codigo', 'mesa', 'cartas', 'sobre', 'canje', 'canje_devuelto', 'caducidad', 'anulacion', 'ajuste', 'fusion']) {
    const { clave } = lineasDe([mov(m, 5, '2026-12-22T10:00:00Z')])[0];
    assert(ES[clave] && EN[clave], clave);
  }
});

Deno.test('caducidad: hoy es cero, con el reloj del local', () => {
  const ahora = new Date('2026-12-22T22:30:00Z');
  assertEquals(diasHasta('2026-12-22T22:59:59Z', ahora), 0);
  assertEquals(diasHasta('2026-12-23T10:00:00Z', ahora), 1);
  assertEquals(diasHasta('2027-01-21T22:59:59Z', ahora), 30);
});

Deno.test('pendiente: se recupera la jugada reciente de esa persona, y ninguna otra', () => {
  const jugada = { tipo: 'ruleta' as const, clave: 'k', apuestas: { rojo: 5 } };
  const g = { de: 'ABCDE', cuando: 1000, jugada };
  assertEquals(pendienteVivo(g, 'ABCDE', 2000), jugada);
  assertEquals(pendienteVivo(g, 'OTRO1', 2000), null);
  assertEquals(pendienteVivo(g, 'ABCDE', 1000 + 11 * 60_000), null);
  // El reloj del movil cambiado hacia atras no la hace eterna.
  assertEquals(pendienteVivo(g, 'ABCDE', 500), null);
  for (const basura of [null, undefined, 'x', 7, {}, { de: 'ABCDE' }, { de: 'ABCDE', cuando: 1000 }]) assertEquals(pendienteVivo(basura, 'ABCDE', 2000), null);
});

/** Un almacen de mentira. `bloqueado`: como un navegador que no deja guardar nada. */
function conAlmacen(bloqueado: boolean, prueba: (guardado: Map<string, string>) => void): void {
  const guardado = new Map<string, string>();
  const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      if (bloqueado) throw new Error('bloqueado');
      return { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => guardado.set(k, v), removeItem: (k: string) => guardado.delete(k) };
    },
  });
  try {
    prueba(guardado);
  } finally {
    if (real) Object.defineProperty(globalThis, 'localStorage', real);
  }
}

const canje = (clave: string): Pendiente => ({ tipo: 'canje', clave, premio: 'p1' });
const tirada = (clave: string): Pendiente => ({ tipo: 'ruleta', clave, apuestas: { rojo: 5 } });

for (const bloqueado of [false, true]) {
  Deno.test(`pendiente: jugar a otra cosa no borra un canje sin respuesta${bloqueado ? ' (sin poder guardar nada)' : ''}`, () => {
    conAlmacen(bloqueado, () => {
      const slug = `uno-${bloqueado}`;
      guardarPendiente(slug, 'ABCDE', canje('c1'), 1000);
      guardarPendiente(slug, 'ABCDE', tirada('r1'), 2000);
      assertEquals(leerPendiente(slug, 'ABCDE', ['canje'], 3000), canje('c1'));
      // Al entrar se va a la ultima.
      assertEquals(leerPendiente(slug, 'ABCDE', undefined, 3000), tirada('r1'));
      olvidarPendiente(slug, tirada('r1'));
      assertEquals(leerPendiente(slug, 'ABCDE', undefined, 3000), canje('c1'));
      // El enlace de otra persona en el mismo movil no hereda lo de la primera, ni lo de otro negocio.
      assertEquals(leerPendiente(slug, 'OTRO1', undefined, 3000), null);
      assertEquals(leerPendiente('otro-negocio', 'ABCDE', undefined, 3000), null);
      olvidarPendiente(slug, canje('c1'));
      assertEquals(leerPendiente(slug, 'ABCDE', undefined, 3000), null);
    });
  });
}

Deno.test('pendiente: una respuesta que llega tarde no borra la jugada siguiente', () => {
  conAlmacen(false, () => {
    guardarPendiente('dos', 'ABCDE', canje('c1'), 1000);
    guardarPendiente('dos', 'ABCDE', canje('c2'), 2000);
    olvidarPendiente('dos', canje('c1'));
    assertEquals(leerPendiente('dos', 'ABCDE', ['canje'], 3000), canje('c2'));
    guardarPendiente('dos', 'ABCDE', { tipo: 'sobre', sobre: 's1' }, 1000);
    olvidarPendiente('dos', { tipo: 'sobre', sobre: 's2' });
    assertEquals(leerPendiente('dos', 'ABCDE', ['sobre'], 3000), { tipo: 'sobre', sobre: 's1' });
  });
});

/** El club, en lo que le importa a un turno: una jugada a la vez. */
function unClub() {
  const club = { jugando: false, mirado: 0 };
  const turno = () => crearTurno({
    empezar: () => (club.jugando ? false : (club.jugando = true)),
    acabar: () => {
      club.jugando = false;
    },
    mirar: () => club.mirado++,
  });
  return { club, turno };
}

Deno.test('turno: volver a pedirlo con la jugada en el aire dice que no, y al acabar se suelta', () => {
  const { club, turno } = unClub();
  const ruleta = turno();
  assert(ruleta.tomar());
  // Vuelve la red a la mitad: la ruleta intenta retomar la jugada que ya esta haciendo.
  assertEquals(ruleta.tomar(), false);
  ruleta.soltar();
  assertEquals(club.jugando, false);
  assert(ruleta.tomar());
});

Deno.test('turno: una pieza no suelta el de otra', () => {
  const { club, turno } = unClub();
  const ruleta = turno();
  const mostrador = turno();
  ruleta.tomar();
  assertEquals(mostrador.tomar(), false);
  mostrador.soltar();
  mostrador.irse();
  assertEquals(club, { jugando: true, mirado: 0 });
});

Deno.test('turno: al irse a mitad se suelta, y lo que llegue despues no se ensena pero se mira', () => {
  const { club, turno } = unClub();
  const cartas = turno();
  cartas.tomar();
  assert(cartas.sigue());
  cartas.irse();
  assertEquals(club, { jugando: false, mirado: 1 });
  assertEquals(cartas.sigue(), false);
  assertEquals(club, { jugando: false, mirado: 2 });
});

Deno.test('sobre: el saldo sube con cada carta que se vuelve, y una sola vez por carta', () => {
  const cartas = [{ fichas: 10 }, { fichas: null }, { fichas: 40 }];
  assertEquals(saldoAlDescubrir(550, cartas, []), 500);
  assertEquals(saldoAlDescubrir(550, cartas, [2]), 540);
  assertEquals(saldoAlDescubrir(550, cartas, [2, 1]), 540);
  assertEquals(saldoAlDescubrir(550, cartas, [2, 1, 0]), 550);
  assertEquals(saldoAlDescubrir(550, cartas, [0, 0, 2, 2]), 550);
});

Deno.test('acceso: el enlace de otra persona no quita el que ya habia sin preguntar', () => {
  assertEquals(elegirAcceso(null, null), { llave: null, reserva: null, preguntar: false });
  assertEquals(elegirAcceso('mia', null), { llave: 'mia', reserva: null, preguntar: false });
  assertEquals(elegirAcceso(null, 'nueva'), { llave: 'nueva', reserva: null, preguntar: false });
  assertEquals(elegirAcceso('mia', 'mia'), { llave: 'mia', reserva: null, preguntar: false });
  assertEquals(elegirAcceso('mia', 'nueva'), { llave: 'mia', reserva: 'nueva', preguntar: true });
});

Deno.test('acceso: si una llave no abre se prueba la otra, y no se da vueltas', () => {
  const duda = elegirAcceso('mia', 'nueva');
  // La suya ya no vale: lo normal es que la nueva sea la que le acaban de dar.
  assertEquals(alNoAbrir(duda, 'llave'), { llave: 'nueva', reserva: null, preguntar: false });
  // Con el club cerrado la suya sigue siendo buena, y es la que se queda si la nueva tampoco abre.
  const segunda = alNoAbrir(duda, 'cerrado')!;
  assertEquals(segunda, { llave: 'nueva', reserva: 'mia', preguntar: false });
  const tercera = alNoAbrir(segunda, 'cerrado')!;
  assertEquals(tercera, { llave: 'mia', reserva: null, preguntar: false });
  assertEquals(alNoAbrir(tercera, 'cerrado'), null);
});

Deno.test('medidas: la direccion que se manda no lleva la llave', () => {
  assertEquals(sinAlmohadilla('https://negocio.example/club?a=1#abcdef'), 'https://negocio.example/club?a=1');
  assertEquals(sinAlmohadilla('https://negocio.example/club'), 'https://negocio.example/club');
});

Deno.test('clave: tiene la forma que pide el servidor y no se repite', () => {
  const claves = Array.from({ length: 50 }, nuevaClave);
  for (const c of claves) assertMatch(c, /^[A-Za-z0-9_-]{8,60}$/);
  assertEquals(new Set(claves).size, 50);
});

Deno.test('textos: los dos idiomas piden las mismas variables, sin exclamaciones', () => {
  const variables = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const clave of Object.keys(ES) as (keyof typeof ES)[]) {
    assertEquals(variables(EN[clave]), variables(ES[clave]), clave);
    assert(!/[!¡]/.test(ES[clave] + EN[clave]), clave);
  }
});

Deno.test('imagen: un rotulo sin medidas las saca de su viewBox, y el que las trae se queda igual', () => {
  assertEquals(svgConTamano('<?xml version="1.0"?><svg xmlns="x" viewBox="0 0 2520 1168"><g/></svg>'), '<?xml version="1.0"?><svg width="2520" height="1168" xmlns="x" viewBox="0 0 2520 1168"><g/></svg>');
  const medido = '<svg width="10" height="20" viewBox="0 0 1 2"/>';
  assertEquals(svgConTamano(medido), medido);
  assertEquals(svgConTamano('<svg><g/></svg>'), '<svg><g/></svg>');
});
