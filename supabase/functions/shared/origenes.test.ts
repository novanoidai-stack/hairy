import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { corsPublico, origenPermitido } from './origenes.ts';

Deno.test('origenes: la web, la direccion propia de un negocio y el espejo local', () => {
  for (const o of ['https://www.mechaa.es', 'https://mechaa.es', 'https://barberia-sol.mechaa.es', 'https://a.mechaa.es', 'http://localhost:8080']) {
    assertEquals(origenPermitido(o), true, o);
  }
});

Deno.test('origenes: lo que se le parece no cuela', () => {
  for (const o of ['', 'null', 'http://barberia.mechaa.es', 'https://barberia.mechaa.es.otra.com', 'https://mechaa.es.otra.com', 'https://a.b.mechaa.es', 'https://-a.mechaa.es', 'https://otramechaa.es', 'https://barberia.mechaa.es:444', 'https://localhost.otra.com']) {
    assertEquals(origenPermitido(o), false, o);
  }
});

Deno.test('origenes: se contesta con el origen que pregunta, o con la web', () => {
  const de = (origin: string) => corsPublico(new Request('https://x.test', { headers: { origin } }))['Access-Control-Allow-Origin'];
  assertEquals(de('https://barberia-sol.mechaa.es'), 'https://barberia-sol.mechaa.es');
  assertEquals(de('https://otra.com'), 'https://www.mechaa.es');
});
