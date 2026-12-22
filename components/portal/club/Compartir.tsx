// Lo que se ha ganado, en una imagen para ensenarla. Nunca lleva el codigo de un vale ni dice que saliera de la mesa.

import { useEffect, useState } from 'react';
import { urlNegocio, type MarcaNegocio } from '@/lib/negocio/enlaces';
import { coloresDeAcento } from '@/lib/portal/acento';
import { Boton, BotonEnlace, urlPropia } from '../ui';
import { useClub, type Club, type Logro } from './contexto';
import type { Aspecto, Lamina } from './imagen';
import { Escena } from './piezas';

function aspectoDe(marca: MarcaNegocio): Aspecto {
  const oscuro = marca.tema === 'oscuro';
  const { acento, sobreAcento } = coloresDeAcento(marca.color, oscuro);
  return { nombre: marca.nombre ?? '', logo: marca.logo && urlPropia(marca.logo), oscuro, acento, sobreAcento };
}

function laminaDe(logro: Logro, { marca, t, n }: Club): Lamina {
  const nombre = marca.nombre ?? '';
  const direccion = urlNegocio(marca, 'club').replace(/^https:\/\/(www\.)?/, '');
  const vale = (premio: string) => ({ tipo: 'vale', nombre: premio }) as const;
  switch (logro.que) {
    case 'fichas':
      return { arriba: t('x_he_ganado'), dibujo: { tipo: 'ficha', cuantas: n(logro.cuantas) }, debajo: t('fichas'), pie: t('x_en', { nombre }), direccion };
    case 'canje':
      return { arriba: t('x_me_llevo'), dibujo: vale(logro.nombre), debajo: null, pie: t('x_con_fichas', { nombre }), direccion };
    case 'premio':
      return { arriba: t('x_me_ha_tocado'), dibujo: vale(logro.nombre), debajo: null, pie: t('x_en_sobre', { nombre }), direccion };
    case 'coleccion':
      return { arriba: t('x_completa'), dibujo: vale(logro.premio), debajo: null, pie: t('x_en', { nombre }), direccion };
    case 'carta':
      return logro.imagen
        ? { arriba: t('x_me_ha_tocado'), dibujo: { tipo: 'carta', imagen: urlPropia(logro.imagen) }, debajo: logro.nombre, pie: t('x_en_sobre', { nombre }), direccion }
        : { arriba: t('x_me_ha_tocado'), dibujo: vale(logro.nombre), debajo: null, pie: t('x_en_sobre', { nombre }), direccion };
  }
}

export function Compartir({ logro, alCerrar }: { logro: Logro; alCerrar: () => void }) {
  const club = useClub();
  const { slug, marca, t } = club;
  const [hecha, setHecha] = useState<{ fichero: File; url: string } | null>(null);
  const [fallo, setFallo] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    let url = '';
    setFallo(false);
    import('./imagen').then(({ dibujar }) => dibujar(aspectoDe(marca), laminaDe(logro, club))).then(
      (blob) => {
        if (!vivo) return;
        url = URL.createObjectURL(blob);
        setHecha({ fichero: new File([blob], `${slug}.png`, { type: 'image/png' }), url });
      },
      () => {
        if (vivo) setFallo(true);
      },
    );
    return () => {
      vivo = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [intento]);

  const puede = hecha !== null && Boolean(navigator.canShare?.({ files: [hecha.fichero] }));
  const compartir = () => {
    // Cerrar la hoja del movil sin mandarla no es un fallo, y para lo demas esta «Guardar».
    if (hecha) navigator.share({ files: [hecha.fichero] }).catch(() => undefined);
  };
  return (
    <Escena abierta titulo={t('x_titulo')} alCerrar={alCerrar}>
      <div className="club-celebra">
        <div className="club-lamina" aria-busy={hecha || fallo ? undefined : 'true'}>
          {hecha ? <img src={hecha.url} alt={t('x_texto')} /> : <p role="status">{fallo ? t('x_fallo') : t('x_preparando')}</p>}
        </div>
        <div className="club-celebra-botones">
          {fallo ? <Boton onClick={() => setIntento((i) => i + 1)}>{t('reintentar')}</Boton> : null}
          {puede ? <Boton onClick={compartir}>{t('x_compartir')}</Boton> : null}
          {hecha ? <BotonEnlace variante={puede ? 'secundario' : 'principal'} href={hecha.url} download={hecha.fichero.name}>{t('x_guardar')}</BotonEnlace> : null}
        </div>
      </div>
    </Escena>
  );
}
