// /app/domicilio/<slug>. En su web propia, /domicilio.
import { rutaNegocio, type MarcaNegocio } from '@/lib/negocio/enlaces';
import { leerLocal } from '@/lib/portal/almacen';
import { getDomicilio } from '@/lib/portal/buscarDomicilio';
import type { DatosDomicilio } from '@/lib/portal/redDomicilio';
import { textosDomicilio } from '@/lib/portal/textos/domicilio';
import { textosSitio } from '@/lib/portal/textos/sitio';
import { arrancar } from '../base';
import { Domicilio } from '../domicilio/Domicilio';
import { useBusqueda } from '../domicilio/useBusqueda';
import { Sitio, useNegocio } from '../sitio';
import { BotonEnlace, Pantalla } from '../ui';
import '../domicilio/domicilio.css';

// El negocio existe, pero ahora mismo no manda a nadie a casas.
function Cerrado({ marca, propio }: { marca: MarcaNegocio; propio: boolean }) {
  const { t } = textosDomicilio(marca.idioma);
  const reservar = marca.paginas.reservar;
  return (
    <Pantalla titulo={t('cerrado')} texto={reservar ? t('cerrado_texto') : null}>
      {reservar ? <BotonEnlace variante="principal" href={rutaNegocio(marca, 'reservar', propio)}>{textosSitio(marca.idioma).t('reservar')}</BotonEnlace> : null}
    </Pantalla>
  );
}

function Pagina() {
  const negocio = useNegocio<DatosDomicilio>('domicilio', getDomicilio);
  const { slug, carga, propio } = negocio;
  // Fuera del marco: si la direccion trae codigo postal, se busca a la vez que llega lo demas.
  const busqueda = useBusqueda(slug);
  const marca: MarcaNegocio | null = carga.fase === 'no_existe' ? negocio.marca ?? leerLocal<MarcaNegocio>(`domicilio:${slug}`) : null;
  if (marca) {
    return (
      <Sitio negocio={{ ...negocio, marca, carga: { fase: 'lista', datos: marca } }} actual="domicilio">
        {() => <Cerrado marca={marca} propio={propio} />}
      </Sitio>
    );
  }
  return <Sitio negocio={negocio} actual="domicilio">{(datos) => <Domicilio datos={datos} {...busqueda} />}</Sitio>;
}

arrancar(Pagina);
