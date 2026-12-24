// Los pasos del recorrido que no son una pantalla: el indice, el certificado, la mensualidad y lo que falta.
import { useState } from 'react';
import { euros, loQueFalta, loQueFunciona, type DatosRecorrido, type Paso } from '@/lib/portal/recorrido';
import type { CondicionesRed } from '@/lib/portal/redDomicilio';
import { Icono } from '../ui';

export function Indice({ pasos, ir }: { pasos: Paso[]; ir: (n: number) => void }) {
  return (
    <ol className="re-indice">
      {pasos.map((p, i) => (i === 0 ? null : (
        <li key={p.id}><button type="button" onClick={() => ir(i)}><span>{p.titulo}</span><Icono nombre="derecha" /></button></li>
      )))}
    </ol>
  );
}

export function Certificado({ red }: { red: CondicionesRed }) {
  const pasos: [string, string][] = [
    ['Pide entrar', 'Desde tu web, con su cuenta. Te llega al programa y tú decides.'],
    ['Practica contigo', 'Con tu equipo y sin cobrar, hasta que lo veas listo.'],
    ['Hace la prueba', red.prueba_cents ? `Cuesta ${euros(red.prueba_cents)}, una sola vez.` : 'Es gratis.'],
    ['Lo compruebas', 'La prueba, su DNI, que es autónomo y que tiene seguro. Las cuatro cosas o no hay certificado.'],
    ['Sale en tu web', 'Cada barbero dice a qué barrios va y cuánto cobra. La gente le reserva y le paga directamente.'],
  ];
  return (
    <ol className="re-escalera">
      {pasos.map(([que, como]) => <li key={que}><strong>{que}</strong><p>{como}</p></li>)}
    </ol>
  );
}

const MAXIMO = 30;

export function Cuota({ red }: { red: CondicionesRed }) {
  const [n, setN] = useState(10);
  const reglas: [string, string][] = [
    ['Qué recibe', 'Tu certificado, salir en tu web y su agenda incluida.'],
    ['Cuándo empieza a pagar', red.cuota_desde_cliente > 0 ? `Cuando tu web le ha llevado ${red.cuota_desde_cliente} clientes. Hasta entonces, nada.` : 'Desde el primer mes.'],
    ['Cómo paga', 'Con tu enlace de pago, cada mes. En el programa tú marcas «Ya paga» o «No ha pagado».'],
    ['Si no paga', 'A los quince días deja de salir en la web.'],
    ['Lo que cobra en cada casa', 'Es suyo entero. No hay comisión.'],
  ];
  return (
    <div className="re-cuota">
      <label htmlFor="re-barberos">{n} {n === 1 ? 'barbero' : 'barberos'} con certificado</label>
      <input id="re-barberos" type="range" min={1} max={MAXIMO} value={n} onChange={(e) => setN(Number(e.currentTarget.value))} />
      <p className="re-suma" role="status"><strong>{euros(n * red.cuota_cents)}</strong> al mes, más IVA</p>
      <p className="nota">{n} × {euros(red.cuota_cents)}. En un año, {euros(n * red.cuota_cents * 12)}.</p>
      <dl>{reglas.map(([que, como]) => <div key={que}><dt>{que}</dt><dd>{como}</dd></div>)}</dl>
    </div>
  );
}

export function Estado({ datos }: { datos: DatosRecorrido }) {
  return (
    <div className="re-estado">
      <h2>Ya funciona</h2>
      <ul>{loQueFunciona(datos).map((x) => <li key={x}><Icono nombre="check" /><span>{x}</span></li>)}</ul>
      <h2>Falta</h2>
      <ol>{loQueFalta(datos).map(([que, como]) => <li key={que}><strong>{que}</strong><p>{como}</p></li>)}</ol>
    </div>
  );
}
