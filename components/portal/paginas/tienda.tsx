// /app/tienda/<slug>. En su web propia, /tienda, /cartas o /productos, segun como la llame.
import type { MarcaNegocio } from '@/lib/negocio/enlaces';
import { leerLocal } from '@/lib/portal/almacen';
import { textosTienda } from '@/lib/portal/textos/tienda';
import { vendeCartas } from '@/lib/portal/tienda';
import { getTienda } from '@/lib/portal/tiendaRed';
import { arrancar } from '../base';
import { Sitio, useNegocio } from '../sitio';
import { Pantalla } from '../ui';
import { Apartados } from '../tienda/Apartados';
import { Tienda, type DatosTienda } from '../tienda/Tienda';
import { useApartados } from '../tienda/useApartados';
import '../tienda/tienda.css';

async function pedir(slug: string): Promise<DatosTienda | null> {
  const datos = await getTienda(slug);
  return datos && { ...datos, visto: Date.now() };
}

// Cerrada para todos, menos para quien tiene algo apartado: su codigo sigue valiendo.
function Cerrada({ slug, idioma, ultima }: { slug: string; idioma: string | null; ultima: DatosTienda | null }) {
  const { t } = textosTienda(idioma);
  const { mios, quitar } = useApartados(slug);
  return (
    <>
      <Pantalla titulo={t('cerrada_titulo')} texto={t('cerrada_texto')} />
      <div className={ultima && vendeCartas(ultima.tienda.nombre, ultima.productos) ? 'ti ti-cerrada ti-de-cartas' : 'ti ti-cerrada'}>
        <Apartados mios={mios} productos={ultima?.productos ?? []} zona={ultima?.zona ?? 'Europe/Madrid'} idioma={idioma} quitar={quitar} />
      </div>
    </>
  );
}

function Pagina() {
  const negocio = useNegocio<DatosTienda>('tienda', pedir);
  const { slug, carga } = negocio;
  if (carga.fase === 'no_existe') {
    const ultima = leerLocal<DatosTienda>(`tienda:${slug}`);
    const marca: MarcaNegocio | null = negocio.marca ?? ultima;
    if (marca) {
      return (
        <Sitio negocio={{ ...negocio, marca, carga: { fase: 'lista', datos: marca } }} actual="tienda">
          {() => <Cerrada slug={slug} idioma={marca.idioma} ultima={ultima} />}
        </Sitio>
      );
    }
  }
  return <Sitio negocio={negocio} actual="tienda">{(datos) => <Tienda datos={datos} recargar={negocio.recargar} />}</Sitio>;
}

arrancar(Pagina);
