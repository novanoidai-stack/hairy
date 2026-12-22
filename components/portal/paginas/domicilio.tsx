// /app/domicilio/<slug>. En su web propia, /domicilio.
import type { MarcaNegocio } from '@/lib/negocio/enlaces';
import { leer } from '@/lib/portal/red';
import { arrancar } from '../base';
import { Sitio, useNegocio } from '../sitio';
import { Pantalla } from '../ui';

async function pedir(slug: string): Promise<MarcaNegocio | null> {
  const r = await leer<{ marca?: MarcaNegocio | null } | null>('red_buscar', { p_cp: null, p_slug: slug });
  return r?.marca ?? null;
}

function Pagina() {
  const negocio = useNegocio<MarcaNegocio>('domicilio', pedir);
  return <Sitio negocio={negocio} actual="domicilio">{(datos) => <Pantalla titulo={datos.nombre ?? ''} />}</Sitio>;
}

arrancar(Pagina);
