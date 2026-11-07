import { assertEquals } from 'jsr:@std/assert@0.224.0';
import { resumenDia, variacionPct } from './resumenDia.ts';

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

Deno.test('variacionPct no compara contra cero', () => {
  assertEquals(variacionPct(100, 0), null);
  assertEquals(variacionPct(150, 100), 50);
  assertEquals(variacionPct(50, 100), -50);
});
