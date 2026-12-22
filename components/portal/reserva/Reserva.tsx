// El flujo de reserva: una pregunta cada vez. Qué, con quién, cuándo, a nombre de quién, listo.
//
// El estado vive aqui y se guarda en la sesion: en iOS la pestaña se recarga a menudo al volver de
// WhatsApp, y perder lo elegido a medias es perder la reserva. Cada paso es una entrada del
// historial, asi que el gesto de atras del movil vuelve al paso anterior y no se sale del portal.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { aSuDireccion, useAjustes } from '../base';
import { Boton, BotonEnlace, Campo, CampoTelefono, Area, Casilla, Cargando, Dato, Enlace, Estrella, Icono, Logo, MensajeError } from '../ui';
import { SelectorHora } from '../SelectorHora';
import { HojaSalon } from './HojaSalon';
import { AvisoCookies } from './AvisoCookies';
import { PasoListo } from './PasoListo';
import { diferido } from '../diferido';
import { recordarInvitacion } from '@/lib/portal/invitacion';
import {
  crearCitaPublica, crearCitaPublicaCadena, crearCitaPublicaDomicilio, getSugerenciasPortal,
  type CrearCitaResult, type PortalInfo, type PortalServicio, type ResenaResumen, type ServicioSugerido,
} from '@/lib/reservaPublica';
import { alternar, cabeOtro, duracionTotal, fmtPrecio, nombreVisita, pideSenal, precioTotal, type ServicioCesta } from '@/lib/portal/cesta';
import { diasLibres, horasLibres, olvidarDisponibilidad, type Lugar } from '@/lib/portal/disponibilidad';
import {
  atiendenEn, codigoPostalValido, direccionValida, leerZonas, noVanADomicilio, normalizarCodigoPostal, tarifaDe, viajeA,
  type ZonaDomicilio,
} from '@/lib/portal/domicilio';
import { claveDia, diferenciaDias, fmtDiaClave, fmtDuracion, fmtFechaLarga, fmtHora, hoyEnSalon, inicial, mayusculaInicial } from '@/lib/portal/tiempo';
import { normalizarTelefonoE164 } from '@/lib/portal/telefono';
import { obtenerTokenCaptcha, precargarCaptcha } from '@/lib/portal/captcha';
import { clasificarErrorReserva, type MotivoReserva } from '@/lib/portal/erroresReserva';
import { borrarSesion, guardarSesion, leerSesion } from '@/lib/portal/almacen';
import { medirPaso, medirReserva } from '@/lib/portal/analitica';
import { ErrorPortal } from '@/lib/portal/red';
import type { Hueco } from '@/lib/portal/huecos';
import type { ClaveTexto } from '@/lib/portalI18n';

const ListaEspera = diferido(() => import('./ListaEspera').then((m) => m.ListaEspera));
const Grupo = diferido(() => import('./Grupo').then((m) => m.Grupo));

export type Paso = 'servicios' | 'extras' | 'donde' | 'profesional' | 'cuando' | 'datos' | 'listo' | 'espera' | 'grupo';

const PASOS_PRINCIPALES: Paso[] = ['servicios', 'extras', 'profesional', 'cuando', 'datos'];
// Con domicilio hay una pregunta mas, y solo entonces: un salon que no va a casa no la ve.
const PASOS_CON_DONDE: Paso[] = ['servicios', 'extras', 'donde', 'profesional', 'cuando', 'datos'];
const MAX_PROS_CON_PRIMER_HUECO = 8;
const ESPERA_SUGERENCIAS_MS = 700;

interface Flujo {
  paso: Paso;
  cesta: ServicioCesta[];
  anadiendo: boolean;
  prof: string | null;
  dia: string | null;
  hueco: Hueco | null;
  perdido: Hueco | null;
  lugar: Lugar;
  direccion: string;
  cp: string;
  // Viene de la pagina de barberos a domicilio: la cita se apunta como traida por la red.
  red: boolean;
  nombre: string;
  telefono: string;
  email: string;
  notas: string;
  consiente: boolean;
  consienteSalud: boolean;
  consienteIa: boolean;
  resultado: CrearCitaResult | null;
}

const VACIO: Flujo = {
  paso: 'servicios', cesta: [], anadiendo: false, prof: null, dia: null, hueco: null, perdido: null,
  lugar: 'salon', direccion: '', cp: '', red: false,
  nombre: '', telefono: '', email: '', notas: '', consiente: false, consienteSalud: false, consienteIa: false, resultado: null,
};

// Como se empieza. Quien llega de la pagina de barberos a domicilio (?red=1&cp=) ya ha dicho que es
// en su casa y a que codigo postal: no se le vuelve a preguntar.
function partida(info: PortalInfo): Flujo {
  const q = new URLSearchParams(window.location.search);
  if (q.get('red') !== '1' || !info.negocio.domicilio?.activo) return VACIO;
  const cp = q.get('cp') ?? '';
  return { ...VACIO, red: true, lugar: 'domicilio', cp: codigoPostalValido(cp) ? normalizarCodigoPostal(cp) : '' };
}

// Lo guardado solo vale si el salon sigue ofreciendo lo que habia en la cesta.
function restaurar(slug: string, info: PortalInfo): Flujo {
  const inicio = partida(info);
  const guardado = leerSesion<Partial<Flujo>>(`flujo:${slug}`);
  // Al recargar, el historial ya trae su paso. Sin el, acaba de llegar de la red: empieza de cero, o
  // seguiria con el codigo postal de la busqueda anterior.
  const recarga = Boolean((window.history.state as { paso?: Paso } | null)?.paso);
  if (!guardado || (inicio.red && !recarga)) return inicio;
  // Lo guardado por una version anterior no trae el lugar: se completa con lo de siempre.
  const f: Flujo = { ...VACIO, ...guardado };
  // Si el salon ha dejado de ir a domicilio mientras tanto, se vuelve a preguntar desde el principio.
  if (f.lugar === 'domicilio' && !info.negocio.domicilio?.activo) return VACIO;
  // O si ha dejado de hacer en casa algo de lo que llevaba.
  if (f.lugar === 'domicilio' && noVanADomicilio(f.cesta.map((s) => s.id), info.negocio.domicilio?.sin_servicios).length > 0) return inicio;
  const ids = new Set(info.servicios.map((s) => s.id));
  if (f.cesta.some((s) => !ids.has(s.id))) return inicio;
  if (f.resultado) return { ...f, paso: 'listo' };
  if (f.cesta.length === 0) return { ...f, paso: 'servicios' };
  if (f.paso === 'datos' && !f.hueco) return { ...f, paso: 'cuando' };
  return f.paso === 'listo' ? { ...f, paso: 'servicios' } : f;
}

