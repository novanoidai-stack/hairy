// Reserva de grupo: varias personas, a la misma hora, cada una con su profesional. La entrada a
// esto se perdio en un rediseño anterior y, aunque se abriera, no mandaba el captcha que la RPC
// exige. Aqui vuelve a existir y funciona de principio a fin.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAjustes } from '../base';
import { Boton, Campo, CampoTelefono, Cargando, Casilla, Enlace, Icono, MensajeError, Pantalla } from '../ui';
import { SelectorHora } from '../SelectorHora';
import { crearGrupoPublico, getDisponibilidadCadena, type PortalInfo } from '@/lib/reservaPublica';
import { diasLibres } from '@/lib/portal/disponibilidad';
import { atiendenEn } from '@/lib/portal/domicilio';
import { horasDeGrupo, type Hueco } from '@/lib/portal/huecos';
import { normalizarTelefonoE164 } from '@/lib/portal/telefono';
import { obtenerTokenCaptcha, precargarCaptcha } from '@/lib/portal/captcha';
import { clasificarErrorReserva } from '@/lib/portal/erroresReserva';
import { fmtFechaLarga, fmtHora } from '@/lib/portal/tiempo';

interface Persona {
  nombre: string;
  servicioId: string;
  profesionalId: string | null;
}

const MAX_GRUPO = 6; // lo que acepta crear_cita_publica_grupo

type Fase = 'quienes' | 'cuando' | 'datos' | 'listo';

