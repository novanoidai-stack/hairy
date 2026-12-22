// La ruleta: el tapete para poner fichas y el giro. El numero lo dice el servidor; lo que se calcula aqui (lo que se
// puede ganar, los topes) es para ensenarlo antes de girar.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  casillasGanadoras, colorDe, frenoAlPoner, frenoDe, gananciaMaxima, nuevaClave, totalDe,
  type Apuestas, type EstadoMesa, type Freno, type PendienteDe,
} from '@/lib/portal/club';
import type { TClub } from '@/lib/portal/textos/club';
import { Boton } from '../ui';
import { DEL_JUEGO, lanzarConfeti } from './confeti';
import { useClub, type Club } from './contexto';
import { Fichero, fichaPara, Hoy } from './Fichero';
import { pedirJugada, useRetomar, useTurno } from './jugada';
import { esNegativa, girar, type Tirada } from './llamadas';
import { Escena } from './piezas';
import { Rueda } from './Rueda';
import { sonarFicha, sonarGana, sonarPierde, vibrar } from './sonido';

interface Puesta {
  casilla: string;
  fichas: number;
}

const sumar = (puestas: Puesta[]) => puestas.reduce<Apuestas>((a, p) => ({ ...a, [p.casilla]: (a[p.casilla] ?? 0) + p.fichas }), {});

// La ultima jugada de esta persona, para repetirla aunque entre medias se haya ido a otra parte del club.
let ultima: { de: string; puestas: Puesta[] } | null = null;

// ------------------------------------------------------------------ el tapete

interface Casilla {
  id: string;
  // Columna y fila con el tapete de pie; en una pantalla ancha se tumba (club.css las cambia de sitio).
  c: number;
  f: number;
  cs?: number;
  fs?: number;
}

const CASILLAS: Casilla[] = [
  { id: 'N0', c: 3, f: 1, cs: 3 },
  ...Array.from({ length: 36 }, (_, i) => ({ id: `N${i + 1}`, c: 3 + (i % 3), f: 2 + Math.floor(i / 3) })),
  ...[1, 2, 3].map((d) => ({ id: `D${d}`, c: 2, f: d * 4 - 2, fs: 4 })),
  ...['bajo', 'par', 'rojo', 'negro', 'impar', 'alto'].map((id, i) => ({ id, c: 1, f: 2 + i * 2, fs: 2 })),
  ...[1, 2, 3].map((k) => ({ id: `C${k}`, c: k + 2, f: 14 })),
];

/** Como se llama una casilla y que pone en ella. */
function rotulo(id: string, t: TClub): { nombre: string; pone: string | null } {
  const v = Number(id.slice(1));
  if (id === 'N0') return { nombre: t('c_verde'), pone: '0' };
  if (/^N/.test(id)) return { nombre: t('c_numero', { n: v, color: t(`color_${colorDe(v)}`) }), pone: String(v) };
  if (/^D\d/.test(id)) return { nombre: t('c_docena', { d: v, a: v * 12 - 11, b: v * 12 }), pone: `${v * 12 - 11}–${v * 12}` };
  if (/^C\d/.test(id)) return { nombre: t('c_columna', { c: v }), pone: t('c_dos_a_uno') };
  if (id === 'bajo') return { nombre: t('c_tramo', { a: 1, b: 18 }), pone: '1–18' };
  if (id === 'alto') return { nombre: t('c_tramo', { a: 19, b: 36 }), pone: '19–36' };
  if (id === 'par' || id === 'impar') return { nombre: t(`c_${id}`), pone: t(`c_${id}`) };
  return { nombre: t(id === 'rojo' ? 'c_rojo' : 'c_negro'), pone: null };
}

function claseDe(id: string): string {
  if (/^N/.test(id)) return `mesa-${colorDe(Number(id.slice(1)))}`;
  return id.startsWith('C') ? 'mesa-fuera' : 'mesa-fuera mesa-lado';
}

const RUMBOS: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

