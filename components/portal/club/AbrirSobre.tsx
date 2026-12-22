// Abrir un sobre: se rasga con el dedo (o con el boton), salen tres cartas boca abajo y se les da la vuelta una a
// una. Lo que toca lo ha decidido el servidor al acabar de rasgarlo; aqui solo se descubre.

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { saldoAlDescubrir, type CartaSobre } from '@/lib/portal/club';
import type { ClaveClub } from '@/lib/portal/textos/club';
import { Boton, urlPropia } from '../ui';
import { delNegocio, lanzarConfeti } from './confeti';
import { useClub, type Logro } from './contexto';
import { pedirJugada, useTurno } from './jugada';
import { abrirSobre, esNegativa, type SobreAbierto } from './llamadas';
import { Dorso, Frente, Sobre } from './naipes';
import { Escena } from './piezas';
import { sonarBrillo, sonarFichas, sonarNaipe, sonarRasgado, vibrar } from './sonido';

const VALE: Record<CartaSobre['tipo'], number> = { fichas: 0, coleccion: 1, premio: 2 };
const DONDE: Record<CartaSobre['tipo'], ClaveClub> = { fichas: 's_en_saldo', coleccion: 's_en_album', premio: 's_en_vales' };
const FALLOS: Record<string, ClaveClub> = { sin_cartas: 's_sin_cartas', sobre: 's_caducado' };

/** Lo que se ensena fuera: lo mejor de las tres. */
function paraEnsenar(r: SobreAbierto, cartas: CartaSobre[], premio: string | null): Logro {
  if (r.coleccion_completa && premio) return { que: 'coleccion', premio };
  const mejor = cartas[cartas.length - 1];
  if (mejor.tipo === 'fichas') return { que: 'fichas', cuantas: cartas.reduce((suma, c) => suma + (c.fichas ?? 0), 0) };
  if (mejor.tipo === 'premio') return { que: 'premio', nombre: mejor.nombre, detalle: mejor.detalle };
  return { que: 'carta', nombre: mejor.nombre, imagen: mejor.imagen };
}

/** El sobre cerrado. Se rasga siguiendo el dedo de lado a lado; lo rasgado se queda rasgado si se suelta. */
function Rasgar({ alAcabar }: { alAcabar: () => void }) {
  const { t, quieto } = useClub();
  const [rasgado, setRasgado] = useState(0);
  // Lo mismo, pero al momento: entre dos pintadas llegan varios movimientos del dedo.
  const va = useRef(0);
  const dedo = useRef<{ x: number; de: number } | null>(null);
  const cuadro = useRef(0);
  useEffect(() => () => cancelAnimationFrame(cuadro.current), []);

  const llegar = (hasta: number) => {
    if (va.current === 1 || hasta <= va.current) return;
    const acaba = hasta > 0.94;
    sonarRasgado((hasta - va.current) * 12);
    if (Math.floor(hasta * 8) > Math.floor(va.current * 8)) vibrar(6);
    va.current = acaba ? 1 : hasta;
    setRasgado(va.current);
    if (!acaba) return;
    vibrar([20, 20, 40]);
    alAcabar();
  };
  const mover = (e: PointerEvent<HTMLDivElement>) => {
    const ancho = e.currentTarget.querySelector<HTMLElement>('.sobre')?.offsetWidth;
    // De izquierda a derecha o al reves: lo que cuenta es lo que se ha andado.
    if (dedo.current && ancho) llegar(dedo.current.de + Math.abs(e.clientX - dedo.current.x) / (ancho * 0.8));
  };
  const soltar = () => {
    dedo.current = null;
  };
  // Con el boton se rasga solo, a la velocidad de una mano.
  const rasgarSolo = () => {
    if (quieto) return llegar(1);
    let antes = performance.now();
    const paso = (ahora: number) => {
      llegar(va.current + Math.max(1, ahora - antes) / 560);
      antes = ahora;
      if (va.current < 1) cuadro.current = requestAnimationFrame(paso);
    };
    cancelAnimationFrame(cuadro.current);
    cuadro.current = requestAnimationFrame(paso);
  };

  return (
    <>
      <div
        className="sobre-rasgar"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dedo.current = { x: e.clientX, de: va.current };
        }}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={soltar}
      >
        <Sobre rasgado={rasgado} />
      </div>
      <p className="sobre-pista">{t('s_rasga')}</p>
      <Boton variante="secundario" onClick={rasgarSolo}>{t('s_abrir')}</Boton>
    </>
  );
}

