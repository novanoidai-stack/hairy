import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { direccionPropia, enSuDireccion, quienDe, rutaReserva } from './sitio.ts';

const PAGINAS = { inicio: true, reservar: true, domicilio: true, club: true, tienda: 'Cartas' };
const MARCA = { slug: 'ejemplo', dominio: 'ejemplo.mechaa.es', paginas: PAGINAS };

Deno.test('sitio: de quien es la pagina, en la direccion de todos y en la suya', () => {
  assertEquals(quienDe('www.mechaa.es', '/app/club/ejemplo'), { slug: 'ejemplo', propio: false });
  assertEquals(quienDe('ejemplo.mechaa.es', '/club'), { slug: 'ejemplo', propio: true });
  // Con dominio de fuera, el host no dice de quien es: lo dice el HTML que deja hecho el build.
  assertEquals(quienDe('ejemplo.com', '/club', 'ejemplo'), { slug: 'ejemplo', propio: true });
  assertEquals(quienDe('ejemplo.mechaa.es', '/app/r/ejemplo'), { slug: 'ejemplo', propio: true });
  for (const h of ['www.mechaa.es', 'mechaa.es', 'localhost', '127.0.0.1', 'hairy-abc.vercel.app']) assertEquals(direccionPropia(h), false, h);
  for (const h of ['ejemplo.mechaa.es', 'ejemplo.localhost', 'ejemplo.com']) assertEquals(direccionPropia(h), true, h);
});

Deno.test('sitio: en la direccion de un negocio, la pagina de otro lleva los enlaces de siempre', () => {
  // Una barberia y uno de sus barberos a domicilio: la cita con el se abre en la direccion de ella.
  assertEquals(quienDe('ejemplo.mechaa.es', '/app/r/otro', 'ejemplo'), { slug: 'otro', propio: false });
  assertEquals(quienDe('ejemplo.mechaa.es', '/app/club/otro'), { slug: 'otro', propio: false });

  const reservar = (slug: string, hostname: string, negocio?: string) => {
    Object.assign(globalThis, { window: { location: { hostname } }, document: { documentElement: { dataset: { negocio } } } });
    return rutaReserva(slug);
  };
  assertEquals(reservar('otro', 'ejemplo.mechaa.es', 'ejemplo'), '/app/r/otro');
  assertEquals(reservar('otro', 'ejemplo.mechaa.es'), '/app/r/otro');
  assertEquals(reservar('ejemplo', 'ejemplo.mechaa.es', 'ejemplo'), '/reservar');
  assertEquals(reservar('ejemplo', 'ejemplo.com', 'ejemplo'), '/reservar');
  assertEquals(reservar('ejemplo', 'www.mechaa.es'), '/app/r/ejemplo');
});

Deno.test('sitio: un enlace de siempre se abre en la direccion del negocio', () => {
  const a = (ruta: string, resto = '') => enSuDireccion('www.mechaa.es', ruta, resto, MARCA);
  assertEquals(a('/app/r/ejemplo', '?amigo=AB12'), 'https://ejemplo.mechaa.es/reservar?amigo=AB12');
  assertEquals(a('/app/club/ejemplo', '#llave'), 'https://ejemplo.mechaa.es/club#llave');
  assertEquals(a('/app/tienda/ejemplo'), 'https://ejemplo.mechaa.es/cartas');
  assertEquals(a('/app/cita/123'), 'https://ejemplo.mechaa.es/app/cita/123');
  assertEquals(a('/app/resena/ejemplo', '?c=1'), 'https://ejemplo.mechaa.es/app/resena/ejemplo?c=1');
});

Deno.test('sitio: no se mueve a nadie sin motivo, ni en bucle, ni pagando', () => {
  for (const p of ['pago', 'pagar']) assertEquals(enSuDireccion('www.mechaa.es', `/app/${p}/abc`, '', MARCA), null, p);
  assertEquals(enSuDireccion('ejemplo.mechaa.es', '/app/cita/123', '', MARCA), null);
  assertEquals(enSuDireccion('localhost', '/app/cita/123', '', MARCA), null);
  assertEquals(enSuDireccion('www.mechaa.es', '/app/cita/123', '', null), null);
  assertEquals(enSuDireccion('www.mechaa.es', '/app/cita/123', '', { slug: 'x', dominio: null }), null);
  // Solo a direcciones nuestras: el dominio sale de la base de datos, pero manda a alguien a otra web.
  for (const dominio of ['ejemplo.com', 'mechaa.es.otra.com', 'a.b.mechaa.es', 'www.mechaa.es', 'ejemplo.mechaa.es/x']) {
    assertEquals(enSuDireccion('www.mechaa.es', '/app/cita/123', '', { slug: 'x', dominio }), null, dominio);
  }
});