export function Grupo({ info, slug, refTitulo, alTerminar }: {
  info: PortalInfo;
  slug: string;
  refTitulo: { current: HTMLHeadingElement | null };
  alTerminar: () => void;
}) {
  const { t, loc, zona } = useAjustes();
  const primerServicio = info.servicios[0]?.id ?? '';
  // El grupo es en el salon: quien solo va a domicilio no cuenta.
  const equipo = useMemo(
    () => atiendenEn(info.profesionales, 'salon', { soloDomicilio: info.negocio.domicilio?.solo_domicilio }),
    [info.profesionales, info.negocio.domicilio],
  );
  // Empiezan a la vez, asi que no caben mas personas que profesionales.
  const tope = Math.min(MAX_GRUPO, equipo.length);
  const [personas, setPersonas] = useState<Persona[]>([
    { nombre: '', servicioId: primerServicio, profesionalId: null },
    { nombre: '', servicioId: primerServicio, profesionalId: null },
  ]);
  const [fase, setFase] = useState<Fase>('quienes');
  const [error, setError] = useState('');
  const [dias, setDias] = useState<string[] | null>(null);
  const [eleccion, setEleccion] = useState<{ hueco: Hueco; profesionales: string[] } | null>(null);
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [email, setEmail] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [errores, setErrores] = useState<{ nombre?: string; telefono?: string; acepta?: string }>({});
  const [enviando, setEnviando] = useState(false);
  const [pideCasilla, setPideCasilla] = useState(false);
  const claves = personas.map((p) => `${p.servicioId}|${p.profesionalId}`).join(',');

  // Cada paso del grupo es una entrada del historial: el gesto de atras no saca del flujo.
  const irFase = (nueva: Fase) => {
    history.pushState({ paso: 'grupo', fase: nueva }, '');
    setFase(nueva);
  };
  useEffect(() => {
    const alVolver = (e: PopStateEvent) => {
      const previa = (e.state as { fase?: Fase } | null)?.fase;
      setFase((actual) => (actual === 'listo' ? actual : previa ?? 'quienes'));
    };
    window.addEventListener('popstate', alVolver);
    return () => window.removeEventListener('popstate', alVolver);
  }, []);

  const cambiar = (i: number, c: Partial<Persona>) => setPersonas((l) => l.map((p, j) => (j === i ? { ...p, ...c } : p)));

  // Dias en los que todas tienen sitio.
  useEffect(() => {
    if (fase !== 'cuando') return;
    let vivo = true;
    setDias(null);
    precargarCaptcha();
    Promise.all(personas.map((p) => diasLibres(slug, [p.servicioId], p.profesionalId))).then(
      (listas) => {
        if (!vivo) return;
        setDias(listas[0].filter((d) => listas.every((l) => l.includes(d))));
      },
      () => {
        if (vivo) setDias([]);
      },
    );
    return () => {
      vivo = false;
    };
  }, [fase, claves, slug]);

  const horasDe = useCallback(async (dia: string): Promise<Hueco[]> => {
    const huecos = await Promise.all(personas.map((p) => getDisponibilidadCadena(slug, [p.servicioId], dia, p.profesionalId)));
    const comunes = horasDeGrupo(huecos.map((h) => ({ huecos: h })));
    repartos.clear();
    return comunes.map((c) => {
      repartos.set(c.slot, c.profesionales);
      return { slot: c.slot, profesional_id: c.profesionales[0], profesional_nombre: '', en_reposo: false, reposo_disponible_min: null };
    });
  }, [claves, slug]);
  const repartos = useMemo(() => new Map<string, string[]>(), []);

  function continuar() {
    if (personas.some((p) => p.nombre.trim().length < 2)) {
      setError(t('err_grupo_nombre'));
      return;
    }
    setError('');
    irFase('cuando');
  }

  async function reservar(e: { preventDefault(): void }) {
    e.preventDefault();
    const tel = normalizarTelefonoE164(telefono);
    const nuevos: typeof errores = {};
    if (nombre.trim().length < 2) nuevos.nombre = t('err_nombre');
    if (!tel.esValido) nuevos.telefono = t('err_tel');
    if (!acepta) nuevos.acepta = t('err_consent');
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0 || !eleccion) return;
    setEnviando(true);
    setError('');
    try {
      const captchaToken = await obtenerTokenCaptcha(info.negocio.captcha_site_key, () => setPideCasilla(true));
      setPideCasilla(false);
      await crearGrupoPublico({
        slug, inicioISO: eleccion.hueco.slot, reservanteNombre: nombre.trim(), reservanteTelefono: tel.e164,
        reservanteEmail: email.trim() || undefined, consentimientoDatos: acepta, captchaToken,
        asistentes: personas.map((p, i) => ({ nombre: p.nombre.trim(), servicioId: p.servicioId, profesionalId: eleccion.profesionales[i] })),
      });
      setFase('listo');
    } catch (err) {
      const motivo = clasificarErrorReserva(String((err as Error)?.message ?? ''));
      if (motivo === 'hueco') {
        setEleccion(null);
        setError(t('hora_perdida'));
        irFase('cuando');
      } else {
        setError(motivo === 'captcha' ? t('e_captcha') : motivo === 'limite' ? t('e_limite') : motivo === 'saturado' ? t('e_saturado') : t('e_generico'));
      }
    } finally {
      setEnviando(false);
    }
  }

  if (fase === 'listo' && eleccion) {
    return (
      <Pantalla titulo={t('grupo_ok')} texto={t('grupo_ok_texto', { n: personas.length, fecha: fmtFechaLarga(eleccion.hueco.slot, loc, zona), hora: fmtHora(eleccion.hueco.slot, loc, zona) })} bien>
        <Boton variante="secundario" onClick={alTerminar}>{t('volver_inicio')}</Boton>
      </Pantalla>
    );
  }

  if (fase === 'cuando') {
    return (
      <>
        <h2 className="titular" ref={refTitulo} tabIndex={-1}>{t('p_cuando')}</h2>
        {error ? <MensajeError>{error}</MensajeError> : null}
        {dias === null ? <Cargando /> : dias.length === 0 ? (
          <div className="bloque-vacio">
            <p className="entradilla">{t('grupo_sin_horas')}</p>
            <div className="acciones"><Boton variante="secundario" onClick={() => history.back()}>{t('c_volver')}</Boton></div>
          </div>
        ) : (
          <SelectorHora
            key={claves} dias={dias} horasDe={horasDe} elegido={eleccion?.hueco}
            alElegir={(h) => {
              setEleccion({ hueco: h, profesionales: repartos.get(h.slot) ?? [] });
              setError('');
              irFase('datos');
            }}
          />
        )}
      </>
    );
  }

  if (fase === 'datos' && eleccion) {
    return (
      <>
        <h2 className="titular" ref={refTitulo} tabIndex={-1}>{t('p_datos')}</h2>
        <div className="cita">
          <p className="cita-cuando">{fmtFechaLarga(eleccion.hueco.slot, loc, zona)}, {fmtHora(eleccion.hueco.slot, loc, zona)}</p>
          <p className="cita-que">{personas.map((p) => p.nombre.trim()).join(', ')}</p>
          <Boton variante="enlace" onClick={() => history.back()}>{t('cambiar')}</Boton>
        </div>
        <form className="formulario" onSubmit={reservar} noValidate>
          <Campo etiqueta={t('f_nombre')} value={nombre} autoComplete="name" error={errores.nombre} onInput={(e) => setNombre(e.currentTarget.value)} />
          <CampoTelefono etiqueta={t('f_tel')} valor={telefono} alCambiar={setTelefono} error={errores.telefono} pista={t('f_tel_pista')} />
          <Campo etiqueta={t('f_email')} type="email" inputMode="email" autoComplete="email" value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
          <Casilla marcada={acepta} alCambiar={setAcepta} error={errores.acepta}>
            {t('consent_a')}<Enlace href="/privacidad.html">{t('consent_link')}</Enlace>{t('consent_b')}
          </Casilla>
          {error ? <MensajeError>{error}</MensajeError> : null}
          {pideCasilla ? <p className="aviso">{t('captcha_pulsa')}</p> : null}
          <div id="captcha-sitio" className="captcha-sitio" />
          <Boton type="submit" cargando={enviando}>{enviando ? t('cta_confirmando') : t('grupo_cta')}</Boton>
        </form>
      </>
    );
  }

  return (
    <>
      <h2 className="titular" ref={refTitulo} tabIndex={-1}>{t('p_grupo')}</h2>
      <p className="entradilla">{t('grupo_nota')}</p>
      {personas.map((p, i) => (
        <div className="persona" key={i}>
          <div className="persona-cabeza">
            <h3>{t('grupo_persona', { n: i + 1 })}</h3>
            {personas.length > 2 ? <button type="button" className="boton-icono" aria-label={t('grupo_quitar', { n: i + 1 })} onClick={() => setPersonas((l) => l.filter((_, j) => j !== i))}><Icono nombre="cerrar" tam={18} /></button> : null}
          </div>
          <Campo etiqueta={t('grupo_nombre')} value={p.nombre} onInput={(e) => cambiar(i, { nombre: e.currentTarget.value })} />
          <div className="campo">
            <label htmlFor={`grupo-s-${i}`}>{t('grupo_servicio')}</label>
            <select id={`grupo-s-${i}`} value={p.servicioId} onChange={(e) => cambiar(i, { servicioId: e.currentTarget.value })}>
              {info.servicios.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </div>
          <div className="campo">
            <label htmlFor={`grupo-p-${i}`}>{t('grupo_profesional')}</label>
            <select id={`grupo-p-${i}`} value={p.profesionalId ?? ''} onChange={(e) => cambiar(i, { profesionalId: e.currentTarget.value || null })}>
              <option value="">{t('cualquiera')}</option>
              {equipo.map((pr) => <option key={pr.id} value={pr.id}>{pr.nombre}</option>)}
            </select>
          </div>
        </div>
      ))}
      {personas.length < tope ? (
        <button type="button" className="enlace-espera" onClick={() => setPersonas((l) => [...l, { nombre: '', servicioId: primerServicio, profesionalId: null }])}>{t('grupo_anadir')}</button>
      ) : <p className="nota">{t('grupo_tope', { n: tope })}</p>}
      {error ? <MensajeError>{error}</MensajeError> : null}
      <div className="acciones"><Boton onClick={continuar}>{t('continuar')}</Boton></div>
    </>
  );
}
