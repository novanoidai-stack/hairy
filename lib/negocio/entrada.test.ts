// Quien entra desde la web encuentra el programa ya como el de su negocio, sin recargar. Lo deja
// preparado web/assets/auth.js, que va suelto y no puede importar nada de aqui: estas pruebas atan
// las dos mitades ejecutando la de la web y arrancando con lo que ha dejado la del programa.
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

type Respuesta = Record<string, unknown> | null;
const AUTH = await Deno.readTextFile(new URL('../../web/assets/auth.js', import.meta.url));

const BARBERIA = { tipoSalon: 'barberia', modulos: { domicilio: true }, marcaEnPrograma: true };
const MARCA = {
  slug: 'la-prueba', nombre: 'La Prueba', color: '#111111', logo: 'https://ejemplo.test/logo.svg',
  icono: 'https://ejemplo.test/icono.png', tema: 'oscuro', dominio: null,
};

function almacen(inicial: Record<string, string> = {}) {
  const m = new Map(Object.entries(inicial));
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
}

async function entrar({ config, guardado = {}, tarda = 0, falla = false }: {
  config: Respuesta; guardado?: Record<string, string>; tarda?: number; falla?: boolean;
}) {
  const local = almacen(guardado);
  const pedidas: string[] = [];
  const contesta = async (que: string, data: Respuesta) => {
    pedidas.push(que);
    if (tarda) await new Promise((ok) => setTimeout(ok, tarda));
    if (falla) throw new TypeError('Failed to fetch');
    return { data, error: null };
  };
  const tabla = (nombre: string) => {
    const q = {
      select: () => q,
      eq: () => q,
      maybeSingle: () => contesta(nombre, nombre === 'profiles' ? { id: 'u1', negocio_id: 'n1' } : { config }),
    };
    return q;
  };
  const cliente = {
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }), onAuthStateChange: () => ({ data: {} }) },
    from: tabla,
    rpc: (nombre: string) => contesta(nombre, MARCA),
  };
  const location = { search: '', href: '', pathname: '/acceso.html', hash: '', origin: 'https://ejemplo.test' };
  const ventana = { supabase: { createClient: () => cliente }, location, localStorage: local } as Record<string, any>;
  new Function('window', 'location', 'localStorage', 'document', 'navigator', AUTH)(ventana, location, local, {}, { userAgent: '' });
  const antes = performance.now();
  await ventana.MechaAPI.goToApp();
  return { local, location, pedidas, api: ventana.MechaAPI, ms: performance.now() - antes };
}

// Arranca el programa de verdad con lo que hay en ese navegador.
async function arrancar(local: ReturnType<typeof almacen>, vez: string) {
  const g = globalThis as Record<string, any>;
  const [ventana, documento] = [g.window, g.document];
  const w: Record<string, any> = { location: { search: '' }, localStorage: local, sessionStorage: almacen() };
  w.top = w.self = w;
  g.window = w;
  g.document = {};
  try {
    const perfil = await import(`./perfil.ts?${vez}`);
    const marca = await import(`./marca.ts?${vez}`);
    return { perfil: perfil.perfilActual(), marca: marca.marcaActual(), alLeer: perfil.reconciliarPerfil };
  } finally {
    g.window = ventana;
    g.document = documento;
  }
}

Deno.test('una barberia con su marca entra ya como barberia y con su marca, y no se recarga', async () => {
  const { local, location } = await entrar({ config: BARBERIA });
  assertEquals(location.href, '/app');
  const { perfil, marca, alLeer } = await arrancar(local, 'barberia');
  assertEquals([perfil.tipo, perfil.tratamiento, perfil.modulos.domicilio, perfil.modulos.color], ['barberia', 'clientes', true, false]);
  assertEquals([marca?.slug, marca?.nombre, marca?.color, marca?.logo, marca?.icono, marca?.tema], ['la-prueba', 'La Prueba', '#111111', MARCA.logo, MARCA.icono, 'oscuro']);
  assertEquals(alLeer(BARBERIA), 'igual');
});

Deno.test('quien no ha puesto su marca no la pide y sigue con la de Mecha', async () => {
  const { local, pedidas } = await entrar({ config: { tipoSalon: 'peluqueria' } });
  assertEquals(pedidas.includes('mi_marca'), false);
  assertEquals(local.m.has('mecha:marca'), false);
  assertEquals((await arrancar(local, 'peluqueria')).marca, null);
});

Deno.test('en un aparato que recuerda otro negocio manda la cuenta que entra', async () => {
  const guardado = { 'mecha:negocio-perfil': '{"tipo":"barberia"}', 'mecha:marca': JSON.stringify({ ...MARCA, slug: 'el-otro', nombre: 'El Otro' }) };
  const suya = await arrancar((await entrar({ config: BARBERIA, guardado })).local, 'otro-con-marca');
  assertEquals([suya.perfil.tipo, suya.marca?.slug], ['barberia', 'la-prueba']);
  const sinMarca = await arrancar((await entrar({ config: { tipoSalon: 'peluqueria' }, guardado })).local, 'otro-sin-marca');
  assertEquals([sinMarca.perfil.tipo, sinMarca.marca], ['peluqueria', null]);
});

Deno.test('si la red falla o tarda, se entra igual', async () => {
  const rota = await entrar({ config: BARBERIA, falla: true, guardado: { 'mecha:negocio-perfil': '{"tipo":"unas"}' } });
  assertEquals([rota.location.href, [...rota.local.m]], ['/app', [['mecha:negocio-perfil', '{"tipo":"unas"}']]]);
  const lenta = await entrar({ config: BARBERIA, tarda: 2500 });
  assertEquals(lenta.location.href, '/app');
  assertEquals(lenta.ms < 2200, true);
});

Deno.test('a una cuenta montada por nosotros no se le piden datos para dejarla pasar', async () => {
  const { api } = await entrar({ config: BARBERIA });
  const cuenta = { role: 'owner', nombre_negocio: 'La Prueba', phone: null };
  assertEquals(api.profileComplete({ ...cuenta, suscripcion_estado: 'exenta' }), true);
  assertEquals(api.profileComplete({ ...cuenta, suscripcion_estado: 'prueba' }), false);
  assertEquals(api.profileComplete({ ...cuenta, suscripcion_estado: 'prueba', phone: '+34600000000' }), true);
});
