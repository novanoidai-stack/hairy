// /app/club/<slug>. En su web propia, /club. Quien llega sin su enlace lee que es el club; quien lo trae, entra.
import { useEffect, useMemo, useState } from 'react';
import type { ClubPublico } from '@/lib/portal/club';
import { guardarLlave, leerLlave, llaveDeLaDireccion } from '@/lib/portal/llave';
import { quien } from '@/lib/portal/sitio';
import { arrancar } from '../base';
import '../club/club.css';
import { Dentro } from '../club/Dentro';
import { Fuera, type Porque } from '../club/Fuera';
import { vigilarInstalacion } from '../club/instalar';
import { verClub } from '../club/llamadas';
import { Sitio, useNegocio } from '../sitio';

interface Acceso {
  llave: string | null;
  // La que habia guardada cuando llega otra por la direccion: si la nueva no vale, se vuelve a esta.
  previa: string | null;
}

/** La llave que venga en la direccion se guarda y se quita de la barra en el mismo momento. */
function recoger(slug: string): Acceso {
  const guardada = leerLlave(slug);
  const nueva = llaveDeLaDireccion(window.location.hash);
  if (!nueva) return { llave: guardada, previa: null };
  guardarLlave(slug, nueva);
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  return { llave: nueva, previa: guardada === nueva ? null : guardada };
}

function Visita({ porque }: { porque: Porque | null }) {
  const negocio = useNegocio<ClubPublico>('club', verClub);
  return <Sitio negocio={negocio} actual="club">{(datos) => <Fuera datos={datos} propio={negocio.propio} porque={porque} />}</Sitio>;
}

function Pagina() {
  const { slug, propio } = useMemo(quien, []);
  const [acceso, setAcceso] = useState(() => recoger(slug));
  const [porque, setPorque] = useState<Porque | null>(null);

  // Con la pagina ya abierta, leer otro codigo solo cambia lo que hay detras de la almohadilla.
  useEffect(() => {
    const alCambiar = () => {
      if (!llaveDeLaDireccion(window.location.hash)) return;
      setPorque(null);
      setAcceso(recoger(slug));
    };
    window.addEventListener('hashchange', alCambiar);
    return () => window.removeEventListener('hashchange', alCambiar);
  }, [slug]);

  if (!acceso.llave || porque) return <Visita porque={porque} />;
  return (
    <Dentro
      key={acceso.llave}
      slug={slug}
      propio={propio}
      llave={acceso.llave}
      alSalir={(motivo) => {
        // Con el club cerrado la llave sigue siendo buena: se queda guardada para cuando abra.
        if (motivo === 'cerrado') return setPorque(motivo);
        guardarLlave(slug, acceso.previa);
        if (!acceso.previa) setPorque(motivo);
        setAcceso({ llave: acceso.previa, previa: null });
      }}
    />
  );
}

vigilarInstalacion();
arrancar(Pagina);