function aCesta(s: PortalServicio): ServicioCesta {
  return { id: s.id, nombre: s.nombre, precio: s.precio, duracion: s.duracion, prepago: s.prepago };
}

function sugeridoACesta(s: ServicioSugerido): ServicioCesta {
  return { id: s.id, nombre: s.nombre, precio: s.precio, duracion: s.duracion_min, prepago: s.prepago };
}

function conTope<T>(promesa: Promise<T>, ms: number, porDefecto: T): Promise<T> {
  return Promise.race([promesa, new Promise<T>((listo) => setTimeout(() => listo(porDefecto), ms))]);
}

function iniciales(nombre: string): string {
  return nombre.trim().split(/\s+/).slice(0, 2).map(inicial).join('');
}

export function Reserva({ info, resenas, slug }: { info: PortalInfo; resenas: ResenaResumen | null; slug: string }) {
  const { t, loc, zona } = useAjustes();
  const n = info.negocio;
  const dom = n.domicilio?.activo ? n.domicilio : null;
  const tarifa = tarifaDe(dom?.tarifa);
  // Codigos postales con otro precio. El trayecto de cada zona no viene: lo aplica el servidor.
  const zonas = useMemo(() => leerZonas(dom?.zonas, { ida: 0, vuelta: 0, tarifa }), [dom, tarifa]);
  const [f, setF] = useState<Flujo>(() => restaurar(slug, info));
  // Quien atiende en cada sitio: a domicilio no va quien es solo del salon, y en el salon no esta quien
  // solo va a domicilio (eso cuenta aunque el portal no reserve a domicilio).
  const fuera = useMemo(
    () => ({ soloSalon: dom?.solo_salon ?? [], soloDomicilio: n.domicilio?.solo_domicilio ?? [] }),
    [dom, n.domicilio],
  );
  const equipoEn = useCallback((lugar: Lugar) => atiendenEn(info.profesionales, lugar, fuera), [info.profesionales, fuera]);
  const pros = useMemo(() => equipoEn(f.lugar), [equipoEn, f.lugar]);
  // Lo que de esta visita no se hace en una casa: con algo asi, «A domicilio» no se puede elegir.
  const noVan = useMemo(() => {
    const fueraIds = new Set(noVanADomicilio(f.cesta.map((c) => c.id), dom?.sin_servicios));
    return f.cesta.filter((c) => fueraIds.has(c.id)).map((c) => c.nombre);
  }, [f.cesta, dom]);
  const cpValido = f.lugar === 'domicilio' && codigoPostalValido(f.cp) ? normalizarCodigoPostal(f.cp) : null;
  const viaje = cpValido ? viajeA(cpValido, { ida: 0, vuelta: 0, tarifa }, dom?.codigos_postales, zonas) : null;
  const extraLugar = f.lugar === 'domicilio' ? (viaje?.tarifa ?? tarifa) : 0;
  // Las horas a domicilio dependen del trayecto de la zona: se piden con el codigo postal ya
  // confirmado, no a cada tecla mientras se escribe.
  const cpHoras = f.paso === 'donde' ? null : cpValido;
  const poner = useCallback((c: Partial<Flujo>) => setF((p) => ({ ...p, ...c })), []);
  const [sugerencias, setSugerencias] = useState<ServicioSugerido[]>([]);
  const [pensando, setPensando] = useState<string | null>(null);
  const [verSalon, setVerSalon] = useState(false);
  const [dias, setDias] = useState<string[] | null>(null);
  const [primeros, setPrimeros] = useState<Record<string, string | null | undefined> | null>(null);
  const [recarga, setRecarga] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<MotivoReserva | 'quiza_guardada' | null>(null);
  const [pideCasilla, setPideCasilla] = useState(false);
  const quizaGuardada = useRef(false);
  const ultimoPedido = useRef('');
  const titulo = useRef<HTMLHeadingElement>(null);
  const primerPintado = useRef(true);

  const ids = useMemo(() => f.cesta.map((s) => s.id), [f.cesta]);
  const claveIds = ids.join(',');
  const modoPrecio = n.mostrar_precios as string;
  const precioEnLista = modoPrecio === 'catalogo' || modoPrecio === 'siempre';
  const precioEnResumen = modoPrecio !== 'nunca';
  // La lista de espera ofrece huecos del salon: a domicilio no se ofrece.
  const conEspera = n.funciones?.lista_espera !== false && f.lugar !== 'domicilio';
  const conResenas = n.funciones?.resenas !== false;
  const telefonoSalon = n.telefono ? `tel:${n.telefono.replace(/[^\d+]/g, '')}` : null;

  useEffect(() => {
    guardarSesion(`flujo:${slug}`, f);
  }, [f, slug]);

  // El gesto de atras del movil tiene que recorrer los pasos.
  useEffect(() => {
    history.replaceState({ paso: f.paso }, '');
    const alVolver = (e: PopStateEvent) => {
      const paso = ((e.state as { paso?: Paso } | null)?.paso ?? 'servicios') as Paso;
      setF((p) => (p.resultado ? p : { ...p, paso, anadiendo: false }));
    };
    window.addEventListener('popstate', alVolver);
    return () => window.removeEventListener('popstate', alVolver);
  }, []);

  const ir = useCallback((paso: Paso) => {
    history.pushState({ paso }, '');
    poner({ paso });
  }, [poner]);

  // Al cambiar de paso: arriba del todo y el foco en la pregunta, que es lo que hay que leer.
  useEffect(() => {
    void medirPaso(f.paso, slug);
    if (primerPintado.current) {
      primerPintado.current = false;
      return;
    }
    window.scrollTo(0, 0);
    titulo.current?.focus({ preventScroll: true });
  }, [f.paso, slug]);

  // Dias libres: se piden en cuanto hay servicio, mientras la clienta sigue en los pasos anteriores.
  useEffect(() => {
    if (ids.length === 0) return;
    let vivo = true;
    // Refrescar al volver a la pestaña no debe hacer parpadear la pantalla: solo se vacia si cambia lo pedido.
    const pedido = `${claveIds}|${f.prof}|${f.lugar}|${cpHoras}`;
    if (ultimoPedido.current !== pedido) setDias(null);
    ultimoPedido.current = pedido;
    diasLibres(slug, ids, f.prof, f.lugar, cpHoras).then(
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
  }, [claveIds, f.prof, f.lugar, cpHoras, slug, recarga]);

  // Primer hueco de cada profesional. Quien no tiene ninguno para esto no se ofrece: o no hace el
  // servicio, o esta fuera. Es lo que distingue elegir a alguien de dar con una pantalla vacia.
  useEffect(() => {
    if (ids.length === 0 || pros.length < 2 || pros.length > MAX_PROS_CON_PRIMER_HUECO) {
      setPrimeros(null);
      return;
    }
    let vivo = true;
    setPrimeros(null);
    Promise.all(
      pros.map((p) => diasLibres(slug, ids, p.id, f.lugar, cpHoras).then((d) => [p.id, d[0] ?? null] as const, () => [p.id, undefined] as const)),
    ).then((pares) => {
      if (vivo) setPrimeros(Object.fromEntries(pares));
    });
    return () => {
      vivo = false;
    };
  }, [claveIds, slug, f.lugar, cpHoras, pros]);

  // Volver a la pestaña tras mirar el calendario: lo que habia puede haber cambiado.
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState !== 'visible' || f.paso !== 'cuando') return;
      olvidarDisponibilidad();
      setRecarga((x) => x + 1);
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [f.paso]);

  useEffect(() => {
    if (f.paso === 'cuando') precargarCaptcha();
  }, [f.paso]);

  const horasDe = useCallback(
    (dia: string) => horasLibres(slug, ids, f.prof, dia, f.lugar, cpHoras),
    [slug, claveIds, f.prof, f.lugar, cpHoras],
  );

  const trasDonde = useCallback((): Paso => (pros.length > 1 ? 'profesional' : 'cuando'), [pros.length]);
  const trasExtras = useCallback((): Paso => (dom ? 'donde' : trasDonde()), [dom, trasDonde]);

  async function elegirServicio(s: PortalServicio) {
    const cesta = f.anadiendo ? alternar(f.cesta, aCesta(s)) : [aCesta(s)];
    const anadia = f.anadiendo;
    const lista = cesta.map((c) => c.id);
    // Iba a domicilio y ha añadido algo que no se hace en casa: vuelve a «¿Dónde?», que lo explica.
    const dejaCasa = f.lugar === 'domicilio' && noVanADomicilio(lista, dom?.sin_servicios).length > 0;
    poner({ cesta, anadiendo: false, perdido: null, hueco: anadia && !dejaCasa ? f.hueco : null, ...(dejaCasa ? { lugar: 'salon' as const, prof: null } : {}) });
    setFallo(null);
    setPensando(s.id);
    // Se piden ya: cuando llegue a la hora, ya estaran aqui.
    void diasLibres(slug, lista, null).then((d) => (d[0] ? horasLibres(slug, lista, null, d[0]) : [])).catch(() => undefined);
    const todas = await conTope(getSugerenciasPortal(slug, lista), ESPERA_SUGERENCIAS_MS, []);
    const sug = f.red ? todas.filter((x) => noVanADomicilio([x.id], dom?.sin_servicios).length === 0) : todas;
    setSugerencias(sug);
    setPensando(null);
    ir(sug.length > 0 ? 'extras' : anadia && !dejaCasa ? 'cuando' : trasExtras());
  }

  // Quien pulsa «Reservar» junto a un servicio en la portada (?servicio=) ya ha elegido. Se quita de la
  // direccion: al volver atras tiene que salir la lista, no el mismo servicio otra vez. Si la pagina va a
  // seguir en la direccion del negocio se deja donde esta, que alli hace falta.
  useEffect(() => {
    recordarInvitacion(slug);
    const url = new URL(window.location.href);
    const pedido = url.searchParams.get('servicio');
    if (!pedido || aSuDireccion(info.negocio.marca)) return;
    url.searchParams.delete('servicio');
    history.replaceState(history.state, '', url);
    const s = info.servicios.find((x) => x.id === pedido);
    if (!s) return;
    if (f.resultado) poner({ resultado: null });
    void elegirServicio(s);
  }, []);

  // La hora elegida no se toca: si con la cesta nueva deja de caber, «¿Cuándo?» lo dice (H-14.2).
  function alternarExtra(s: ServicioSugerido) {
    const cesta = alternar(f.cesta, sugeridoACesta(s));
    const anadido = cesta.length > f.cesta.length;
    poner({ cesta, perdido: null });
    if (!anadido) return;
    void getSugerenciasPortal(slug, cesta.map((c) => c.id)).then((sug) => {
      setSugerencias((previas) => {
        const puestas = previas.filter((p) => cesta.some((c) => c.id === p.id));
        return [...puestas, ...sug.filter((x) => !puestas.some((p) => p.id === x.id))];
      });
    });
  }

  // En el salon pasa directo; a domicilio, antes hay que saber a donde (lo valida PasoDonde).
  function elegirLugar(lugar: Lugar) {
    setFallo(null);
    // Quien no atiende en el sitio nuevo deja de valer al cambiar de lugar; la hora elegida tambien.
    const quien = equipoEn(lugar);
    const prof = f.prof && !quien.some((p) => p.id === f.prof) ? null : f.prof;
    poner({ lugar, prof, hueco: lugar === f.lugar ? f.hueco : null, perdido: null });
    if (lugar === 'salon') ir(quien.length > 1 ? 'profesional' : 'cuando');
  }

  function confirmarDireccion() {
    ir(equipoEn('domicilio').length > 1 ? 'profesional' : 'cuando');
  }

  function elegirProfesional(id: string | null) {
    poner({ prof: id, perdido: null, hueco: f.prof === id ? f.hueco : null });
    ir('cuando');
  }

  function elegirHora(h: Hueco, dia: string) {
    setFallo(null);
    poner({ hueco: h, dia, perdido: null });
    ir('datos');
  }

  async function reservar() {
    if (!f.hueco) return;
    const tel = normalizarTelefonoE164(f.telefono);
    setEnviando(true);
    setFallo(null);
    try {
      const captchaToken = await obtenerTokenCaptcha(n.captcha_site_key, () => setPideCasilla(true));
      setPideCasilla(false);
      const comun = {
        slug,
        profesionalId: f.hueco.profesional_id,
        inicioISO: f.hueco.slot,
        clienteNombre: f.nombre.trim(),
        clienteTelefono: tel.e164,
        clienteEmail: f.email.trim() || undefined,
        notas: f.notas.trim() || undefined,
        consentimientoDatos: f.consiente,
        consienteIa: f.consienteIa,
        captchaToken,
      };
      // Con un solo servicio se usa la RPC de siempre: no tiene sentido marcar como encadenada
      // (grupo_id) una cita que no lo es.
      const r = f.lugar === 'domicilio'
        ? await crearCitaPublicaDomicilio({
          ...comun, servicioIds: ids, direccion: f.direccion.trim(), codigoPostal: normalizarCodigoPostal(f.cp), red: f.red,
        })
        : f.cesta.length > 1
          ? await crearCitaPublicaCadena({ ...comun, servicioIds: ids })
          : await crearCitaPublica({ ...comun, servicioId: ids[0] });
      guardarSesion(`cita:${r.cita_id}`, tel.e164);
      quizaGuardada.current = false;
      history.replaceState({ paso: 'listo' }, '');
      poner({ resultado: r, paso: 'listo' });
      void medirReserva(r.cita_id, nombreVisita(f.cesta), f.hueco.profesional_nombre, precioTotal(f.cesta) + extraLugar, slug);
    } catch (e) {
      alFallar(e);
    } finally {
      setEnviando(false);
    }
  }

  function alFallar(e: unknown) {
    const error = e as ErrorPortal;
    const motivo: MotivoReserva = error?.sinRespuesta ? 'red' : clasificarErrorReserva(String(error?.message ?? ''));
    if (motivo === 'red') {
      // Sin respuesta no sabemos si se guardo. El siguiente «ocupado» puede ser su propia cita.
      quizaGuardada.current = true;
      setFallo('red');
      return;
    }
    if (motivo === 'hueco') {
      if (quizaGuardada.current) {
        setFallo('quiza_guardada');
        return;
      }
      // Lo escrito se queda: solo hay que elegir otra hora.
      olvidarDisponibilidad();
      setRecarga((x) => x + 1);
      poner({ perdido: f.hueco, hueco: null, dia: f.hueco ? claveDia(f.hueco.slot, zona) : f.dia });
      ir('cuando');
      return;
    }
    if (motivo === 'direccion' || motivo === 'zona') {
      // Lo escrito se queda: solo hay que corregir donde.
      setFallo(motivo);
      ir('donde');
      return;
    }
    if (motivo === 'catalogo') {
      olvidarDisponibilidad();
      setFallo('catalogo');
      poner({ cesta: [], hueco: null });
      ir('servicios');
      return;
    }
    setFallo(motivo);
  }

  function reiniciar() {
    borrarSesion(`flujo:${slug}`);
    quizaGuardada.current = false;
    setSugerencias([]);
    setFallo(null);
    olvidarDisponibilidad();
    setF(partida(info));
    history.pushState({ paso: 'servicios' }, '');
  }

  const textoFallo = (m: typeof fallo): string | null => {
    if (!m) return null;
    const claves: Record<string, ClaveTexto> = {
      captcha: 'e_captcha', limite: 'e_limite', max_citas: 'e_max_citas', saturado: 'e_saturado', bloqueado: 'e_bloqueado',
      catalogo: 'e_catalogo', cerrado: 'e_cerrado', red: 'e_red', generico: 'e_generico', telefono: 'err_tel', nombre: 'err_nombre',
      quiza_guardada: 'e_quiza_guardada', hueco: 'e_generico',
      direccion: 'e_direccion', zona: 'e_zona', sin_domicilio: 'e_sin_domicilio',
    };
    return t(claves[m]);
  };

  const hoy = hoyEnSalon(zona);
  const cuandoCorto = (clave: string) => {
    const distancia = diferenciaDias(hoy, clave);
    if (distancia === 0) return t('hoy').toLowerCase();
    if (distancia === 1) return t('manana_rel').toLowerCase();
    return fmtDiaClave(clave, loc, { weekday: 'long', day: 'numeric' });
  };

  const nombreSalon = n.nombre || t('salon_generico');
  const pasos = dom ? PASOS_CON_DONDE : PASOS_PRINCIPALES;
  const indice = pasos.indexOf(f.paso);
  const profNombre = f.prof ? pros.find((p) => p.id === f.prof)?.nombre ?? null : null;
  const total = precioTotal(f.cesta) + extraLugar;
  const lineaResumen = [
    nombreVisita(f.cesta), f.cesta.length ? fmtDuracion(duracionTotal(f.cesta)) : '',
    f.lugar === 'domicilio' ? t('a_domicilio') : '',
    precioEnResumen && f.cesta.length ? fmtPrecio(total, loc) : '',
  ].filter(Boolean).join(' · ');

  // Al añadir otro servicio se vuelve a la lista: tambien ahi hay que poder volver.
  const conVuelta = f.paso !== 'servicios' || f.anadiendo;

  return (
    <div className="marco" data-paso={f.anadiendo ? 'anadir' : f.paso}>
      <aside className="salon-lado">
        {n.fondo_portal_url ? <img className="salon-portada" src={n.fondo_portal_url} alt="" /> : null}
        <div className="salon-datos">
          <div className="salon-identidad">
            <Logo src={n.logo_url} />
            <h1 className="salon-nombre" data-testid="nombre-salon">{nombreSalon}</h1>
          </div>
          <button type="button" className="salon-info" onClick={() => setVerSalon(true)} aria-label={t('salon_info')}>
            {conResenas && resenas && resenas.total > 0 ? (
              <>
                <b>{String(resenas.media).replace('.', loc.startsWith('es') ? ',' : '.')}</b>
                <span className="estrella"><Estrella tam={14} /></span>
                <span>{resenas.total === 1 ? t('opinion_1') : t('opinion_n', { n: resenas.total })}</span>
                {n.ciudad ? <span>· {n.ciudad}</span> : null}
              </>
            ) : (
              <span className="enlace-suave">{n.direccion || n.ciudad || t('salon_info')}</span>
            )}
          </button>
        </div>
        {f.cesta.length > 0 && f.paso !== 'listo' ? (
          <div className="salon-resumen">
            <Dato etiqueta={f.cesta.length > 1 ? t('c_servicios') : t('c_servicio')}>{nombreVisita(f.cesta)}</Dato>
            {f.hueco || profNombre ? <Dato etiqueta={t('c_profesional')}>{profNombre ?? f.hueco?.profesional_nombre}</Dato> : null}
            {f.hueco ? <Dato etiqueta={t('pg_cuando')}>{mayusculaInicial(fmtFechaLarga(f.hueco.slot, loc, zona))}, {fmtHora(f.hueco.slot, loc, zona)}</Dato> : null}
            <Dato etiqueta={t('duracion')}>{fmtDuracion(duracionTotal(f.cesta))}</Dato>
            {f.lugar === 'domicilio' ? <Dato etiqueta={t('c_donde')}>{f.direccion.trim() || t('a_domicilio')}</Dato> : null}
            {precioEnResumen && extraLugar > 0 ? <Dato etiqueta={t('desplazamiento')}>{fmtPrecio(extraLugar, loc)}</Dato> : null}
            {precioEnResumen ? <Dato etiqueta={t('total')} fuerte>{fmtPrecio(total, loc)}</Dato> : null}
          </div>
        ) : null}
      </aside>

      <div className="columna">
        {conVuelta ? (
          <header className={f.paso === 'listo' ? 'barra barra-final' : 'barra'}>
            {f.paso !== 'listo' ? <button type="button" className="boton-icono" aria-label={t('atras')} onClick={() => history.back()}><Icono nombre="izquierda" /></button> : null}
            <Logo src={n.logo_url} />
            <span className="barra-nombre">{nombreSalon}</span>
            {indice > 0 ? <i className="progreso" style={{ width: `${((indice + 1) / pasos.length) * 100}%` }} /> : null}
          </header>
        ) : null}
        {f.cesta.length > 0 && !['servicios', 'listo', 'datos', 'grupo'].includes(f.paso) ? <p className="resumen-linea">{lineaResumen}</p> : null}

        <main className="pregunta pregunta-entra" key={f.paso}>
          {conVuelta && f.paso !== 'listo' ? (
            <button type="button" className="volver" onClick={() => history.back()}><Icono nombre="izquierda" tam={18} />{t('atras')}</button>
          ) : null}

          {f.paso === 'servicios' ? (
            <PasoServicios
              info={info} soloEnCasa={f.red} anadiendo={f.anadiendo} cesta={f.cesta} pensando={pensando} precioEnLista={precioEnLista}
              aviso={fallo === 'catalogo' ? t('e_catalogo') : null} refTitulo={titulo}
              alElegir={elegirServicio}
              alVolver={() => history.back()}
              alGrupo={pros.length > 1 && !f.red ? () => ir('grupo') : null}
            />
          ) : null}

          {f.paso === 'extras' ? (
            <>
              <h2 className="titular" ref={titulo} tabIndex={-1}>{t('p_extras')}</h2>
              <p className="entradilla">{t('extras_nota')}</p>
              <div className="grupo-filas">
                {sugerencias.map((s) => {
                  const puesto = f.cesta.some((c) => c.id === s.id);
                  const lleno = !puesto && !cabeOtro(f.cesta);
                  return (
                    <button key={s.id} type="button" className="fila" aria-pressed={puesto} disabled={lleno} title={lleno ? t('extras_tope') : undefined} aria-label={t(puesto ? 'extras_quitar' : 'extras_anadir', { s: s.nombre })} onClick={() => alternarExtra(s)}>
                      <span className="fila-texto">
                        <span className="fila-titulo">{s.nombre}</span>
                        <span className="fila-sub">+{fmtDuracion(s.duracion_min)}{precioEnLista && s.precio ? ` · +${fmtPrecio(s.precio, loc)}` : ''}</span>
                      </span>
                      <span className="conmutador"><Icono nombre={puesto ? 'check' : 'mas'} tam={18} /></span>
                    </button>
                  );
                })}
              </div>
              {cabeOtro(f.cesta) ? <button type="button" className="enlace-espera" onClick={() => { poner({ anadiendo: true }); ir('servicios'); }}>{t('anadir_otro')}</button> : <p className="nota">{t('extras_tope')}</p>}
              <div className="acciones"><Boton onClick={() => ir(trasExtras())}>{f.cesta.length > 1 ? t('continuar') : t('extras_sin_nada')}</Boton></div>
            </>
          ) : null}

          {f.paso === 'donde' && dom ? (
            <PasoDonde
              f={f} poner={poner} refTitulo={titulo} tarifa={tarifa} codigos={dom.codigos_postales ?? []} zonas={zonas}
              salonDireccion={n.direccion}
              noVan={noVan} sinSalon={f.red || equipoEn('salon').length === 0}
              precioEnLista={precioEnResumen} textoFallo={fallo === 'direccion' || fallo === 'zona' ? textoFallo(fallo) : null}
              alElegir={elegirLugar} alConfirmar={confirmarDireccion}
            />
          ) : null}

          {f.paso === 'profesional' ? (
            <>
              <h2 className="titular" ref={titulo} tabIndex={-1}>{t('p_profesional')}</h2>
              <div className="grupo-filas">
                <button type="button" className="fila fila-principal" onClick={() => elegirProfesional(null)}>
                  <span className="fila-texto">
                    <span className="fila-titulo">{t('cualquiera')}</span>
                    <span className="fila-sub">{t('cualquiera_sub')}</span>
                  </span>
                  <span className="fila-flecha"><Icono nombre="derecha" /></span>
                </button>
                {pros.filter((p) => !primeros || primeros[p.id] !== null).map((p) => (
                  <button key={p.id} type="button" className="fila" onClick={() => elegirProfesional(p.id)}>
                    {p.foto
                      ? <img className="avatar" src={p.foto} alt="" width={44} height={44} />
                      : <span className="avatar" aria-hidden="true">{iniciales(p.nombre)}</span>}
                    <span className="fila-texto">
                      <span className="fila-titulo">{p.nombre}</span>
                      {primeros?.[p.id] ? <span className="fila-sub">{t('primer_hueco', { cuando: cuandoCorto(primeros[p.id] as string) })}</span> : null}
                    </span>
                    <span className="fila-flecha"><Icono nombre="derecha" /></span>
                  </button>
                ))}
              </div>
            </>
          ) : null}

          {f.paso === 'cuando' ? (
            <>
              <h2 className="titular" ref={titulo} tabIndex={-1}>{t('p_cuando')}</h2>
              {dias === null ? (
                <Cargando />
              ) : dias.length === 0 ? (
                <div className="bloque-vacio">
                  <p className="subtitulo">{t('sin_horas_titulo')}</p>
                  <p className="entradilla">{profNombre ? t('sin_horas_pro', { pro: profNombre }) : t('sin_horas_todas')}</p>
                  <div className="acciones">
                    {profNombre ? <Boton variante="secundario" onClick={() => poner({ prof: null })}>{t('ver_con_cualquiera')}</Boton> : null}
                    {conEspera ? <Boton onClick={() => ir('espera')}>{t('espera_cta')}</Boton> : null}
                    {telefonoSalon ? <BotonEnlace href={telefonoSalon}>{t('llamar_salon')}</BotonEnlace> : null}
                  </div>
                </div>
              ) : (
                <>
                  <SelectorHora
                    key={`${claveIds}|${f.prof}`}
                    dias={dias} horasDe={horasDe} diaInicial={f.dia} elegido={f.hueco} perdido={f.perdido}
                    avisoPerdido={t('hora_perdida')} recargar={recarga}
                    alElegir={elegirHora} alCambiarDia={(dia) => poner({ dia })}
                  />
                  {conEspera ? <button type="button" className="enlace-espera" onClick={() => ir('espera')}>{t('espera_enlace')}</button> : null}
                </>
              )}
            </>
          ) : null}

          {f.paso === 'datos' && f.hueco ? (
            <PasoDatos
              f={f} poner={poner} refTitulo={titulo} enviando={enviando} pideCasilla={pideCasilla} precioEnResumen={precioEnResumen}
              textoFallo={textoFallo(fallo)} quizaGuardada={fallo === 'quiza_guardada'}
              telefonoSalon={fallo && ['limite', 'max_citas', 'saturado', 'bloqueado', 'cerrado', 'quiza_guardada', 'sin_domicilio'].includes(fallo) ? telefonoSalon : null}
              extraLugar={extraLugar}
              profElegida={!!f.prof}
              alCambiar={() => ir('cuando')} alEnviar={reservar}
            />
          ) : null}

          {f.paso === 'listo' && f.resultado && f.hueco ? (
            <PasoListo
              info={info} slug={slug} cesta={f.cesta} hueco={f.hueco} resultado={f.resultado} refTitulo={titulo} alOtra={reiniciar} conResenas={conResenas}
              domicilio={f.lugar === 'domicilio' ? { direccion: f.direccion.trim(), tarifa: extraLugar } : null} telefono={f.telefono}
            />
          ) : null}

          {f.paso === 'espera' ? (
            <ListaEspera
              slug={slug} servicioId={ids[0] ?? null} profesionalId={f.prof} dia={f.dia} nombre={f.nombre} telefono={f.telefono}
              refTitulo={titulo} alCambiar={(c) => poner(c)} alTerminar={reiniciar}
            />
          ) : null}

          {f.paso === 'grupo' ? <Grupo info={info} slug={slug} refTitulo={titulo} alTerminar={reiniciar} /> : null}

          {f.paso === 'servicios' ? <p className="pie-legal"><a href="/privacidad.html" target="_blank" rel="noopener noreferrer">{t('privacidad')}</a></p> : null}
        </main>
      </div>

      <HojaSalon abierta={verSalon} alCerrar={() => setVerSalon(false)} info={info} resenas={conResenas ? resenas : null} slug={slug} conResenas={conResenas} />
      <AvisoCookies info={info} slug={slug} />
    </div>
  );
}

