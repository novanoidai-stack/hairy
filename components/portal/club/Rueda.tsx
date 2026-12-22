// La ruleta europea girando: la rueda para un lado, la bola para el otro. Aqui no se decide nada: mientras el
// servidor no contesta da vueltas, y cuando contesta la bola va a caer en el numero que ha dicho.

import { useEffect, useRef } from 'react';
import { colorDe, EN_EL_HUECO, EN_LA_PISTA, enEspera, trazarGiro, anguloDe, RUEDA, type ColorNumero, type Giro, type Postura } from '@/lib/portal/club';
import { sonarBola, sonarGolpes, vibrar } from './sonido';

const PASO = 360 / RUEDA.length;
const RELLENO: Record<ColorNumero, string> = { rojo: '#C1272D', negro: '#1E1E22', verde: '#0E7A43' };

function punto(angulo: number, r: number): string {
  const a = (angulo * Math.PI) / 180;
  return `${(100 + r * Math.sin(a)).toFixed(2)} ${(100 - r * Math.cos(a)).toFixed(2)}`;
}
function sector(dentro: number, fuera: number, a0: number, a1: number): string {
  return `M${punto(a0, fuera)}A${fuera} ${fuera} 0 0 1 ${punto(a1, fuera)}L${punto(a1, dentro)}A${dentro} ${dentro} 0 0 0 ${punto(a0, dentro)}Z`;
}

const separadores = RUEDA.map((_, i) => `M${punto((i - 0.5) * PASO, 56)}L${punto((i - 0.5) * PASO, 83)}`).join('');
const rombos = Array.from({ length: 8 }, (_, i) => i * 45);

// Se construyen una vez: son 37 huecos con su numero y no cambian nunca.
const madera = (
  <svg viewBox="0 0 200 200" aria-hidden="true">
    <defs>
      <linearGradient id="ruleta-aro" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#8a5f3b" /><stop offset=".5" stopColor="#2e1c0f" /><stop offset="1" stopColor="#7a5232" />
      </linearGradient>
      <radialGradient id="ruleta-pista"><stop offset=".84" stopColor="#0d0d0f" /><stop offset=".93" stopColor="#2b2b31" /><stop offset="1" stopColor="#151517" /></radialGradient>
    </defs>
    <circle cx="100" cy="100" r="99.5" fill="url(#ruleta-aro)" />
    <circle cx="100" cy="100" r="93.5" fill="url(#ruleta-pista)" stroke="#E8B84A" strokeWidth=".9" />
    {rombos.map((a, i) => <path key={a} d={i % 2 ? 'M100 8.2l1.4 3.4-1.4 3.4-1.4-3.4z' : 'M96.6 11.6l3.4-1.4 3.4 1.4-3.4 1.4z'} fill="#E8B84A" opacity=".8" transform={`rotate(${a + 11} 100 100)`} />)}
  </svg>
);

const cabeza = (
  <svg viewBox="0 0 200 200" aria-hidden="true">
    <defs>
      <radialGradient id="ruleta-cono" cx="50%" cy="50%" r="50%">
        <stop offset="0" stopColor="#7a5535" /><stop offset=".62" stopColor="#402a19" /><stop offset="1" stopColor="#20140b" />
      </radialGradient>
      <radialGradient id="ruleta-fondo"><stop offset=".82" stopColor="#000" stopOpacity=".5" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
    </defs>
    {RUEDA.map((numero, i) => (
      <g key={numero}>
        <path d={sector(68, 83, (i - 0.5) * PASO, (i + 0.5) * PASO)} fill={RELLENO[colorDe(numero)]} />
        <path d={sector(56, 68, (i - 0.5) * PASO, (i + 0.5) * PASO)} fill={RELLENO[colorDe(numero)]} />
        <text x="100" y="26.6" textAnchor="middle" transform={`rotate(${(i * PASO).toFixed(3)} 100 100)`}>{numero}</text>
      </g>
    ))}
    <circle cx="100" cy="100" r="68" fill="url(#ruleta-fondo)" />
    <path d={separadores} stroke="#E8B84A" strokeWidth=".7" opacity=".85" fill="none" />
    <circle cx="100" cy="100" r="68" fill="none" stroke="#E8B84A" strokeWidth=".5" />
    <circle cx="100" cy="100" r="83" fill="none" stroke="#E8B84A" strokeWidth=".9" />
    <circle cx="100" cy="100" r="56" fill="url(#ruleta-cono)" stroke="#E8B84A" strokeWidth=".6" />
    <circle cx="100" cy="100" r="40" fill="none" stroke="#fff" strokeOpacity=".09" />
    <path d="M100 66V134M66 100H134" stroke="#E8B84A" strokeWidth="3" strokeLinecap="round" />
    {[0, 90, 180, 270].map((a) => <circle key={a} cx="100" cy="66" r="3.4" fill="#E8B84A" transform={`rotate(${a} 100 100)`} />)}
    <circle cx="100" cy="100" r="9.5" fill="#E8B84A" />
    <circle cx="100" cy="100" r="5.5" fill="#fff" opacity=".28" />
  </svg>
);

