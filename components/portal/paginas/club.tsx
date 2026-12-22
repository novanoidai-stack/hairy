// /app/club/<slug>. En su web propia, /club.
import type { MarcaNegocio } from '@/lib/negocio/enlaces';
import { leer } from '@/lib/portal/red';
import { arrancar } from '../base';
import { Sitio, useNegocio } from '../sitio';
import { Pantalla } from '../ui';

function Pagina() {
  const negocio = useNegocio<MarcaNegocio>('club', (slug) => leer<MarcaNegocio | null>('club_publico', { p_slug: slug }));
  return <Sitio negocio={negocio} actual="club">{(datos) => <Pantalla titulo={datos.nombre ?? ''} />}</Sitio>;
}

arrancar(Pagina);
