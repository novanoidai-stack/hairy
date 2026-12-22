// El sobre y las cartas que salen de el.

import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { CartaSobre } from '@/lib/portal/club';
import { Logo, urlPropia } from '../ui';
import { useClub } from './contexto';
import { Ficha } from './piezas';

/** El rotulo del negocio sobre el papel de los sobres y de los dorsos, que es del color de su pagina: ahi se lee. */
export function Marca() {
  const { marca } = useClub();
  return <span className="club-marca"><Logo src={marca.logo} alt={marca.nombre ?? ''} /></span>;
}

/** El sobre, con el rotulo del negocio. `atras`: cuantos tiene encima en el monton. `rasgado`: de 0 a 1. */
export function Sobre({ atras = 0, rasgado = 0 }: { atras?: number; rasgado?: number }) {
  const { t } = useClub();
  return (
    <span className="sobre club-papel" style={{ '--atras': atras, '--rasgado': rasgado } as CSSProperties}>
      <span className="sobre-cuerpo">
        <Marca />
        <span className="sobre-dentro">{t('s_dentro')}</span>
        <i className="sobre-brillo" />
      </span>
      <span className="sobre-tira" />
      <span className="sobre-tira sobre-tira-suelta" />
    </span>
  );
}

export const Dorso = () => <span className="carta-cara carta-dorso club-papel"><Marca /></span>;

/** La carta por delante. Si su imagen no llega, sale su nombre: lo que ha tocado se tiene que saber igual. */
export function Frente({ carta }: { carta: CartaSobre }) {
  const { t, n } = useClub();
  const [roto, setRoto] = useState(false);
  if (carta.imagen && !roto) return <span className="carta-cara carta-frente carta-foto"><img src={urlPropia(carta.imagen)} alt={carta.nombre} onError={() => setRoto(true)} /></span>;
  return (
    <span className={`carta-cara carta-frente carta-de-${carta.tipo}`}>
      {carta.tipo === 'fichas' ? (
        <>
          <Ficha tam={84} />
          <b className="carta-cifra">{n(carta.fichas ?? 0)}</b>
          <span>{t('fichas')}</span>
        </>
      ) : (
        <>
          <b>{carta.nombre}</b>
          {carta.detalle ? <span>{carta.detalle}</span> : null}
        </>
      )}
    </span>
  );
}

/** Una carta para mirarla: se inclina hacia donde se toca. */
export function CartaGrande({ carta }: { carta: CartaSobre }) {
  const ref = useRef<HTMLDivElement>(null);
  const inclinar = (e: PointerEvent<HTMLDivElement>) => {
    const caja = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - caja.left) / caja.width - 0.5;
    const y = (e.clientY - caja.top) / caja.height - 0.5;
    ref.current?.style.setProperty('--rx', `${(-y * 22).toFixed(1)}deg`);
    ref.current?.style.setProperty('--ry', `${(x * 22).toFixed(1)}deg`);
    ref.current?.style.setProperty('--luz', `${(x * 60).toFixed(0)}%`);
  };
  const soltar = () => {
    for (const v of ['--rx', '--ry', '--luz']) ref.current?.style.removeProperty(v);
  };
  return (
    <div className="carta-grande" onPointerMove={inclinar} onPointerLeave={soltar} onPointerUp={soltar} onPointerCancel={soltar}>
      <div ref={ref} className="carta-inclina"><Frente carta={carta} /><i className="carta-luz" /></div>
    </div>
  );
}
