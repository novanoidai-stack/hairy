// La mesa, solo para adultos confirmados en el local. El negocio permite cada juego por separado: con uno solo no
// hay nada que elegir y se entra directamente.

import { useState } from 'react';
import { leerPendiente, type Juego } from '@/lib/portal/club';
import { useClub } from './contexto';
import { MayorMenor } from './MayorMenor';
import { Ruleta } from './Ruleta';

// El negocio dice cuales, no en que orden.
const JUEGOS: Juego[] = ['ruleta', 'cartas'];

function SoloAdultos() {
  const { t } = useClub();
  return (
    <section className="club-cabeza">
      <h1>{t('adultos')}</h1>
      <p className="club-frase">{t('adultos_texto')}</p>
    </section>
  );
}

export function Mesa() {
  const { slug, estado, t } = useClub();
  const [elegido, setElegido] = useState<Juego | null>(() => {
    const jugada = leerPendiente(slug, estado.codigo);
    if (jugada?.tipo === 'ruleta' || jugada?.tipo === 'cartas') return jugada.tipo;
    // Una mano a medias se sigue antes que nada.
    return estado.mesa?.bote ? 'cartas' : null;
  });
  const { mesa } = estado;
  if (!mesa) return <SoloAdultos />;
  const juegos = JUEGOS.filter((j) => mesa.juegos.includes(j));
  const juego = elegido && juegos.includes(elegido) ? elegido : juegos[0];
  return (
    <div className="club-juego">
      {juegos.length > 1 ? (
        <>
          <h1 className="club-oculto">{t('mesa')}</h1>
          <div className="mesa-juegos" role="group" aria-label={t('juego')}>
            {juegos.map((j) => <button key={j} type="button" aria-pressed={j === juego} onClick={() => setElegido(j)}>{t(j)}</button>)}
          </div>
        </>
      ) : <h1 className="mesa-titulo">{t(juego)}</h1>}
      {/* Con el club entero cerrado ya lo dice el aviso de arriba. */}
      {mesa.en_pruebas && estado.abierto ? <p className="club-nota-red">{t('en_pruebas')}</p> : null}
      {juego === 'ruleta' ? <Ruleta mesa={mesa} /> : <MayorMenor mesa={mesa} />}
    </div>
  );
}
