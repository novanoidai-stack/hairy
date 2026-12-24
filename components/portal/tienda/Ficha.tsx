// Una cosa de la tienda en grande, y apartarla. Con la llave del club es un toque; sin ella, un nombre y
// un movil. Al acabar sale el codigo, que es lo que hay que decir en el mostrador.

import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { enlaceMapa } from '@/lib/negocio/enlaces';
import { guardarLocal, leerLocal } from '@/lib/portal/almacen';
import { obtenerTokenCaptcha, precargarCaptcha } from '@/lib/portal/captcha';
import { fmtCentimos } from '@/lib/portal/cesta';
import { leerLlave } from '@/lib/portal/llave';
import { esEjemplo } from '@/lib/portal/sitio';
import { ErrorPortal } from '@/lib/portal/red';
import { normalizarTelefonoE164 } from '@/lib/portal/telefono';
import { cabenAun, claveNueva, claveSinRespuesta, cuantasQuedan, fichasQueDa, sonCartas, textoTope, type Apartado, type Envio, type Producto, type TiendaPublica } from '@/lib/portal/tienda';
import { apartar, type EnvioApartar, type RespuestaApartar } from '@/lib/portal/tiendaRed';
import { cuandoEs } from '@/lib/portal/textos/cuando';
import { textosTienda } from '@/lib/portal/textos/tienda';
import { Boton, BotonEnlace, Campo, CampoTelefono, Enlace, MensajeError } from '../ui';
import { Foto } from './Foto';

// El servidor ha dicho que la llave de este movil no vale. No se borra (es del club, y puede estar
// cerrado solo hoy): se deja de usar hasta que se vuelva a abrir la pagina.
let llaveMala = false;

// No se sabe si se ha apartado.
const cortada = (e: unknown) => e instanceof ErrorPortal && e.sinRespuesta;

// Con la misma clave, repetir no aparta dos veces: si el primero llego, contesta lo mismo.
async function apartarInsistiendo(slug: string, envio: EnvioApartar, captcha?: string): Promise<RespuestaApartar> {
  try {
    return await apartar(slug, envio, captcha);
  } catch (e) {
    if (!cortada(e)) throw e;
    await new Promise((sigue) => setTimeout(sigue, 1200));
    return apartar(slug, envio, captcha);
  }
}

