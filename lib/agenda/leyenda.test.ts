import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { contarFormas, formasDeLeyenda, marcasDeLeyenda, piezasDeLeyenda } from './leyenda.ts';
import { formaDeCita } from './formaCita.ts';

const AHORA = new Date('2026-12-17T12:00:00').getTime();
const cita = (inicio: string, fin: string, mas: Record<string, unknown> = {}) => ({
  inicio: `2026-12-17T${inicio}:00`, fin: `2026-12-17T${fin}:00`, estado: 'confirmada', ...mas,
});

const DIA = [
  cita('09:00', '09:30', { estado: 'completada', cobrada: true }),
  cita('10:00', '10:30', { estado: 'completada' }),
  cita('10:30', '11:00', { estado: 'no_presentada' }),
  cita('11:45', '12:30', { llegada_at: '2026-12-17T11:44:00' }),
  cita('13:00', '13:30'),
  cita('16:00', '16:30', { estado: 'pendiente' }),
  cita('17:00', '17:30', { estado: 'cancelada' }),
];

Deno.test('leyenda: cuenta lo mismo que pinta la rejilla, cita a cita', () => {
  const cuenta = contarFormas(DIA as never[], AHORA);
  const pintadas = DIA.map((c) => formaDeCita(c as never, AHORA)).filter((v) => v.forma !== 'cancelada');
  assertEquals(Object.values(cuenta).reduce((a, b) => a + b, 0), pintadas.length);
  assertEquals(cuenta.sin_cobrar, pintadas.filter((v) => v.pendienteCobro).length);
  assertEquals(cuenta.cobrada, pintadas.filter((v) => v.forma === 'cobrada').length);
  assertEquals(cuenta.en_salon, pintadas.filter((v) => v.forma === 'en_salon').length);
  assertEquals(cuenta.no_vino, 1);
  assertEquals(cuenta.sin_confirmar, 1);
});

Deno.test('leyenda: un salon que no cobra aqui no tiene «Sin cobrar»', () => {
  const cuenta = contarFormas(DIA as never[], AHORA, { sinCobros: true });
  assertEquals(cuenta.sin_cobrar, 0);
  assertEquals(formasDeLeyenda({ sinCobros: true }).map((f) => f.id), ['sin_confirmar', 'confirmada', 'en_salon', 'cobrada', 'no_vino']);
  assertEquals(formasDeLeyenda({ sinCobros: true }).find((f) => f.id === 'cobrada')?.titulo, 'Terminada');
});

Deno.test('leyenda: un salon que no marca llegadas ve «En curso»', () => {
  assertEquals(formasDeLeyenda({ porHora: true }).find((f) => f.id === 'en_salon')?.titulo, 'En curso');
  assertEquals(formasDeLeyenda().find((f) => f.id === 'en_salon')?.titulo, 'En el salón');
});

Deno.test('leyenda: solo explica lo que ese negocio usa', () => {
  const sinNada = piezasDeLeyenda().map((p) => p.id);
  assertEquals(sinNada, ['cadena', 'pausa', 'fuera', 'ahora']);
  assertEquals(piezasDeLeyenda({ fases: true, domicilio: true }).map((p) => p.id), ['reposo', 'cadena', 'trayecto', 'pausa', 'fuera', 'ahora']);
  assertEquals(marcasDeLeyenda().map((m) => m.id), ['alergia', 'senal']);
  assertEquals(marcasDeLeyenda({ domicilio: true }).map((m) => m.id), ['alergia', 'senal', 'domicilio']);
});
