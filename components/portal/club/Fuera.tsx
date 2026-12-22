// El club para quien llega sin su enlace: que es, como se ganan las fichas, que hay en el mostrador y como se
// entra. De la mesa no se dice nada: quien mira puede ser menor (tampoco lo cuenta club_publico).

import { rutaNegocio } from '@/lib/negocio/enlaces';
import type { ClubPublico } from '@/lib/portal/club';
import { textosClub, type TClub } from '@/lib/portal/textos/club';
import { BotonEnlace } from '../ui';
import { Ficha, formato, ListaGana, Moneda } from './piezas';

/** Por que alguien con enlace esta viendo esta pagina y no la suya: su llave ya no vale o el club esta cerrado. */
export type Porque = 'llave' | 'cerrado';

function Escaparate({ datos, t, n }: { datos: ClubPublico; t: TClub; n: (x: number) => string }) {
  if (!datos.premios.length) return null;
  return (
    <section className="club-bloque">
      <h2>{t('f_premios')}</h2>
      <ul className="club-lista">
        {datos.premios.map((p) => (
          <li key={p.id} className="club-linea">
            <span className="fila-texto">
              <span className="fila-titulo">{p.nombre}</span>
              {p.detalle ? <span className="fila-sub">{p.detalle}</span> : null}
              {p.quedan !== null ? <span className="fila-sub club-quedan">{p.quedan <= 0 ? t('agotado') : p.quedan === 1 ? t('queda_uno') : t('quedan', { n: n(p.quedan) })}</span> : null}
            </span>
            <span className="club-precio"><Ficha tam={16} />{n(p.fichas)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Fuera({ datos, propio, porque }: { datos: ClubPublico; propio: boolean; porque: Porque | null }) {
  const { t, loc } = textosClub(datos.idioma);
  const n = formato(loc);
  const { gana } = datos;
  let titulo = t('f_titulo', { nombre: datos.nombre ?? '' });
  let texto = t('f_texto');
  if (!datos.abierto) {
    // A quien ya tiene fichas no se le dice que abre pronto, sino que las suyas siguen ahi.
    titulo = porque ? t('cerrado_titulo') : t('f_pronto');
    texto = porque ? t('cerrado_texto') : t('f_pronto_texto');
  }
  return (
    <div className="club-fuera">
      <div className="club-portada">
        {porque === 'llave' ? (
          <div className="club-aviso" role="alert">
            <h2>{t('llave_titulo')}</h2>
            <p>{t('llave_texto')}</p>
          </div>
        ) : null}
        <Moneda imagen={datos.icono ?? datos.logo} />
        <h1 className="titular">{titulo}</h1>
        <p className="entradilla">{texto}</p>
        {datos.paginas.reservar ? <BotonEnlace variante="principal" href={rutaNegocio(datos, 'reservar', propio)}>{t('reservar')}</BotonEnlace> : null}
      </div>
      <div className="club-cuenta">
        <section className="club-bloque">
          <h2>{t('f_como')}</h2>
          <ListaGana gana={gana} t={t} n={n} />
        </section>
        {datos.abierto ? (
          <>
            <Escaparate datos={datos} t={t} n={n} />
            <section className="club-bloque">
              <h2>{t('f_entrar')}</h2>
              <ol className="club-pasos">
                <li>{t('f_paso1')}</li>
                <li>{t('f_paso2')}</li>
                <li>{t('f_paso3')}</li>
              </ol>
              <p className="nota">{t('f_perdido')}</p>
            </section>
          </>
        ) : null}
        <p className="club-reglas">
          {t('reglas')} {gana.caduca_meses > 1 ? t('caduca_varios', { n: gana.caduca_meses }) : gana.caduca_meses === 1 ? t('caduca_uno') : ''}
        </p>
      </div>
    </div>
  );
}
