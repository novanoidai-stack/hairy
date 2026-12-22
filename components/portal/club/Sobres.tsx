// Los sobres por abrir y la coleccion que se va llenando con ellos.

import { useState } from 'react';
import { haySobres, leerPendiente, type CartaAlbum } from '@/lib/portal/club';
import { Boton, urlPropia } from '../ui';
import { AbrirSobre } from './AbrirSobre';
import { useClub } from './contexto';
import { useRetomar } from './jugada';
import { CartaGrande, Sobre } from './naipes';
import { Escena } from './piezas';

/** Si la imagen no llega, se queda el hueco de la carta con su nombre debajo. */
const sinImagen = (e: { currentTarget: HTMLImageElement }) => e.currentTarget.remove();

function Album({ cartas, premio }: { cartas: CartaAlbum[]; premio: string | null }) {
  const { t, compartir } = useClub();
  const [vista, setVista] = useState<CartaAlbum | null>(null);
  const tengo = cartas.filter((c) => c.tengo).length;
  return (
    <section className="club-bloque">
      <h2>{t('col')}</h2>
      <p className="club-frase">{t('col_llevas', { n: tengo, m: cartas.length })} {premio ? t('col_premio', { premio }) : null}</p>
      <ul className="album">
        {cartas.map((c, i) => (
          <li key={c.id}>
            {c.tengo ? (
              <button type="button" onClick={() => setVista(c)}>
                <span className="album-carta">{c.imagen ? <img src={urlPropia(c.imagen)} alt="" loading="lazy" onError={sinImagen} /> : <b>{c.nombre}</b>}</span>
                <span className="album-nombre">{c.nombre}</span>
              </button>
            ) : (
              <div>
                <span className="album-carta album-falta">{c.imagen ? <img src={urlPropia(c.imagen)} alt="" loading="lazy" onError={sinImagen} /> : null}<b aria-hidden="true">{i + 1}</b></span>
                <span className="album-nombre"><span aria-hidden="true">{c.nombre}</span><span className="club-oculto">{t('col_falta', { nombre: c.nombre })}</span></span>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Escena abierta={vista !== null} titulo={vista?.nombre ?? ''} alCerrar={() => setVista(null)}>
        {vista ? (
          <div className="club-celebra">
            <CartaGrande carta={{ id: vista.id, tipo: 'coleccion', nombre: vista.nombre, detalle: vista.detalle, fichas: null, imagen: vista.imagen }} />
            <h2>{vista.nombre}</h2>
            {vista.detalle ? <p>{vista.detalle}</p> : null}
            <div className="club-celebra-botones"><Boton variante="secundario" onClick={() => compartir({ que: 'carta', nombre: vista.nombre, imagen: vista.imagen })}>{t('x_compartir')}</Boton></div>
          </div>
        ) : null}
      </Escena>
    </section>
  );
}

export function Sobres() {
  const club = useClub();
  const { slug, estado, t } = club;
  // El sobre que se esta abriendo. `retoma`: se rasgo antes y no llego la respuesta; ya no hay que rasgarlo.
  const [abriendo, setAbriendo] = useState<{ sobre: string; retoma: boolean } | null>(() => {
    const jugada = leerPendiente(slug, estado.codigo);
    return jugada?.tipo === 'sobre' ? { sobre: jugada.sobre, retoma: true } : null;
  });
  useRetomar(club, 'sobre', (jugada) => setAbriendo((a) => a ?? { sobre: jugada.sobre, retoma: true }));
  const cuantos = estado.sobres.length;
  const primero = estado.sobres[0];

  return (
    <>
      <section className="club-cabeza">
        <h1>{cuantos === 0 ? t('s_ninguno') : cuantos === 1 ? t('s_uno') : t('s_varios', { n: cuantos })}</h1>
        {estado.gana.sobres ? <p className="club-frase">{t('s_ninguno_texto')}</p> : null}
        {!estado.gana.sobres && cuantos && estado.abierto ? <p className="club-frase">{t('s_en_pruebas')}</p> : null}
      </section>
      {primero ? (
        <div className="sobre-mostrador">
          <button type="button" className="sobre-monton" tabIndex={-1} aria-hidden="true" onClick={() => setAbriendo({ sobre: primero.id, retoma: false })}>
            {estado.sobres.slice(0, 3).reverse().map((s, i, todos) => <Sobre key={s.id} atras={todos.length - 1 - i} />)}
          </button>
          <Boton onClick={() => setAbriendo({ sobre: primero.id, retoma: false })}>{t('s_abrir')}</Boton>
        </div>
      ) : null}
      {estado.coleccion?.cartas.length ? <Album cartas={estado.coleccion.cartas} premio={haySobres(estado) ? estado.coleccion.premio : null} /> : null}
      {abriendo ? (
        <AbrirSobre
          key={abriendo.sobre}
          sobre={abriendo.sobre}
          retoma={abriendo.retoma}
          alSeguir={() => {
            const otro = estado.sobres.find((s) => s.id !== abriendo.sobre);
            setAbriendo(otro ? { sobre: otro.id, retoma: false } : null);
          }}
          alCerrar={() => setAbriendo(null)}
        />
      ) : null}
    </>
  );
}
