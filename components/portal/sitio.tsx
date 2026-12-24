// El marco de la web de un negocio: su logo, las paginas que tiene abiertas y un pie con lo justo.
// Vale igual en su direccion (<slug>.mechaa.es) que en la de todos (/app/club/<slug>).
//
// Una pagina nueva se escribe asi:
//
//   function Pagina() {
//     const negocio = useNegocio<ClubPublico>('club', getClub);
//     return <Sitio negocio={negocio} actual="club">{(datos) => <Club datos={datos} propio={negocio.propio} />}</Sitio>;
//   }
//   arrancar(Pagina);

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { enlaceMapa, rutaNegocio, type MarcaNegocio, type PaginaNegocio } from '@/lib/negocio/enlaces';
import { guardarLocal, leerLocal } from '@/lib/portal/almacen';
import { datosDelHtml, esEjemplo, quien } from '@/lib/portal/sitio';
import { textosSitio } from '@/lib/portal/textos/sitio';
import { ajustes, aplicarMarca, Contexto, useIdioma } from './base';
import { Boton, Cargando, Logo, Pantalla } from './ui';

export type Carga<T> = { fase: 'cargando' | 'no_existe' | 'sin_red' } | { fase: 'lista'; datos: T };

export interface Negocio<T> {
  slug: string;
  propio: boolean;
  // Lo que se sabe de quien es aunque los datos de la pagina no hayan llegado.
  marca: MarcaNegocio | null;
  carga: Carga<T>;
  recargar(): void;
}

/** Los datos publicos de una pagina: lo que trae el HTML o lo guardado se pinta ya, y lo de verdad llega detras. */
export function useNegocio<T extends MarcaNegocio>(pagina: string, pedir: (slug: string) => Promise<T | null>, enElHtml = false): Negocio<T> {
  const { slug, propio } = useMemo(quien, []);
  // Lo inventado se guarda aparte: si no, la pagina de verdad lo ensenaria un momento al abrirla despues.
  const memoria = `${pagina}:${slug}${esEjemplo() ? ':ejemplo' : ''}`;
  const [previo] = useState(() => datosDelHtml<T>(slug));
  const [carga, setCarga] = useState<Carga<T>>(() => {
    // `enElHtml`: el build ya dejo la pagina entera pintada con esos datos. Empezar por ellos evita que salte.
    const datos = (enElHtml ? previo : null) ?? leerLocal<T>(memoria);
    return datos ? { fase: 'lista', datos } : { fase: 'cargando' };
  });
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    pedir(slug).then(
      (datos) => {
        if (!vivo) return;
        if (datos) guardarLocal(memoria, datos);
        setCarga(datos ? { fase: 'lista', datos } : { fase: 'no_existe' });
      },
      () => {
        if (vivo) setCarga((c) => (c.fase === 'lista' ? c : { fase: 'sin_red' }));
      },
    );
    return () => {
      vivo = false;
    };
  }, [slug, intento]);

  return {
    slug, propio, carga,
    marca: carga.fase === 'lista' ? carga.datos : previo,
    recargar: () => {
      setCarga((c) => (c.fase === 'lista' ? c : { fase: 'cargando' }));
      setIntento((n) => n + 1);
    },
  };
}

const ORDEN: PaginaNegocio[] = ['reservar', 'club', 'tienda', 'domicilio'];

