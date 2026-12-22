// La foto de una cosa de la tienda, entera: quien compra una carta le mira las esquinas. El hueco mide
// siempre lo mismo, asi que nada salta al cargar.

import { useState } from 'react';
import { esCarta, type Producto } from '@/lib/portal/tienda';
import { inicial } from '@/lib/portal/tiempo';
import { urlPropia } from '../ui';

export function Foto({ p, primera, alt = '' }: { p: Pick<Producto, 'nombre' | 'imagen'>; primera?: boolean; alt?: string }) {
  const [forma, setForma] = useState<'carta' | 'rota' | null>(null);
  if (!p.imagen || forma === 'rota') return <span className="ti-foto ti-sin-foto" aria-hidden="true">{inicial(p.nombre)}</span>;
  return (
    <span className={forma === 'carta' ? 'ti-foto ti-carta' : 'ti-foto'}>
      <img
        src={urlPropia(p.imagen)} alt={alt} loading={primera ? undefined : 'lazy'} draggable={false}
        onLoad={(e) => { if (esCarta(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)) setForma('carta'); }}
        onError={() => setForma('rota')}
      />
    </span>
  );
}
