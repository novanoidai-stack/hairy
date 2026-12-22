// La portada de un negocio: lo que se manda por WhatsApp y se pone en Instagram. Cada seccion sale
// solo si el negocio tiene algo que ensenar en ella.
//
// La pinta tambien el build, en Node (prerender.tsx): aqui no se mira `window` al pintar, no hay
// `style={...}` y lo que depende de la hora se decide al montar, en un hueco que ya estaba reservado.

import { useEffect, useRef, useState } from 'react';
import { enlaceMapa, rutaNegocio } from '@/lib/negocio/enlaces';
import { fmtPrecio } from '@/lib/portal/cesta';
import { cierresSeguidos, diaSemana, estadoLocal, horaDe, tramosDe } from '@/lib/portal/horario';
import { agruparServicios, fotosDePortada, redesDe, type Foto } from '@/lib/portal/portada';
import { cuando, enLista, laHora, rangoDias } from '@/lib/portal/textos/cuando';
import { textosInicio } from '@/lib/portal/textos/inicio';
import { fmtDiaClave, fmtDuracion, hoyEnSalon, inicial, mayusculaInicial, sumarDias } from '@/lib/portal/tiempo';
import type { ServicioWeb, WebNegocio } from '@/lib/portal/web';
import { BotonEnlace, Icono, urlPropia } from '../ui';
import { ClubPortada, TiendaPortada } from './ClubYTienda';
import { Seccion } from './Seccion';

type Textos = ReturnType<typeof textosInicio>;
type Props = Textos & { w: WebNegocio; propio: boolean };

const enlaceTelefono = (telefono: string | null) => {
  const numero = (telefono ?? '').replace(/[^\d+]/g, '');
  return numero ? `tel:${numero}` : null;
};

const UN_LUNES = '2026-12-21';

// Una pestana dormida no corre su reloj: al volver a ella manana tiene que decir lo de manana.
function useAhora(): Date | null {
  const [ahora, setAhora] = useState<Date | null>(null);
  useEffect(() => {
    const mirar = () => setAhora(new Date());
    mirar();
    const reloj = setInterval(mirar, 30000);
    document.addEventListener('visibilitychange', mirar);
    return () => {
      clearInterval(reloj);
      document.removeEventListener('visibilitychange', mirar);
    };
  }, []);
  return ahora;
}

// Si una foto no carga, mejor sin ella que con el icono de imagen rota.
function Imagen({ foto, nombre, clase, primera }: { foto: Foto; nombre: string; clase: string; primera?: boolean }) {
  const [rota, setRota] = useState(false);
  if (rota) return null;
  return (
    <div className={clase}>
      <img src={urlPropia(foto.url)} alt={foto.alt || nombre} loading={primera ? undefined : 'lazy'} fetchPriority={primera ? 'high' : undefined} onError={() => setRota(true)} />
    </div>
  );
}

function Estado({ w, t }: Props) {
  const ahora = useAhora();
  if (!w.horario.some((d) => d.abierto)) return null;
  const e = ahora ? estadoLocal(w, ahora) : null;
  if (!ahora || !e) return <p className="in-estado">{'\u00a0'}</p>;
  const mas = e.abierto
    ? t('hasta', { h: laHora(e.hasta, w.idioma) })
    : e.abre ? t('abre', { cuando: cuando(e.abre.clave, e.abre.hora, hoyEnSalon(w.zona, ahora), w.idioma) }) : null;
  return (
    <p className={e.abierto ? 'in-estado in-abierto' : 'in-estado'}>
      <b>{t(e.abierto ? 'abierto' : 'cerrado')}</b>{mas ? (e.abierto ? ' ' : ', ') : null}{mas}
    </p>
  );
}

function Servicio({ s, reserva, t, loc }: { s: ServicioWeb; reserva: string | null } & Textos) {
  const href = reserva && s.reservable ? `${reserva}?servicio=${encodeURIComponent(s.id)}` : null;
  // Solo donde los demas si se reservan por internet: si no se reserva ninguno, no hay nada que aclarar.
  const enElLocal = reserva && !s.reservable;
  const dentro = (
    <>
      {s.foto ? <img src={urlPropia(s.foto)} alt="" loading="lazy" /> : null}
      <span className="in-serv-nombre">{s.nombre}</span>
      {s.precio === null ? null : <span className="in-serv-precio">{Number(s.precio) > 0 ? fmtPrecio(Number(s.precio), loc) : t('consultar')}</span>}
      {s.descripcion ? <span className="in-serv-desc">{s.descripcion}</span> : null}
      <span className="in-serv-min">{enElLocal ? t('en_el_local') : fmtDuracion(s.duracion)}</span>
      {href ? <span className="in-serv-pedir">{t('reservar')}<Icono nombre="derecha" tam={16} /></span> : null}
    </>
  );
  const clase = s.foto ? 'in-serv in-serv-foto' : 'in-serv';
  return <li>{href ? <a className={clase} href={href}>{dentro}</a> : <div className={clase}>{dentro}</div>}</li>;
}

