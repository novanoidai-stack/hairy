// El club y la tienda en la portada. Lo que cambia a diario (premios, existencias) no esta en el HTML
// que deja el build: se pide al abrir y entra en un sitio que ya estaba guardado.

import { useEffect, useState } from 'react';
import { rutaNegocio, rutaTienda } from '@/lib/negocio/enlaces';
import { guardarLocal, leerLocal } from '@/lib/portal/almacen';
import { fmtCentimos } from '@/lib/portal/cesta';
import { escalera, fraseFichas, ultimasCosas } from '@/lib/portal/portada';
import { leer } from '@/lib/portal/red';
import type { Producto } from '@/lib/portal/tienda';
import { getTienda } from '@/lib/portal/tiendaRed';
import type { textosInicio } from '@/lib/portal/textos/inicio';
import type { WebNegocio } from '@/lib/portal/web';
import { BotonEnlace, urlPropia } from '../ui';
import { Seccion } from './Seccion';

type Props = ReturnType<typeof textosInicio> & { w: WebNegocio; propio: boolean };

// undefined: aun no ha llegado. null: no hay nada que ensenar, y el hueco se cierra.
function useDatos<T>(clave: string, pedir: () => Promise<T | null>): T | null | undefined {
  const [datos, setDatos] = useState<T | null | undefined>(() => leerLocal<T>(clave) ?? undefined);
  useEffect(() => {
    let vivo = true;
    pedir().then(
      (d) => {
        guardarLocal(clave, d);
        if (vivo) setDatos(d);
      },
      () => {
        if (vivo) setDatos((previo) => previo ?? null);
      },
    );
    return () => {
      vivo = false;
    };
  }, []);
  return datos;
}

interface ClubPublico {
  gana?: { por_euro?: number; por_euro_tienda?: number; bienvenida?: number };
  premios?: { nombre: string; fichas: number }[];
}

export function ClubPortada({ w, propio, t, loc }: Props) {
  const club = useDatos(`inicio-club:${w.slug}`, () => leer<ClubPublico | null>('club_publico', { p_slug: w.slug }));
  const premios = escalera(club?.premios ?? []);
  const { por_euro: visita = 0, por_euro_tienda: producto = 0, bienvenida = 0 } = club?.gana ?? {};
  const frase = fraseFichas(visita, producto);
  const n = visita || producto;
  const numero = new Intl.NumberFormat(loc, { useGrouping: true });
  return (
    <Seccion id="club" titulo={t('club')} clase="in-club">
      <p className="in-texto">{frase && premios.length ? t(frase, { n, m: producto, fichas: t(n === 1 ? 'ficha' : 'fichas') }) : '\u00a0'}</p>
      <ol className={club === undefined ? 'in-escalera in-espera' : 'in-escalera'}>
        {premios.map((p) => (
          <li key={`${p.fichas} ${p.nombre}`}><b>{numero.format(p.fichas)}<span className="in-oculto"> {t('fichas')}</span></b><span>{p.nombre}</span></li>
        ))}
      </ol>
      <div className="in-club-pie">
        {bienvenida > 0 ? <p className="in-texto">{t('club_bienvenida', { n: bienvenida })}</p> : null}
        <BotonEnlace href={rutaNegocio(w, 'club', propio)}>{t('club_ver')}</BotonEnlace>
      </div>
    </Seccion>
  );
}

interface Escaparate {
  nota: string | null;
  cosas: Pick<Producto, 'id' | 'nombre' | 'precio_cents' | 'imagen'>[];
}

async function escaparate(slug: string): Promise<Escaparate | null> {
  const d = await getTienda(slug);
  return d && { nota: d.tienda.nota, cosas: ultimasCosas(d.productos).map(({ id, nombre, precio_cents, imagen }) => ({ id, nombre, precio_cents, imagen })) };
}

export function TiendaPortada({ w, propio, t, loc }: Props) {
  const datos = useDatos(`inicio-tienda:${w.slug}`, () => escaparate(w.slug));
  const ruta = rutaNegocio(w, 'tienda', propio);
  // Un puesto de cartas las ensena como se cogen: en abanico, con la mas nueva encima. Cualquier otra
  // cosa, puesta en fila.
  const abanico = rutaTienda(w.paginas.tienda) === 'cartas';
  const cosas = abanico ? [...(datos?.cosas ?? [])].reverse() : datos?.cosas ?? [];
  return (
    <Seccion id="tienda" titulo={w.paginas.tienda ?? ''} clase="in-tienda">
      <p className="in-texto">{datos === undefined ? '\u00a0' : datos?.nota || t('tienda_texto')}</p>
      {datos === undefined || cosas.length ? (
        <ul className={abanico ? 'in-abanico' : 'in-estante'} data-n={cosas.length}>
          {cosas.map((c) => (
            <li key={c.id}>
              <a href={`${ruta}?p=${encodeURIComponent(c.id)}`} aria-label={`${c.nombre}, ${fmtCentimos(c.precio_cents, loc)}`}>
                <img src={urlPropia(c.imagen ?? '')} alt="" loading="lazy" />
                {abanico ? null : <><span>{c.nombre}</span><span>{fmtCentimos(c.precio_cents, loc)}</span></>}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <BotonEnlace href={ruta}>{t('tienda_ver')}</BotonEnlace>
    </Seccion>
  );
}
