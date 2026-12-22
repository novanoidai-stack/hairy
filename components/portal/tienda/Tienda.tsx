// La tienda de un negocio: lo que hay a la venta en el local, y apartarlo para recogerlo y pagarlo alli.

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { urlNegocio } from '@/lib/negocio/enlaces';
import { fmtCentimos } from '@/lib/portal/cesta';
import { categorias, CON_BUSCADOR, cuantasQuedan, filtrar, vendeCartas, vivos, type Producto, type TiendaPublica } from '@/lib/portal/tienda';
import { textosTienda } from '@/lib/portal/textos/tienda';
import { Boton, Hoja, Icono } from '../ui';
import { Apartados } from './Apartados';
import { Ficha } from './Ficha';
import { Foto } from './Foto';
import { useApartados } from './useApartados';

export interface DatosTienda extends TiendaPublica {
  // Cuando llego del servidor. Lo que hay cambia en minutos.
  visto: number;
}

const FRESCO_MS = 60000;

const laDeLaDireccion = () => new URLSearchParams(window.location.search).get('p');

function direccionCon(id: string | null): URL {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('p', id);
  else url.searchParams.delete('p');
  return url;
}

// La ficha abierta va en la direccion: se puede mandar, y el boton de atras del movil la cierra.
function useAbierta() {
  const [id, setId] = useState(laDeLaDireccion);
  const volviendo = useRef(false);
  useEffect(() => {
    const alVolver = () => {
      volviendo.current = false;
      setId(laDeLaDireccion());
    };
    window.addEventListener('popstate', alVolver);
    return () => window.removeEventListener('popstate', alVolver);
  }, []);
  return {
    id,
    abrir(nueva: string) {
      history.pushState({ ficha: true }, '', direccionCon(nueva));
      setId(nueva);
    },
    cerrar() {
      // Cerrar avisa dos veces (el toque y el propio dialogo): la segunda ya no tiene nada que hacer.
      if (volviendo.current || !laDeLaDireccion()) return;
      if ((history.state as { ficha?: boolean } | null)?.ficha) {
        volviendo.current = true;
        history.back();
        return;
      }
      history.replaceState(null, '', direccionCon(null));
      setId(null);
    },
  };
}

function Cosa({ p, codigo, primera, alAbrir, t, loc }: { p: Producto; codigo?: string; primera: boolean; alAbrir: (id: string) => void } & ReturnType<typeof textosTienda>) {
  const quedan = cuantasQuedan(p.quedan);
  const cuantas = codigo ? t('tu_codigo', { c: codigo })
    : quedan === 'ninguna' ? t('no_quedan')
      : quedan === 'ultima' ? t('ultima')
        : quedan === 'pocas' ? t('quedan', { n: p.quedan }) : null;
  const abrir = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return; // Quiere otra pestana.
    e.preventDefault();
    alAbrir(p.id);
  };
  return (
    <li>
      <a className={quedan === 'ninguna' && !codigo ? 'ti-cosa ti-agotada' : 'ti-cosa'} href={`?p=${encodeURIComponent(p.id)}`} onClick={abrir}>
        <Foto p={p} primera={primera} />
        <span className="ti-nombre">{p.nombre}</span>
        <span className="ti-datos">
          <span>{p.precio_cents ? fmtCentimos(p.precio_cents, loc) : null}</span>
          {cuantas ? <span className="ti-quedan">{cuantas}</span> : null}
        </span>
      </a>
    </li>
  );
}

