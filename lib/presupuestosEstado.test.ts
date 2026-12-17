import { assertEquals } from 'jsr:@std/assert@0.224.0';
import {
  diasDesdeEnvio, fechaValidez, fraseSituacion, resumenPresupuestos, situacionDe, telefonoWhatsapp, textoWhatsapp, type DatosSituacion,
} from './presupuestosEstado.ts';

const AHORA = new Date(2026, 10, 6, 12).getTime();
const hace = (d: number) => new Date(AHORA - d * 86400000).toISOString();
const base = (o: Partial<DatosSituacion> = {}): DatosSituacion => ({
  estado: 'enviado', valido_hasta: null, cita_id: null, cobro_id: null, enviado_email_at: hace(1), enviado_whatsapp_at: null,
  aceptado_at: null, created_at: hace(10), total_cents: 10000, ...o,
});

Deno.test('los dias sin respuesta cuentan desde el ultimo envio, no desde que se creo', () => {
  assertEquals(diasDesdeEnvio(base({ enviado_email_at: hace(9), enviado_whatsapp_at: hace(1) }), AHORA), 1);
  assertEquals(situacionDe(base({ enviado_email_at: hace(1) }), AHORA), 'esperando');
  assertEquals(situacionDe(base({ enviado_email_at: hace(3) }), AHORA), 'sin_respuesta');
});

Deno.test('un enviado con la validez pasada esta caducado aunque la base de datos diga enviado', () => {
  assertEquals(situacionDe(base({ valido_hasta: '2026-11-05' }), AHORA), 'caducado');
  assertEquals(situacionDe(base({ valido_hasta: '2026-11-06' }), AHORA), 'esperando');
});

Deno.test('un aceptado no caduca y pide cita o cobro segun lo que le falte', () => {
  assertEquals(situacionDe(base({ estado: 'aceptado', valido_hasta: '2026-01-01' }), AHORA), 'por_citar');
  assertEquals(situacionDe(base({ estado: 'aceptado', cita_id: 'c' }), AHORA), 'por_cobrar');
});

Deno.test('si la cita ya se cobro, el presupuesto no se ofrece para cobrar otra vez', () => {
  assertEquals(situacionDe(base({ estado: 'aceptado', cita_id: 'c' }), AHORA, true), 'cobrado');
});

Deno.test('las cifras de arriba solo cuentan lo que toca', () => {
  const lista = [
    base({ estado: 'borrador', total_cents: 100 }),
    base({ total_cents: 200 }),
    base({ estado: 'aceptado', total_cents: 400 }),
    base({ estado: 'cobrado', total_cents: 800 }),
    base({ estado: 'rechazado', total_cents: 1600 }),
    base({ valido_hasta: '2026-01-01', total_cents: 3200 }),
  ].map((p) => ({ p, situacion: situacionDe(p, AHORA) }));
  const r = resumenPresupuestos(lista);
  assertEquals(r.abiertosCents, 300);
  assertEquals(r.aceptadosCents, 400);
  assertEquals(r.decididos, 4);
  assertEquals(r.tasa, 50);
});

Deno.test('sin ninguno decidido no hay porcentaje', () => {
  const p = base();
  assertEquals(resumenPresupuestos([{ p, situacion: situacionDe(p, AHORA) }]).tasa, null);
});

Deno.test('la frase dice cuando se envio', () => {
  assertEquals(fraseSituacion(base({ enviado_email_at: hace(5) }), 'sin_respuesta', AHORA), 'Enviado hace 5 días, sin respuesta');
  assertEquals(fraseSituacion(base({ enviado_email_at: hace(1) }), 'esperando', AHORA), 'Enviado ayer');
});

Deno.test('la validez se cuenta en dias de calendario', () => {
  assertEquals(fechaValidez(30, AHORA), '2026-12-06');
});

Deno.test('un telefono español sin prefijo se completa para WhatsApp', () => {
  assertEquals(telefonoWhatsapp('612 345 678'), '34612345678');
  assertEquals(telefonoWhatsapp('+34 612 345 678'), '34612345678');
  assertEquals(telefonoWhatsapp('0034612345678'), '34612345678');
  assertEquals(telefonoWhatsapp('123'), null);
});

Deno.test('el mensaje de WhatsApp saluda por el nombre de pila', () => {
  assertEquals(
    textoWhatsapp({ nombre: 'Elena Martínez', salon: 'Salón Ana', enlace: 'https://x/y' }),
    'Hola, Elena. Te paso el presupuesto de Salón Ana. Puedes verlo y aceptarlo aquí: https://x/y',
  );
});
