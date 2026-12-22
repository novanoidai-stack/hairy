// El club en la pantalla de inicio.
//
// En Android el navegador ofrece instalarlo si la pagina tiene manifiesto, y al abrirlo comparte la memoria con
// el navegador: la llave ya esta. En un iPhone el icono abre la direccion que haya en la barra y con su propia
// memoria, vacia: por eso alli no se pone manifiesto (mandaria a /club a secas) y la llave vuelve a la
// direccion solo mientras la hoja con los pasos esta abierta.

import { useEffect, useState } from 'react';
import { direccionPropia, quien } from '@/lib/portal/sitio';
import { Boton, Hoja } from '../ui';
import { useClub } from './contexto';

interface Oferta extends Event {
  prompt(): Promise<unknown>;
}

let oferta: Oferta | null = null;
const alCambiar = new Set<() => void>();
const avisar = () => alCambiar.forEach((f) => f());

// Un iPad se presenta como un Mac: lo delata que tenga pantalla tactil.
const esIphone = () => /iP(hone|od|ad)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const yaPuesto = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

function poner(etiqueta: 'link' | 'meta', atributos: Record<string, string>): void {
  const el = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, v);
  document.head.appendChild(el);
}

/** Al arrancar, antes que nada: el navegador hace su oferta una vez y no la repite. */
export function vigilarInstalacion(): void {
  if (!direccionPropia(window.location.hostname) || yaPuesto()) return;
  if (esIphone()) {
    poner('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
    return;
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    oferta = e as Oferta;
    avisar();
  });
  window.addEventListener('appinstalled', () => {
    oferta = null;
    avisar();
  });
  poner('link', { rel: 'manifest', href: `/portal/n/${encodeURIComponent(quien().slug)}/manifest.webmanifest` });
}

/** Mientras se siguen los pasos, la llave esta en la direccion: es lo que guarda el icono. Al cerrar, se quita. */
function PasosIphone({ abierta, alCerrar }: { abierta: boolean; alCerrar: () => void }) {
  const { t, llave } = useClub();
  useEffect(() => {
    if (!abierta) return;
    const limpia = window.location.pathname + window.location.search;
    window.history.replaceState(window.history.state, '', `${limpia}#${llave}`);
    return () => window.history.replaceState(window.history.state, '', limpia);
  }, [abierta, llave]);
  return (
    <Hoja abierta={abierta} alCerrar={alCerrar} titulo={t('poner_boton')}>
      <ol className="club-pasos">
        <li>{t('poner_paso1')}</li>
        <li>{t('poner_paso2')}</li>
      </ol>
      <p className="nota">{t('poner_nota')}</p>
    </Hoja>
  );
}

export function PonerEnInicio() {
  const { t, propio } = useClub();
  const [pasos, setPasos] = useState(false);
  const [, repintar] = useState(0);
  useEffect(() => {
    const f = () => repintar((i) => i + 1);
    alCambiar.add(f);
    return () => {
      alCambiar.delete(f);
    };
  }, []);

  const conPasos = propio && !yaPuesto() && esIphone();
  // Sin oferta del navegador no hay boton que valga: mejor no prometer nada.
  if (!conPasos && !oferta) return null;
  const pedir = () => {
    if (conPasos) return setPasos(true);
    // Solo se puede ensenar una vez, se acepte o no.
    oferta?.prompt().catch(() => undefined);
    oferta = null;
    avisar();
  };
  return (
    <section className="club-bloque">
      <h2>{t('poner')}</h2>
      <p className="club-frase">{t('poner_texto')}</p>
      <Boton variante="secundario" onClick={pedir}>{t('poner_boton')}</Boton>
      <PasosIphone abierta={pasos} alCerrar={() => setPasos(false)} />
    </section>
  );
}
