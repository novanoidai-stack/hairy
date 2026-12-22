// La puesta en marcha. Una sola experiencia de entrada: pantalla completa, una pregunta
// cada vez y la agenda del salon montandose al lado. Sustituye al asistente de bloques,
// al checklist, a la tarjeta de avisos y a los tours.
//
// Las respuestas viven en un borrador hasta el final (ver lib/inicio/tipos.ts). Por eso
// se puede contestar sin conexion, volver atras y abandonar a mitad sin dejar nada a
// medias: lo unico que escribe es prepararSalon, y se puede repetir sin duplicar.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { supabaseTipado, IS_DEMO_MODE } from '@/lib/supabase';
import { getUserProfile, invalidateAuthCache } from '@/lib/auth';
import { mensajeDeError } from '@/lib/errores';
import { usePrivacyConsent } from '@/lib/privacyConsentContext';
import { CURRENT_PRIVACY_POLICY_VERSION } from '@/lib/legal';
import { tieneAcceso } from '@/lib/planes';
import { borrarLocal, escribirLocal } from '@/lib/inicio/borrador';
import { SESION_LISTO, SESION_LUEGO, SESION_RED } from '@/lib/inicio/claves';
import { borradorDelSalon, elegirInicial, nombreDePila } from '@/lib/inicio/cargar';
import { decidirInicio, esPaso, indicePaso, pasoAnterior, pasoSiguiente } from '@/lib/inicio/decidir';
import { nucleoListo, calcularFalta, type ItemFalta } from '@/lib/inicio/falta';
import { prepararSalon, tareasDe, type EstadoTarea, type TareaId } from '@/lib/inicio/guardar';
import { leerHechos } from '@/lib/inicio/hechos';
import { crearPuertoReal } from '@/lib/inicio/puertoReal';
import { urlNegocio } from '@/lib/negocio/enlaces';
import { vistaPrevia, type VistaPrevia } from '@/lib/inicio/vistaPrevia';
import type { CargaInicio, PuertoInicio } from '@/lib/inicio/puerto';
import { PASOS, type Borrador, type PasoId } from '@/lib/inicio/tipos';
import { Marca, Titulo } from './piezas.web';
import { MiniAgenda } from './MiniAgenda.web';
import { PanelLista } from './PanelLista.web';
import { PasoClientas, PasoEquipo, PasoHorario, PasoSalon, PasoServicios, type PropsPaso } from './pasos.web';
import './inicio.css';
import { voz } from '@/lib/negocio/voz';
import { reconciliarPerfilConCuenta } from '@/lib/negocio/cuenta';
import { local } from '@/lib/negocio/local';

const almacen = () => (typeof window !== 'undefined' ? window.localStorage : null);
const sesion = () => (typeof window !== 'undefined' ? window.sessionStorage : null);

type Arranque =
  | { tipo: 'cargando' }
  | { tipo: 'fuera' }
  | { tipo: 'simulada_agenda'; vista: VistaPrevia }
  | { tipo: 'listo'; carga: CargaInicio; puerto: PuertoInicio; vista: VistaPrevia | null };

