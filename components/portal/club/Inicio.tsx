// La primera parte del club: lo que tienes, lo que puedes hacer con ello y como se consigue mas.

import { useEffect, useRef, useState } from 'react';
import { rutaNegocio, urlNegocio } from '@/lib/negocio/enlaces';
import { estadoPremio, lineasDe, proximoPremio } from '@/lib/portal/club';
import type { ClaveClub } from '@/lib/portal/textos/club';
import { Boton, BotonEnlace, Campo } from '../ui';
import { delNegocio, lanzarConfeti } from './confeti';
import { useClub } from './contexto';
import { PonerEnInicio } from './instalar';
import { esNegativa, sinRespuesta, usarCodigo } from './llamadas';
import { Cifra, dia, ListaGana, Moneda, ValeCorto } from './piezas';
import { sonarFichas, vibrar } from './sonido';

/** La primera vez. Se queda en su sitio, sin tapar nada, hasta que se cierra. */
function Bienvenida({ fichas, alCerrar }: { fichas: number; alCerrar: () => void }) {
  const { t, n } = useClub();
  useEffect(() => {
    const reloj = setTimeout(() => lanzarConfeti({ cuantos: 70, colores: delNegocio(), desde: [0.5, 0.3] }), 350);
    return () => clearTimeout(reloj);
  }, []);
  return (
    <section className="club-bienvenida" role="status">
      <h2>{t('bienvenida')}</h2>
      <p>{t('bienvenida_texto', { n: n(fichas) })}</p>
      <Boton variante="secundario" onClick={alCerrar}>{t('bienvenida_ok')}</Boton>
    </section>
  );
}

function Tengo() {
  const { estado, saldo, marca, t, n, loc, ir } = useClub();
  const proximo = proximoPremio(estado.premios, saldo);
  return (
    <section className="club-tengo">
      <div>
        <h1>{estado.persona ? t('hola', { persona: estado.persona }) : t('hola_sin')}</h1>
        <p className={saldo > 9999 ? 'club-grande club-grande-larga' : 'club-grande'} aria-hidden="true"><Cifra valor={saldo} /></p>
        <p className="club-oculto">{t('tienes', { n: n(saldo) })}</p>
        <p className="club-grande-que" aria-hidden="true">{t('fichas')}</p>
      </div>
      {/* Da una vuelta al llegar y cada vez que cambia lo que hay. */}
      <Moneda key={estado.saldo} imagen={marca.icono ?? marca.logo} />
      <p className="club-frase">{estado.caducan && saldo > 0 ? t('caducan', { fecha: dia(estado.caducan, loc) }) : t('sin_fichas')}</p>
      {proximo ? (
        <button type="button" className="club-proximo" onClick={() => ir('premios')}>
          <span className="club-avance" aria-hidden="true"><i style={{ transform: `scaleX(${saldo / proximo.fichas})` }} /></span>
          <span className="club-frase">{t('faltan_para', { n: n(proximo.fichas - saldo), premio: proximo.nombre })}</span>
        </button>
      ) : null}
    </section>
  );
}

/** Algo que ya se puede hacer, y el boton que lleva a hacerlo. */
function Atajo({ texto, accion, alTocar }: { texto: string; accion: string; alTocar: () => void }) {
  return <button type="button" className="club-atajo" onClick={alTocar}><span>{texto}</span><b>{accion}</b></button>;
}

function LlegaPara() {
  const { estado, saldo, t, n, ir } = useClub();
  const puede = estado.premios.filter((p) => estadoPremio(p, saldo) === 'puede');
  if (!puede.length) return null;
  return <Atajo texto={puede.length === 1 ? t('llega_uno', { premio: puede[0].nombre }) : t('llega_varios', { n: n(puede.length) })} accion={t('ver')} alTocar={() => ir('premios')} />;
}

const FALLOS: Record<string, ClaveClub> = { codigo: 'e_codigo', caducado: 'e_caducado', usado: 'e_usado', agotado: 'e_agotado_codigo', limite: 'e_limite' };

/** Los codigos que se dicen en directo o se ponen en un cartel. */
function MeterCodigo() {
  const club = useClub();
  const { t, n } = club;
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [bien, setBien] = useState<string | null>(null);
  const [pidiendo, setPidiendo] = useState(false);
  // Si se corta la red, el primer intento pudo contar: entonces «ya usado» significa que esta sumado.
  const cortado = useRef(false);

  const sumar = async () => {
    const limpio = codigo.trim();
    setBien(null);
    if (!limpio) return setError(t('codigo_vacio'));
    if (!club.empezar()) return;
    setError(null);
    setPidiendo(true);
    try {
      const r = await usarCodigo(club.llave, limpio);
      if (!esNegativa(r)) {
        club.cambiar({ saldo: r.saldo });
        setBien(t('codigo_bien', { n: n(r.fichas) }));
        setCodigo('');
        sonarFichas(8);
        vibrar([15, 30, 15]);
        lanzarConfeti({ cuantos: 60, colores: delNegocio(), desde: [0.5, 0.6] });
      } else if (r.error === 'usado' && cortado.current) {
        setBien(t('codigo_ya'));
        setCodigo('');
      } else {
        setError(t(FALLOS[r.error] ?? 'fallo'));
      }
      cortado.current = false;
    } catch (e) {
      cortado.current = sinRespuesta(e);
      setError(t(cortado.current ? 'sin_red_texto' : 'fallo'));
    } finally {
      setPidiendo(false);
      club.acabar();
      club.refrescar().catch(() => undefined);
    }
  };

  return (
    <section className="club-bloque">
      <h2>{t('codigo')}</h2>
      <p className="club-frase">{t('codigo_texto')}</p>
      <form
        className="club-codigo"
        onSubmit={(e) => {
          e.preventDefault();
          sumar();
        }}
      >
        <Campo
          etiqueta={t('codigo_campo')}
          placeholder={t('codigo_campo')}
          value={codigo}
          error={error}
          pista={bien}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
          maxLength={24}
          onInput={(e) => {
            setCodigo(e.currentTarget.value.toUpperCase());
            setError(null);
            setBien(null);
          }}
        />
        <Boton type="submit" variante="secundario" cargando={pidiendo}>{t('codigo_boton')}</Boton>
      </form>
    </section>
  );
}

