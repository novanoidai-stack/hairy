import { assertEquals } from 'jsr:@std/assert@0.224.0';
import { comoSePago, porFormaDePago, regaloDe, resumenDia, variacionPct, vendeRegalo } from './resumenDia.ts';

Deno.test('los ingresos no llevan propina y los canales suman lo que entra de verdad', () => {
  const r = resumenDia([
    { total_cents: 5000, propina_cents: 500, efectivo_cents: 5000, metodo: 'efectivo' },
    { total_cents: 3000, datafono_cents: 3000, metodo: 'datafono', descuento_cents: 200 },
  ]);
  assertEquals(r.ingresosCents, 7500);
  assertEquals(r.propinasCents, 500);
  assertEquals(r.efectivoCents + r.tarjetaCents, 8000);
  assertEquals(r.descuentosCents, 200);
  assertEquals(r.cobros, 2);
});

Deno.test('Bizum: nuevo en bizum_cents, antiguo en online_cents, igual que cerrar_caja', () => {
  const r = resumenDia([
    { total_cents: 1000, bizum_cents: 1000, online_cents: 0, metodo: 'bizum' },
    { total_cents: 500, online_cents: 500, metodo: 'bizum' },
    { total_cents: 700, online_cents: 700, metodo: 'online' },
  ]);
  assertEquals(r.bizumCents, 1500);
  assertEquals(r.onlineCents, 700);
});

Deno.test('la senal es parte de la venta pero no entra hoy, y no se resta dos veces', () => {
  // Servicio de 45 con 15 de senal pagada ayer y 30 en efectivo hoy.
  const r = resumenDia([{ total_cents: 4500, efectivo_cents: 3000, online_cents: 1500, senal_cents: 1500, metodo: 'efectivo' }]);
  assertEquals(r.ingresosCents, 4500);
  assertEquals(r.senalesCents, 1500);
  assertEquals(r.cobradoHoyCents, 3000);
  assertEquals(r.onlineCents, 0);
  assertEquals(r.efectivoCents, 3000);
});

Deno.test('pago online del resto con senal: solo se aparta la senal', () => {
  const r = resumenDia([{ total_cents: 4500, online_cents: 4500, senal_cents: 1500, metodo: 'online' }]);
  assertEquals(r.cobradoHoyCents, 3000);
  assertEquals(r.onlineCents, 3000);
});

const regalo = (...cents: number[]) => ({ tarjetas_regalo_movimientos: cents.map((importe_cents) => ({ importe_cents })) });

Deno.test('lo pagado con tarjeta regalo no entra hoy, y va aparte de lo demas', () => {
  const r = resumenDia([
    // Se vende una de 50 en efectivo y con ella se paga un corte de 17 y parte de otro de 19, con 2 de propina.
    { total_cents: 5000, efectivo_cents: 5000, metodo: 'efectivo', ...regalo(5000) },
    { total_cents: 1700, efectivo_cents: 1700, metodo: 'efectivo', ...regalo(-1700) },
    { total_cents: 2100, propina_cents: 200, datafono_cents: 2100, metodo: 'datafono', ...regalo(-1500) },
  ]);
  assertEquals([r.efectivoCents, r.tarjetaCents, r.regaloCents], [5000, 600, 3200]);
  assertEquals(r.cobradoHoyCents, 5000 + 400);
  // La venta sigue siendo la venta: que la tarjeta cuente al venderla o al gastarla no se decide aqui.
  assertEquals(r.ingresosCents, 5000 + 1700 + 1900);
  assertEquals(r.efectivoCents + r.tarjetaCents + r.bizumCents + r.onlineCents, r.cobradoHoyCents + r.propinasCents);
});

