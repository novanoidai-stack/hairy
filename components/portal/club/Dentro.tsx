// El club por dentro: el marco de la app (saldo arriba, partes abajo) y lo que comparten todas las partes.

import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { rutaNegocio } from '@/lib/negocio/enlaces';
import { guardarLocal, leerLocal } from '@/lib/portal/almacen';
import { leerPendiente, pestanasDe, type EstadoClub, type Pendiente, type Pestana } from '@/lib/portal/club';
import { datosDelHtml } from '@/lib/portal/sitio';
import { textosClub, type TClub } from '@/lib/portal/textos/club';
import { ajustes, aplicarMarca, aSuDireccion, Contexto, useIdioma } from '../base';
import { Boton, Cargando, Hoja, Logo, Pantalla } from '../ui';
import { ponerEnLaBarra } from './acceso';
import { Compartir } from './Compartir';
import { ContextoClub, useClub, type Club, type Logro } from './contexto';
import type { Porque } from './Fuera';
import { Inicio } from './Inicio';
import { entrar, esDeRed, esNegativa, verClub } from './llamadas';
import { formato, IconoClub, Saldo } from './piezas';
import { Premios } from './Premios';
import { callar, estaCallado } from './sonido';

// Lo que no hace falta para la primera pantalla se descarga aparte, en cuanto el movil no tiene otra cosa que hacer:
// al tocar Mesa ya esta. No usa ../diferido porque compartirlo con Reserva parte en dos lo que descarga esa pagina,
// que va justa de peso.
type Aparte = 'mesa' | 'sobres';
const descargas: Record<Aparte, () => Promise<ComponentType>> = {
  mesa: () => import('./Mesa').then((m) => m.Mesa),
  sobres: () => import('./Sobres').then((m) => m.Sobres),
};
const listas: Partial<Record<Aparte, ComponentType>> = {};
const traer = async (parte: Aparte) => {
  listas[parte] ??= await descargas[parte]();
};

const PARTE_DE: Record<Pendiente['tipo'], Pestana> = { ruleta: 'mesa', cartas: 'mesa', canje: 'premios', sobre: 'sobres' };
// Al volver a la pagina se mira otra vez si ha pasado un rato: ir y venir de una app a otra no son diez visitas.
const DESCANSO_MS = 5000;

interface Guardado {
  // El principio de la llave: dice de quien es sin volver a guardarla entera.
  de: string;
  estado: EstadoClub;
}

/** El estado del club de esta persona: lo guardado se pinta ya y lo del servidor llega detras. */
function useEstado({ slug, llave, otra, alSalir }: Pick<PropsDentro, 'slug' | 'llave' | 'otra' | 'alSalir'>) {
  const memoria = `club-estado:${slug}`;
  const de = llave.slice(0, 8);
  const [estado, setEstado] = useState<EstadoClub | null>(() => {
    const g = leerLocal<Guardado>(memoria);
    return g?.de === de && g.estado?.gana ? g.estado : null;
  });
  const [fallo, setFallo] = useState<'sin_red' | 'averia' | 'limite' | null>(null);
  const [bienvenida, setBienvenida] = useState(0);
  // El enlace que ha llegado, cuando el servidor ya ha dicho que el de aqui sigue valiendo: entonces hay que preguntar.
  const [enDuda, setEnDuda] = useState<string | null>(null);
  const jugando = useRef(false);
  const version = useRef(0);
  const ultima = useRef(0);
  const viejo = useRef(false);
  // Se ha jugado despues de la ultima vez que se miro. El saldo ya se sabe; los movimientos, no.
  const atrasado = useRef(false);
  // Mientras contesta el servidor puede llegar otro enlace: se mira lo que hay al contestar, no lo que habia al preguntar.
  const ahora = useRef({ otra, alSalir });
  ahora.current = { otra, alSalir };
  // Lo que conteste despues de quitarse esta llave ya no es de nadie. NaN no es igual ni a si mismo: ninguna cuadra.
  useEffect(() => () => {
    version.current = Number.NaN;
  }, []);

  useEffect(() => {
    if (estado) guardarLocal(memoria, { de, estado } satisfies Guardado);
  }, [estado]);

  const refrescar = async () => {
    // A mitad de una jugada el saldo de la pantalla va por detras a proposito: se mira al acabar.
    if (jugando.current) {
      viejo.current = true;
      return;
    }
    const mia = ++version.current;
    ultima.current = Date.now();
    atrasado.current = false;
    try {
      const r = await entrar(llave);
      if (mia !== version.current) return;
      if (!esNegativa(r)) {
        setEstado(r);
        setFallo(null);
        setEnDuda(ahora.current.otra);
        if (r.bienvenida) setBienvenida(r.bienvenida);
        return;
      }
      if (r.error === 'limite') return setFallo('limite');
      // Con el club cerrado el servidor contesta lo mismo que a una llave que no vale: hay que preguntarlo.
      const publico = await verClub(slug);
      if (mia !== version.current) return;
      guardarLocal(memoria, null);
      ahora.current.alSalir(publico?.abierto ? 'llave' : 'cerrado');
    } catch (e) {
      // Lo que no es de la red ya lo ha apuntado red.ts.
      if (mia === version.current) setFallo(esDeRed(e) ? 'sin_red' : 'averia');
    }
  };

  // Con el aviso puesto se sigue mirando: no todos los moviles dicen que ha vuelto la red.
  useEffect(() => {
    if (!fallo) return;
    const reloj = setInterval(() => {
      if (!document.hidden) refrescar().catch(() => undefined);
    }, 10000);
    return () => clearInterval(reloj);
  }, [fallo]);

  const empezar = () => {
    if (jugando.current) return false;
    jugando.current = true;
    // Lo que se hubiera pedido antes de esta jugada ya no vale.
    version.current++;
    return true;
  };
  const acabar = () => {
    jugando.current = false;
    atrasado.current = true;
    if (viejo.current) {
      viejo.current = false;
      refrescar().catch(() => undefined);
    }
  };
  /** Se va por su pie: en este movil no queda nada suyo. */
  const salir = () => {
    guardarLocal(memoria, null);
    alSalir(null);
  };
  return { estado, setEstado, fallo, enDuda, bienvenida, setBienvenida, refrescar, empezar, acabar, salir, ultima, atrasado };
}

