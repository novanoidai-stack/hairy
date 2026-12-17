import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { alfa } from './designTokens.ts';
import { alfa as alfaWeb, DESIGN_TOKENS as WEB } from './designTokens.web.ts';
import { esModoTema, esOscuro, TEMA_DEFECTO } from './tema.ts';

Deno.test('por defecto, claro', () => {
  assertEquals(TEMA_DEFECTO, 'light');
  assertEquals(esOscuro(TEMA_DEFECTO, 'dark'), false);
});

Deno.test('automatico sigue al sistema, y el sistema solo cuenta en automatico', () => {
  assertEquals(esOscuro('system', 'dark'), true);
  assertEquals(esOscuro('system', 'light'), false);
  assertEquals(esOscuro('system', null), false);
  assertEquals(esOscuro('dark', 'light'), true);
  assertEquals(esOscuro('light', 'dark'), false);
});

Deno.test('un valor raro en el almacen no es un tema', () => {
  assertEquals(esModoTema('dark'), true);
  assertEquals(esModoTema('oscuro'), false);
  assertEquals(esModoTema(null), false);
});

Deno.test('alfa en nativo da rgba, con hex largo y corto', () => {
  assertEquals(alfa('#D83A00', 0.12), 'rgba(216,58,0,0.12)');
  assertEquals(alfa('#fff', 0.5), 'rgba(255,255,255,0.5)');
});

Deno.test('alfa en web deja pasar una variable por react-native-web', () => {
  const v = alfaWeb(WEB.primary, 0.12);
  // react-native-web solo acepta colores que empiezan por var(: cualquier otra cosa la tira.
  assertEquals(v.startsWith('var('), true);
  assertEquals(v, 'var(--sin-definir, rgb(var(--m-acento-rgb) / 0.12))');
});

Deno.test('alfa en web con el color de una persona sigue siendo rgba', () => {
  assertEquals(alfaWeb('#e0559a', 0.2), 'rgba(224,85,154,0.2)');
});

Deno.test('lo que no entiende alfa lo devuelve tal cual: mejor sin transparencia que sin color', () => {
  assertEquals(alfa('rgba(0,0,0,.1)', 0.5), 'rgba(0,0,0,.1)');
  assertEquals(alfaWeb('rgba(0,0,0,.1)', 0.5), 'rgba(0,0,0,.1)');
});
