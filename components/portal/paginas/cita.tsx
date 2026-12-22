// /app/cita/<id>?s=<slug>: ver, cambiar o cancelar la cita. Destino del enlace de los WhatsApp.
// Anonima: el movil es la prueba de que la cita es suya. Si viene de reservar en esta misma
// pestaña, entra directa: el movil viaja en la sesion, nunca en la URL.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ajustes, aplicarMarca, arrancar, Contexto, parametroDeRuta, useAjustes } from '../base';
import { Boton, BotonEnlace, Cargando, CampoTelefono, Casilla, Dato, MarcoSimple, MensajeError, Pantalla } from '../ui';
import { SelectorHora } from '../SelectorHora';
import {
  actualizarConsentimientoIa, cancelarCitaPublica, confirmarCitaOferta, getCitaPublica, getNegocioContacto,
  modificarCitaPublica, responderPropuestaCambio, type CitaPublica, type NegocioContacto,
} from '@/lib/reservaPublica';
import { diasLibres, horasLibres, olvidarDisponibilidad, type Lugar } from '@/lib/portal/disponibilidad';
import { codigoPostalDe, tarifaDe } from '@/lib/portal/domicilio';
import { fmtPrecio } from '@/lib/portal/cesta';
import { fmtFechaLarga, fmtHora, mayusculaInicial } from '@/lib/portal/tiempo';
import { estadoCita } from '@/lib/portal/desenlace';
import { clasificarErrorReserva } from '@/lib/portal/erroresReserva';
import { normalizarTelefonoE164 } from '@/lib/portal/telefono';
import { leerSesion } from '@/lib/portal/almacen';
import { rutaReserva } from '@/lib/portal/sitio';
import type { Hueco } from '@/lib/portal/huecos';

type Vista = 'telefono' | 'ver' | 'cancelar' | 'cambiar' | 'cancelada' | 'cambiada' | 'oferta_ok' | 'propuesta' | 'propuesta_ok' | 'propuesta_no';

function DatosCita({ cita, inicio }: { cita: CitaPublica; inicio?: string }) {
  const { t, loc, zona } = useAjustes();
  const cuando = inicio ?? cita.inicio;
  const tramos = cita.tramos ?? [];
  return (
    <div className="cita">
      <p className="cita-cuando">{mayusculaInicial(fmtFechaLarga(cuando, loc, zona))}, {fmtHora(cuando, loc, zona)}</p>
      <div className="cita-datos">
        <Dato etiqueta={tramos.length > 1 ? t('c_servicios') : t('c_servicio')}>{tramos.length > 1 ? tramos.map((x) => x.servicio).join(' + ') : cita.servicio}</Dato>
        {cita.profesional ? <Dato etiqueta={t('c_profesional')}>{cita.profesional}</Dato> : null}
        {cita.domicilio ? <Dato etiqueta={t('c_donde')}>{cita.domicilio_direccion || t('a_domicilio')}</Dato> : null}
        {cita.domicilio && tarifaDe(cita.domicilio_tarifa) > 0 ? <Dato etiqueta={t('desplazamiento')}>{fmtPrecio(tarifaDe(cita.domicilio_tarifa), loc)}</Dato> : null}
      </div>
    </div>
  );
}

