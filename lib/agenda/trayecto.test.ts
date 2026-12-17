import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { tramosDeTrayecto } from './trayecto.ts';

const base = { inicio: '2026-12-17T10:00:00Z', fin: '2026-12-17T11:00:00Z', estado: 'confirmada' };

Deno.test('trayecto: ida antes del inicio y vuelta despues del fin', () => {
  const t = tramosDeTrayecto({ ...base, domicilio: true, traslado_antes_min: 20, traslado_despues_min: 75 });
  assertEquals(t, [
    { lado: 'ida', desdeMs: Date.parse('2026-12-17T09:40:00Z'), hastaMs: Date.parse(base.inicio), texto: 'Ida · 20 min' },
    { lado: 'vuelta', desdeMs: Date.parse(base.fin), hastaMs: Date.parse('2026-12-17T12:15:00Z'), texto: 'Vuelta · 1 h 15' },
  ]);
});

Deno.test('trayecto: en el salon, cancelada o sin minutos no se pinta nada', () => {
  assertEquals(tramosDeTrayecto({ ...base, domicilio: false, traslado_antes_min: 20 }), []);
  assertEquals(tramosDeTrayecto({ ...base, estado: 'cancelada', domicilio: true, traslado_antes_min: 20 }), []);
  assertEquals(tramosDeTrayecto({ ...base, domicilio: true }), []);
});
