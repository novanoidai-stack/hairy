import { assertEquals, assertNotEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { DIAS_INVITACION, firmarInvitacion, leerInvitacion } from './invitacion.ts';

const CUENTA = '8b1f0c52-3a7e-4c1d-9f00-0a1b2c3d4e5f';
const OTRA = '8b1f0c52-3a7e-4c1d-9f00-0a1b2c3d4e50';
const DIA = 86400_000;

function conClave<T>(clave: string, f: () => Promise<T>): Promise<T> {
  Deno.env.set('SUPABASE_SECRET_KEYS', JSON.stringify({ default: clave }));
  return f();
}

Deno.test('invitacion: vale una semana y dice de quien es', () => conClave('una', async () => {
  const t0 = Date.UTC(2026, 11, 23);
  const codigo = await firmarInvitacion(CUENTA, t0);
  assertEquals(await leerInvitacion(codigo, t0), { cuenta: CUENTA });
  assertEquals(await leerInvitacion(codigo, t0 + (DIAS_INVITACION - 1) * DIA), { cuenta: CUENTA });
  assertEquals(await leerInvitacion(codigo, t0 + DIAS_INVITACION * DIA + 1000), { error: 'caducada' });
}));

Deno.test('invitacion: cambiar la cuenta, la fecha o la firma la invalida', () => conClave('una', async () => {
  const [cuenta, hasta, firma] = (await firmarInvitacion(CUENTA)).split('.');
  const trucos = [
    `${OTRA}.${hasta}.${firma}`,
    `${cuenta}.${Number(hasta) + 86400}.${firma}`,
    `${cuenta}.${hasta}.${firma.slice(0, -2)}AA`,
    `${cuenta}.${hasta}.`,
    `${cuenta}.${hasta}`,
    `${cuenta}.${hasta}.${firma}.x`,
    `${cuenta}.${hasta}.no-es-base-64-#`,
    '',
    'x',
  ];
  for (const t of trucos) assertEquals(await leerInvitacion(t), { error: 'no_valida' }, t);
}));

Deno.test('invitacion: con otra clave de servicio no vale, y la clave no sale en el enlace', async () => {
  const codigo = await conClave('una-clave-larga', () => firmarInvitacion(CUENTA));
  assertEquals(codigo.includes('una-clave-larga'), false);
  assertEquals(await conClave('otra', () => leerInvitacion(codigo)), { error: 'no_valida' });
  assertNotEquals(await conClave('otra', () => firmarInvitacion(CUENTA)), codigo);
});
