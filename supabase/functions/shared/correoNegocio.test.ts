import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { asunto, cabeceraCliente, correo, correoContrasena, marcaDeCuenta, marcaDelNegocio, MECHA, paginaContrasena, remitente } from './correoNegocio.ts';

const CUENTA = {
  nombre: "Barbería O'Sol", slug: 'barberia-sol', color: '#111111', icono: 'https://fotos.test/icono.png', dominio: 'barberia-sol.mechaa.es',
};
const conMarca = marcaDeCuenta({ marcaEnPrograma: true }, CUENTA);

Deno.test('correo: la marca del negocio solo si la tiene puesta en el programa', () => {
  assertEquals(marcaDeCuenta({}, CUENTA), MECHA);
  assertEquals(marcaDeCuenta(null, CUENTA), MECHA);
  assertEquals(marcaDeCuenta({ marcaEnPrograma: true }, null), MECHA);
  assertEquals(marcaDeCuenta({ marcaEnPrograma: 'si' }, CUENTA), MECHA);
  assertEquals([conMarca.propia, conMarca.nombre, conMarca.color, conMarca.sobreColor], [true, "Barbería O'Sol", '#111111', '#FFFFFF']);
});

Deno.test('correo: un color claro lleva la letra oscura, y un SVG no se pone', () => {
  const m = marcaDeCuenta({ marcaEnPrograma: true }, { ...CUENTA, color: '#ffe000', icono: 'https://fotos.test/rotulo.svg' });
  assertEquals([m.sobreColor, m.icono], ['#1D1D1F', null]);
});

Deno.test('correo: si la base de datos no contesta, sale con la de Mecha', async () => {
  const roto = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: { message: 'caida' } }) }) }) }), rpc: () => Promise.resolve({ data: null, error: null }) };
  assertEquals(await marcaDelNegocio(roto, 'x'), MECHA);
  assertEquals(await marcaDelNegocio(roto, null), MECHA);
});

Deno.test('correo: el remitente lleva su nombre y nuestro buzon, sin poder meter cabeceras', () => {
  assertEquals(remitente(conMarca, 'contacto@mechaa.es'), "Barbería O'Sol <contacto@mechaa.es>");
  assertEquals(remitente(conMarca, 'Mecha <contacto@mechaa.es>'), "Barbería O'Sol <contacto@mechaa.es>");
  assertEquals(remitente(MECHA, 'contacto@mechaa.es'), 'Mecha <contacto@mechaa.es>');
  const malo = marcaDeCuenta({ marcaEnPrograma: true }, { ...CUENTA, nombre: 'Sol\r\nBcc: otro@x.es <y@z.es>' });
  assertEquals(remitente(malo, 'contacto@mechaa.es'), 'Sol Bcc otro x.es y z.es <contacto@mechaa.es>');
});

Deno.test('correo: un asunto con acentos nunca se parte en dos lineas', () => {
  const codificado = (t: string) => [...t].reduce((s, c) => s + (/[\x20-\x3c\x3e-\x7e]/.test(c) ? 1 : new TextEncoder().encode(c).length * 3), 0);
  assertEquals(asunto('Únete al equipo de Barbería Sol'), 'Únete al equipo de Barbería Sol');
  assertEquals(asunto(`Informe ${'a'.repeat(200)}`).length, 208);
  for (let n = 1; n < 90; n++) {
    for (const t of ['ñ'.repeat(n), `${'a'.repeat(n)}é`, `${'a'.repeat(n)}é${'b'.repeat(n)}`, `é=${'c'.repeat(n)}`]) {
      const a = asunto(t);
      assert(codificado(a) <= 74, `${n}: ${codificado(a)}`);
      assert(a === t || a.endsWith('…'), a);
    }
  }
  assertEquals(asunto('a\r\nBcc: x'), 'a Bcc: x');
});

Deno.test('correo: a un cliente le llega el logo de su negocio, o su icono y su nombre si el logo es un SVG', () => {
  const [svg, png] = ['https://x.co/rotulo.svg', 'https://x.co/icono.png'];
  assert(cabeceraCliente('Sol', png, null).startsWith("<img src='https://x.co/icono.png' alt='Sol'"));
  const conIcono = cabeceraCliente('Sol & Mar', svg, png);
  assert(!conIcono.includes('.svg') && conIcono.includes(png) && conIcono.includes('Sol &amp; Mar'));
  assert(!cabeceraCliente('Sol', svg, svg).includes('<img'));
});

Deno.test('correo: la pagina de la contrasena, en la direccion de cada uno', () => {
  assertEquals(paginaContrasena(conMarca, 'https://www.mechaa.es', 'a=1'), 'https://barberia-sol.mechaa.es/restablecer.html#a=1');
  assertEquals(paginaContrasena({ ...conMarca, dominio: null }, null, 'a=1'), 'https://www.mechaa.es/restablecer.html?negocio=barberia-sol#a=1');
  assertEquals(paginaContrasena(MECHA, 'https://otra.com', 'a=1'), 'https://www.mechaa.es/restablecer.html#a=1');
  assertEquals(paginaContrasena(conMarca, 'http://localhost:8090', 'a=1'), 'http://localhost:8090/restablecer.html?negocio=barberia-sol#a=1');
  // Un dominio que no es de mechaa.es no pasa por la regla que lleva esa pagina a www.
  assertEquals(marcaDeCuenta({ marcaEnPrograma: true }, { ...CUENTA, dominio: 'otra.com' }).dominio, null);
});

Deno.test('correo: el de la contrasena lleva la hora en que caduca, y dice la misma', () => {
  const html = correoContrasena({ marca: MECHA, origen: null, testigo: 'abc123', texto: 't', aviso: 'a' }, 1_800_000_000_000);
  assert(html.includes(`href='https://www.mechaa.es/restablecer.html#recuperar=abc123.1800003600'`));
  assert(html.includes('vale una hora'));
});

Deno.test('correo: lo que escribe el negocio no puede meter HTML', () => {
  const m = marcaDeCuenta({ marcaEnPrograma: true }, { ...CUENTA, nombre: '<b>Sol</b>' });
  const html = correo({ marca: m, titulo: 'Hola <script>', texto: "a'b", boton: 'Entrar', enlace: "https://x.test/?a=1&b='2", aviso: '<i>' });
  for (const malo of ['<b>', '<script>', '<i>', "='2'"]) assert(!html.includes(malo), malo);
  assert(html.includes('https://x.test/?a=1&amp;b=&#39;2'));
});

Deno.test('correo: los saltos de linea de un mensaje se ven, y no viajan sueltos', () => {
  const html = correo({ marca: MECHA, titulo: 't', texto: 'uno\ndos\r\ntres', boton: 'b', enlace: 'https://x.test' });
  assert(html.includes('uno<br>dos<br>tres') && !/[\r\n]/.test(html));
});

Deno.test('correo: dice que va con Mecha solo si va a nombre de otro, y acaba sin ningun «=» cerca', () => {
  const base = { titulo: 't', texto: 'x', boton: 'b', enlace: 'https://x.test' };
  assert(correo({ marca: conMarca, ...base }).includes('Enviado con Mecha'));
  assert(!correo({ marca: MECHA, ...base }).includes('Enviado con Mecha'));
  assert(!correo({ marca: conMarca, ...base }).slice(-80).includes('='));
});
