// Una persona que va a casas: quien es, cuando puede, cuanto cobra y reservar. Lo que mas se compara es
// el cuando, y por eso es lo mas grande.

import { useState } from 'react';
import { fmtPrecio } from '@/lib/portal/cesta';
import { enlaceReserva, type Barbero } from '@/lib/portal/redDomicilio';
import { cuandoEs } from '@/lib/portal/textos/cuando';
import { textosDomicilio } from '@/lib/portal/textos/domicilio';
import { ZONA_POR_DEFECTO } from '@/lib/portal/tiempo';
import { BotonEnlace, urlPropia } from '../ui';

function Cara({ foto, nombre }: { foto: string | null; nombre: string }) {
  const [rota, setRota] = useState(false);
  if (!foto || rota) return <span className="do-cara" aria-hidden="true">{nombre.charAt(0).toUpperCase()}</span>;
  return <img className="do-cara" src={urlPropia(foto)} alt="" width={72} height={72} onError={() => setRota(true)} />;
}

export function FilaBarbero({ b, cp, idioma }: { b: Barbero; cp: string; idioma: string | null }) {
  const { t, loc } = textosDomicilio(idioma);
  // En su portal, el nombre es opcional.
  const nombre = b.nombre?.trim() || t('sin_nombre');
  const servicios = b.servicios ?? [];
  const nota = b.resenas > 0 && b.valoracion ? b.valoracion.toLocaleString(loc, { maximumFractionDigits: 1 }) : null;
  return (
    <li className="do-fila">
      <div className="do-quien">
        <Cara foto={b.foto} nombre={nombre} />
        <div>
          <h3>{nombre}</h3>
          {b.propia ? <p>{t('propia')}</p> : null}
          {nota ? <p>{b.resenas === 1 ? t('nota_1', { nota }) : t('nota_n', { nota, n: b.resenas })}</p> : null}
        </div>
      </div>
      <p className={b.hueco ? 'do-cuando' : 'do-cuando do-lleno'}>{b.hueco ? t('puede', { cuando: cuandoEs(b.hueco, new Date(), ZONA_POR_DEFECTO, idioma) }) : t('sin_hueco')}</p>
      <dl className="do-precios">
        {servicios.map((s, i) => <div key={i}><dt>{s.nombre}</dt><dd>{fmtPrecio(Number(s.precio), loc)}</dd></div>)}
        {Number(b.viaje) > 0 ? <div><dt>{t('viaje')}</dt><dd>{fmtPrecio(Number(b.viaje), loc)}</dd></div> : <div><dt>{t('viaje_gratis')}</dt></div>}
      </dl>
      <BotonEnlace href={enlaceReserva(b, cp)} variante={b.hueco ? 'principal' : 'secundario'} aria-label={t(b.hueco ? 'reservar_con' : 'su_pagina_de', { nombre })}>
        {t(b.hueco ? 'reservar' : 'su_pagina')}
      </BotonEnlace>
    </li>
  );
}