function PasoServicios({ info, soloEnCasa, anadiendo, cesta, pensando, precioEnLista, aviso, refTitulo, alElegir, alVolver, alGrupo }: {
  info: PortalInfo;
  // Viene de la pagina de barberos a domicilio: lo que no se hace en una casa no se ofrece.
  soloEnCasa: boolean;
  anadiendo: boolean;
  cesta: ServicioCesta[];
  pensando: string | null;
  precioEnLista: boolean;
  aviso: string | null;
  refTitulo: { current: HTMLHeadingElement | null };
  alElegir: (s: PortalServicio) => void;
  alVolver: () => void;
  alGrupo: (() => void) | null;
}) {
  const { t, loc } = useAjustes();
  const [q, setQ] = useState('');
  const [abierta, setAbierta] = useState<string | null>(null);
  const noVan = soloEnCasa ? noVanADomicilio(info.servicios.map((s) => s.id), info.negocio.domicilio?.sin_servicios) : [];
  const servicios = info.servicios.filter((s) => !noVan.includes(s.id) && !(anadiendo && cesta.some((c) => c.id === s.id)));

  const grupos = useMemo(() => {
    const salida: { id: string; nombre: string; servicios: PortalServicio[] }[] = [];
    for (const s of servicios) {
      const id = s.categoria_id || 'otros';
      let g = salida.find((x) => x.id === id);
      if (!g) {
        g = { id, nombre: s.categoria_nombre ? mayusculaInicial(s.categoria_nombre) : t('otros_servicios'), servicios: [] };
        salida.push(g);
      }
      g.servicios.push(s);
    }
    return salida;
  }, [servicios, t]);

  const normal = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const consulta = normal(q);
  const encontrados = consulta
    ? servicios.filter((s) => [s.nombre, s.categoria_nombre ?? '', s.descripcion ?? ''].some((x) => normal(x).includes(consulta)))
    : [];
  // Un catalogo largo no se recorre a golpe de dedo: se pliega por categoria y se puede buscar.
  const plegado = servicios.length > 12 && grupos.length > 1;

  const fila = (s: PortalServicio) => (
    <button key={s.id} type="button" className={pensando === s.id ? 'fila fila-pensando' : 'fila'} disabled={!!pensando} onClick={() => alElegir(s)}>
      {s.foto_url ? <img className="fila-foto" src={s.foto_url} alt="" loading="lazy" /> : null}
      <span className="fila-texto">
        <span className="fila-titulo">{s.nombre}</span>
        <span className="fila-sub">{fmtDuracionServicio(s.duracion)}</span>
        {s.descripcion ? <span className="fila-desc">{s.descripcion}</span> : null}
      </span>
      {precioEnLista ? <span className="fila-valor">{fmtPrecio(s.precio, loc)}</span> : null}
    </button>
  );

  return (
    <>
      <h2 className="titular" ref={refTitulo} tabIndex={-1}>{anadiendo ? t('p_servicio_mas') : t('p_servicio')}</h2>
      {anadiendo ? null : <p className="entradilla">{t('s_nota')}</p>}
      {aviso ? <MensajeError>{aviso}</MensajeError> : null}
      {servicios.length > 8 ? (
        <div className="buscador">
          <span className="buscador-icono"><Icono nombre="buscar" /></span>
          <input type="search" value={q} placeholder={t('buscar')} aria-label={t('buscar')} onInput={(e) => setQ(e.currentTarget.value)} />
          {q ? <button type="button" className="boton-icono" aria-label={t('buscar_borrar')} onClick={() => setQ('')}><Icono nombre="cerrar" tam={18} /></button> : null}
        </div>
      ) : null}
      <div>
        {consulta ? (
          encontrados.length === 0 ? <p className="entradilla">{t('buscar_nada', { q })}</p> : <div className="grupo-filas">{encontrados.map(fila)}</div>
        ) : grupos.map((g) => (
          <div className={plegado ? 'grupo-plegado' : 'grupo-filas'} key={g.id}>
            {plegado ? (
              <button type="button" className="fila" aria-expanded={abierta === g.id} onClick={() => setAbierta(abierta === g.id ? null : g.id)}>
                <span className="fila-texto">
                  <span className="fila-titulo">{g.nombre}</span>
                  <span className="fila-sub">{t('n_servicios', { n: g.servicios.length })}</span>
                </span>
                <span className={abierta === g.id ? 'fila-flecha girada' : 'fila-flecha'}><Icono nombre="derecha" /></span>
              </button>
            ) : grupos.length > 1 ? <h3 className="grupo-titulo">{g.nombre}</h3> : null}
            {!plegado || abierta === g.id ? g.servicios.map(fila) : null}
          </div>
        ))}
      </div>
      {alGrupo && !anadiendo ? <button type="button" className="enlace-espera" onClick={alGrupo}>{t('grupo_enlace')}</button> : null}
      {anadiendo ? <div className="acciones"><Boton variante="secundario" onClick={alVolver}>{t('anadir_no')}</Boton></div> : null}
    </>
  );
}