function Servicios(p: Props) {
  const { w, propio, t } = p;
  const reserva = w.paginas.reservar ? rutaNegocio(w, 'reservar', propio) : null;
  const grupos = agruparServicios(w.servicios);
  return (
    <Seccion id="servicios" titulo={t('servicios')} clase="in-servicios">
      <div className="in-grupos">
        {grupos.map((g) => (
          <div key={g.categoria ?? ''}>
            {g.categoria && grupos.length > 1 ? <h3 className="in-categoria">{g.categoria}</h3> : null}
            <ul>
              {g.servicios.map((s) => <Servicio key={s.id} s={s} t={t} loc={p.loc} reserva={reserva} />)}
            </ul>
          </div>
        ))}
      </div>
    </Seccion>
  );
}

function Equipo({ w, t }: Props) {
  const conFoto = w.equipo.some((p) => p.foto);
  return (
    <Seccion id="equipo" titulo={t('equipo')} clase="in-equipo">
      {conFoto ? (
        <ul className="in-caras" data-n={Math.min(w.equipo.length, 5)}>
          {w.equipo.map((p) => (
            <li key={p.id}>
              {p.foto ? <img src={urlPropia(p.foto)} alt="" loading="lazy" /> : <span className="in-cara-letra" aria-hidden="true">{inicial(p.nombre)}</span>}
              <span>{p.nombre}</span>
            </li>
          ))}
        </ul>
      ) : <p className="in-nombres">{enLista(w.equipo.map((p) => p.nombre), w.idioma)}</p>}
    </Seccion>
  );
}

function Domicilio({ w, propio, t }: Props) {
  return (
    <Seccion id="domicilio" titulo={t('domicilio')} clase="in-domicilio">
      <form action={rutaNegocio(w, 'domicilio', propio)} method="get">
        <p className="in-texto">{t('domicilio_texto')}</p>
        <label htmlFor="in-cp">{t('cp')}</label>
        <div className="in-cp">
          <input id="in-cp" name="cp" inputMode="numeric" autoComplete="postal-code" placeholder="28001" pattern="[0-9]{5}" maxLength={5} title={t('cp_mal')} required />
          <button type="submit" className="boton boton-principal">{t('domicilio_ver')}</button>
        </div>
      </form>
    </Seccion>
  );
}

function Opiniones({ w, t, loc }: Props) {
  const total = w.resenas_total;
  return (
    <Seccion id="opiniones" titulo={t('opiniones')} clase="in-opiniones">
      {w.valoracion && total > 0 ? (
        <p className="in-nota"><b>{new Intl.NumberFormat(loc, { maximumFractionDigits: 1 }).format(Number(w.valoracion))}</b> <span>{total === 1 ? t('nota_1') : t('nota_n', { n: total })}</span></p>
      ) : null}
      <div className="in-citas">
        {w.resenas.slice(0, 3).map((r) => (
          <figure key={`${r.fecha}${r.autor}`}>
            <blockquote>{r.comentario}</blockquote>
            {r.autor ? <figcaption>{r.autor}</figcaption> : null}
          </figure>
        ))}
      </div>
    </Seccion>
  );
}