function useQuieto(): boolean {
  const consulta = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)'), []);
  const [quieto, setQuieto] = useState(consulta.matches);
  useEffect(() => {
    const f = () => setQuieto(consulta.matches);
    consulta.addEventListener('change', f);
    return () => consulta.removeEventListener('change', f);
  }, []);
  return quieto;
}

/** Las partes van en el historial: el boton de atras del movil vuelve a Inicio en vez de salir del club. */
function useParte(): [Pestana, (p: Pestana) => void] {
  const deLaHistoria = () => (window.history.state?.club as Pestana | undefined) ?? 'inicio';
  const [parte, setParte] = useState<Pestana>(() => {
    // `?ver=mesa`: el recorrido abre el club en la parte de la que habla. Con Inicio debajo, para que atras funcione.
    const ver = new URLSearchParams(window.location.search).get('ver');
    if (!window.history.state?.club && (ver === 'mesa' || ver === 'sobres' || ver === 'premios')) {
      window.history.replaceState({ club: 'inicio' }, '', window.location.pathname);
      window.history.pushState({ club: ver }, '');
    }
    return deLaHistoria();
  });
  useEffect(() => {
    const f = () => setParte(deLaHistoria());
    window.addEventListener('popstate', f);
    return () => window.removeEventListener('popstate', f);
  }, []);
  const ir = (p: Pestana) => {
    const h = window.history;
    window.scrollTo(0, 0);
    if (p === deLaHistoria()) return setParte(p);
    if (p === 'inicio') return h.back();
    if (deLaHistoria() === 'inicio') h.pushState({ club: p }, '');
    else h.replaceState({ club: p }, '');
    setParte(p);
  };
  return [parte, ir];
}

function BotonSonido({ t }: { t: TClub }) {
  const [mudo, setMudo] = useState(estaCallado);
  return (
    <button type="button" className="boton-icono club-sonido" aria-label={mudo ? t('sonar') : t('callar')} onClick={() => { callar(!mudo); setMudo(!mudo); }}>
      <IconoClub nombre={mudo ? 'callado' : 'suena'} tam={22} />
    </button>
  );
}

const DIBUJO = { inicio: 'inicio', mesa: 'mesa', sobres: 'sobres', premios: 'premios' } as const;

function Partes({ club, parte }: { club: Club; parte: Pestana }) {
  const { estado, marca, propio, t } = club;
  const cuantos = estado.sobres.length;
  return (
    <nav className="club-partes" aria-label={t('partes')}>
      {pestanasDe(estado).map((p) => (
        <button key={p} type="button" aria-current={p === parte ? 'page' : undefined} onClick={() => club.ir(p)}>
          <span className="club-partes-icono">
            <IconoClub nombre={DIBUJO[p]} />
            {p === 'sobres' && cuantos ? <b className="club-partes-aviso" aria-hidden="true">{cuantos}</b> : null}
          </span>
          {t(p)}
          {p === 'sobres' && cuantos ? <span className="club-oculto">, {t('por_abrir', { n: cuantos })}</span> : null}
        </button>
      ))}
      {marca.paginas.tienda ? (
        <a href={rutaNegocio(marca, 'tienda', propio)}>
          <span className="club-partes-icono"><IconoClub nombre="tienda" /></span>
          {marca.paginas.tienda}
        </a>
      ) : null}
    </nav>
  );
}