/** Con el teclado, el tapete es una sola parada y dentro se anda con las flechas: son 49 casillas. */
function andar(e: KeyboardEvent<HTMLDivElement>): void {
  const rumbo = RUMBOS[e.key];
  const desde = (e.target as HTMLElement).closest('button')?.getBoundingClientRect();
  if (!rumbo || !desde) return;
  e.preventDefault();
  let mejor: HTMLButtonElement | null = null;
  let menos = Infinity;
  for (const b of e.currentTarget.querySelectorAll('button')) {
    const r = b.getBoundingClientRect();
    const dx = r.left + r.width / 2 - desde.left - desde.width / 2;
    const dy = r.top + r.height / 2 - desde.top - desde.height / 2;
    const avanza = dx * rumbo[0] + dy * rumbo[1];
    const lejos = avanza + 3 * Math.abs(dx * rumbo[1] + dy * rumbo[0]);
    if (avanza > 4 && lejos < menos) {
      menos = lejos;
      mejor = b;
    }
  }
  mejor?.focus();
}

function Tapete({ apuestas, salio, alPoner }: { apuestas: Apuestas; salio: number | null; alPoner: (casilla: string) => void }) {
  const { t } = useClub();
  const [foco, setFoco] = useState('N0');
  const ganan = useMemo(() => new Set(salio === null ? [] : casillasGanadoras(salio)), [salio]);
  return (
    <div className="mesa-tapete" role="group" aria-label={t('tapete')} onKeyDown={andar}>
      {CASILLAS.map(({ id, c, f, cs = 1, fs = 1 }) => {
        const { nombre, pone } = rotulo(id, t);
        const v = apuestas[id];
        return (
          <button
            key={id}
            type="button"
            tabIndex={id === foco ? 0 : -1}
            className={`mesa-casilla ${claseDe(id)}${v ? ' mesa-con' : ''}${ganan.has(id) ? ' mesa-gana' : ''}`}
            style={{ '--c': c, '--f': f, '--cs': cs, '--fs': fs } as CSSProperties}
            aria-label={v ? t('c_puesto', { casilla: nombre, n: v }) : nombre}
            onFocus={() => setFoco(id)}
            onClick={() => alPoner(id)}
          >
            {pone ? <span>{pone}</span> : <i className={`mesa-rombo mesa-${id}`} />}
            {v ? <b key={v} className={`mesa-pila ficha-${fichaPara(v)}${salio === null ? '' : ganan.has(id) ? ' mesa-pila-gana' : ' mesa-pila-pierde'}`}>{v}</b> : null}
          </button>
        );
      })}
    </div>
  );
}

function Ultimos({ numeros }: { numeros: number[] }) {
  const { t } = useClub();
  if (!numeros.length) return null;
  return (
    <p className="mesa-ultimos">
      <span className="club-oculto">{t('ultimos_todos', { lista: numeros.join(', ') })}</span>
      <span aria-hidden="true">{t('ultimos')}</span>
      {numeros.map((x, i) => <b key={`${numeros.length - i}-${x}`} aria-hidden="true" className={`mesa-${colorDe(x)}`}>{x}</b>)}
    </p>
  );
}

// ------------------------------------------------------------------ el giro

/** Lo que ha dejado la tirada, dicho en una frase. El premio trae dentro lo apostado, que ya era suyo. */
function resumen(r: Tirada, { t, n }: Club): string {
  if (!r.premio) return t('no_toca');
  return r.premio > r.apuesta ? t('ganas', { n: n(r.premio - r.apuesta) }) : t('recuperas', { n: n(r.premio), m: n(r.apuesta) });
}

const loQueSale = (numero: number, t: TClub) => t('sale', { n: numero, color: t(`color_${colorDe(numero)}`) });

// Ocho veces lo puesto, o cien fichas limpias: eso se saborea, y la pantalla no se cierra sola.
const esGrande = (r: Tirada) => r.premio >= r.apuesta * 8 || r.premio - r.apuesta >= 100;

interface EnGiro {
  numero: number | null;
  sale: Tirada | null;
  recado: string | null;
}