export function CabeceraSitio({ marca, propio, actual }: { marca: MarcaNegocio; propio: boolean; actual: PaginaNegocio }) {
  const { t } = textosSitio(marca.idioma);
  const abiertas = ORDEN.filter((p) => marca.paginas[p]);
  const conMenu = abiertas.length > 1 || (abiertas.length === 1 && abiertas[0] !== actual);
  // El nombre publico es opcional: sin el, a la portada se vuelve por «Inicio». Sin portada, el logo no lleva a ningun sitio.
  const nombre = marca.nombre || (marca.paginas.inicio ? t('inicio') : '');
  const identidad = marca.logo ? <Logo src={marca.logo} alt={nombre} /> : nombre ? <span className="sitio-nombre">{nombre}</span> : null;
  if (!identidad && !conMenu) return null;
  return (
    <header className="sitio-cabecera">
      {!identidad ? null : marca.paginas.inicio ? <a className="sitio-logo" href={rutaNegocio(marca, 'inicio', propio)} aria-current={actual === 'inicio' ? 'page' : undefined}>{identidad}</a> : <span className="sitio-logo">{identidad}</span>}
      {conMenu ? (
        <nav className="sitio-menu" aria-label={t('menu')}>
          {abiertas.map((p) => (
            <a key={p} href={rutaNegocio(marca, p, propio)} aria-current={p === actual ? 'page' : undefined}>
              {p === 'tienda' ? marca.paginas.tienda : t(p === 'reservar' ? 'reservar' : p === 'club' ? 'club' : 'domicilio')}
            </a>
          ))}
        </nav>
      ) : null}
    </header>
  );
}

export function PieSitio({ marca, propio }: { marca: MarcaNegocio; propio: boolean }) {
  const { t } = textosSitio(marca.idioma);
  const telefono = (marca.telefono ?? '').replace(/[^\d+]/g, '');
  return (
    <footer className="sitio-pie">
      <p>
        {marca.nombre}
        {marca.direccion ? <><br /><a href={enlaceMapa(`${marca.nombre ?? ''} ${marca.direccion}`.trim())} target="_blank" rel="noopener noreferrer">{marca.direccion}</a></> : null}
        {telefono ? <><br /><a href={`tel:${telefono}`}>{marca.telefono}</a></> : null}
      </p>
      <p className="sitio-pie-enlaces">
        <a href="/privacidad.html" target="_blank" rel="noopener noreferrer">{t('privacidad')}</a>
        {propio ? <a href="/programa" rel="nofollow">{t('equipo')}</a> : null}
      </p>
    </footer>
  );
}

// Mientras no se sabe de quien es la pagina, el alto del logo y del menu ya esta guardado: lo de abajo no salta al llegar.
const HUECO = <div className="sitio-cabecera"><span className="sitio-logo" /><span className="sitio-logo" /></div>;

/** Solo lo que se pinta, sin pedir nada: es tambien lo que el build deja hecho en el HTML. */
export function MarcoSitio({ marca, propio, actual, esperando, children }: { marca: MarcaNegocio | null; propio: boolean; actual: PaginaNegocio; esperando?: boolean; children: ReactNode }) {
  return (
    <div className="sitio">
      {marca ? <CabeceraSitio marca={marca} propio={propio} actual={actual} /> : esperando ? HUECO : null}
      <main className="sitio-cuerpo">{children}</main>
      {marca ? <PieSitio marca={marca} propio={propio} /> : null}
    </div>
  );
}

export function Sitio<T extends MarcaNegocio>({ negocio, actual, children }: { negocio: Negocio<T>; actual: PaginaNegocio; children: (datos: T) => ReactNode }) {
  const { marca, carga, propio, recargar } = negocio;
  const aj = useMemo(() => ajustes(marca?.idioma, null, marca?.tipo), [marca?.idioma, marca?.tipo]);
  const { t } = textosSitio(marca?.idioma);
  const hayTextos = useIdioma(marca?.idioma);

  useEffect(() => {
    if (marca) aplicarMarca({ nombre: marca.nombre, logo: marca.logo, color: marca.color, idioma: marca.idioma, marca });
  }, [marca]);

  let cuerpo: ReactNode;
  if (carga.fase === 'cargando' || !hayTextos) cuerpo = <Cargando />;
  else if (carga.fase === 'lista') cuerpo = children(carga.datos);
  else if (carga.fase === 'sin_red') cuerpo = <Pantalla titulo={t('sin_red_titulo')} texto={t('sin_red_texto')}><Boton onClick={recargar}>{t('reintentar')}</Boton></Pantalla>;
  else cuerpo = <Pantalla titulo={t('no_existe_titulo')} texto={t('no_existe_texto')} />;

  return (
    <Contexto.Provider value={aj}>
      <MarcoSitio marca={marca} propio={propio} actual={actual} esperando={carga.fase === 'cargando'}>{cuerpo}</MarcoSitio>
    </Contexto.Provider>
  );
}
