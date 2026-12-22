// /app/club/<slug>. En su web propia, /club. Quien llega sin su enlace lee que es el club; quien lo trae, entra.
import { useEffect, useMemo, useState } from 'react';
import { alNoAbrir, elegirAcceso, type Acceso, type ClubPublico } from '@/lib/portal/club';
import { leerLlave, llaveDeLaDireccion } from '@/lib/portal/llave';
import { quien } from '@/lib/portal/sitio';
import { arrancar } from '../base';
import { dejarLlave, medirSinLlave } from '../club/acceso';
import '../club/club.css';
import { Dentro } from '../club/Dentro';
import { Fuera, type Porque } from '../club/Fuera';
import { vigilarInstalacion } from '../club/instalar';
import { verClub } from '../club/llamadas';
import { Sitio, useNegocio } from '../sitio';

/** La llave que venga en la direccion se guarda y se quita de la barra en el mismo momento. `mia`: la que ya habia. */
function recoger(slug: string, mia: string | null): Acceso {
  const nueva = llaveDeLaDireccion(window.location.hash);
  const acceso = elegirAcceso(mia, nueva);
  if (nueva) dejarLlave(slug, acceso.llave);
  return acceso;
}

function Visita({ porque }: { porque: Porque | null }) {
  const negocio = useNegocio<ClubPublico>('club', verClub);
  return <Sitio negocio={negocio} actual="club">{(datos) => <Fuera datos={datos} propio={negocio.propio} porque={porque} />}</Sitio>;
}

function Pagina() {
  const { slug, propio } = useMemo(quien, []);
  const [acceso, setAcceso] = useState(() => recoger(slug, leerLlave(slug)));
  const [porque, setPorque] = useState<Porque | null>(null);
  // El enlace al que se queria cambiar no valia: se ha vuelto al de antes, y hay que decirlo.
  const [devuelto, setDevuelto] = useState(false);

  // Con la pagina ya abierta, leer otro codigo solo cambia lo que hay detras de la almohadilla.
  useEffect(() => {
    const alCambiar = () => {
      if (!llaveDeLaDireccion(window.location.hash)) return;
      setPorque(null);
      setAcceso(recoger(slug, acceso.llave));
    };
    window.addEventListener('hashchange', alCambiar);
    return () => window.removeEventListener('hashchange', alCambiar);
  }, [slug, acceso]);

  // Con la que se entra es la que queda en el movil. `vuelve`: es la de antes, porque la otra no ha abierto.
  const usar = (nuevo: Acceso, vuelve = false) => {
    dejarLlave(slug, nuevo.llave);
    setDevuelto(vuelve);
    setAcceso(nuevo);
  };

  if (!acceso.llave || porque) return <Visita porque={porque} />;
  return (
    <Dentro
      key={acceso.llave}
      slug={slug}
      propio={propio}
      llave={acceso.llave}
      otra={acceso.preguntar ? acceso.reserva : null}
      devuelto={devuelto}
      alElegir={(cambia) => usar(cambia ? { llave: acceso.reserva, reserva: acceso.llave, preguntar: false } : { ...acceso, reserva: null, preguntar: false })}
      alSalir={(motivo) => {
        const otra = motivo && alNoAbrir(acceso, motivo);
        if (otra) return usar(otra, !acceso.preguntar);
        // Con el club cerrado la llave sigue siendo buena: se queda guardada para cuando abra.
        if (motivo !== 'cerrado') usar({ llave: null, reserva: null, preguntar: false });
        setPorque(motivo);
        window.scrollTo(0, 0);
      }}
    />
  );
}

medirSinLlave();
vigilarInstalacion();
arrancar(Pagina);
