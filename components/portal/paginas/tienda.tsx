// /app/tienda/<slug>. En su web propia, /tienda.
import type { MarcaNegocio } from '@/lib/negocio/enlaces';
import { leer } from '@/lib/portal/red';
import { arrancar } from '../base';
import { Sitio, useNegocio } from '../sitio';
import { Pantalla } from '../ui';

function Pagina() {
  const negocio = useNegocio<MarcaNegocio>('tienda', (slug) => leer<MarcaNegocio | null>('tienda_publica', { p_slug: slug }));
  return <Sitio negocio={negocio} actual="tienda">{(datos) => <Pantalla titulo={datos.nombre ?? ''} />}</Sitio>;
}

arrancar(Pagina);
