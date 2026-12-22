// /app/r/<slug>: el portal de reservas del salon. En su web propia, /reservar.

import { useEffect, useMemo, useState } from 'react';
import { ajustes, aplicarMarca, arrancar, Contexto, useIdioma } from '../base';
import { BotonEnlace, Boton, Cargando, MarcoSimple, Pantalla } from '../ui';
import { Reserva } from '../reserva/Reserva';
import { getPortalInfo, getResenasPublicas, type PortalInfo, type ResenaResumen } from '@/lib/reservaPublica';
import { guardarLocal, leerLocal } from '@/lib/portal/almacen';
import { datosDelHtml, quien } from '@/lib/portal/sitio';
import { CabeceraSitio, PieSitio } from '../sitio';

type Carga = { fase: 'cargando' } | { fase: 'lista'; info: PortalInfo } | { fase: 'no_existe' } | { fase: 'sin_red' };

function Pagina() {
  const { slug, propio } = useMemo(quien, []);
  const memoria = `portal:${slug}`;
  // Quien vuelve a reservar ve su salon al instante: lo guardado se pinta y se refresca detras.
  const [carga, setCarga] = useState<Carga>(() => {
    const previo = leerLocal<PortalInfo>(memoria);
    return previo ? { fase: 'lista', info: previo } : { fase: 'cargando' };
  });
  const [resenas, setResenas] = useState<ResenaResumen | null>(null);
  const [intento, setIntento] = useState(0);
  const [delHtml] = useState(() => datosDelHtml(slug));

  useEffect(() => {
    // Los enlaces antiguos de valoracion traen este parametro.
    if (new URLSearchParams(window.location.search).get('action') === 'review') {
      window.location.replace(`/app/resena/${encodeURIComponent(slug)}`);
    }
  }, [slug]);

  useEffect(() => {
    let vivo = true;
    getPortalInfo(slug).then(
      (info) => {
        if (!vivo) return;
        if (!info) {
          setCarga({ fase: 'no_existe' });
          return;
        }
        guardarLocal(memoria, info);
        setCarga({ fase: 'lista', info });
      },
      () => {
        if (vivo) setCarga((c) => (c.fase === 'lista' ? c : { fase: 'sin_red' }));
      },
    );
    getResenasPublicas(slug).then(
      (r) => {
        if (vivo) setResenas(r);
      },
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [slug, intento]);

  const info = carga.fase === 'lista' ? carga.info : null;
  const aj = useMemo(
    () => ajustes(info?.negocio.idioma, info?.negocio.zona, info?.negocio.marca?.tipo),
    [info?.negocio.idioma, info?.negocio.zona, info?.negocio.marca?.tipo],
  );

  const hayTextos = useIdioma(info?.negocio.idioma);

  useEffect(() => {
    if (!info) return;
    aplicarMarca({ nombre: info.negocio.nombre, logo: info.negocio.logo_url, color: info.negocio.color_acento, idioma: info.negocio.idioma, marca: info.negocio.marca });
  }, [info]);

  const { t } = aj;
  let cuerpo;
  if (carga.fase === 'cargando' || !hayTextos) cuerpo = <Cargando />;
  else if (carga.fase === 'no_existe') {
    cuerpo = (
      <MarcoSimple>
        <Pantalla titulo={t('notfound_titulo')} texto={t('notfound_texto')}>
          <BotonEnlace href="/salones.html">{t('notfound_accion')}</BotonEnlace>
        </Pantalla>
      </MarcoSimple>
    );
  } else if (carga.fase === 'sin_red') {
    cuerpo = (
      <MarcoSimple>
        <Pantalla titulo={t('red_titulo')} texto={t('red_texto')}>
          <Boton onClick={() => { setCarga({ fase: 'cargando' }); setIntento((n) => n + 1); }}>{t('reintentar')}</Boton>
        </Pantalla>
      </MarcoSimple>
    );
  } else {
    const n = carga.info.negocio;
    const cerrado = n.suscripcion_activa === false || carga.info.servicios.length === 0;
    cuerpo = cerrado ? (
      <MarcoSimple nombre={n.nombre} logo={n.logo_url}>
        <Pantalla titulo={n.suscripcion_activa === false ? t('cerrado_titulo') : t('sin_servicios_titulo')} texto={t('cerrado_texto')}>
          {n.telefono ? <BotonEnlace variante="principal" href={`tel:${n.telefono.replace(/[^\d+]/g, '')}`}>{t('llamar_salon')}</BotonEnlace> : null}
        </Pantalla>
      </MarcoSimple>
    ) : (
      <Reserva info={carga.info} resenas={resenas} slug={slug} />
    );
  }

  // Solo con web propia. Sin ella, el portal es el de siempre: su logo y las preguntas.
  const marca = info ? info.negocio.marca : delHtml;
  if (!marca?.paginas.inicio) return <Contexto.Provider value={aj}>{cuerpo}</Contexto.Provider>;
  return (
    <Contexto.Provider value={aj}>
      <div className="sitio sitio-reserva">
        <CabeceraSitio marca={marca} propio={propio} actual="reservar" />
        {cuerpo}
        <PieSitio marca={marca} propio={propio} />
      </div>
    </Contexto.Provider>
  );
}

arrancar(Pagina);