export function Tienda({ datos, recargar }: { datos: DatosTienda; recargar: () => void }) {
  const textos = textosTienda(datos.idioma);
  const { t } = textos;
  const { tienda, productos, slug } = datos;
  const { mios, apuntar, quitar, refrescar } = useApartados(slug);
  const { id, abrir, cerrar } = useAbierta();
  const [apartada, setApartada] = useState<string | null>(null);
  const [categoria, setCategoria] = useState<string | null>(null);
  const [busca, setBusca] = useState('');

  // La pagina se queda abierta en el movil: al volver a ella, lo que hay puede ser otra cosa.
  useEffect(() => {
    const alVolver = () => {
      if (document.hidden || Date.now() - datos.visto < FRESCO_MS) return;
      recargar();
      refrescar();
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [datos.visto]);

  const hay = categorias(productos);
  const elegida = categoria && hay.includes(categoria) ? categoria : null;
  const vistos = filtrar(productos, elegida, busca);
  const codigos = new Map(vivos(mios, new Date()).map((a) => [a.producto_id, a.codigo]));
  const abierta = productos.find((p) => p.id === id) ?? null;
  const yaNoEsta = !!id && !abierta && Date.now() - datos.visto < FRESCO_MS;

  return (
    <div className={vendeCartas(tienda.nombre, productos) ? 'ti ti-de-cartas' : 'ti'}>
      <h1 className="ti-titulo">{tienda.nombre}</h1>
      {tienda.nota ? <p className="ti-nota">{tienda.nota}</p> : null}

      <Apartados mios={mios} productos={productos} zona={datos.zona} idioma={datos.idioma} quitar={quitar} alSoltar={recargar} />

      {yaNoEsta ? <p className="aviso ti-aviso" role="status">{t('ya_no_esta')}</p> : null}

      {hay.length > 1 || productos.length > CON_BUSCADOR ? (
        <div className="ti-filtros">
          {productos.length > CON_BUSCADOR ? (
            <div className="buscador">
              <span className="buscador-icono"><Icono nombre="buscar" /></span>
              <input type="search" value={busca} placeholder={t('buscar')} aria-label={t('buscar')} enterKeyHint="search" autoComplete="off" onInput={(e) => setBusca(e.currentTarget.value)} />
              {busca ? <button type="button" className="boton-icono" aria-label={t('borrar')} onClick={() => setBusca('')}><Icono nombre="cerrar" /></button> : null}
            </div>
          ) : null}
          {hay.length > 1 ? (
            <div className="ti-categorias">
              {[null, ...hay].map((c) => (
                <button key={c ?? ''} type="button" className="pildora" aria-pressed={c === elegida} onClick={() => setCategoria(c)}>{c ?? t('todo')}</button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {productos.length === 0 ? (
        <div className="ti-vacia">
          <h2>{t('vacia_titulo')}</h2>
          <p>{t('vacia_texto')}</p>
        </div>
      ) : vistos.length === 0 ? (
        <div className="ti-vacia" role="status">
          <p>{t('sin_resultados', { q: busca.trim() })}</p>
          <Boton variante="secundario" onClick={() => { setBusca(''); setCategoria(null); }}>{t('ver_todo')}</Boton>
        </div>
      ) : (
        <>
          {productos.every((p) => p.quedan <= 0) ? <p className="ti-nota">{t('todo_agotado')}</p> : null}
          <ul className="ti-rejilla">
            {vistos.map((p, i) => <Cosa key={p.id} {...textos} p={p} codigo={codigos.get(p.id)} primera={i < 4} alAbrir={abrir} />)}
          </ul>
        </>
      )}

      <Hoja abierta={!!abierta} alCerrar={() => { setApartada(null); cerrar(); }} titulo={abierta ? (apartada === abierta.id ? t('hecho') : abierta.nombre) : ''}>
        {abierta ? (
          <Ficha
            key={abierta.id} datos={datos} p={abierta} mios={mios} codigo={codigos.get(abierta.id)}
            enlace={urlNegocio(datos, 'tienda', `?p=${encodeURIComponent(abierta.id)}`)}
            alApartar={(a) => { setApartada(abierta.id); apuntar(a); }} alCambiar={recargar} alCerrar={() => { setApartada(null); cerrar(); }}
          />
        ) : null}
      </Hoja>
    </div>
  );
}
