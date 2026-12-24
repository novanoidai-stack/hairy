// /recorrido, solo en la web propia de un negocio: un paseo por lo que tiene, para quien lo lleva. No lo enlaza
// nadie ni sale en los buscadores: se manda a mano. Las pantallas son las suyas de verdad, en un marco.
import { useEffect, useMemo } from 'react';
import { getDomicilio } from '@/lib/portal/buscarDomicilio';
import { leer } from '@/lib/portal/red';
import type { DatosDomicilio } from '@/lib/portal/redDomicilio';
import type { DatosRecorrido } from '@/lib/portal/recorrido';
import { datosDelHtml } from '@/lib/portal/sitio';
import { ajustes, aplicarMarca, arrancar, Contexto } from '../base';
import { Recorrido } from '../recorrido/Recorrido';
import { useNegocio } from '../sitio';
import { Boton, Cargando, Pantalla } from '../ui';
import '../recorrido/recorrido.css';

async function pedir(slug: string): Promise<DatosRecorrido | null> {
  const [suyo, portal] = await Promise.all([
    getDomicilio(slug).catch(() => null),
    leer<{ negocio?: { domicilio?: { activo?: boolean } | null } } | null>('portal_info', { p_slug: slug }).catch(() => null),
  ]);
  const datos = suyo ?? datosDelHtml<DatosDomicilio>(slug);
  return datos && { ...datos, red: suyo?.red ?? null, aCasa: !!portal?.negocio?.domicilio?.activo };
}

function Pagina() {
  const { carga, marca, recargar } = useNegocio<DatosRecorrido>('recorrido', pedir);
  const aj = useMemo(() => ajustes('es', null, marca?.tipo), [marca?.tipo]);
  useEffect(() => {
    if (marca) aplicarMarca({ nombre: marca.nombre, logo: marca.logo, color: marca.color, idioma: 'es', marca });
  }, [marca]);
  return (
    <Contexto.Provider value={aj}>
      {carga.fase === 'lista' ? <Recorrido datos={carga.datos} />
        : carga.fase === 'cargando' ? <main className="re-espera"><Cargando /></main>
          : (
            <main className="re-espera">
              <Pantalla titulo="No se ha podido abrir" texto="Mira tu wifi o tus datos y vuelve a intentarlo."><Boton onClick={recargar}>Reintentar</Boton></Pantalla>
            </main>
          )}
    </Contexto.Provider>
  );
}

arrancar(Pagina);
