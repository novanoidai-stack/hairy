// Los sobres por abrir y la coleccion que se va llenando con ellos.

import { useState } from 'react';
import { haySobres, leerPendiente, type CartaAlbum } from '@/lib/portal/club';
import { Boton, urlPropia } from '../ui';
import { AbrirSobre } from './AbrirSobre';
import { useClub } from './contexto';
import { useRetomar } from './jugada';
import { CartaGrande, Sobre } from './naipes';
import { cuandoCaduca, Escena } from './piezas';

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

/** Hasta cuando vale cada uno. Los que caducan el mismo dia van juntos, y el primero es el siguiente que se abre. */
function Caducan() {
  const { estado, t, loc } = useClub();
  const fechas = new Map<string, number>();
  for (const s of estado.sobres) {
    const cuando = cuandoCaduca(s.caduca, t, loc);
    fechas.set(cuando, (fechas.get(cuando) ?? 0) + 1);
  }
  // Ninguna: solo queda el que se rasgo sin llegar a verlo.
  if (!fechas.size) return null;
  if (fechas.size === 1) return <p className="club-frase">{[...fechas.keys()][0]}</p>;
  return (
    <ul className="club-lista sobre-fechas">
      {[...fechas].map(([cuando, cuantos]) => <li key={cuando} className="club-linea"><span className="fila-texto">{cuantos === 1 ? t('s_uno_solo') : t('s_cuantos', { n: cuantos })}</span><span className="club-frase">{cuando}</span></li>)}
    </ul>
  );
}

export function Sobres() {
  const club = useClub();
  const { slug, estado, t } = club;
  // El que se rasgo y se quedo sin respuesta va antes que ninguno: hay que ensenar lo que traia.
  const cortado = () => {
    const jugada = leerPendiente(slug, estado.codigo, ['sobre']);
    return jugada && { sobre: jugada.sobre, retoma: true };
  };
  // El sobre que se esta abriendo. `retoma`: ya se rasgo antes, y no hay que volver a hacerlo.
  const [abriendo, setAbriendo] = useState<{ sobre: string; retoma: boolean } | null>(cortado);
  useRetomar(club, 'sobre', () => setAbriendo((a) => a ?? cortado()));
  // El servidor puede darlo ya por abierto, pero nadie ha visto aun lo que traia: aqui sigue contando.
  const roto = cortado();
  const porAbrir = [...new Set([...(roto ? [roto.sobre] : []), ...estado.sobres.map((s) => s.id)])];
  const cuantos = porAbrir.length;
  const abrir = () => setAbriendo(roto ?? { sobre: porAbrir[0], retoma: false });

  return (
    <>
      <section className="club-cabeza">
        <h1>{cuantos === 0 ? t('s_ninguno') : cuantos === 1 ? t('s_uno') : t('s_varios', { n: cuantos })}</h1>
        {estado.gana.sobres ? <p className="club-frase">{t('s_ninguno_texto')}</p> : null}
        {!estado.gana.sobres && cuantos && estado.abierto ? <p className="club-frase">{t('s_en_pruebas')}</p> : null}
      </section>
      {cuantos ? (
        <div className="sobre-mostrador">
          <button type="button" className="sobre-monton" tabIndex={-1} aria-hidden="true" onClick={abrir}>
            {porAbrir.slice(0, 3).reverse().map((id, i, todos) => <Sobre key={id} atras={todos.length - 1 - i} />)}
          </button>
          <Boton onClick={abrir}>{t('s_abrir')}</Boton>
          <Caducan />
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
