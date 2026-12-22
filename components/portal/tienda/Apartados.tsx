// Lo que tienes apartado, con el codigo en grande: es lo que se ensena en el mostrador.

import { useState } from 'react';
import { fmtCentimos } from '@/lib/portal/cesta';
import { type Apartado, type Producto } from '@/lib/portal/tienda';
import { soltar } from '@/lib/portal/tiendaRed';
import { cuandoEs } from '@/lib/portal/textos/cuando';
import { textosTienda } from '@/lib/portal/textos/tienda';
import { Foto } from './Foto';

type Props = {
  mios: Apartado[];
  productos: Producto[];
  zona: string;
  idioma: string | null;
  quitar: (a: Apartado) => void;
  // Lo soltado vuelve a estar a la venta.
  alSoltar?: () => void;
};

function Uno({ a, foto, zona, idioma, alSoltar }: { a: Apartado; foto?: string | null; zona: string; idioma: string | null; alSoltar: () => void }) {
  const { t, loc } = textosTienda(idioma);
  const [paso, setPaso] = useState<'nada' | 'seguro' | 'soltando' | 'mal'>('nada');
  const total = a.precio_cents * a.unidades;

  async function dejarlo() {
    setPaso('soltando');
    try {
      const r = await soltar(a.id);
      // «apartado»: ya no existe. Para quien mira la pantalla es lo mismo que haberlo soltado.
      if ('error' in r && r.error === 'limite') setPaso('mal');
      else alSoltar();
    } catch {
      setPaso('mal');
    }
  }

  return (
    <li className="ti-mio">
      <Foto p={{ nombre: a.producto, imagen: foto ?? null }} primera />
      <div>
        <p className="ti-codigo">{a.codigo}</p>
        <p className="ti-mio-que">{a.producto}</p>
        <p className="ti-mio-datos">{[a.unidades > 1 ? t('unidades_n', { n: a.unidades }) : null, total ? fmtCentimos(total, loc) : null].filter(Boolean).join(' · ')}</p>
        <p className="ti-mio-datos">{t('hasta', { cuando: cuandoEs(a.hasta, new Date(), zona, idioma) })}</p>
      </div>
      <div className="ti-soltar">
        {paso === 'nada' || paso === 'mal' ? <button type="button" onClick={() => setPaso('seguro')}>{t('soltar')}</button> : (
          <>
            <span>{t('soltar_seguro')}</span>
            <button type="button" disabled={paso === 'soltando'} onClick={dejarlo}>{t('soltar_si')}</button>
            <button type="button" disabled={paso === 'soltando'} onClick={() => setPaso('nada')}>{t('soltar_no')}</button>
          </>
        )}
        {paso === 'mal' ? <p className="nota nota-error" role="alert">{t('e_soltar')}</p> : null}
      </div>
    </li>
  );
}

export function Apartados({ mios, productos, zona, idioma, quitar, alSoltar }: Props) {
  const { t } = textosTienda(idioma);
  const [soltado, setSoltado] = useState(false);
  const vivos = mios.filter((a) => a.estado === 'apartado');
  const pasados = mios.filter((a) => a.estado === 'caducado');
  if (!mios.length && !soltado) return null;
  return (
    <section className="ti-mios" aria-label={t('mios')}>
      {vivos.length ? (
        <>
          <h2>{t('mios')}</h2>
          <p className="ti-mio-datos">{t('mios_como')}</p>
          <ul>
            {vivos.map((a) => (
              <Uno
                key={a.id} a={a} foto={productos.find((p) => p.id === a.producto_id)?.imagen} zona={zona} idioma={idioma}
                alSoltar={() => { setSoltado(true); quitar(a); alSoltar?.(); }}
              />
            ))}
          </ul>
        </>
      ) : null}
      {soltado ? <p className="ti-mio-datos" role="status">{t('soltado')}</p> : null}
      {pasados.map((a) => (
        <p key={a.id} className="ti-pasado">
          <span>{t('caducado', { que: a.producto })}</span>
          <button type="button" onClick={() => quitar(a)}>{t('quitar')}</button>
        </p>
      ))}
    </section>
  );
}
