// «Mayor o menor»: hay una carta en la mesa y se dice si la siguiente sera mayor o menor. Cada acierto sube el
// bote; se puede plantar uno cuando quiera. La carta la saca el servidor, y la mano vive alli: si la pagina se
// cierra a la mitad, sigue donde estaba.

import { useEffect, useState } from 'react';
import { ACIERTOS_MAX, boteSiAcierta, CARTAS, multiplicador, nuevaClave, type Direccion, type EstadoMesa, type PendienteDe } from '@/lib/portal/club';
import { reportarErrorPortal } from '@/lib/portal/reportar';
import { DEL_JUEGO, lanzarConfeti } from './confeti';
import { useClub } from './contexto';
import { Fichero, fichaPara, Hoy } from './Fichero';
import { pedirJugada, useRetomar, useTurno } from './jugada';
import { esNegativa, fraseDe, jugarCarta, verCarta, type JugadaCarta } from './llamadas';
import { Marca } from './naipes';
import { Ficha } from './piezas';
import { sonarFicha, sonarGana, sonarNaipe, sonarPierde, vibrar } from './sonido';

/** Un naipe con sus dos caras. `carta` null: solo se sabe el dorso. */
function Naipe({ carta, vuelto, clase = '' }: { carta: number | null; vuelto: boolean; clase?: string }) {
  const { t } = useClub();
  return (
    <div className={`naipe ${clase}${vuelto ? ' naipe-vuelto' : ''}`} role={vuelto ? 'img' : undefined} aria-label={vuelto && carta ? t('mm_carta', { carta: CARTAS[carta - 1] }) : undefined} aria-hidden={vuelto ? undefined : 'true'}>
      <span className="naipe-cara naipe-dorso club-papel"><Marca /></span>
      {carta ? (
        <span className="naipe-cara naipe-frente">
          <i>{CARTAS[carta - 1]}<Ficha tam={11} /></i>
          <b>{CARTAS[carta - 1]}</b>
          {carta === 1 || carta > 10 ? <small>{t('mm_vale', { n: carta })}</small> : null}
          <i>{CARTAS[carta - 1]}<Ficha tam={11} /></i>
        </span>
      ) : null}
    </div>
  );
}

interface EnJuego {
  // La que habia en la mesa y la que sale. Null: se ha pedido y aun no ha contestado nadie.
  antes: number | null;
  sale: number | null;
}

interface Dicho {
  // Lo que se lee en grande, y la frase de debajo.
  cuanto: string | null;
  frase: string;
  como?: 'gana' | 'pierde';
}

type JugadaCartas = PendienteDe<'cartas'>;

// A partir de aqui lo ganado da para ensenarlo.
const PARA_ENSENAR = 100;

