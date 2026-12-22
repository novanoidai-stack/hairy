// Los sonidos del club, hechos en el momento con WebAudio: ni un fichero que bajar. Y la vibracion, donde la hay.
//
// El navegador no deja sonar nada hasta que alguien toca la pantalla: por eso el motor se crea con el primer
// sonido, que siempre nace de un toque.

import { guardarLocal, leerLocal } from '@/lib/portal/almacen';

const MEMORIA = 'club-mudo';
let mudo = leerLocal<boolean>(MEMORIA) === true;
let motor: AudioContext | null = null;
let salida: GainNode;
let ruido: AudioBuffer;

export const estaCallado = () => mudo;

export function callar(si: boolean): void {
  mudo = si;
  guardarLocal(MEMORIA, si);
  if (motor) salida.gain.value = si ? 0 : 0.5;
}

/**
 * Al volver de otra app o de una llamada, un iPhone deja el motor parado («interrupted», que no es «suspended») y solo
 * lo reanuda dentro de un toque. No todos los sonidos nacen de uno (la bola que cae, una carta que llega), asi que se
 * mira en cada toque y no solo al ir a sonar.
 */
function despertar(): void {
  if (motor && !mudo && motor.state !== 'running') motor.resume().catch(() => undefined);
}

function listo(): AudioContext | null {
  if (mudo) return null;
  try {
    if (!motor) {
      motor = new AudioContext();
      salida = motor.createGain();
      salida.gain.value = 0.5;
      const freno = motor.createDynamicsCompressor();
      salida.connect(freno).connect(motor.destination);
      ruido = motor.createBuffer(1, motor.sampleRate, motor.sampleRate);
      const datos = ruido.getChannelData(0);
      for (let i = 0; i < datos.length; i++) datos[i] = Math.random() * 2 - 1;
      for (const toque of ['touchend', 'click']) window.addEventListener(toque, despertar, { capture: true, passive: true });
    }
    despertar();
    return motor;
  } catch {
    // Un navegador sin WebAudio, o con el sonido bloqueado: el club es el mismo en silencio.
    return null;
  }
}

/** Una nota con su caida. `baja`: la frecuencia en la que termina. */
function nota(ctx: AudioContext, hz: number, cuando: number, dura: number, fuerza: number, tipo: OscillatorType = 'sine', baja = hz): void {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = tipo;
  o.frequency.setValueAtTime(hz, cuando);
  if (baja !== hz) o.frequency.exponentialRampToValueAtTime(baja, cuando + dura);
  g.gain.setValueAtTime(0, cuando);
  g.gain.linearRampToValueAtTime(fuerza, cuando + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, cuando + dura);
  o.connect(g).connect(salida);
  o.start(cuando);
  o.stop(cuando + dura + 0.02);
}