function ParteAparte({ parte }: { parte: Aparte }) {
  const { t } = useClub();
  const [como, setComo] = useState<'pidiendo' | 'lista' | 'fallo'>(listas[parte] ? 'lista' : 'pidiendo');
  useEffect(() => {
    if (como === 'pidiendo') traer(parte).then(() => setComo('lista'), () => setComo('fallo'));
  }, []);
  const Parte = listas[parte];
  if (Parte) return <Parte />;
  // Un trozo que no llego no se puede volver a pedir en todos los navegadores: se carga la pagina otra vez.
  return como === 'fallo' ? <Pantalla titulo={t('sin_red_titulo')} texto={t('sin_red_texto')}><Boton onClick={() => window.location.reload()}>{t('reintentar')}</Boton></Pantalla> : <Cargando />;
}

/** Lo que se dice al pasar, encima de las partes. La region existe siempre: si no, un lector no la oye. */
function Recado({ recado }: { recado: { id: number; texto: string } | null }) {
  return <div className="club-recados" role="status">{recado ? <p key={recado.id} className="club-recado">{recado.texto}</p> : null}</div>;
}

/** Ha llegado el enlace de otra persona. Cambiarlo sin preguntar dejaria fuera a la que ya estaba. */
function OtroEnlace({ abierta, alElegir }: { abierta: boolean; alElegir: (cambia: boolean) => void }) {
  const { estado, t } = useClub();
  return (
    <Hoja abierta={abierta} alCerrar={() => alElegir(false)} titulo={t('otro')}>
      <p className="club-frase">{estado.persona ? t('otro_texto', { persona: estado.persona }) : t('otro_texto_sin')}</p>
      <div className="acciones">
        <Boton onClick={() => alElegir(false)}>{t('otro_no')}</Boton>
        <Boton variante="enlace" onClick={() => alElegir(true)}>{t('otro_si')}</Boton>
      </div>
    </Hoja>
  );
}

interface PropsDentro {
  slug: string;
  propio: boolean;
  llave: string;
  // La que acaba de llegar por la direccion, si es otra: hay que preguntar si se cambia a ella.
  otra: string | null;
  // Se ha vuelto a esta llave porque la otra no valia.
  devuelto: boolean;
  alElegir: (cambia: boolean) => void;
  // Null: se va porque quiere.
  alSalir: (porque: Porque | null) => void;
}