function useArranque(soloPaso: PasoId | null): Arranque {
  const [a, setA] = useState<Arranque>({ tipo: 'cargando' });

  useEffect(() => {
    let vivo = true;
    const vista = vistaPrevia();

    (async () => {
      if (vista) {
        const m = await import('@/lib/inicio/puertoSimulado');
        const c = m.cargaSimulada(vista);
        if (!vivo) return;
        if (vista === 'listo' || !c.ver) { setA({ tipo: 'simulada_agenda', vista }); return; }
        setA({ tipo: 'listo', carga: c, puerto: m.crearPuertoSimulado(vista), vista });
        return;
      }

      const p = await getUserProfile();
      if (!p?.negocio_id) { if (vivo) setA({ tipo: 'fuera' }); return; }
      const h = await leerHechos(supabaseTipado, p.negocio_id, p.id);
      const perfil = p as typeof p & { suscripcion_estado?: string | null; trial_ends_at?: string | null };
      const decision = decidirInicio({
        esDemo: IS_DEMO_MODE,
        negocioId: p.negocio_id,
        rol: p.role,
        conAcceso: tieneAcceso(perfil.suscripcion_estado)
          && (perfil.suscripcion_estado !== 'prueba' || !perfil.trial_ends_at || new Date(perfil.trial_ends_at).getTime() > Date.now()),
        nucleoListo: nucleoListo(h),
        bienvenidaVista: h.bienvenidaVista,
        estado: h.inicio.estado,
      });
      // Un paso suelto desde la lista lo puede abrir quien gestiona, aunque haya terminado.
      const permitido = decision.ver || (!!soloPaso && (decision.motivo === 'terminado' || decision.motivo === 'configurado' || decision.motivo === 'ya_visto'));
      if (!permitido) { if (vivo) setA({ tipo: 'fuera' }); return; }

      const desdeSalon = await borradorDelSalon(supabaseTipado, p.negocio_id, p, h);
      const { borrador, vuelve } = elegirInicial(p.negocio_id, desdeSalon, h.inicio.borrador, almacen(), soloPaso);
      const puerto = crearPuertoReal({
        cliente: supabaseTipado,
        negocioId: p.negocio_id,
        usuarioId: p.id,
        rol: p.role,
        nombreSalonActual: p.nombre_negocio,
        alCambiarPerfil: invalidateAuthCache,
        zonaNavegador: Intl.DateTimeFormat().resolvedOptions().timeZone,
        enLinea: () => navigator.onLine,
      });
      if (!vivo) return;
      setA({
        tipo: 'listo',
        vista: null,
        puerto,
        carga: {
          negocioId: p.negocio_id,
          nombrePila: nombreDePila(p.nombre, p.email),
          borrador,
          vuelve,
          privacidadPendiente: !(p.privacy_accepted_at && p.privacy_policy_version === CURRENT_PRIVACY_POLICY_VERSION),
        },
      });
    })().catch(() => { if (vivo) setA({ tipo: 'fuera' }); });

    return () => { vivo = false; };
  }, [soloPaso]);

  return a;
}

const NOMBRE_TAREA = (t: TareaId, b: Borrador): string => {
  if (t === 'salon') return b.salon.nombre.trim() || local('Tu salón');
  if (t === 'servicios') return b.servicios.length === 1 ? 'Tu servicio' : `Tus ${b.servicios.length} servicios`;
  if (t === 'equipo') return b.personas.length === 1 ? 'Tu columna en la agenda' : `${b.personas.length} columnas en la agenda`;
  if (t === 'horario') return 'Tu horario';
  if (t === 'clientas') return b.clientas.length === 1 ? voz('Tu clienta', 'Tu cliente') : voz(`Tus ${b.clientas.length} clientas`, `Tus ${b.clientas.length} clientes`);
  if (t === 'citas') return 'Tus citas';
  return 'Tu enlace de reservas';
};

const COMPONENTE: Record<PasoId, (p: PropsPaso) => ReactElement> = {
  salon: PasoSalon, equipo: PasoEquipo, servicios: PasoServicios, horario: PasoHorario, clientas: PasoClientas,
};

