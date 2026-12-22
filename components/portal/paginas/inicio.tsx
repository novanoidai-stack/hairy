// La portada de la web propia de un negocio: <slug>.mechaa.es (o /app/inicio/<slug>).
import { useEffect, useState } from 'react';
import { datosDelHtml, quien } from '@/lib/portal/sitio';
import { textosSitio } from '@/lib/portal/textos/sitio';
import { getWeb, type WebNegocio } from '@/lib/portal/web';
import type { Inicio } from '../inicio/Inicio';
import { arrancar } from '../base';
import { Sitio, useNegocio } from '../sitio';
import { Boton, Cargando, Pantalla } from '../ui';
import '../inicio/inicio.css';

// La portada viene ya pintada del build, asi que el codigo que la pinta no tiene que llegar lo primero:
// se pide a la vez que los datos. Si no llega, lo que hay en el HTML se lee y se pulsa igual.
let Portada: typeof Inicio | null = null;
const codigo = import('../inicio/Inicio').then((m) => {
  Portada = m.Inicio;
}, () => undefined);

function Pagina() {
  const negocio = useNegocio<WebNegocio>('inicio', getWeb, true);
  const [listo, setListo] = useState(!!Portada);
  const { t } = textosSitio(negocio.marca?.idioma);
  useEffect(() => {
    codigo.then(() => setListo(true), () => undefined);
  }, []);
  return (
    <Sitio negocio={negocio} actual="inicio">
      {(datos) => {
        if (Portada) return <Portada datos={datos} propio={negocio.propio} />;
        if (!listo) return <Cargando />;
        return <Pantalla titulo={t('sin_red_titulo')} texto={t('sin_red_texto')}><Boton onClick={() => window.location.reload()}>{t('reintentar')}</Boton></Pantalla>;
      }}
    </Sitio>
  );
}

if (!datosDelHtml(quien().slug)) arrancar(Pagina);
else codigo.then(() => { if (Portada) arrancar(Pagina); }, () => undefined);