function fmtDuracionServicio(min: number): string {
  return fmtDuracion(min);
}

function PasoDatos({ f, poner, refTitulo, enviando, pideCasilla, precioEnResumen, textoFallo, quizaGuardada, telefonoSalon, profElegida, extraLugar, alCambiar, alEnviar }: {
  f: Flujo;
  extraLugar: number;
  poner: (c: Partial<Flujo>) => void;
  refTitulo: { current: HTMLHeadingElement | null };
  enviando: boolean;
  pideCasilla: boolean;
  precioEnResumen: boolean;
  textoFallo: string | null;
  quizaGuardada: boolean;
  telefonoSalon: string | null;
  profElegida: boolean;
  alCambiar: () => void;
  alEnviar: () => void;
}) {
  const { t, loc, zona } = useAjustes();
  const [errores, setErrores] = useState<Partial<Record<'nombre' | 'telefono' | 'email' | 'consiente' | 'salud', string>>>({});
  const telRef = useRef<HTMLInputElement>(null);
  const nombreRef = useRef<HTMLFormElement>(null);
  const hueco = f.hueco as Hueco;
  const tel = normalizarTelefonoE164(f.telefono);
  const conNota = f.notas.trim().length > 0;

  function comprobar(e: { preventDefault(): void }) {
    e.preventDefault();
    const nuevos: typeof errores = {};
    if (f.nombre.trim().length < 2) nuevos.nombre = t('err_nombre');
    if (!tel.esValido) nuevos.telefono = t('err_tel');
    if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) nuevos.email = t('err_email');
    if (!f.consiente) nuevos.consiente = t('err_consent');
    // Una nota puede llevar datos de salud: en la cita solo se guarda con esta casilla marcada.
    if (conNota && !f.consienteSalud) nuevos.salud = t('err_salud');
    setErrores(nuevos);
    if (Object.keys(nuevos).length === 0) {
      alEnviar();
      return;
    }
    if (nuevos.nombre) nombreRef.current?.querySelector('input')?.focus();
    else if (nuevos.telefono) telRef.current?.focus();
  }

  const fijo = tel.esValido && !tel.esMovilEspana && tel.e164.startsWith('+34');

  return (
    <>
      <h2 className="titular" ref={refTitulo} tabIndex={-1}>{t('p_datos')}</h2>

      <div className="cita">
        <p className="cita-cuando">{mayusculaInicial(fmtFechaLarga(hueco.slot, loc, zona))}, {fmtHora(hueco.slot, loc, zona)}</p>
        <p className="cita-que">
          {nombreVisita(f.cesta)} · {fmtDuracion(duracionTotal(f.cesta))}{precioEnResumen ? ` · ${fmtPrecio(precioTotal(f.cesta) + extraLugar, loc)}` : ''}
        </p>
        {f.lugar === 'domicilio' ? (
          <p className="cita-que">
            {t('a_domicilio')}: {f.direccion.trim()}{precioEnResumen && extraLugar > 0 ? ` · ${t('desplazamiento').toLowerCase()} ${fmtPrecio(extraLugar, loc)}` : ''}
          </p>
        ) : null}
        <p className="cita-que">{profElegida ? t('con_pro', { pro: hueco.profesional_nombre }) : t('con_pro', { pro: hueco.profesional_nombre.split(' ')[0] })}</p>
        {hueco.en_reposo ? <p className="cita-que">{t('express_recap')}</p> : null}
        <Boton variante="enlace" onClick={alCambiar}>{t('cambiar')}</Boton>
      </div>

      <form className="formulario" ref={nombreRef} onSubmit={comprobar} noValidate>
        <Campo
          etiqueta={t('f_nombre')} value={f.nombre} autoComplete="name" autoCapitalize="words" enterKeyHint="next" error={errores.nombre}
          onInput={(e) => poner({ nombre: e.currentTarget.value })}
        />
        <CampoTelefono
          etiqueta={t('f_tel')} valor={f.telefono} alCambiar={(v) => poner({ telefono: v })} inputRef={telRef}
          error={errores.telefono} pista={fijo ? t('f_tel_fijo') : t('f_tel_pista')}
        />

        <details className="plegable" open={!!f.email || conNota}>
          <summary>{t('mas_opciones')}</summary>
          <Campo
            etiqueta={t('f_email')} type="email" inputMode="email" autoComplete="email" value={f.email} error={errores.email}
            onInput={(e) => poner({ email: e.currentTarget.value })}
          />
          <Area etiqueta={t('f_notas')} value={f.notas} placeholder={t('f_notas_ph')} maxLength={500} onInput={(e) => poner({ notas: e.currentTarget.value })} />
          {conNota ? (
            <Casilla marcada={f.consienteSalud} alCambiar={(v) => poner({ consienteSalud: v })} error={errores.salud}>{t('consent_salud')}</Casilla>
          ) : null}
          <Casilla marcada={f.consienteIa} alCambiar={(v) => poner({ consienteIa: v })}>{t('consent_ia')}</Casilla>
        </details>

        <Casilla clase="rp-consent" marcada={f.consiente} alCambiar={(v) => poner({ consiente: v })} error={errores.consiente}>
          {t('consent_a')}<Enlace href="/privacidad.html">{t('consent_link')}</Enlace>{t('consent_b')}
        </Casilla>

        {textoFallo ? <MensajeError>{textoFallo}</MensajeError> : null}
        {pideCasilla ? <p className="aviso">{t('captcha_pulsa')}</p> : null}
        <div id="captcha-sitio" className="captcha-sitio" />
        <Boton type="submit" cargando={enviando}>{enviando ? t('cta_confirmando') : t('cta_confirmar')}</Boton>
        {quizaGuardada ? <Boton variante="secundario" onClick={alCambiar}>{t('elegir_otra_hora')}</Boton> : null}
        {telefonoSalon ? <BotonEnlace href={telefonoSalon}>{t('llamar_salon')}</BotonEnlace> : null}
        <p className="nota-final">{pideSenal(f.cesta) ? t('pago_senal') : t('pago_salon')}</p>
      </form>
    </>
  );
}