// Donde se quedo la rueda la ultima vez: al volver a girar sale de ahi.
let postura: Postura = { rueda: 0, bola: 0, radio: EN_LA_PISTA };
// La bola mide 6,6 de los 200 de la rueda: su distancia al centro se escribe en diametros de bola.
const BOLA = 6.6;

export function Rueda({ numero, quieto, alCaer }: { numero: number | null; quieto: boolean; alCaer: () => void }) {
  const cabezaRef = useRef<HTMLDivElement>(null);
  const bolaRef = useRef<HTMLSpanElement>(null);
  const caer = useRef(alCaer);
  caer.current = alCaer;
  const parar = useRef<((enMs: number) => void) | null>(null);

  const pintar = (p: Postura) => {
    postura = p;
    if (cabezaRef.current) cabezaRef.current.style.transform = `rotate(${p.rueda.toFixed(2)}deg)`;
    if (bolaRef.current) bolaRef.current.style.transform = `rotate(${p.bola.toFixed(2)}deg) translateY(${((-p.radio / BOLA) * 100).toFixed(1)}%) rotate(${(-p.bola).toFixed(2)}deg)`;
  };

  useEffect(() => {
    if (quieto) return;
    parar.current = sonarBola();
    return () => parar.current?.(150);
  }, []);

  useEffect(() => {
    if (quieto) {
      // Sin vueltas: la rueda parada con la bola en su numero, y un instante para verla.
      if (numero === null) return pintar({ rueda: 0, bola: 0, radio: EN_LA_PISTA });
      pintar({ rueda: 0, bola: anguloDe(numero), radio: EN_EL_HUECO });
      const reloj = setTimeout(() => caer.current(), 300);
      return () => clearTimeout(reloj);
    }
    const desde: Postura = { rueda: postura.rueda % 360, bola: postura.bola % 360, radio: EN_LA_PISTA };
    let giro: Giro | null = null;
    if (numero !== null) {
      giro = trazarGiro(numero, desde);
      sonarGolpes(giro.golpes);
      parar.current?.(giro.golpes[0].ms);
      parar.current = null;
    }
    let cuadro = 0;
    let golpe = 0;
    const empieza = performance.now();
    const paso = (ahora: number) => {
      const ms = Math.max(0, ahora - empieza);
      if (!giro) {
        pintar(enEspera(desde, ms));
      } else {
        pintar(giro.en(Math.min(ms, giro.duracion)));
        if (golpe < giro.golpes.length && ms >= giro.golpes[golpe].ms) {
          if (golpe < 2) vibrar(10);
          golpe++;
        }
        if (ms >= giro.duracion) return caer.current();
      }
      cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [numero, quieto]);

  return (
    <div className="ruleta-rueda" aria-hidden="true">
      {madera}
      <div ref={cabezaRef} className="ruleta-cabeza">{cabeza}</div>
      <span className="ruleta-luz" />
      <span ref={bolaRef} className="ruleta-bola" />
    </div>
  );
}