Deno.test('la tarjeta regalo se resta de la forma de pago de su cobro, y dividido, del datafono', () => {
  const de = (c: Parameters<typeof porFormaDePago>[0]) => { const p = porFormaDePago(c); return [p.efectivoCents, p.tarjetaCents, p.bizumCents, p.onlineCents, p.regaloCents]; };
  assertEquals(de({ total_cents: 1700, efectivo_cents: 1000, datafono_cents: 700, metodo: 'mixto', ...regalo(-700) }), [1000, 0, 0, 0, 700]);
  assertEquals(de({ total_cents: 1700, bizum_cents: 1700, metodo: 'bizum', ...regalo(-200) }), [0, 0, 1500, 0, 200]);
  assertEquals(de({ total_cents: 1700, online_cents: 1700, metodo: 'bizum', ...regalo(-200) }), [0, 0, 1500, 0, 200]);
  // Con senal: la senal se pago por internet y la tarjeta pone lo que quedaba.
  const conSenal = { total_cents: 1700, efectivo_cents: 1200, online_cents: 500, senal_cents: 500, metodo: 'efectivo', ...regalo(-1200) };
  assertEquals(de(conSenal), [0, 0, 0, 500, 1200]);
  assertEquals(resumenDia([conSenal]).cobradoHoyCents, 0);
  assertEquals(de({ total_cents: 1700, efectivo_cents: 1700, metodo: 'efectivo' }), [1700, 0, 0, 0, 0]);
});

Deno.test('la tarjeta regalo se resta de lo mismo aqui que en el cierre de caja', () => {
  const carpeta = new URL('../../supabase/migrations/', import.meta.url);
  const cuerpos = [...Deno.readDirSync(carpeta)].map((f) => f.name).filter((n) => n.endsWith('.sql')).sort()
    .flatMap((n) => Deno.readTextFileSync(new URL(n, carpeta)).match(/function public\.cobrado_en_sesion\(p_sesion_id[\s\S]*?\$function\$;/g) ?? []);
  // En el orden en que las devuelve la funcion: efectivo, datafono, online y bizum. Si esto no casa, es que se ha escrito de otra forma: arregla la busqueda.
  const enLaBase = [...(cuerpos.at(-1) ?? '').matchAll(/case when c\.metodo (?:=|in) \(?([^)]*?)\)? then r\.cents/g)].map((m) => m[1].replace(/['\s]/g, '').split(','));
  assertEquals(enLaBase.length, 4);
  const aqui = (metodo: string) => {
    const p = porFormaDePago({ total_cents: 400, efectivo_cents: 100, datafono_cents: 100, online_cents: 100, bizum_cents: 100, metodo, ...regalo(-30) });
    return [p.efectivoCents, p.tarjetaCents, p.onlineCents, p.bizumCents].map((c) => c === 70);
  };
  for (const metodo of ['efectivo', 'datafono', 'online', 'bizum', 'mixto']) {
    assertEquals([metodo, ...aqui(metodo)], [metodo, ...enLaBase.map((suyos) => suyos.includes(metodo))]);
  }
});

Deno.test('como se pago', () => {
  assertEquals(comoSePago({ total_cents: 1700, efectivo_cents: 1700, metodo: 'efectivo' }), 'Efectivo');
  assertEquals(comoSePago({ total_cents: 1700, datafono_cents: 1700, metodo: 'datafono', tarjetas_regalo_movimientos: [] }), 'Tarjeta');
  assertEquals(comoSePago({ total_cents: 1700, efectivo_cents: 1700, metodo: 'efectivo', ...regalo(-1700) }), 'Tarjeta regalo');
  assertEquals(comoSePago({ total_cents: 1900, efectivo_cents: 1900, metodo: 'efectivo', ...regalo(-1700) }), 'Efectivo y tarjeta regalo');
  assertEquals(comoSePago({ total_cents: 1700, efectivo_cents: 1000, datafono_cents: 700, metodo: 'mixto', ...regalo(-700) }), 'Efectivo y tarjeta regalo');
  assertEquals(comoSePago({ total_cents: 1700, efectivo_cents: 1000, datafono_cents: 700, metodo: 'mixto', ...regalo(-300) }), 'Efectivo, tarjeta y tarjeta regalo');
  // La venta de una tarjeta se paga como cualquier otra.
  const venta = { total_cents: 5000, efectivo_cents: 5000, metodo: 'efectivo', ...regalo(5000) };
  assertEquals([comoSePago(venta), regaloDe(venta), vendeRegalo(venta)], ['Efectivo', 0, true]);
  assertEquals(vendeRegalo(regalo(-1700)), false);
});

Deno.test('variacionPct no compara contra cero', () => {
  assertEquals(variacionPct(100, 0), null);
  assertEquals(variacionPct(150, 100), 50);
  assertEquals(variacionPct(50, 100), -50);
});