function Invitar() {
  const { estado, marca, t, n, avisar } = useClub();
  const [aMano, setAMano] = useState(false);
  const { por_amigo: yo, amigo_nuevo: el } = estado.gana;
  // Sin reservas en la web no hay enlace que mandar.
  if (!yo || !marca.paginas.reservar) return null;
  const url = urlNegocio(marca, 'reservar', `?amigo=${encodeURIComponent(estado.codigo)}`);
  const frase = el ? t('invitar_mensaje2', { nombre: marca.nombre ?? '', n: n(el) }) : t('invitar_mensaje', { nombre: marca.nombre ?? '' });
  const mandar = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ text: frase, url });
        return;
      } catch (e) {
        // Cerrar la hoja de compartir no es un fallo.
        if ((e as Error).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${frase} ${url}`);
      avisar(t('copiado'));
    } catch {
      setAMano(true);
    }
  };
  return (
    <section className="club-bloque">
      <h2>{t('invitar')}</h2>
      <p className="club-frase">{el ? t('invitar_texto2', { yo: n(yo), el: n(el) }) : t('invitar_texto', { yo: n(yo) })}</p>
      <Boton variante="secundario" onClick={mandar}>{t('invitar_boton')}</Boton>
      {aMano ? <Campo etiqueta={t('copia_tu')} value={url} readOnly onFocus={(e) => e.currentTarget.select()} /> : null}
    </section>
  );
}

const DE_ENTRADA = 6;

function Movimientos() {
  const { estado, t, n, loc } = useClub();
  const [todos, setTodos] = useState(false);
  const lineas = lineasDe(estado.movimientos);
  return (
    <section className="club-bloque">
      <h2>{t('movimientos')}</h2>
      {lineas.length ? (
        <ul className="club-lista">
          {lineas.slice(0, todos ? undefined : DE_ENTRADA).map((m) => (
            <li key={m.cuando + m.clave} className="club-linea">
              <span className="fila-texto">
                <span className="fila-titulo">{m.nota ? `${t(m.clave)}: ${m.nota}` : t(m.clave)}</span>
                <span className="fila-sub">{dia(m.cuando, loc)}{m.veces > 1 ? ` · ${t('jugadas', { n: m.veces })}` : ''}</span>
              </span>
              <span className={m.fichas > 0 ? 'club-cuanto' : 'club-cuanto club-menos'}>{m.fichas > 0 ? '+' : m.fichas < 0 ? '−' : ''}{n(Math.abs(m.fichas))}</span>
            </li>
          ))}
        </ul>
      ) : <p className="club-frase">{t('mov_vacio')}</p>}
      {!todos && lineas.length > DE_ENTRADA ? <Boton variante="enlace" onClick={() => setTodos(true)}>{t('mov_mas')}</Boton> : null}
    </section>
  );
}

export function Inicio({ bienvenida, alCerrarBienvenida }: { bienvenida: number; alCerrarBienvenida: () => void }) {
  const club = useClub();
  const { estado, marca, propio, t, n } = club;
  const cuantos = estado.sobres.length;
  return (
    <>
      <Tengo />
      {bienvenida ? <Bienvenida fichas={bienvenida} alCerrar={alCerrarBienvenida} /> : null}
      {estado.vales.length ? (
        <section className="club-bloque">
          <h2>{t('vales')}</h2>
          <p className="club-frase">{t('vales_texto')}</p>
          <ul className="vales">{estado.vales.map((v) => <ValeCorto key={v.id} vale={v} />)}</ul>
        </section>
      ) : null}
      <div className="club-atajos">
        {cuantos ? <Atajo texto={cuantos === 1 ? t('sobre_uno') : t('sobre_varios', { n: cuantos })} accion={t('sobre_ir')} alTocar={() => club.ir('sobres')} /> : null}
        <LlegaPara />
      </div>
      <MeterCodigo />
      <Invitar />
      <section className="club-bloque">
        <h2>{t('f_como')}</h2>
        <ListaGana gana={estado.gana} t={t} n={n} />
        <p className="nota">{t('reglas')}</p>
      </section>
      <Movimientos />
      <PonerEnInicio />
      <div className="club-final">
        {marca.paginas.reservar ? <BotonEnlace variante="principal" href={rutaNegocio(marca, 'reservar', propio)}>{t('reservar')}</BotonEnlace> : null}
        <p>
          {marca.paginas.inicio ? <a href={rutaNegocio(marca, 'inicio', propio)}>{t('web')}</a> : null}
          <a href="/privacidad.html" target="_blank" rel="noopener noreferrer">{t('privacidad')}</a>
        </p>
      </div>
    </>
  );
}
