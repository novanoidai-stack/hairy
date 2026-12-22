// La portada de la web propia de un negocio: <slug>.mechaa.es (o /app/inicio/<slug>).
import { getWeb, type WebNegocio } from '@/lib/portal/web';
import { arrancar } from '../base';
import { Inicio } from '../inicio/Inicio';
import { Sitio, useNegocio } from '../sitio';

function Pagina() {
  const negocio = useNegocio<WebNegocio>('inicio', getWeb, true);
  return <Sitio negocio={negocio} actual="inicio">{(datos) => <Inicio datos={datos} propio={negocio.propio} />}</Sitio>;
}

arrancar(Pagina);