export function MayorMenor({ mesa }: { mesa: EstadoMesa }) {
  const club = useClub();
  const { estado, llave, t, n, quieto } = club;
  const [ficha, setFicha] = useState(() => fichaPara(Math.min(10, mesa.tope_tirada, Math.max(5, estado.saldo))));
  const [enJuego, setEnJuego] = useState<EnJuego | null>(null);
  const [dicho, setDicho] = useState<Dicho | null>(null);
  const [aMedias, setAMedias] = useState<JugadaCartas | null>(null);
  const [ganado, setGanado] = useState(0);
  // Cuantas cartas han pasado: cada una que llega a la izquierda lo hace deslizandose desde la derecha.
  const [pasadas, setPasadas] = useState(0);
  const turno = useTurno(club);

  const { bote, carta } = mesa;
  const abierta = bote !== null;
  // Lo ultimo: una mano empezada en otro movil. Lo que se puso en ella solo lo dice el estado entero, que viene de camino;
  // jugarla sin saberlo seria decir al cobrar que se ha ganado otra cosa.
  const espera = enJuego !== null || aMedias !== null || (abierta && mesa.inicial === null);

  // Quien no ha jugado nunca no tiene carta en la mesa: se pide la primera.
  useEffect(() => {
    if (carta !== null) return;
    verCarta(llave, nuevaClave()).then(
      (r) => (esNegativa(r) || r.bote !== null ? club.refrescar() : club.cambiar({ mesa: { ...mesa, carta: r.carta } })),
      (e) => setDicho({ cuanto: null, frase: t(fraseDe(e)) }),
    );
  }, [carta, club.reanudar]);

  const pausa = (ms: number) => new Promise((listo) => setTimeout(listo, quieto ? Math.min(ms, 80) : ms));

  /** Lo que queda en la mesa y en el saldo despues de una jugada. */
  const asentar = (r: JugadaCarta, puesto: number, conCarta: boolean) =>
    club.cambiar({ saldo: r.saldo, mesa: { ...mesa, carta: conCarta ? r.carta : r.antes, bote: r.bote, racha: r.racha, inicial: puesto, ganado_hoy: r.ganado_hoy } });

  /** Al saldo va el bote entero, pero lo que se puso al empezar ya era suyo: ganar, se gana lo demas. */
  const cobrar = (r: JugadaCarta, puesto: number) => {
    const cobra = r.cobra ?? 0;
    const gana = cobra - puesto;
    const cinco = (r.aciertos ?? 0) >= ACIERTOS_MAX ? `${t('mm_cinco', { max: ACIERTOS_MAX })} ` : '';
    const cuentas = { n: n(cobra), m: n(puesto) };
    setGanado(gana);
    // Con pocas fichas y una carta facil, el bote puede no haber subido: no hay nada que celebrar.
    if (gana <= 0) return setDicho({ cuanto: null, frase: cinco + t('recuperas', cuentas) });
    setDicho({ cuanto: t('ganas', { n: n(gana) }), frase: cinco + t('mm_cobras_det', cuentas), como: 'gana' });
    sonarGana(Math.min(1, cobra / 400));
    vibrar([30, 40, 60]);
    lanzarConfeti({ cuantos: gana >= PARA_ENSENAR ? 180 : 60, colores: DEL_JUEGO, desde: [0.5, 0.42] });
  };

  const contar = (r: JugadaCarta, puesto: number) => {
    if (r.cobra) return cobrar(r, puesto);
    if (r.bien) {
      setDicho({ cuanto: n(r.bote ?? 0), frase: t('mm_bien') });
      sonarGana(0);
      return vibrar(20);
    }
    // El bote no habia llegado a ser suyo: lo que pierde es lo que puso.
    const pierde = { n: n(puesto) };
    setDicho({ cuanto: null, frase: r.empate ? t('mm_empate', pierde) : t(r.carta > r.antes ? 'mm_era_mayor' : 'mm_era_menor', pierde), como: 'pierde' });
    sonarPierde();
    vibrar(40);
  };

  /** Pide la jugada y la ensena. False: no se ha hecho, y hay que mirar como esta la mesa. */
  const hacer = async (jugada: JugadaCartas): Promise<boolean> => {
    const deCarta = jugada.accion !== 'plantar';
    const { puesto } = jugada;
    if (deCarta) setEnJuego({ antes: jugada.carta, sale: null });
    const r = await pedirJugada(club, jugada, () => jugarCarta(llave, jugada), () => setDicho({ cuanto: null, frase: t('sin_respuesta') }));
    if (!turno.sigue()) return true;
    if (r === null) {
      setAMedias(jugada);
      setDicho({ cuanto: null, frase: t('a_medias') });
      return true;
    }
    if (esNegativa(r)) {
      if (r.error === 'cambio' && r.carta) {
        // Se ha jugado con el club abierto en otro sitio, o la mano se cobro sola por la noche: no se ha hecho nada.
        const { carta: hay, bote: queda = null, racha = 0, saldo = estado.saldo } = r;
        club.cambiar({ saldo, mesa: { ...mesa, carta: hay, bote: queda, racha, inicial: null } });
        setDicho({ cuanto: queda ? n(queda) : null, frase: t(hay === jugada.carta && !queda ? 'mm_acabada' : 'mm_cambio') });
      } else if (r.error === 'tope_dia') setDicho({ cuanto: null, frase: t('t_tope_dia', { n: n(mesa.tope_dia) }) });
      else if (!['nada_que_cobrar', 'sin_mesa', 'saldo'].includes(r.error)) setDicho({ cuanto: null, frase: t('fallo') });
      return false;
    }
    if (!deCarta) {
      asentar(r, puesto, true);
      cobrar(r, puesto);
      return true;
    }
    setEnJuego({ antes: r.antes, sale: r.carta });
    sonarNaipe();
    vibrar(12);
    await pausa(620);
    if (!turno.sigue()) return true;
    asentar(r, puesto, false);
    contar(r, puesto);
    await pausa(r.bien ? 900 : 1300);
    if (!turno.sigue()) return true;
    asentar(r, puesto, true);
    setPasadas((i) => i + 1);
    return true;
  };

  const resolver = async (jugada: JugadaCartas) => {
    if (!turno.tomar()) return;
    setAMedias(null);
    setGanado(0);
    setDicho(null);
    let bien = false;
    try {
      bien = await hacer(jugada);
    } catch (e) {
      reportarErrorPortal(e);
    }
    setEnJuego(null);
    turno.soltar();
    if (!bien) club.refrescar().catch(() => undefined);
  };
  useRetomar(club, 'cartas', resolver);

  const jugar = (accion: Direccion | 'plantar') => {
    if (espera || carta === null) return;
    if (!abierta) {
      const freno = mesa.ganado_hoy >= mesa.tope_dia ? t('t_tope_dia', { n: n(mesa.tope_dia) }) : ficha > estado.saldo ? (estado.saldo ? t('t_saldo', { n: n(estado.saldo) }) : t('t_saldo_cero')) : null;
      if (freno) {
        vibrar(30);
        return setDicho({ cuanto: null, frase: freno });
      }
      sonarFicha();
    }
    resolver({ tipo: 'cartas', clave: nuevaClave(), accion, apuesta: abierta ? 0 : ficha, carta, bote, puesto: abierta ? mesa.inicial ?? bote : ficha });
  };

  const enMesa = enJuego?.antes ?? carta;
  const elegir = (dir: Direccion) => {
    const x = enMesa ? multiplicador(enMesa, dir) : 0;
    const seria = enMesa ? boteSiAcierta(bote ?? ficha, enMesa, dir, mesa.tope_dia) : 0;
    return (
      <button type="button" className="naipe-elige" aria-disabled={!x || espera} onClick={() => (x ? jugar(dir) : undefined)}>
        <b>{t(`mm_${dir}`)}</b>
        <span>{x ? t('mm_te_quedas', { n: n(seria) }) : t('mm_imposible')}</span>
      </button>
    );
  };

  const lee: Dicho = dicho ?? (abierta ? { cuanto: n(bote), frase: t('mm_sigue') } : { cuanto: null, frase: t('mm_pregunta') });
  return (
    <>
      <div className="naipe-tapete">
        <p className="naipe-racha">
          <span className="club-oculto">{t('mm_racha', { n: mesa.racha, max: ACIERTOS_MAX })}</span>
          {Array.from({ length: ACIERTOS_MAX }, (_, i) => <i key={i} aria-hidden="true" className={i < mesa.racha ? 'naipe-racha-si' : undefined} />)}
        </p>
        <div className="naipe-mesa">
          <Naipe key={`a${pasadas}`} carta={enMesa} vuelto={enMesa !== null} clase={pasadas ? 'naipe-pasa' : ''} />
          <Naipe key={`b${pasadas}`} carta={enJuego?.sale ?? null} vuelto={enJuego?.sale != null} clase={enJuego && enJuego.sale === null ? 'naipe-espera' : ''} />
        </div>
        <div className={`naipe-dice${lee.como ? ` naipe-dice-${lee.como}` : ''}`} role="status">
          {lee.cuanto ? <b key={lee.cuanto}>{lee.cuanto}</b> : null}
          <p>{lee.frase}</p>
        </div>
        {ganado >= PARA_ENSENAR && !abierta && !enJuego ? <button type="button" className="naipe-comparte" onClick={() => club.compartir({ que: 'fichas', cuantas: ganado })}>{t('x_compartir')}</button> : null}
      </div>
      <Hoy ganado={mesa.ganado_hoy} tope={mesa.tope_dia} />
      <p className="mesa-letra">{t('mm_reglas', { max: ACIERTOS_MAX })} {t('no_dinero')}</p>

      <div className="mesa-mandos">
        <div className="naipe-elegir">{elegir('menor')}{elegir('mayor')}</div>
        {aMedias ? (
          <button type="button" className="boton boton-principal" onClick={() => resolver(aMedias)}>{t('reintentar')}</button>
        ) : abierta ? (
          <button type="button" className="boton boton-principal" disabled={espera} onClick={() => jugar('plantar')}>{t('mm_plantarse', { n: n(bote) })}</button>
        ) : <Fichero elegida={ficha} tope={mesa.tope_tirada} alElegir={(f) => { setFicha(f); setDicho(null); }} />}
      </div>
    </>
  );
}