export function Dentro({ slug, propio, llave, otra, devuelto, alElegir, alSalir }: PropsDentro) {
  const { estado, setEstado, fallo, enDuda, bienvenida, setBienvenida, refrescar, empezar, acabar, salir, ultima, atrasado } = useEstado({ slug, llave, otra, alSalir });
  const [parte, ir] = useParte();
  const [retenidas, setRetenidas] = useState(0);
  const [reanudar, setReanudar] = useState(0);
  const [recado, setRecado] = useState<{ id: number; texto: string } | null>(null);
  const [logro, setLogro] = useState<Logro | null>(null);
  const quieto = useQuieto();
  const marca = estado?.negocio ?? datosDelHtml(slug);
  const { t, loc } = textosClub(marca?.idioma);
  const aj = useMemo(() => ajustes(marca?.idioma, null, marca?.tipo), [marca?.idioma, marca?.tipo]);
  // De los textos comunes aqui solo se usan dos rotulos (cerrar, cargando): se piden, pero no se espera por ellos.
  useIdioma(marca?.idioma);
  const n = useMemo(() => formato(loc), [loc]);

  // El efecto de abajo no se monta en cada vuelta; lo que llama tiene que ser lo de ahora.
  const mirar = useRef(refrescar);
  mirar.current = refrescar;
  useEffect(() => {
    const otraVez = (forzar: boolean) => {
      if (document.visibilityState !== 'visible' || (!forzar && Date.now() - ultima.current < DESCANSO_MS)) return;
      mirar.current().catch(() => undefined);
      setReanudar((i) => i + 1);
    };
    const alVolver = () => otraVez(false);
    const conRed = () => otraVez(true);
    otraVez(true);
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('online', conRed);
    return () => {
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('online', conRed);
    };
    // Al llegar otro enlace se vuelve a mirar si el de aqui vale: puede que se lo hayan dado porque ya no.
  }, [otra]);

  useEffect(() => {
    if (!marca) return;
    // A quien entra por la direccion de todos teniendo el negocio la suya, aplicarMarca le lleva alli con lo que haya
    // en la barra. Alli la memoria es otra: sin la llave llegaria como si viniera de fuera. Si ha traido una nueva, la
    // pregunta se le hace alli.
    if (aSuDireccion(marca)) ponerEnLaBarra(otra ?? llave);
    aplicarMarca({ nombre: marca.nombre, logo: marca.logo, color: marca.color, idioma: marca.idioma, marca });
  }, [marca?.slug, marca?.color, marca?.tema]);

  useEffect(() => {
    if (!recado) return;
    const reloj = setTimeout(() => setRecado(null), 4500);
    return () => clearTimeout(reloj);
  }, [recado]);

  // Una jugada que se quedo sin respuesta antes de cerrar: se va a su sitio, y alli se resuelve.
  const listo = Boolean(estado);
  useEffect(() => {
    if (!estado) return;
    if (devuelto) setRecado({ id: 0, texto: t('otro_malo') });
    const jugada = leerPendiente(slug, estado.codigo);
    if (jugada) ir(PARTE_DE[jugada.tipo]);
    // Lo demas del club se va trayendo cuando el movil no tiene otra cosa que hacer.
    const luego = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1500));
    luego(() => {
      if (estado.mesa) traer('mesa').catch(() => undefined);
      if (estado.sobres.length) traer('sobres').catch(() => undefined);
    });
  }, [listo]);

  const actual = estado && pestanasDe(estado).includes(parte) ? parte : 'inicio';
  // Los movimientos solo se ven en Inicio: se piden al llegar, y no despues de cada tirada.
  useEffect(() => {
    if (actual === 'inicio' && atrasado.current) refrescar().catch(() => undefined);
  }, [actual]);

  if (!estado) {
    let cuerpo: ReactNode = <Cargando />;
    if (fallo) cuerpo = <Pantalla titulo={t(`${fallo}_titulo`)} texto={t(`${fallo}_texto`)}><Boton onClick={refrescar}>{t('reintentar')}</Boton></Pantalla>;
    return (
      <Contexto.Provider value={aj}>
        <div className="club">
          <header className="club-barra"><span className="club-casa">{marca ? <Logo src={marca.logo} alt={marca.nombre ?? ''} /> : null}</span></header>
          <main className="club-cuerpo">{cuerpo}</main>
        </div>
      </Contexto.Provider>
    );
  }

  // La bienvenida es una vez: al irse a otra parte ya esta vista.
  const irA = (p: Pestana) => {
    if (p !== 'inicio') setBienvenida(0);
    ir(p);
  };
  const club: Club = {
    slug, propio, llave, marca: estado.negocio, estado, saldo: estado.saldo - retenidas, t, loc, n, quieto, reanudar, ir: irA, refrescar, empezar, acabar, salir,
    cambiar: (cambio) => setEstado((e) => (e ? { ...e, ...cambio } : e)),
    retener: setRetenidas,
    avisar: (texto) => setRecado({ id: Date.now(), texto }),
    compartir: setLogro,
  };

  return (
    <Contexto.Provider value={aj}>
      <ContextoClub.Provider value={club}>
        <div className="club" data-parte={actual}>
          <header className="club-barra">
            <button type="button" className="club-casa" aria-label={t('inicio')} onClick={() => ir('inicio')}><Logo src={estado.negocio.logo} alt={estado.negocio.nombre ?? ''} /></button>
            <BotonSonido t={t} />
            <Saldo alTocar={() => ir('inicio')} />
          </header>
          <main className="club-cuerpo" tabIndex={-1}>
            {fallo === 'sin_red' || fallo === 'averia' ? <p className="club-nota-red" role="status">{t(`${fallo}_aviso`)}</p> : null}
            {!estado.abierto ? <p className="club-nota-red">{t('equipo_aviso')}</p> : null}
            {actual === 'inicio' ? <Inicio bienvenida={bienvenida} alCerrarBienvenida={() => setBienvenida(0)} /> : null}
            {actual === 'premios' ? <Premios /> : null}
            {actual === 'mesa' || actual === 'sobres' ? <ParteAparte key={actual} parte={actual} /> : null}
          </main>
          <Recado recado={recado} />
          <Partes club={club} parte={actual} />
          {logro ? <Compartir logro={logro} alCerrar={() => setLogro(null)} /> : null}
          {/* Si la llave de aqui ya no vale no se pregunta: se entra con la otra. */}
          <OtroEnlace abierta={otra !== null && (enDuda === otra || fallo !== null)} alElegir={alElegir} />
        </div>
      </ContextoClub.Provider>
    </Contexto.Provider>
  );
}
