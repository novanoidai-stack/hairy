// /app/resena/<slug>: dejar una opinion. Una pregunta y un comentario; lo demas, a un gesto.

import { useEffect, useMemo, useState } from 'react';
import { ajustes, aplicarMarca, arrancar, Contexto, parametroDeRuta, useIdioma } from '../base';
import { Area, Boton, BotonEnlace, Campo, Cargando, EntradaEstrellas, MarcoSimple, MensajeError, Pantalla } from '../ui';
import { crearResenaPublica, getPortalInfo, type PortalInfo } from '@/lib/reservaPublica';
import { rutaReserva } from '@/lib/portal/sitio';
import type { ClaveTexto } from '@/lib/portalI18n';

function Pagina() {
  const slug = useMemo(parametroDeRuta, []);
  const [info, setInfo] = useState<PortalInfo | null>(null);
  const [cargando, setCargando] = useState(true);
  const [nota, setNota] = useState(0);
  const [comentario, setComentario] = useState('');
  const [autor, setAutor] = useState('');
  const [trato, setTrato] = useState(0);
  const [productos, setProductos] = useState(0);
  const [profesional, setProfesional] = useState('');
  const [notaProfesional, setNotaProfesional] = useState(0);
  const [reserva, setReserva] = useState(0);
  const [facilidad, setFacilidad] = useState(0);
  const [disponibilidad, setDisponibilidad] = useState(0);
  const [pagos, setPagos] = useState(0);
  const [mejora, setMejora] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviada, setEnviada] = useState(false);
  const [fallo, setFallo] = useState('');
  const aj = useMemo(() => ajustes(info?.negocio.idioma, info?.negocio.zona, info?.negocio.marca?.tipo), [info]);
  const { t } = aj;
  const hayTextos = useIdioma(info?.negocio.idioma);

  useEffect(() => {
    getPortalInfo(slug).then(
      (i) => {
        setInfo(i);
        setCargando(false);
        if (i) aplicarMarca({ nombre: i.negocio.nombre, logo: i.negocio.logo_url, color: i.negocio.color_acento, idioma: i.negocio.idioma, marca: i.negocio.marca });
      },
      () => setCargando(false),
    );
  }, [slug]);

  async function enviar(e: { preventDefault(): void }) {
    e.preventDefault();
    setEnviando(true);
    setFallo('');
    try {
      await crearResenaPublica({
        slug, puntuacion: nota, comentario: comentario.trim() || undefined, autorNombre: autor.trim() || undefined,
        profesionalId: profesional || null, salonTrato: trato || null, salonProductos: productos || null,
        profesionalPuntuacion: notaProfesional || null, mechaPuntuacion: reserva || null, mechaFacilidad: facilidad || null,
        mechaDisponibilidad: disponibilidad || null, mechaPagos: pagos || null, mechaMejora: mejora.trim() || null,
      });
      setEnviada(true);
    } catch (err) {
      const m = String((err as Error)?.message ?? '');
      setFallo(/ya has enviado/i.test(m) ? t('rs_err_ya') : /más valoraciones|mas valoraciones/i.test(m) ? t('rs_err_hoy') : t('rs_err'));
    } finally {
      setEnviando(false);
    }
  }

  const linea = (etiqueta: string, valor: number, alCambiar: (n: number) => void) => (
    <div className="nota-linea"><span>{etiqueta}</span><EntradaEstrellas valor={valor} alCambiar={alCambiar} etiqueta={etiqueta} tam={22} /></div>
  );

  let cuerpo;
  if (cargando || !hayTextos) cuerpo = <Cargando />;
  else if (!info || info.negocio.funciones?.resenas === false) cuerpo = <Pantalla titulo={t('rs_no_titulo')} texto={t('rs_no_texto')} />;
  else if (enviada) {
    cuerpo = (
      <Pantalla titulo={t('rs_ok')} texto={t('rs_ok_texto')} bien>
        {/^https?:\/\//i.test(info.negocio.link_resena_google ?? '') && nota >= 4 ? <BotonEnlace variante="principal" href={info.negocio.link_resena_google ?? ''} target="_blank" rel="noopener noreferrer">{t('rs_google')}</BotonEnlace> : null}
        <BotonEnlace href={rutaReserva(slug)}>{t('rs_reservar')}</BotonEnlace>
      </Pantalla>
    );
  } else {
    cuerpo = (
      <form onSubmit={enviar} noValidate>
        <h1 className="titular" tabIndex={-1}>{t('rs_q')}</h1>
        <EntradaEstrellas valor={nota} alCambiar={setNota} etiqueta={t('rs_q')} tam={36} />
        <p className="etiqueta-nota">{nota ? t(`et_${nota}` as ClaveTexto) : ''}</p>
        {nota > 0 ? (
          <div className="pregunta-entra">
            <Area etiqueta={t('rs_comentario')} value={comentario} placeholder={t('rs_comentario_ph')} maxLength={1000} onInput={(e) => setComentario(e.currentTarget.value)} />
            <Campo etiqueta={t('rs_nombre')} value={autor} autoComplete="name" onInput={(e) => setAutor(e.currentTarget.value)} />
            <details className="plegable">
              <summary>{t('rs_mas')}</summary>
              {linea(t('rs_trato'), trato, setTrato)}
              {linea(t('rs_productos'), productos, setProductos)}
              <p className="subtitulo">{t('rs_quien')}</p>
              <div className="pildoras">
                {[{ id: '', nombre: t('rs_prefiero_no') }, ...info.profesionales].map((p) => (
                  <button key={p.id} type="button" className="pildora" aria-pressed={profesional === p.id} onClick={() => setProfesional(p.id)}>{p.nombre}</button>
                ))}
              </div>
              {profesional ? linea(t('rs_su_atencion'), notaProfesional, setNotaProfesional) : null}
              <p className="subtitulo">{t('rs_reserva')}</p>
              {linea(t('rs_reserva'), reserva, setReserva)}
              {linea(t('rs_facilidad'), facilidad, setFacilidad)}
              {linea(t('rs_disponibilidad'), disponibilidad, setDisponibilidad)}
              {linea(t('rs_pagos'), pagos, setPagos)}
              <Area etiqueta={t('rs_mejora')} value={mejora} maxLength={1000} onInput={(e) => setMejora(e.currentTarget.value)} />
            </details>
            {fallo ? <MensajeError>{fallo}</MensajeError> : null}
            <div className="acciones"><Boton type="submit" cargando={enviando}>{enviando ? t('rs_enviando') : t('rs_enviar')}</Boton></div>
          </div>
        ) : null}
      </form>
    );
  }

  return (
    <Contexto.Provider value={aj}>
      <MarcoSimple nombre={info?.negocio.nombre} logo={info?.negocio.logo_url} marca={info?.negocio.marca}>{cuerpo}</MarcoSimple>
    </Contexto.Provider>
  );
}

arrancar(Pagina);