/** Un soplo de ruido filtrado: papel, fieltro, una ficha contra otra. */
function soplo(ctx: AudioContext, hz: number, q: number, cuando: number, dura: number, fuerza: number, hasta = hz): void {
  const s = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  s.buffer = ruido;
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(hz, cuando);
  if (hasta !== hz) f.frequency.exponentialRampToValueAtTime(hasta, cuando + dura);
  g.gain.setValueAtTime(0, cuando);
  g.gain.linearRampToValueAtTime(fuerza, cuando + Math.min(0.006, dura / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, cuando + dura);
  s.connect(f).connect(g).connect(salida);
  s.start(cuando, Math.random() * 0.5, dura + 0.02);
}

function ficha(ctx: AudioContext, cuando: number, fuerza: number): void {
  const tono = 0.94 + Math.random() * 0.12;
  soplo(ctx, 3400 * tono, 2.4, cuando, 0.03, fuerza);
  nota(ctx, 2300 * tono, cuando, 0.045, fuerza * 0.22, 'sine', 1500 * tono);
  soplo(ctx, 2700 * tono, 3, cuando + 0.028, 0.025, fuerza * 0.5);
}

export function sonarFicha(): void {
  const ctx = listo();
  if (ctx) ficha(ctx, ctx.currentTime, 0.7);
}

/** Varias fichas que caen seguidas. */
export function sonarFichas(cuantas: number): void {
  const ctx = listo();
  if (!ctx) return;
  let en = ctx.currentTime;
  for (let i = 0; i < Math.min(cuantas, 14); i++) {
    ficha(ctx, en, 0.35 + Math.random() * 0.3);
    en += 0.045 + Math.random() * 0.05;
  }
}

/** La bola en la pista. Se para sola en los milisegundos que se le digan. */
export function sonarBola(): (enMs: number) => void {
  const ctx = listo();
  if (!ctx) return () => undefined;
  const s = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  const ola = ctx.createOscillator();
  const cuanto = ctx.createGain();
  s.buffer = ruido;
  s.loop = true;
  f.type = 'bandpass';
  f.frequency.value = 1150;
  f.Q.value = 1.4;
  g.gain.setValueAtTime(0, ctx.currentTime);
  g.gain.linearRampToValueAtTime(0.13, ctx.currentTime + 0.25);
  // El vaiven de una bola que da vueltas: se acerca y se aleja.
  ola.frequency.value = 3.4;
  cuanto.gain.value = 0.05;
  ola.connect(cuanto).connect(g.gain);
  s.connect(f).connect(g).connect(salida);
  s.start();
  ola.start();
  return (enMs) => {
    const ya = ctx.currentTime;
    const fin = ya + enMs / 1000;
    f.frequency.cancelScheduledValues(ya);
    f.frequency.setValueAtTime(1150, ya);
    f.frequency.linearRampToValueAtTime(520, fin);
    ola.frequency.setValueAtTime(3.4, ya);
    ola.frequency.linearRampToValueAtTime(1.1, fin);
    g.gain.cancelScheduledValues(ya);
    g.gain.setValueAtTime(0.13, ya);
    g.gain.linearRampToValueAtTime(0.04, fin);
    g.gain.linearRampToValueAtTime(0, fin + 0.05);
    s.stop(fin + 0.1);
    ola.stop(fin + 0.1);
  };
}

/** La bola contra los huecos, cada golpe en su momento. */
export function sonarGolpes(golpes: { ms: number; fuerza: number }[]): void {
  const ctx = listo();
  if (!ctx) return;
  for (const { ms, fuerza } of golpes) {
    const cuando = ctx.currentTime + ms / 1000;
    soplo(ctx, 2900, 5, cuando, 0.03, fuerza * 0.9);
    nota(ctx, 1750, cuando, 0.06, fuerza * 0.2, 'triangle', 1200);
  }
}

export function sonarNaipe(): void {
  const ctx = listo();
  if (ctx) soplo(ctx, 1500, 0.8, ctx.currentTime, 0.11, 0.5, 4200);
}

/** Un trozo de papel que se rasga. Se llama muchas veces, segun avanza el dedo. */
export function sonarRasgado(fuerza: number): void {
  const ctx = listo();
  if (!ctx) return;
  const f = Math.min(1, fuerza);
  soplo(ctx, 2600 + Math.random() * 2200, 0.9, ctx.currentTime, 0.05, 0.2 + f * 0.5);
}

/** `cuanto` va de 0 (se gana algo) a 1 (un pleno). */
export function sonarGana(cuanto: number): void {
  const ctx = listo();
  if (!ctx) return;
  const ya = ctx.currentTime;
  const notas = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568];
  const suenan = 3 + Math.round(Math.min(1, cuanto) * 3);
  notas.slice(0, suenan).forEach((hz, i) => {
    nota(ctx, hz, ya + i * 0.085, 0.55, 0.2, 'triangle');
    nota(ctx, hz * 2, ya + i * 0.085, 0.3, 0.05);
  });
}

export function sonarPierde(): void {
  const ctx = listo();
  if (ctx) nota(ctx, 190, ctx.currentTime, 0.24, 0.22, 'sine', 105);
}

/** Algo bueno acaba de darse la vuelta. */
export function sonarBrillo(): void {
  const ctx = listo();
  if (!ctx) return;
  [2093, 2637, 3136, 3951, 4186].forEach((hz, i) => nota(ctx, hz, ctx.currentTime + i * 0.055, 0.5, 0.07));
}

/** El vale sale de la maquina y se sella. */
export function sonarVale(): void {
  const ctx = listo();
  if (!ctx) return;
  const ya = ctx.currentTime;
  for (let i = 0; i < 6; i++) soplo(ctx, 1900, 3, ya + i * 0.05, 0.03, 0.28);
  nota(ctx, 150, ya + 0.36, 0.16, 0.4, 'sine', 80);
  soplo(ctx, 900, 1, ya + 0.36, 0.06, 0.4);
}

export function vibrar(patron: number | number[]): void {
  try {
    // Sin un toque antes, el navegador lo ignora y ademas lo apunta como error.
    if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(patron);
  } catch {
    // Hay moviles que no vibran.
  }
}