function Horario({ w, t, loc }: Props) {
  const ahora = useAhora();
  const hoy = ahora ? hoyEnSalon(w.zona, ahora) : null;
  const cierres = hoy ? cierresSeguidos(w, hoy).slice(0, 4) : [];
  return (
    <div className="in-horario">
      <h3>{t('horario')}</h3>
      <table>
        <tbody>
          {[...w.horario].sort((a, b) => a.dia - b.dia).map((d) => {
            const esHoy = hoy !== null && diaSemana(hoy) === d.dia;
            const nombre = fmtDiaClave(sumarDias(UN_LUNES, d.dia), loc, { weekday: 'long' });
            const tramos = tramosDe(d).map((x) => `${horaDe(x.abre)}–${horaDe(x.cierra)}`);
            const cerradoHoy = esHoy && tramos.length > 0 && w.cierres.includes(hoy);
            return (
              <tr key={d.dia} className={esHoy ? 'in-hoy' : undefined}>
                <th scope="row">{esHoy ? t('hoy', { d: nombre }) : mayusculaInicial(nombre)}</th>
                <td>{cerradoHoy ? t('cerrado_hoy') : tramos.length ? tramos.map((x) => <span key={x}>{x}</span>) : t('cerrado')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {cierres.length ? <p className="nota">{t('cierres', { dias: enLista(cierres.map((c) => rangoDias(c, w.idioma)), w.idioma) })}</p> : null}
    </div>
  );
}

function Donde(p: Props) {
  const { w, t } = p;
  const telefono = enlaceTelefono(w.telefono);
  const redes = redesDe(w.redes);
  const conHorario = w.horario.some((d) => d.abierto);
  if (!w.direccion && !telefono && !redes.length && !conHorario) return null;
  return (
    <Seccion id="donde" titulo={t('donde')} clase="in-donde">
      <div className="in-sitio">
        {w.direccion ? <address>{w.direccion}<br />{[w.codigo_postal, w.ciudad].filter(Boolean).join(' ')}</address> : null}
        <div className="in-botones">
          {w.direccion ? <BotonEnlace href={enlaceMapa([w.nombre, w.direccion].filter(Boolean).join(', '), w.ciudad)} target="_blank" rel="noopener noreferrer">{t('como_llegar')}</BotonEnlace> : null}
          {telefono ? <BotonEnlace href={telefono}>{w.telefono}</BotonEnlace> : null}
        </div>
        {redes.length ? <p className="in-redes">{redes.map((r) => <a key={r.nombre} href={r.url} target="_blank" rel="noopener noreferrer me">{r.nombre}</a>)}</p> : null}
      </div>
      {conHorario ? <Horario {...p} /> : null}
    </Seccion>
  );
}

export function Inicio({ datos: w, propio }: { datos: WebNegocio; propio: boolean }) {
  const p: Props = { ...textosInicio(w.idioma), w, propio };
  const { t } = p;
  const nombre = w.nombre ?? '';
  const { principal, resto } = fotosDePortada(w);
  // Sin reservas por internet, lo que se puede hacer desde aqui es llamar.
  const telefono = enlaceTelefono(w.telefono);
  const boton = w.paginas.reservar
    ? { href: rutaNegocio(w, 'reservar', propio), texto: t('reservar') }
    : telefono ? { href: telefono, texto: t('llamar') } : null;

  // El boton vuelve a salir abajo cuando no hay otro a la vista. Nunca encima de los servicios, que
  // llevan el suyo, ni de quien esta escribiendo su codigo postal.
  const pagina = useRef<HTMLDivElement>(null);
  const [fijo, setFijo] = useState(false);
  useEffect(() => {
    if (!pagina.current || typeof IntersectionObserver !== 'function') return;
    const aLaVista = new Set<Element>();
    const o = new IntersectionObserver((cambios) => {
      for (const c of cambios) {
        if (c.isIntersecting) aLaVista.add(c.target);
        else aLaVista.delete(c.target);
      }
      setFijo(aLaVista.size === 0);
    });
    pagina.current.querySelectorAll('.in-presenta .boton, a.in-serv, .in-domicilio form').forEach((e) => o.observe(e));
    return () => o.disconnect();
  }, []);

  return (
    <div className="in" ref={pagina}>
      <section className={principal ? 'in-portada' : 'in-portada in-sin-foto'}>
        {principal ? <Imagen foto={principal} nombre={nombre} clase="in-foto" primera /> : null}
        <div className="in-presenta">
          {nombre ? <h1>{nombre}</h1> : null}
          <div>
            <Estado {...p} />
            {w.descripcion ? <p className="in-texto">{w.descripcion}</p> : null}
            {boton ? <a className="boton boton-principal" href={boton.href}>{boton.texto}</a> : null}
          </div>
        </div>
      </section>
      {w.servicios.length ? <Servicios {...p} /> : null}
      {resto.length ? (
        <div className="in-fotos" data-n={resto.length}>
          {resto.map((f) => <Imagen key={f.url} foto={f} nombre={nombre} clase="in-foto" />)}
        </div>
      ) : null}
      {w.equipo.length ? <Equipo {...p} /> : null}
      {w.paginas.club ? <ClubPortada {...p} /> : null}
      {w.paginas.tienda ? <TiendaPortada {...p} /> : null}
      {w.paginas.domicilio ? <Domicilio {...p} /> : null}
      {w.resenas.length ? <Opiniones {...p} /> : null}
      <Donde {...p} />
      {boton ? <a className={fijo ? 'boton boton-principal in-fijo' : 'boton boton-principal in-fijo in-fuera'} href={boton.href}>{boton.texto}</a> : null}
    </div>
  );
}