function Giro({ giro, alCaer, alCerrar }: { giro: EnGiro; alCaer: () => void; alCerrar: () => void }) {
  const club = useClub();
  const { t } = club;
  const { sale } = giro;
  const grande = sale !== null && esGrande(sale);
  useEffect(() => {
    if (!sale || grande) return;
    const reloj = setTimeout(alCerrar, sale.premio > sale.apuesta ? 2300 : 1700);
    return () => clearTimeout(reloj);
  }, [sale]);
  return (
    <div className="ruleta-giro" onClick={() => (sale && !grande ? alCerrar() : undefined)}>
      <Rueda numero={giro.numero} quieto={club.quieto} alCaer={alCaer} />
      <div className="ruleta-sale" role="status">
        {sale ? (
          <>
            <b className={`mesa-${colorDe(sale.numero)}`} aria-hidden="true">{sale.numero}</b>
            <p><strong>{resumen(sale, club)}</strong><span>{loQueSale(sale.numero, t)}</span></p>
          </>
        ) : <p>{giro.recado ?? t('no_va_mas')}</p>}
      </div>
      <div className="ruleta-botones">
        {grande ? (
          <>
            <Boton onClick={alCerrar}>{t('seguir')}</Boton>
            <Boton variante="secundario" onClick={() => club.compartir({ que: 'fichas', cuantas: sale.premio - sale.apuesta })}>{t('x_compartir')}</Boton>
          </>
        ) : null}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ la jugada

type JugadaRuleta = PendienteDe<'ruleta'>;

export function Ruleta({ mesa }: { mesa: EstadoMesa }) {
  const club = useClub();
  const { estado, t, n } = club;
  const [ficha, setFicha] = useState(() => fichaPara(Math.min(10, mesa.tope_numero, Math.max(5, estado.saldo))));
  const [puestas, setPuestas] = useState<Puesta[]>([]);
  const [recado, setRecado] = useState<string | null>(null);
  const [giro, setGiro] = useState<EnGiro | null>(null);
  const [recogida, setRecogida] = useState<{ numero: number; apuestas: Apuestas } | null>(null);
  const [aMedias, setAMedias] = useState<JugadaRuleta | null>(null);
  const turno = useTurno(club);
  const tirada = useRef<{ r: Tirada; apuestas: Apuestas } | null>(null);
  const apuestas = useMemo(() => sumar(puestas), [puestas]);
  const total = totalDe(apuestas);

  // Al irse a otra parte del club, lo que hubiera en el tapete vuelve al saldo.
  useEffect(() => () => club.retener(0), []);
  useEffect(() => {
    if (!recogida) return;
    const reloj = setTimeout(() => setRecogida(null), 3200);
    return () => clearTimeout(reloj);
  }, [recogida]);

  const colocar = (nuevas: Puesta[]) => {
    setPuestas(nuevas);
    club.retener(totalDe(sumar(nuevas)));
    setRecogida(null);
    setRecado(null);
  };

  const frenar = (freno: Freno, falta = 0) => {
    const quedan = estado.saldo - total;
    vibrar(30);
    if (freno === 'tope_dia') setRecado(t('t_tope_dia', { n: n(mesa.tope_dia) }));
    else if (freno === 'tope_numero') setRecado(t('t_tope_numero', { n: n(mesa.tope_numero) }));
    else if (freno === 'tope_tirada') setRecado(t('t_tope_tirada', { n: n(mesa.tope_tirada) }));
    else if (falta) setRecado(t('t_saldo_repetir', { n: n(falta) }));
    else setRecado(quedan > 0 ? t('t_saldo', { n: n(quedan) }) : t('t_saldo_cero'));
  };

  const poner = (casilla: string) => {
    if (aMedias) return;
    const freno = frenoAlPoner(apuestas, casilla, ficha, estado.saldo, mesa);
    if (freno) return frenar(freno);
    colocar([...puestas, { casilla, fichas: ficha }]);
    sonarFicha();
    vibrar(8);
  };

  const repetir = () => {
    if (!ultima) return;
    const otra = sumar(ultima.puestas);
    const freno = frenoDe(otra, estado.saldo, mesa);
    if (freno) return frenar(freno, totalDe(otra) - estado.saldo);
    colocar(ultima.puestas);
    sonarFicha();
  };

  const resolver = async (jugada: JugadaRuleta) => {
    if (!turno.tomar()) return;
    setAMedias(null);
    setRecado(null);
    setRecogida(null);
    setGiro({ numero: null, sale: null, recado: null });
    const r = await pedirJugada(club, jugada, () => girar(club.llave, jugada.apuestas, jugada.clave), () => setGiro((g) => g && { ...g, recado: t('sin_respuesta') }));
    if (!turno.sigue()) return;
    if (r !== null && !esNegativa(r)) {
      tirada.current = { r, apuestas: jugada.apuestas };
      return setGiro({ numero: r.numero, sale: null, recado: null });
    }
    // Sin respuesta, la jugada sigue en el aire y no se puede hacer otra encima. Con un no, no ha pasado nada.
    setGiro(null);
    if (r === null) {
      setAMedias(jugada);
      setRecado(t('a_medias'));
    } else if (r.error === 'tope_dia' || r.error === 'tope_numero' || r.error === 'tope_tirada' || r.error === 'saldo') {
      frenar(r.error);
    } else {
      setRecado(t('fallo'));
    }
    turno.soltar();
    if (r !== null) club.refrescar().catch(() => undefined);
  };
  useRetomar(club, 'ruleta', resolver);

  // La bola se ha parado: ahora, y no antes, se mueve el saldo.
  const alCaer = () => {
    const hecho = tirada.current;
    if (!hecho) return;
    const { r } = hecho;
    club.cambiar({ saldo: r.saldo, mesa: { ...mesa, ganado_hoy: r.ganado_hoy, ultimos: [r.numero, ...mesa.ultimos].slice(0, 12) } });
    club.retener(0);
    setPuestas([]);
    setGiro({ numero: r.numero, sale: r, recado: null });
    if (r.premio > r.apuesta) {
      sonarGana(Math.min(1, r.premio / r.apuesta / 18));
      vibrar([30, 40, 60]);
      lanzarConfeti({ cuantos: esGrande(r) ? 200 : 60, colores: DEL_JUEGO, desde: [0.5, 0.4] });
    } else {
      sonarPierde();
      vibrar(25);
    }
  };

  const cerrar = () => {
    const hecho = tirada.current;
    if (!hecho) return;
    tirada.current = null;
    setGiro(null);
    setRecogida({ numero: hecho.r.numero, apuestas: hecho.apuestas });
    setRecado(`${loQueSale(hecho.r.numero, t)}. ${resumen(hecho.r, club)}`);
    turno.soltar();
  };

  const girarYa = () => {
    if (aMedias) return resolver(aMedias);
    if (!total) {
      vibrar(30);
      return setRecado(t('pon_antes'));
    }
    ultima = { de: estado.codigo, puestas };
    return resolver({ tipo: 'ruleta', clave: nuevaClave(), apuestas });
  };

  const hayUltima = ultima?.de === estado.codigo;
  return (
    <>
      <Ultimos numeros={mesa.ultimos} />
      <Tapete apuestas={recogida?.apuestas ?? apuestas} salio={recogida?.numero ?? null} alPoner={poner} />
      <Hoy ganado={mesa.ganado_hoy} tope={mesa.tope_dia} />
      <p className="mesa-letra">{t('max_tirada', { n: n(mesa.tope_tirada) })} {t('max_numero', { n: n(mesa.tope_numero) })}. {t('no_dinero')}</p>

      <div className="mesa-mandos">
        <div className="mesa-dice">
          <p role="status">{recado ?? (total ? t('puesto', { n: n(total), max: n(gananciaMaxima(apuestas)) }) : t('pon'))}</p>
          {total && !aMedias ? <button type="button" onClick={() => colocar([])}>{t('limpiar')}</button> : null}
        </div>
        <Fichero elegida={ficha} tope={mesa.tope_tirada} alElegir={setFicha} />
        <div className="mesa-acciones">
          {total && !aMedias ? <button type="button" onClick={() => colocar(puestas.slice(0, -1))}>{t('deshacer')}</button>
            : hayUltima && !aMedias ? <button type="button" onClick={repetir}>{t('repetir')}</button> : null}
          <Boton onClick={girarYa}>{aMedias ? t('reintentar') : total ? t('girar_con', { n: n(total) }) : t('girar')}</Boton>
        </div>
      </div>

      <Escena abierta={giro !== null} titulo={t('ruleta')} cerrable={giro?.sale != null} alCerrar={cerrar}>
        {giro ? <Giro giro={giro} alCaer={alCaer} alCerrar={cerrar} /> : null}
      </Escena>
    </>
  );
}