/** Las tres cartas. La que se toca sale al centro, se da la vuelta y vuelve a su sitio. */
function Mano({ cartas, vueltas, centro, alTocar }: { cartas: CartaSobre[]; vueltas: number[]; centro: number | null; alTocar: (i: number) => void }) {
  const { t } = useClub();
  return (
    <div className="mano">
      {cartas.map((c, i) => {
        const vuelta = vueltas.includes(i);
        return (
          <button
            key={i}
            type="button"
            className={`carta${vuelta ? ' carta-vuelta' : ''}${centro === i ? ' carta-centro' : ''}`}
            style={{ '--i': i - (cartas.length - 1) / 2, '--n': i } as CSSProperties}
            aria-label={vuelta ? `${c.nombre}. ${t(DONDE[c.tipo])}` : t('s_boca_abajo', { n: i + 1 })}
            onClick={() => alTocar(i)}
          >
            <span className="carta-gira"><Dorso /><Frente carta={c} /></span>
          </button>
        );
      })}
    </div>
  );
}

export function AbrirSobre({ sobre, retoma, alSeguir, alCerrar }: { sobre: string; retoma: boolean; alSeguir: () => void; alCerrar: () => void }) {
  const club = useClub();
  const { estado, llave, t, n, quieto } = club;
  const [abierto, setAbierto] = useState<SobreAbierto | null>(null);
  const [cartas, setCartas] = useState<CartaSobre[]>([]);
  const [vueltas, setVueltas] = useState<number[]>([]);
  // Las que ya estan boca arriba, al momento: entre dos toques seguidos la pantalla aun no se ha vuelto a pintar.
  const vistas = useRef<number[]>([]);
  // Se estan volviendo todas solas. Lo que les falta por volverse se para si se cierra antes.
  const [solas, setSolas] = useState(false);
  const relojes = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [centro, setCentro] = useState<number | null>(null);
  const [fin, setFin] = useState(false);
  const [recado, setRecado] = useState<string | null>(null);
  const [aMedias, setAMedias] = useState(false);
  const [pidiendo, setPidiendo] = useState(retoma);
  const turno = useTurno(club);
  const [rasgado, setRasgado] = useState(retoma);
  // El album de antes de abrirlo: al completarlo vuelve a empezar, y aqui hay que contar lo que se ha ganado.
  const premio = useRef(estado.coleccion?.premio ?? null);
  // Un sobre que ya se habia abierto puede traer sus fichas contadas en el saldo que se ve: no se vuelven a sumar.
  const contadas = useRef(false);

  const pedir = async () => {
    if (!turno.tomar()) return;
    setRecado(null);
    setAMedias(false);
    setPidiendo(true);
    const r = await pedirJugada(club, { tipo: 'sobre', sobre }, () => abrirSobre(llave, sobre), () => setRecado(t('sin_respuesta')));
    if (!turno.sigue()) return;
    setPidiendo(false);
    if (r === null || esNegativa(r)) {
      setAMedias(r === null);
      setRecado(t(r === null ? 'a_medias' : FALLOS[r.error] ?? 'fallo'));
      return turno.soltar();
    }
    // Primero lo corriente y al final lo mejor.
    const mano = [...r.cartas].sort((a, b) => VALE[a.tipo] - VALE[b.tipo] || (a.fichas ?? 0) - (b.fichas ?? 0));
    for (const c of mano) if (c.imagen) new Image().src = urlPropia(c.imagen);
    contadas.current = Boolean(r.repetido) && r.saldo === estado.saldo;
    setCartas(mano);
    setAbierto(r);
    setRecado(null);
  };
  useEffect(() => {
    if (rasgado) pedir();
  }, [rasgado]);
  // Si se corto a la mitad y vuelve la red, se termina solo.
  useEffect(() => {
    if (aMedias) pedir();
  }, [club.reanudar]);

  const parar = () => relojes.current.forEach(clearTimeout);
  useEffect(() => parar, []);

  const descubrir = (i: number) => {
    if (!abierto || vistas.current.includes(i)) return;
    const c = cartas[i];
    vistas.current = [...vistas.current, i];
    setVueltas(vistas.current);
    sonarNaipe();
    vibrar(12);
    if (c.tipo === 'fichas') {
      if (!contadas.current) club.cambiar({ saldo: saldoAlDescubrir(abierto.saldo, cartas, vistas.current) });
      setTimeout(() => sonarFichas(5), 380);
    } else {
      setTimeout(() => {
        sonarBrillo();
        vibrar([20, 30, 40]);
        lanzarConfeti({ cuantos: c.tipo === 'premio' ? 160 : 70, colores: delNegocio(), desde: [0.5, 0.4] });
      }, 420);
    }
  };
  const tocar = (i: number) => {
    if (solas) return;
    // La del centro se aparta al volver a tocarla; mientras haya una en el centro no se coge otra.
    if (centro !== null) return setCentro(null);
    descubrir(i);
    setCentro(i);
  };
  const todas = () => {
    if (solas) return;
    setSolas(true);
    const faltan = cartas.map((_, i) => i).filter((i) => !vistas.current.includes(i));
    relojes.current = faltan.map((i, orden) => setTimeout(() => descubrir(i), quieto ? 0 : orden * 260));
  };

  const hechas = cartas.length > 0 && vueltas.length === cartas.length;
  // Vistas las tres, el resumen: enseguida si se han dado la vuelta a la vez, o al apartar la ultima.
  useEffect(() => {
    if (!hechas || centro !== null) return;
    const reloj = setTimeout(() => setFin(true), quieto ? 0 : 500);
    return () => clearTimeout(reloj);
  }, [hechas, centro]);

  /** Se cierra a medias o al final: en los dos casos lo que ha tocado ya es suyo. Si no se ha podido abrir, se mira por que. */
  const salir = (despues: () => void) => {
    parar();
    if (abierto) {
      const suyas = new Set(cartas.map((c) => c.id));
      club.cambiar({
        saldo: abierto.saldo,
        sobres: estado.sobres.filter((s) => s.id !== sobre),
        vales: [...estado.vales, ...abierto.vales],
        // Al completarla se gasta entera, tambien lo que venia en este sobre.
        coleccion: estado.coleccion && { ...estado.coleccion, cartas: estado.coleccion.cartas.map((c) => ({ ...c, tengo: !abierto.coleccion_completa && (c.tengo || suyas.has(c.id)) })) },
      });
      turno.soltar();
    }
    if (rasgado) club.refrescar().catch(() => undefined);
    despues();
  };

  const quedan = estado.sobres.filter((s) => s.id !== sobre).length;
  const completa = Boolean(abierto?.coleccion_completa && premio.current);
  const vista = centro === null ? null : cartas[centro];
  const nombreDe = (c: CartaSobre) => (c.tipo === 'fichas' ? t('x_n_fichas', { n: n(c.fichas ?? 0) }) : c.nombre);
  return (
    <Escena abierta titulo={t('s_abrir')} cerrable={!pidiendo} alCerrar={() => salir(alCerrar)}>
      <div className={`sobre-sala${fin ? ' sobre-fin' : ''}`}>
        {!rasgado ? <Rasgar alAcabar={() => setTimeout(() => setRasgado(true), quieto ? 0 : 260)} /> : null}
        {rasgado && !abierto ? (
          <>
            <div className="sobre-rasgar sobre-abierto"><Sobre rasgado={1} /></div>
            <p className="sobre-pista" role="status">{recado}</p>
            {aMedias ? <Boton onClick={pedir}>{t('reintentar')}</Boton> : null}
            {recado && !aMedias && !pidiendo ? <Boton variante="secundario" onClick={() => salir(alCerrar)}>{t('cerrar')}</Boton> : null}
          </>
        ) : null}
        {abierto ? (
          <>
            {fin ? <h2 role="status">{completa ? t('col_completa') : t('s_te_ha_tocado')}</h2> : null}
            <Mano cartas={cartas} vueltas={vueltas} centro={centro} alTocar={fin ? () => undefined : tocar} />
            {fin ? (
              <>
                <ul className="sobre-lista">
                  {cartas.map((c, i) => <li key={i}><b>{nombreDe(c)}</b><span>{t(DONDE[c.tipo])}</span></li>)}
                </ul>
                {cartas.length < 3 ? <p>{t('s_menos')}</p> : null}
                {completa ? <p>{t('col_completa_texto', { premio: premio.current ?? '' })}</p> : null}
                {abierto.repetido && !retoma ? <p>{t('s_repetido')}</p> : null}
                <div className="club-celebra-botones">
                  {quedan ? <Boton onClick={() => salir(alSeguir)}>{t('s_otro')}</Boton> : <Boton onClick={() => salir(alCerrar)}>{t('s_listo')}</Boton>}
                  <Boton variante="secundario" onClick={() => club.compartir(paraEnsenar(abierto, cartas, premio.current))}>{t('x_compartir')}</Boton>
                </div>
              </>
            ) : (
              <>
                <p className="sobre-pista" role="status">{vista ? <span><b>{nombreDe(vista)}</b> {t(DONDE[vista.tipo])}</span> : hechas ? null : t('s_toca')}</p>
                {vista ? <Boton variante="secundario" onClick={() => setCentro(null)}>{t('s_seguir')}</Boton> : <Boton variante="enlace" disabled={hechas || solas} onClick={todas}>{t('s_todas')}</Boton>}
              </>
            )}
          </>
        ) : null}
      </div>
    </Escena>
  );
}