function Flujo({ carga, puerto, vista, soloPaso, alTerminar, alSalir }: {
  carga: CargaInicio;
  puerto: PuertoInicio;
  vista: VistaPrevia | null;
  soloPaso: PasoId | null;
  alTerminar: (b: Borrador, slug: string | null, descartadas: number) => Promise<void>;
  alSalir: (b: Borrador) => Promise<void>;
}) {
  const [b, setB] = useState<Borrador>(carga.borrador);
  const [fase, setFase] = useState<'preguntas' | 'preparando'>('preguntas');
  const [tareas, setTareas] = useState<Partial<Record<TareaId, EstadoTarea>>>({});
  const [lista, setLista] = useState<TareaId[]>([]);
  const [fallo, setFallo] = useState('');
  const [sinRed, setSinRed] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const ultimo = useRef(b);
  ultimo.current = b;
  const raiz = useRef<HTMLDivElement>(null);
  const preparando = useRef(false);
  // El saludo solo en la pregunta por la que se entra: repetirlo en cada una cansa.
  const primerPaso = useRef(carga.borrador.paso);

  const cambiar = useCallback((p: Partial<Borrador> | ((x: Borrador) => Partial<Borrador>)) => {
    setB((x) => ({ ...x, ...(typeof p === 'function' ? p(x) : p), actualizado: Date.now() }));
  }, []);

  // Cada letra se guarda aqui mismo: cerrar la pestana a mitad de una frase no pierde nada.
  useEffect(() => {
    if (!soloPaso) escribirLocal(carga.negocioId, b, almacen());
  }, [b, carga.negocioId, soloPaso]);

  // Atras del navegador y gesto de Android: vuelven a la pregunta anterior, no fuera.
  useEffect(() => {
    const alVolver = (e: PopStateEvent) => {
      const p = (e.state as { pasoInicio?: unknown } | null)?.pasoInicio;
      if (esPaso(p)) setB((x) => ({ ...x, paso: p }));
    };
    window.history.replaceState({ ...(window.history.state ?? {}), pasoInicio: ultimo.current.paso }, '');
    window.addEventListener('popstate', alVolver);
    return () => window.removeEventListener('popstate', alVolver);
  }, []);

  // En el movil, el teclado no encoge la pagina: la tapa. La pantalla se ajusta al trozo que
  // de verdad se ve, para que el boton quede justo encima del teclado y no debajo.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const ajustar = () => {
      raiz.current?.style.setProperty('--i-alto', `${vv.height}px`);
      raiz.current?.style.setProperty('--i-arriba', `${vv.offsetTop}px`);
    };
    ajustar();
    vv.addEventListener('resize', ajustar);
    vv.addEventListener('scroll', ajustar);
    return () => {
      vv.removeEventListener('resize', ajustar);
      vv.removeEventListener('scroll', ajustar);
    };
  }, []);

  const preparar = useCallback(async () => {
    // Un doble toque o una vuelta de la red a la vez no pueden lanzar dos guardados.
    if (preparando.current) return;
    preparando.current = true;
    const actual = ultimo.current;
    setFase('preparando');
    setFallo('');
    setSinRed(false);
    setLista(tareasDe(actual));
    setTareas({});
    try {
      const r = await prepararSalon(actual, puerto, (t, e) => setTareas((x) => ({ ...x, [t]: e })));
      setB(r.borrador);
      if (r.fallo) {
        const desconectado = !navigator.onLine || /fetch|network/i.test(String((r.fallo.error as Error)?.message));
        setSinRed(desconectado);
        setFallo(desconectado ? 'Sin conexión. Lo tienes todo guardado aquí: seguimos en cuanto vuelva.' : mensajeDeError(r.fallo.error, 'No se ha podido guardar. Vuelve a intentarlo.'));
        return;
      }
      await alTerminar(r.borrador, r.slug, r.citasDescartadas);
    } catch (e) {
      // Pase lo que pase al cerrar, nadie se queda mirando una lista que no avanza.
      setFallo(mensajeDeError(e, 'No se ha podido terminar. Vuelve a intentarlo.'));
    } finally {
      preparando.current = false;
    }
  }, [puerto, alTerminar]);

  // Si se fue la red, se sigue solo en cuanto vuelve.
  useEffect(() => {
    if (!sinRed) return;
    const volver = () => { void preparar(); };
    window.addEventListener('online', volver);
    return () => window.removeEventListener('online', volver);
  }, [sinRed, preparar]);

  const irA = useCallback((paso: PasoId) => {
    cambiar({ paso });
    window.history.pushState({ ...(window.history.state ?? {}), pasoInicio: paso }, '');
    // La copia del servidor es para seguir en otro dispositivo: si falla, no pasa nada.
    if (!soloPaso) void puerto.guardarProgreso({ ...ultimo.current, paso }).catch(() => {});
  }, [cambiar, puerto, soloPaso]);

  const seguir = useCallback(() => {
    // Quien llama acaba de cambiar el borrador: preparar tiene que leerlo ya pintado, no
    // el de hace un instante. Por eso va despues de que React termine este evento.
    const prepararYa = () => { setTimeout(() => { void preparar(); }, 0); };
    if (soloPaso) { prepararYa(); return; }
    const siguiente = pasoSiguiente(ultimo.current.paso);
    if (siguiente) irA(siguiente);
    else prepararYa();
  }, [irA, preparar, soloPaso]);

  const atras = () => {
    const anterior = pasoAnterior(b.paso);
    if (anterior) irA(anterior);
  };

  const luego = async () => {
    setSaliendo(true);
    const actual = ultimo.current;
    if (!soloPaso && actual.salon.nombre.trim() && navigator.onLine) {
      // Lo contestado se guarda de verdad, para que la agenda de hoy ya sirva. Con un tope:
      // salir no puede quedarse esperando a una red lenta. El borrador sigue a salvo.
      const espera = new Promise<null>((ok) => setTimeout(() => ok(null), 6000));
      const r = await Promise.race([prepararSalon(actual, puerto), espera]);
      if (r) escribirLocal(carga.negocioId, r.borrador, almacen());
      await puerto.guardarProgreso(r ? r.borrador : actual).catch(() => {});
    }
    alSalir(actual);
  };

  const indice = indicePaso(b.paso);
  const Paso = COMPONENTE[b.paso];
  const saludo = carga.vuelve
    ? `Hola de nuevo${carga.nombrePila ? `, ${carga.nombrePila}` : ''}.`
    : carga.nombrePila ? `Hola, ${carga.nombrePila}.` : 'Hola.';
  const ultimoPaso = !soloPaso && indice === PASOS.length - 1;
  const textoSeguir = soloPaso ? 'Guardar' : ultimoPaso ? local('Preparar mi salón') : 'Seguir';

  return (
    <div className="i-raiz" ref={raiz}>
      <div className="i-lado">
        <header className="i-cabeza">
          {!soloPaso ? <div className="i-progreso" style={{ width: `${((indice + 1) / PASOS.length) * 100}%` }} aria-hidden="true" /> : null}
          <div className="i-cabeza-izq">
            {!soloPaso && fase === 'preguntas' && indice > 0 ? (
              <button type="button" className="i-enlace" onClick={atras}>Atrás</button>
            ) : null}
            {!soloPaso && fase === 'preguntas' ? <span className="i-cuenta">{indice + 1} de {PASOS.length}</span> : null}
          </div>
          {fase === 'preguntas' ? (
            <button type="button" className="i-enlace" onClick={luego} disabled={saliendo}>
              {soloPaso ? 'Cerrar' : saliendo ? 'Guardando…' : 'Seguir luego'}
            </button>
          ) : null}
        </header>
        <main className="i-cuerpo">
          {fase === 'preguntas' ? (
            <Paso
              key={b.paso}
              b={b}
              cambiar={cambiar}
              seguir={seguir}
              puerto={puerto}
              textoSeguir={textoSeguir}
              saludo={!soloPaso && b.paso === primerPaso.current ? saludo : undefined}
              nombrePila={carga.nombrePila}
              privacidadPendiente={carga.privacidadPendiente && !b.privacidadAceptada}
            />
          ) : (
            <div className="i-paso">
              <Titulo>{fallo ? 'Falta poco.' : local('Preparando tu salón')}</Titulo>
              <ul className="i-tareas" aria-live="polite">
                {lista.map((t) => {
                  const e = tareas[t] ?? 'esperando';
                  return (
                    <li key={t} className={`i-tarea ${e}`}>
                      <span>{NOMBRE_TAREA(t, b)}</span>
                      {e === 'en_marcha' ? <span className="i-giro" /> : e === 'hecha' ? <Marca /> : null}
                    </li>
                  );
                })}
              </ul>
              {fallo ? (
                <>
                  <p className="i-error" role="alert">{fallo}</p>
                  <div className="i-pie">
                    <div className="i-pie-fila">
                      <button type="button" className="i-boton" onClick={() => { void preparar(); }}>Reintentar</button>
                      <button type="button" className="i-enlace" onClick={() => setFase('preguntas')}>Volver</button>
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          )}
        </main>
      </div>
      <aside className="i-vista" aria-hidden="true">
        <MiniAgenda b={b} />
      </aside>
      {vista ? <span data-vista-previa={vista} hidden /> : null}
    </div>
  );
}

// La vista previa termina aqui: la agenda real necesita sesion, asi que se dibuja la
// misma de la derecha a pantalla completa y encima el panel real.
function AgendaSimulada({ vista, slug, b }: { vista: VistaPrevia; slug?: string | null; b?: Borrador }) {
  const [abierto, setAbierto] = useState(vista === 'listo' || !!slug);
  const [items, setItems] = useState<ItemFalta[]>(() => calcularFalta({
    servicios: b?.servicios.length ?? 12,
    personas: b?.personas.length ?? 3,
    personasSinHorario: 0, horarioSalon: true, nombre: true, direccion: true, telefono: true,
    enlaceActivo: true, slug: 'salon-ana',
    citas: b?.citas.length ?? 0,
    clientas: b ? b.clientasGuardadas : 0,
    conAcceso: 0, modoCompartido: false, fiscal: false, enlaceCompartido: false,
  }));
  const [borrador, setBorrador] = useState<Borrador | null>(b ?? null);

  useEffect(() => {
    if (borrador) return;
    let vivo = true;
    void (async () => {
      const m = await import('@/lib/inicio/puertoSimulado');
      const base = m.cargaSimulada('volver').borrador;
      if (vivo) setBorrador(base);
    })();
    return () => { vivo = false; };
  }, [borrador]);

  if (!borrador) return null;
  const quitar = (id: string) => setItems((x) => x.filter((i) => i.id !== id));
  return (
    <>
      <div className="i-agenda-falsa" data-vista-agenda={vista}>
        <MiniAgenda b={borrador} pie={vista === 'listo' || slug ? 'Vista previa: la agenda real sale aquí' : `Vista previa: ${vista} entra directo a la agenda, sin puesta en marcha`} />
      </div>
      {vista === 'listo' || slug ? (
        <PanelLista
          titulo={local('Tu salón está listo')}
          enlace={urlNegocio({ slug: slug ?? 'salon-ana' }, 'reservar')}
          nombreSalon={borrador.salon.nombre}
          items={items}
          abierto={abierto}
          onAbrir={() => setAbierto(true)}
          onCerrar={() => setAbierto(false)}
          onItem={(i) => quitar(i.id)}
          onCompartido={() => quitar('enlace')}
          onNoRecordar={() => setAbierto(false)}
        />
      ) : null}
    </>
  );
}

// Se lee una vez: la proxima vez que entre va a la agenda, como todo el mundo.
function vieneDeLaRed(): boolean {
  const si = sesion()?.getItem(SESION_RED) === '1';
  sesion()?.removeItem(SESION_RED);
  return si;
}

export function Inicio() {
  const router = useRouter();
  const params = useLocalSearchParams<{ paso?: string; solo?: string }>();
  const soloPaso = params.solo === '1' && esPaso(params.paso) ? params.paso : null;
  const a = useArranque(soloPaso);
  const cola = useQueryClient();
  const privacidad = usePrivacyConsent();
  const [fin, setFin] = useState<{ slug: string | null; b: Borrador } | null>(null);

  const entrar = useCallback(() => {
    const aLaRed = vieneDeLaRed();
    router.replace((aLaRed ? '/(tabs)/red' : '/(tabs)') as never);
  }, [router]);

  useEffect(() => {
    if (a.tipo === 'fuera') entrar();
  }, [a.tipo, entrar]);

  const alTerminar = useCallback(async (b: Borrador, slug: string | null, descartadas: number) => {
    if (a.tipo !== 'listo') return;
    if (a.vista) { setFin({ slug, b }); return; }
    // Se llega a la agenda con lo recien guardado, no con lo que hubiera en memoria.
    await cola.invalidateQueries();
    if (!soloPaso) {
      // Si esto no llega, la proxima vez saldria Inicio otra vez: merece un segundo intento.
      await a.puerto.terminar().catch(() => a.puerto.terminar()).catch(() => {});
      if (b.privacidadAceptada && !privacidad.accepted) await privacidad.accept().catch(() => {});
      borrarLocal(a.carga.negocioId, almacen());
      sesion()?.setItem(SESION_LISTO, JSON.stringify({ slug, descartadas }));
    }
    // Quien ha dicho «barberia» entra ya hablando de clientes y sin color ni reposos. Cambiar el
    // vocabulario pide cargar la pagina entera: cientos de textos se leyeron al abrirla.
    const cambio = await reconciliarPerfilConCuenta(a.carga.negocioId).catch(() => 'igual' as const);
    const raiz = window.location.pathname.replace(/\/inicio\/?$/, '');
    if (cambio === 'voz' && raiz !== window.location.pathname) { window.location.replace(`${raiz}${vieneDeLaRed() ? '/red' : ''}` || '/'); return; }
    entrar();
  }, [a, cola, entrar, privacidad, soloPaso]);

  const alSalir = useCallback(async (b: Borrador) => {
    if (a.tipo === 'listo' && a.vista) return;
    sesion()?.setItem(SESION_LUEGO, '1');
    // Sin esto, quien acepta en la primera pregunta y sale se encuentra la agenda tapada
    // por el muro de privacidad, que pide otra vez lo mismo.
    if (b.privacidadAceptada && !privacidad.accepted) await privacidad.accept().catch(() => {});
    await cola.invalidateQueries();
    entrar();
  }, [a, cola, entrar, privacidad]);

  const contenido = useMemo(() => {
    if (fin && a.tipo === 'listo' && a.vista) return <AgendaSimulada vista={a.vista} slug={fin.slug ?? 'salon-ana'} b={fin.b} />;
    if (a.tipo === 'simulada_agenda') return <AgendaSimulada vista={a.vista} />;
    if (a.tipo === 'listo') {
      return <Flujo carga={a.carga} puerto={a.puerto} vista={a.vista} soloPaso={soloPaso} alTerminar={alTerminar} alSalir={alSalir} />;
    }
    return <div className="i-cubierta" />;
  }, [a, alSalir, alTerminar, fin, soloPaso]);

  return contenido;
}