// «¿Dónde?»: solo se pregunta si el salon va a domicilio. En el salon pasa directo; a domicilio pide la
// direccion y el codigo postal, y dice antes de seguir si el salon llega ahi.
function PasoDonde({ f, poner, refTitulo, tarifa, codigos, zonas, salonDireccion, noVan, sinSalon, precioEnLista, textoFallo, alElegir, alConfirmar }: {
  f: Flujo;
  poner: (c: Partial<Flujo>) => void;
  refTitulo: { current: HTMLHeadingElement | null };
  tarifa: number;
  codigos: string[];
  zonas: ZonaDomicilio[];
  salonDireccion: string | null;
  // Lo de la visita que no se hace en una casa, y si nadie atiende en el salon.
  noVan: string[];
  sinSalon: boolean;
  precioEnLista: boolean;
  textoFallo: string | null;
  alElegir: (lugar: Lugar) => void;
  alConfirmar: () => void;
}) {
  const { t, loc } = useAjustes();
  const [errores, setErrores] = useState<{ direccion?: string; cp?: string }>({});
  const domicilio = f.lugar === 'domicilio' && noVan.length === 0;
  const general = { ida: 0, vuelta: 0, tarifa };

  function comprobar(e: { preventDefault(): void }) {
    e.preventDefault();
    const nuevos: typeof errores = {};
    if (!direccionValida(f.direccion)) nuevos.direccion = t('err_direccion');
    if (!codigoPostalValido(f.cp)) nuevos.cp = t('err_cp');
    else if (!viajeA(f.cp, general, codigos, zonas)) nuevos.cp = t('err_cp_fuera');
    setErrores(nuevos);
    if (Object.keys(nuevos).length === 0) alConfirmar();
  }

  // Con zonas el precio depende del codigo postal: en el boton, el mas barato; debajo del codigo, el suyo.
  const precios = [tarifa, ...zonas.map((z) => z.tarifa)];
  const minimo = Math.min(...precios);
  const unPrecio = precios.every((p) => p === tarifa);
  const sub = [
    !precioEnLista ? t('donde_sin_tarifa')
      : unPrecio ? (tarifa > 0 ? t('donde_tarifa', { imp: fmtPrecio(tarifa, loc) }) : t('donde_sin_tarifa'))
        : minimo > 0 ? t('donde_tarifa_desde', { imp: fmtPrecio(minimo, loc) }) : t('donde_tarifa_segun'),
    codigos.length > 0 ? t('donde_zona') : '',
  ].filter(Boolean).join(' · ');
  const cp = codigoPostalValido(f.cp) ? normalizarCodigoPostal(f.cp) : null;
  const viaje = cp && zonas.length > 0 && precioEnLista ? viajeA(cp, general, codigos, zonas) : null;
  // El porque va fuera del boton apagado: dentro se leeria a media luz.
  const porQueNo = noVan.length === 0 ? null
    : noVan.length === 1 ? t('donde_no_va_uno', { servicio: noVan[0] }) : t('donde_no_va_varios', { servicios: noVan.join(', ') });

  return (
    <>
      <h2 className="titular" ref={refTitulo} tabIndex={-1}>{t('p_donde')}</h2>
      <div className="grupo-filas">
        {/* Si nadie atiende en el salon, no se ofrece: solo queda ir a casa. */}
        {sinSalon ? null : (
          <button type="button" className="fila" onClick={() => alElegir('salon')}>
            <span className="fila-texto">
              <span className="fila-titulo">{t('donde_salon')}</span>
              {salonDireccion ? <span className="fila-sub">{salonDireccion}</span> : null}
            </span>
            <span className="fila-flecha"><Icono nombre="derecha" /></span>
          </button>
        )}
        <button type="button" className="fila" aria-pressed={domicilio} disabled={noVan.length > 0} onClick={() => alElegir('domicilio')}>
          <span className="fila-texto">
            <span className="fila-titulo">{t('donde_domicilio')}</span>
            <span className="fila-sub">{sub}</span>
          </span>
          {noVan.length > 0 ? null : <span className="conmutador"><Icono nombre={domicilio ? 'check' : 'mas'} tam={18} /></span>}
        </button>
      </div>
      {porQueNo ? <p className="nota">{porQueNo}</p> : null}
      {domicilio ? (
        <form className="formulario" onSubmit={comprobar} noValidate>
          <p className="entradilla">{t('donde_nota')}</p>
          <Campo
            etiqueta={t('f_direccion')} value={f.direccion} placeholder={t('f_direccion_ph')} autoComplete="street-address"
            maxLength={240} enterKeyHint="next" error={errores.direccion}
            onInput={(e) => poner({ direccion: e.currentTarget.value })}
          />
          <Campo
            etiqueta={t('f_cp')} value={f.cp} autoComplete="postal-code" maxLength={10} enterKeyHint="done" error={errores.cp}
            onInput={(e) => poner({ cp: e.currentTarget.value })}
          />
          {viaje && cp && !errores.cp ? (
            <p className="nota">
              {viaje.tarifa > 0 ? t('donde_tarifa_cp', { cp, imp: fmtPrecio(viaje.tarifa, loc) }) : t('donde_sin_tarifa_cp', { cp })}
            </p>
          ) : null}
          {textoFallo ? <MensajeError>{textoFallo}</MensajeError> : null}
          <Boton type="submit">{t('continuar')}</Boton>
        </form>
      ) : null}
    </>
  );
}