function Cita() {
  const { t, loc, zona } = useAjustes();
  const citaId = useMemo(parametroDeRuta, []);
  const consulta = useMemo(() => new URLSearchParams(window.location.search), []);
  const slug = consulta.get('s') ?? '';
  const propuestaId = consulta.get('propuesta') ?? '';
  const guardado = useMemo(() => leerSesion<string>(`cita:${citaId}`), [citaId]);

  const [vista, setVista] = useState<Vista>('telefono');
  const [tel, setTel] = useState(guardado ?? '');
  const [errorTel, setErrorTel] = useState('');
  const [cita, setCita] = useState<CitaPublica | null>(null);
  const enlaceValido = !!citaId && !!slug;
  // Viene de reservar: se entra directa, sin ensenar un formulario que se va a saltar.
  const [ocupado, setOcupado] = useState(!!guardado && enlaceValido);
  const [fallo, setFallo] = useState('');
  const [dias, setDias] = useState<string[] | null>(null);
  const [elegido, setElegido] = useState<Hueco | null>(null);
  const [inicioPropuesto, setInicioPropuesto] = useState<string | null>(null);
  const numero = normalizarTelefonoE164(tel).e164;

  // Cancelar y cambiar son pantallas: el gesto de atras vuelve a la cita, no se sale de la pagina.
  const abrir = (v: Vista) => {
    setFallo('');
    history.pushState({ vista: v }, '');
    setVista(v);
  };
  useEffect(() => {
    const alVolver = (e: PopStateEvent) => {
      const previa = (e.state as { vista?: Vista } | null)?.vista;
      setVista((actual) => (actual === 'cancelar' || actual === 'cambiar' ? previa ?? 'ver' : actual));
    };
    window.addEventListener('popstate', alVolver);
    return () => window.removeEventListener('popstate', alVolver);
  }, []);

  const cargar = useCallback(async (telefono: string) => {
    setFallo('');
    setOcupado(true);
    try {
      const c = await getCitaPublica(slug, citaId, telefono);
      if (!c.ok) {
        setFallo(t('c_no_encontrada'));
        setVista('telefono');
        return;
      }
      setCita(c);
      setVista(propuestaId ? 'propuesta' : 'ver');
    } catch {
      setFallo(t('c_fallo'));
    } finally {
      setOcupado(false);
    }
  }, [slug, citaId, propuestaId, t]);

  useEffect(() => {
    if (guardado && enlaceValido) void cargar(guardado);
  }, []);

  const ids = useMemo(() => (cita?.servicio_id ? [cita.servicio_id] : []), [cita]);
  // Una cita a domicilio se cambia a otra hora a domicilio: con su trayecto y con quien va.
  const lugar: Lugar = cita?.domicilio ? 'domicilio' : 'salon';
  // El trayecto depende de la zona: el codigo postal va al final de la direccion guardada.
  const cp = cita?.domicilio ? codigoPostalDe(cita.domicilio_direccion ?? '') : null;

  useEffect(() => {
    if (vista !== 'cambiar' || ids.length === 0) return;
    let vivo = true;
    setDias(null);
    diasLibres(slug, ids, null, lugar, cp).then(
      (d) => {
        if (vivo) setDias(d);
      },
      () => {
        if (vivo) setDias([]);
      },
    );
    return () => {
      vivo = false;
    };
  }, [vista, ids, slug, lugar, cp]);

  const horasDe = useCallback((dia: string) => horasLibres(slug, ids, null, dia, lugar, cp), [slug, ids, lugar, cp]);

  async function enviarTelefono(e: { preventDefault(): void }) {
    e.preventDefault();
    if (!normalizarTelefonoE164(tel).esValido) {
      setErrorTel(t('err_tel'));
      return;
    }
    setErrorTel('');
    await cargar(numero);
  }

  async function cancelar() {
    if (!cita) return;
    setFallo('');
    setOcupado(true);
    try {
      await cancelarCitaPublica({ slug, citaId, telefono: numero });
      setVista('cancelada');
    } catch {
      setFallo(t('c_cancelar_fallo'));
      setVista('ver');
    } finally {
      setOcupado(false);
    }
  }

  async function cambiar() {
    if (!cita || !elegido) return;
    setFallo('');
    setOcupado(true);
    try {
      const r = await modificarCitaPublica({ slug, citaId, telefono: numero, nuevoInicioISO: elegido.slot, nuevoProfesionalId: elegido.profesional_id });
      setCita({ ...cita, inicio: r.inicio, fin: r.fin, profesional_id: r.profesional_id, profesional: elegido.profesional_nombre });
      setVista('cambiada');
    } catch (e) {
      const motivo = clasificarErrorReserva(String((e as Error)?.message ?? ''));
      olvidarDisponibilidad();
      setElegido(null);
      setFallo(motivo === 'hueco' ? t('c_cambio_ocupado') : t('c_cambio_fallo'));
    } finally {
      setOcupado(false);
    }
  }

  async function confirmarOferta() {
    if (!cita) return;
    setFallo('');
    setOcupado(true);
    try {
      const r = await confirmarCitaOferta(citaId, numero);
      if (r.needs_payment) {
        window.location.href = `/app/pago/${r.pago_token ?? citaId}`;
        return;
      }
      if (r.ok) {
        setCita({ ...cita, estado: 'confirmada' });
        setVista('oferta_ok');
      } else {
        setFallo(t('c_oferta_perdida'));
      }
    } catch {
      setFallo(t('c_fallo'));
    } finally {
      setOcupado(false);
    }
  }

  async function responder(acepta: boolean) {
    if (!cita || !propuestaId) return;
    setFallo('');
    setOcupado(true);
    try {
      const r = await responderPropuestaCambio({ slug, propuestaId, telefono: numero, acepta });
      if (r.ok && r.aceptada) {
        setInicioPropuesto(r.inicio ?? cita.inicio);
        setVista('propuesta_ok');
      } else if (r.ok) {
        setVista('propuesta_no');
      } else {
        setFallo(t('c_prop_fallo'));
      }
    } catch {
      setFallo(t('c_prop_fallo'));
    } finally {
      setOcupado(false);
    }
  }

  async function alternarIa(valor: boolean) {
    if (!cita?.cliente_id) return;
    setCita({ ...cita, consiente_ia: valor });
    try {
      await actualizarConsentimientoIa({ clienteId: cita.cliente_id, consentimiento: valor, origen: 'autogestion', telefono: numero });
    } catch {
      setCita({ ...cita, consiente_ia: !valor });
      setFallo(t('c_ia_fallo'));
    }
  }

  if (!enlaceValido) return <Pantalla titulo={t('c_enlace_titulo')} texto={t('c_enlace_texto')} />;

  const fechaDe = (iso: string) => ({ fecha: fmtFechaLarga(iso, loc, zona), hora: fmtHora(iso, loc, zona) });
  const reservarOtra = <BotonEnlace href={rutaReserva(slug)}>{t('c_reservar_otra')}</BotonEnlace>;

  if (vista === 'telefono') {
    if (guardado && ocupado) return <Cargando />;
    return (
      <form className="formulario" onSubmit={enviarTelefono} noValidate>
        <h1 className="titular" tabIndex={-1}>{propuestaId ? t('c_tel_propuesta_titulo') : t('c_tel_titulo')}</h1>
        <p className="entradilla">{propuestaId ? t('c_tel_propuesta_texto') : t('c_tel_texto')}</p>
        <CampoTelefono etiqueta={t('f_tel')} valor={tel} alCambiar={setTel} error={errorTel} autoFocus />
        {fallo ? <MensajeError>{fallo}</MensajeError> : null}
        <div className="acciones"><Boton type="submit" cargando={ocupado}>{ocupado ? t('c_buscando') : t('c_ver')}</Boton></div>
      </form>
    );
  }

  if (!cita) return <Cargando />;

  if (vista === 'cancelada') return <Pantalla titulo={t('c_cancelada_titulo')} texto={t('c_cancelada_texto')}>{reservarOtra}</Pantalla>;
  if (vista === 'cambiada') return <Pantalla titulo={t('c_cambio_ok')} texto={t('c_cambio_ok_texto', fechaDe(cita.inicio))} bien><DatosCita cita={cita} /></Pantalla>;
  if (vista === 'oferta_ok') return <Pantalla titulo={t('c_oferta_ok')} texto={t('c_oferta_ok_texto', fechaDe(cita.inicio))} bien><DatosCita cita={cita} /></Pantalla>;
  if (vista === 'propuesta_ok') return <Pantalla titulo={t('c_prop_ok')} texto={t('c_prop_ok_texto', fechaDe(inicioPropuesto ?? cita.inicio))} bien><DatosCita cita={cita} inicio={inicioPropuesto ?? undefined} /></Pantalla>;
  if (vista === 'propuesta_no') return <Pantalla titulo={t('c_prop_rechazada')} texto={t('c_prop_rechazada_texto')}><DatosCita cita={cita} /></Pantalla>;

  if (vista === 'propuesta') {
    return (
      <>
        <h1 className="titular" tabIndex={-1}>{t('c_prop_titulo')}</h1>
        <p className="entradilla">{t('c_prop_texto')}</p>
        <DatosCita cita={cita} />
        {fallo ? <MensajeError>{fallo}</MensajeError> : null}
        <div className="acciones">
          <Boton cargando={ocupado} onClick={() => responder(true)}>{ocupado ? t('c_prop_procesando') : t('c_prop_si')}</Boton>
          <Boton variante="secundario" disabled={ocupado} onClick={() => responder(false)}>{t('c_prop_no')}</Boton>
        </div>
      </>
    );
  }

  if (vista === 'cancelar') {
    const varios = (cita.tramos?.length ?? 0) > 1;
    return (
      <>
        <h1 className="titular" tabIndex={-1}>{t('c_cancelar_titulo')}</h1>
        <p className="entradilla">{t('c_cancelar_texto')}</p>
        <DatosCita cita={cita} />
        {varios ? <p className="nota">{t('c_cancelar_tramos', { servicios: cita.tramos!.map((x) => x.servicio).join(', ') })}</p> : null}
        {cita.fuera_de_plazo ? <p className="aviso">{t('c_cancelar_tarde', { h: cita.cancelacion_horas })}</p> : null}
        {fallo ? <MensajeError>{fallo}</MensajeError> : null}
        <div className="acciones">
          <Boton variante="peligro" cargando={ocupado} onClick={cancelar}>{ocupado ? t('c_cancelando') : t('c_cancelar_si')}</Boton>
          <Boton variante="enlace" onClick={() => history.back()}>{t('c_volver')}</Boton>
        </div>
      </>
    );
  }

  if (vista === 'cambiar') {
    return (
      <>
        <h1 className="titular" tabIndex={-1}>{t('c_cambio_titulo')}</h1>
        {fallo ? <MensajeError>{fallo}</MensajeError> : null}
        {dias === null ? <Cargando /> : dias.length === 0 ? (
          <p className="entradilla">{t('sin_horas_todas')}</p>
        ) : (
          <SelectorHora dias={dias} horasDe={horasDe} elegido={elegido} alElegir={(h) => setElegido(h)} />
        )}
        {elegido ? <p className="nota">{t('c_cambio_con', { pro: elegido.profesional_nombre })}</p> : null}
        <div className="acciones">
          <Boton disabled={!elegido} cargando={ocupado} onClick={cambiar}>{ocupado ? t('c_cambio_guardando') : t('c_cambio_cta')}</Boton>
          <Boton variante="enlace" onClick={() => history.back()}>{t('c_volver')}</Boton>
        </div>
      </>
    );
  }

  // Una oferta de la lista de espera tiene su propia pregunta.
  if (cita.es_oferta_espera && cita.estado === 'pendiente') {
    return (
      <>
        <h1 className="titular" tabIndex={-1}>{t('c_oferta_titulo')}</h1>
        <p className="entradilla">{t('c_oferta_texto')}</p>
        <DatosCita cita={cita} />
        {fallo ? <MensajeError>{fallo}</MensajeError> : null}
        <div className="acciones">
          <Boton cargando={ocupado} onClick={confirmarOferta}>{ocupado ? t('c_confirmando') : cita.deposito_requerido && !cita.deposito_pagado ? t('c_oferta_cta_senal') : t('c_oferta_cta')}</Boton>
          <Boton variante="secundario" onClick={() => abrir('cancelar')}>{t('c_oferta_no')}</Boton>
        </div>
      </>
    );
  }

  const estado = estadoCita(cita);
  const titulos = {
    confirmada: t('c_confirmada'), senal: t('c_pendiente_senal'), solicitud: t('c_pendiente_salon'),
    cancelada: t('c_cancelada'), completada: t('c_completada'), no_presentada: t('c_no_presentada'), pasada: t('c_tu_cita'),
  };
  const textos: Partial<Record<typeof estado, string>> = { senal: t('c_pendiente_senal_texto'), solicitud: t('c_pendiente_salon_texto'), pasada: t('c_pasada') };

  return (
    <>
      <h1 className="titular" tabIndex={-1}>{titulos[estado]}</h1>
      {textos[estado] ? <p className="entradilla">{textos[estado]}</p> : null}
      <DatosCita cita={cita} />
      {fallo ? <MensajeError>{fallo}</MensajeError> : null}
      {cita.cancelable ? (
        <div className="acciones">
          {estado === 'senal' && cita.pago_token ? <BotonEnlace variante="principal" href={`/app/pago/${cita.pago_token}`}>{t('ok_pagar_sin_importe')}</BotonEnlace> : null}
          {/* Mover solo un tramo romperia la visita: hasta que el servidor sepa mover la cadena entera, no se ofrece. */}
          {(cita.tramos?.length ?? 0) > 1 ? <p className="nota">{t('c_cadena_cambio')}</p> : (
            <Boton variante={estado === 'senal' && cita.pago_token ? 'secundario' : 'principal'} onClick={() => { setElegido(null); abrir('cambiar'); }}>{t('c_cambiar')}</Boton>
          )}
          <Boton variante="secundario" onClick={() => abrir('cancelar')}>{t('c_cancelar')}</Boton>
        </div>
      ) : ['cancelada', 'completada', 'no_presentada', 'pasada'].includes(estado) ? (
        <div className="acciones">{reservarOtra}</div>
      ) : <p className="nota">{t('c_no_modificable')}</p>}

      {cita.cliente_id ? (
        <div className="hoja-bloque">
          <Casilla marcada={!!cita.consiente_ia} alCambiar={alternarIa}><b>{t('c_ia_titulo')}.</b> {t('c_ia_texto')}</Casilla>
        </div>
      ) : null}
      <p className="pie-legal"><a href={`/app/contacto/${encodeURIComponent(slug)}`}>{t('c_dudas')}</a></p>
    </>
  );
}

function Pagina() {
  const slug = useMemo(() => new URLSearchParams(window.location.search).get('s') ?? '', []);
  const [negocio, setNegocio] = useState<NegocioContacto | null>(null);
  const aj = useMemo(() => ajustes(null, null, negocio?.marca?.tipo), [negocio?.marca?.tipo]);

  useEffect(() => {
    if (!slug) return;
    getNegocioContacto(slug).then(
      (n) => {
        if (!n.ok) return;
        setNegocio(n);
        aplicarMarca({ nombre: n.nombre, logo: n.logo_url, color: n.color, idioma: n.marca?.idioma, marca: n.marca });
      },
      () => undefined,
    );
  }, [slug]);

  return (
    <Contexto.Provider value={aj}>
      <MarcoSimple nombre={negocio?.nombre} logo={negocio?.logo_url} marca={negocio?.marca}><Cita /></MarcoSimple>
    </Contexto.Provider>
  );
}

arrancar(Pagina);
