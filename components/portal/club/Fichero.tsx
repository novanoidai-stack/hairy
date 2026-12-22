// Las fichas de casino que se eligen para poner. Estas si son de colores: estan dentro del juego.

import { FICHAS } from '@/lib/portal/club';
import { useClub } from './contexto';
import { sonarFicha, vibrar } from './sonido';

/** La ficha que se pinta para una cantidad: la mayor que cabe en ella. */
export function fichaPara(cuanto: number): number {
  return FICHAS.reduce((mejor, f) => (f <= cuanto ? f : mejor), FICHAS[0]);
}

export function Fichero({ elegida, tope, alElegir }: { elegida: number; tope: number; alElegir: (ficha: number) => void }) {
  const { t, saldo } = useClub();
  return (
    <div className="mesa-fichero" role="group" aria-label={t('elegir_ficha')}>
      {FICHAS.filter((f) => f <= tope).map((f) => (
        <button
          key={f}
          type="button"
          className={`mesa-ficha ficha-${f}${f > saldo ? ' mesa-ficha-lejos' : ''}`}
          aria-pressed={f === elegida}
          aria-label={t('ficha_de', { n: f })}
          onClick={() => {
            alElegir(f);
            sonarFicha();
            vibrar(6);
          }}
        >
          <span>{f}</span>
        </button>
      ))}
    </div>
  );
}

/** Lo que se lleva hoy frente a lo que se puede ganar en un dia. */
export function Hoy({ ganado, tope }: { ganado: number; tope: number }) {
  const { t, n } = useClub();
  const como = ganado > 0 ? t('hoy_gana', { n: n(ganado) }) : ganado < 0 ? t('hoy_pierde', { n: n(-ganado) }) : t('hoy_igual');
  return <p className="mesa-hoy">{como} · {t('hoy_tope', { n: n(tope) })}</p>;
}