// La carta se inclina hacia el dedo, como al cogerla para mirarle las esquinas.
function inclinar(e: PointerEvent<HTMLDivElement>) {
  const carta = e.currentTarget.querySelector<HTMLElement>('.ti-carta');
  if (!carta || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = e.currentTarget.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5;
  const y = (e.clientY - r.top) / r.height - 0.5;
  carta.style.transform = `perspective(900px) rotateX(${(-y * 16).toFixed(1)}deg) rotateY(${(x * 16).toFixed(1)}deg)`;
}

function enderezar(e: PointerEvent<HTMLDivElement>) {
  const carta = e.currentTarget.querySelector<HTMLElement>('.ti-carta');
  if (carta) carta.style.transform = '';
}

interface QuienEs {
  nombre: string;
  telefono: string;
}

export function Ficha({ datos, p, mios, codigo, enlace, alApartar, alCambiar, alCerrar }: {
  datos: TiendaPublica;
  p: Producto;
  mios: Apartado[];
  // El de lo que ya tiene apartado de esto mismo.
  codigo?: string;
  enlace: string;
  alApartar: (a: Apartado) => void;
  // Lo que se esta viendo ya no es verdad: hay que volver a pedirlo.
  alCambiar: () => void;
  alCerrar: () => void;
}) {
  const { slug, tienda, idioma, zona } = datos;
  const { t, loc } = textosTienda(idioma);
  const memoriaQuien = `tienda-quien:${slug}`;
  // Aguanta que se cierre la pestana: quien ve que se ha cortado, muchas veces se va y vuelve luego.
  const memoriaEnvio = `tienda-envio:${slug}:${p.id}`;

  const [llave, setLlave] = useState(() => (llaveMala ? null : leerLlave(slug)));
  // Quien ya ha escrito su nombre en este movil no lo escribe otra vez.
  const [sabido, setSabido] = useState(() => leerLocal<QuienEs>(memoriaQuien));
  const [quien, setQuien] = useState<QuienEs>(sabido ?? { nombre: '', telefono: '' });
  const [pideDatos, setPideDatos] = useState(false);
  const [errores, setErrores] = useState<Partial<QuienEs>>({});
  const [unidades, setUnidades] = useState(1);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const [aMedias, setAMedias] = useState(() => !!claveSinRespuesta(leerLocal(memoriaEnvio), Date.now()));
  const [volviaDeUnCorte] = useState(aMedias);
  const [casilla, setCasilla] = useState(false);
  const [hecho, setHecho] = useState<Apartado | null>(null);
  const [copiado, setCopiado] = useState<'si' | 'a_mano' | null>(null);
  const ocupado = useRef(false);
  const clave = useRef<string | null>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const alAcabar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (pideDatos) formulario.current?.querySelector('input')?.focus();
  }, [pideDatos]);
  useEffect(() => {
    if (hecho) alAcabar.current?.focus();
  }, [hecho]);

  const caben = cabenAun(p.quedan, tienda.por_persona, mios, new Date());
  const pedidas = Math.min(unidades, Math.max(1, caben));
  // Si antes se corto a medias, se puede volver a pulsar aunque ya no queden: quiza la ultima es la suya.
  const puede = caben > 0 || aMedias;

  // Ya se sabe que ha pasado con el envio: lo siguiente que pida es otra cosa y lleva otra clave.
  function olvidarEnvio() {
    guardarLocal(memoriaEnvio, null);
    clave.current = null;
    setAMedias(false);
  }

  function alNoPoder(r: { error: NonNullable<RespuestaApartar['error']>; quedan?: number; por_persona?: number }) {
    switch (r.error) {
      case 'llave':
        llaveMala = true;
        setLlave(null);
        setPideDatos(!sabido);
        setFallo(t('e_llave'));
        return;
      case 'nombre':
      case 'telefono':
        guardarLocal(memoriaQuien, null);
        setSabido(null);
        setPideDatos(true);
        setErrores({ [r.error]: t(r.error === 'nombre' ? 'e_nombre' : 'e_telefono') });
        return;
      case 'agotado': {
        const quedan = r.quedan ?? 0;
        setUnidades(Math.max(1, quedan));
        setFallo(quedan <= 0 ? t('e_agotado') : quedan === 1 ? t('e_queda_1') : t('e_quedan_n', { n: quedan }));
        alCambiar();
        return;
      }
      case 'tope': {
        const n = r.por_persona ?? tienda.por_persona;
        setFallo(t(textoTope(n, pedidas), { n }));
        return;
      }
      case 'producto':
      case 'cerrada':
        setFallo(t(r.error === 'producto' ? 'e_producto' : 'e_cerrada'));
        alCambiar();
        return;
      case 'captcha':
      case 'limite':
        setFallo(t(r.error === 'captcha' ? 'e_captcha' : 'e_limite'));
        return;
      default:
        setFallo(t('e_generico'));
    }
  }

  async function apartarlo(e: FormEvent) {
    e.preventDefault();
    // Dos toques seguidos llegan antes de que el boton se apague.
    if (ocupado.current) return;
    const movil = normalizarTelefonoE164(quien.telefono);
    if (!llave) {
      if (!sabido && !pideDatos) {
        setPideDatos(true);
        precargarCaptcha();
        return;
      }
      const mal: Partial<QuienEs> = {};
      if (quien.nombre.trim().length < 2) mal.nombre = t('e_nombre');
      if (!movil.esValido) mal.telefono = t('e_telefono');
      setErrores(mal);
      if (mal.nombre || mal.telefono) {
        formulario.current?.querySelector<HTMLInputElement>(mal.nombre ? 'input' : 'input[type="tel"]')?.focus();
        return;
      }
    }

    ocupado.current = true;
    setEnviando(true);
    setFallo(null);
    try {
      const captcha = llave || esEjemplo() ? undefined : await obtenerTokenCaptcha(datos.captcha_site_key, () => setCasilla(true));
      setCasilla(false);
      clave.current ??= claveSinRespuesta(leerLocal(memoriaEnvio), Date.now()) ?? claveNueva();
      guardarLocal(memoriaEnvio, { clave: clave.current, cuando: Date.now() } satisfies Envio);
      if (!llave) guardarLocal(memoriaQuien, { nombre: quien.nombre.trim(), telefono: quien.telefono });
      const r = await apartarInsistiendo(slug, {
        p_producto_id: p.id, p_unidades: pedidas, p_clave: clave.current, p_llave: llave,
        p_nombre: llave ? null : quien.nombre.trim(), p_telefono: llave ? null : movil.e164,
      }, captcha);
      // «cerrada» se contesta sin mirar la clave: si antes se corto, sigue sin saberse.
      if (r.error !== 'cerrada' || !aMedias) olvidarEnvio();
      if (r.error !== undefined) {
        alNoPoder(r);
        return;
      }
      // Lo de antes si llego, pero ya no esta guardado: se dice, y al pulsar otra vez se aparta de nuevo.
      if (r.estado !== 'apartado') {
        setFallo(t(`ya_${r.estado}`));
        alCambiar();
        return;
      }
      setHecho(r);
      alApartar(r);
      alCambiar();
    } catch (error) {
      if (cortada(error)) setAMedias(true);
      else if (!aMedias) olvidarEnvio();
      setFallo(t(cortada(error) ? 'e_red' : 'e_generico'));
    } finally {
      ocupado.current = false;
      setEnviando(false);
    }
  }

  async function compartir() {
    if (typeof navigator.share === 'function') {
      // Cerrar el menu sin elegir a nadie tambien «falla»: no hay nada que decir.
      await navigator.share({ title: p.nombre, url: enlace }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(enlace);
      setCopiado('si');
    } catch {
      setCopiado('a_mano');
    }
  }

  if (hecho) {
    const donde = datos.direccion || t('en_el_local');
    return (
      <div className="ti-ficha ti-hecho" ref={alAcabar} tabIndex={-1}>
        <p className="ti-hecho-codigo">{[...hecho.codigo].map((letra, i) => <span key={i}>{letra}</span>)}</p>
        <p className="ti-hecho-hasta">{t('hecho_hasta', { cuando: cuandoEs(hecho.hasta, new Date(), zona, idioma) })}</p>
        <p className="ti-texto">{t('hecho_donde', { donde })}</p>
        <div className="ti-hecho-que">
          <Foto p={p} primera />
          <p>{hecho.producto}<br /><span>{[hecho.unidades > 1 ? t('unidades_n', { n: hecho.unidades }) : null, hecho.precio_cents ? fmtCentimos(hecho.precio_cents * hecho.unidades, loc) : null].filter(Boolean).join(' · ')}</span></p>
        </div>
        <div className="acciones">
          {datos.direccion ? <BotonEnlace href={enlaceMapa([datos.nombre, datos.direccion].filter(Boolean).join(', '))} target="_blank" rel="noopener noreferrer">{t('como_llegar')}</BotonEnlace> : null}
          <Boton variante="enlace" onClick={alCerrar}>{t('seguir')}</Boton>
        </div>
      </div>
    );
  }

  const quedan = cuantasQuedan(p.quedan);
  const fichas = fichasQueDa(p.precio_cents, pedidas, datos.fichas_por_euro);
  const escribiendo = !llave && pideDatos;
  // Al escribir el nombre, o al volver de un corte, lo demas ya se ha leido: lo que hace falta es que el boton se vea.
  const recogida = escribiendo || volviaDeUnCorte;
  return (
    <form className={recogida ? 'ti-ficha ti-recogida' : 'ti-ficha'} ref={formulario} onSubmit={apartarlo} noValidate>
      <div className="ti-grande" onPointerMove={inclinar} onPointerLeave={enderezar} onPointerCancel={enderezar} onPointerUp={enderezar}>
        <Foto p={p} primera alt={p.nombre} />
      </div>

      <div className="ti-precio">
        <b>{fmtCentimos(p.precio_cents * pedidas, loc)}</b>
        <span>{quedan === 'ninguna' ? t('no_quedan') : quedan === 'ultima' ? t('ultima') : quedan === 'pocas' ? t('quedan', { n: p.quedan }) : null}</span>
      </div>
      {p.nota && !recogida ? <p className="ti-texto">{p.nota}</p> : null}
      {p.detalle && !recogida ? <p className="ti-texto">{p.detalle}</p> : null}
      {fichas > 1 && puede && !recogida ? <p className="ti-texto">{t(llave ? 'fichas' : 'fichas_club', { n: fichas })}</p> : null}
      {codigo ? <p className="ti-texto"><b>{t('ya_tienes', { c: codigo })}</b></p> : null}

      {caben > 1 ? (
        <div className="ti-unidades" role="group" aria-label={t('unidades')}>
          <span>{t('unidades')}</span>
          <button type="button" aria-label={t('menos')} disabled={pedidas <= 1 || enviando} onClick={() => setUnidades(pedidas - 1)}>−</button>
          <output>{pedidas}</output>
          <button type="button" aria-label={t('mas')} disabled={pedidas >= caben || enviando} onClick={() => setUnidades(pedidas + 1)}>+</button>
        </div>
      ) : null}

      {puede && escribiendo ? (
        <fieldset className="ti-quien">
          <legend>{t('a_nombre')}</legend>
          <Campo etiqueta={t('nombre')} value={quien.nombre} autoComplete="name" autoCapitalize="words" enterKeyHint="next" maxLength={80} error={errores.nombre} onInput={(e) => setQuien({ ...quien, nombre: e.currentTarget.value })} />
          <CampoTelefono etiqueta={t('telefono')} valor={quien.telefono} error={errores.telefono} alCambiar={(telefono) => setQuien({ ...quien, telefono })} />
          <p className="nota">{t('datos_para')} <Enlace href="/privacidad.html">{t('privacidad')}</Enlace></p>
        </fieldset>
      ) : null}
      {puede && !llave && sabido && !pideDatos ? (
        <p className="ti-sabido">
          {t('a_nombre_de', { quien: `${sabido.nombre}, ${sabido.telefono}` })} <button type="button" onClick={() => setPideDatos(true)}>{t('cambiar')}</button>
        </p>
      ) : null}

      {fallo ? <MensajeError>{fallo}</MensajeError> : aMedias && !enviando ? <p className="aviso">{t('a_medias')}</p> : null}
      {casilla ? <p className="aviso">{t('casilla')}</p> : null}
      <div id="captcha-sitio" className="captcha-sitio" />

      {puede ? (
        <>
          <Boton type="submit" cargando={enviando}>
            {enviando ? t('apartando') : pedidas > 1 ? t('apartar_n', { n: pedidas }) : t(sonCartas(tienda.nombre, p) ? 'apartar_carta' : 'apartar')}
          </Boton>
          <p className="nota-final">{t('se_guarda', { cuando: cuandoEs(tienda.hasta, new Date(), zona, idioma) })}</p>
        </>
      ) : fallo || codigo ? null : <p className="aviso">{p.quedan > 0 ? t(textoTope(tienda.por_persona, 1), { n: tienda.por_persona }) : t('se_acabo')}</p>}

      {!puede ? <Boton variante="secundario" onClick={alCerrar}>{t('seguir')}</Boton>
        : escribiendo ? null : <Boton variante="enlace" onClick={compartir}>{t('compartir')}</Boton>}
      {copiado ? <p className="nota-final" role="status">{copiado === 'si' ? t('copiado') : <>{t('copialo')} <span className="ti-enlace">{enlace}</span></>}</p> : null}
    </form>
  );
}
