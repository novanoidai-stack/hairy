// "Busca o pide algo". Una sola ventana que es a la vez buscador, lanzador de acciones y asistente.
// Se abre con Cmd/Ctrl+K o desde el buscador de la barra.
//
// Aqui solo se pinta y se obedece. Que filas se ven y que hace cada una se decide en
// lib/buscador/filas.ts, sin React; los datos llegan ya cargados de useBuscadorDatos, asi que al
// teclear no hay red. Por eso responde en milisegundos.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
// @ts-ignore react-dom no tiene @types instalado en este proyecto; createPortal existe en runtime.
import { createPortal } from 'react-dom';
import { useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { IS_DEMO_MODE } from '@/lib/supabase';
import { asistenteWriteScope, can } from '@/lib/permissions';
import type { UserProfile } from '@/lib/auth';
import { usePrivacyConsent } from '@/lib/privacyConsentContext';
import { useAvisos } from '@/lib/hooks/useAvisos';
import { consultaPanel } from '@/lib/club/useClub';
import { useBuscadorDatos, useClientasRecientes, useSenalesAhora } from '@/lib/hooks/useBuscadorDatos.web';
import { useAsistenteMecha, type Turno } from '@/lib/hooks/useAsistenteMecha.web';
import { useVozMecha } from '@/lib/hooks/useVozMecha.web';
import { useLeerEnVoz } from '@/lib/hooks/useLeerEnVoz.web';
import { ConversacionMecha } from '@/components/chispa/ConversacionMecha.web';
import { BIBLIOTECA_PROMPTS, normalizarPathname } from '@/lib/chispaPrompts';
import { lanzarCoach } from '@/lib/coachGuias';
import { CHISPA_ASK_EVENT, CHISPA_ORGANIZAR_FLAG, CHISPA_CONFIG_GUIADA_EVENT, CHISPA_WAKE_EVENT } from '@/lib/chispaBloques';
import { ajustesPermitidos, catalogoPermitido } from '@/lib/buscador/catalogo';
import { clasificarEntrada } from '@/lib/buscador/clasificar';
import { construirSecciones, type ContextoFilas, type Fila, type Intencion, type Pregunta, type Senal } from '@/lib/buscador/filas';
import { diaClave } from '@/lib/buscador/fechaHora';
import { crearIndice } from '@/lib/buscador/indice';
import { reducirImagen } from '@/lib/buscador/imagen.web';
import { interpretarOrden } from '@/lib/buscador/ordenes';
import './busca.css';
// `voz` es aqui el dictado: el vocabulario del negocio entra con otro nombre.
import { voz as vozNegocio } from '@/lib/negocio/voz';

export interface BuscaPideProps {
  perfil: UserProfile;
  profesionalEscribe: boolean;
  asistenteActivo: boolean;
  briefingActivo: boolean;
  vozId?: string;
  onAgendaChanged: () => void;
}

const ES_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
const CTRL = ES_MAC ? '⌘' : 'Ctrl';
// El alta de cita vive en la agenda: si no esta montada hay que esperarla, o el evento se pierde.
const ESPERA_AGENDA_MS = 6000;
const PASO_ESPERA_MS = 60;
const FOCABLES = 'input:not([type=file]):not([disabled]), button:not([disabled]), select:not([disabled]), a[href]';

function conParametros(ruta: string, params?: Record<string, string>): string {
  return params ? `${ruta}?${new URLSearchParams(params).toString()}` : ruta;
}

function senalAFila(s: { tipo: string; titulo: string; detalle: string; accion?: { payload: Record<string, unknown> } | null }): Senal {
  const p = s.accion?.payload as { pathname?: string; params?: Record<string, string>; destino?: string } | undefined;
  const ruta = p?.pathname ?? (p?.destino === 'bandeja' ? '/(tabs)/bandeja' : p?.destino === 'clientes' ? '/(tabs)/clientes' : '/(tabs)');
  return { clave: s.tipo, titulo: s.titulo, detalle: s.detalle, intencion: { tipo: 'ir', ruta, params: p?.params } };
}

export function BuscaPide({ perfil, profesionalEscribe, asistenteActivo, briefingActivo, vozId, onAgendaChanged }: BuscaPideProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { clienteId: clienteEnUrl } = useGlobalSearchParams<{ clienteId?: string }>();
  const { accepted, isDemo } = usePrivacyConsent();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const [sel, setSel] = useState(0);
  // Conversando, la ventana enseña los turnos; al reabrir vuelve a buscar y la conversacion queda a
  // una fila de distancia.
  const [conversando, setConversando] = useState(false);
  const [imagen, setImagen] = useState<string | null>(null);
  const [falloImagen, setFalloImagen] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());
  const entrada = useRef<HTMLInputElement>(null);
  const fichero = useRef<HTMLInputElement>(null);
  const ventana = useRef<HTMLDivElement>(null);
  const focoPrevio = useRef<HTMLElement | null>(null);
  const idBase = useId();
  const idLista = `${idBase}-lista`;

  const negocioId = perfil.negocio_id;
  const escritura = asistenteWriteScope(perfil, profesionalEscribe);
  const privacidadOk = accepted || isDemo;
  const verCaja = can(perfil, 'config.ver');
  const verTodas = can(perfil, 'agenda.ver_todas');

  const datos = useBuscadorDatos({
    negocioId,
    verClientes: privacidadOk && can(perfil, 'clientes.ver'),
    soloPropias: !verTodas,
    usuarioId: perfil.id,
    identidadProfesionalId: perfil.identidad_profesional_id,
    abierto,
  });
  const usuarioLocal = perfil.identidad_profesional_id ?? perfil.id;
  const { recientes, anotar } = useClientasRecientes(negocioId, usuarioLocal);
  const avisos = useAvisos(abierto && verCaja && privacidadOk);
  const senales = useSenalesAhora(abierto && briefingActivo && privacidadOk, verTodas ? 'all' : 'self');
  const { data: club } = useQuery({ ...consultaPanel(negocioId), enabled: abierto && !!negocioId });

  const asistente = useAsistenteMecha({
    perfilId: perfil.id,
    negocioId,
    asistenteActivo,
    alcance: escritura,
    miProfesionalId: datos.miProfesionalId,
    clientes: datos.clientes,
    citas: datos.citas,
    profesionales: datos.profesionales,
    puedeActivarAsistente: verCaja,
    onAgendaChanged,
  });
  const { enviar, reiniciar, ocupado } = asistente;
  const { leyendo, leer, parar: pararLectura } = useLeerEnVoz(vozId);

  // --- Pedir ---------------------------------------------------------------------------------------
  const cerrarRef = useRef<() => void>(() => {});
  const pedir = useCallback(async (frase: string, conImagen?: string | null) => {
    // Una pregunta cada vez: dos a la vez se mezclarian en el historial.
    if (ocupado) return;
    setTexto('');
    setImagen(null);
    setConversando(true);
    if ((await enviar(frase, { imagen: conImagen ?? null })) === 'cerrar') cerrarRef.current();
  }, [enviar, ocupado]);

  const voz = useVozMecha({ activa: asistenteActivo, abierto, ocupado, onFrase: pedir, onTexto: setTexto });

  // --- Abrir y cerrar ----------------------------------------------------------------------------
  const abrir = useCallback(() => {
    if (typeof document !== 'undefined') focoPrevio.current = document.activeElement as HTMLElement | null;
    setAhora(Date.now());
    setAbierto(true);
  }, []);

  const cerrar = useCallback(() => {
    setAbierto(false);
    setTexto('');
    setSel(0);
    setConversando(false);
    voz.terminar();
    pararLectura();
    const previo = focoPrevio.current;
    focoPrevio.current = null;
    if (previo && document.contains(previo)) setTimeout(() => previo.focus?.(), 0);
  }, [pararLectura, voz.terminar]); // eslint-disable-line react-hooks/exhaustive-deps
  cerrarRef.current = cerrar;

  useEffect(() => {
    if (abierto) setTimeout(() => entrada.current?.focus(), 0);
  }, [abierto]);

  // El atajo vive aqui y no en la barra: tiene que funcionar tambien donde no hay barra.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (abierto) cerrar(); else abrir();
      } else if (e.key === 'Escape' && abierto) {
        // Se corta aqui: si hay una cita abierta debajo, su Esc no debe saltar a la vez.
        e.preventDefault();
        e.stopPropagation();
        cerrar();
      }
    };
    document.addEventListener('keydown', tecla, true);
    return () => document.removeEventListener('keydown', tecla, true);
  }, [abierto, abrir, cerrar]);

  useEffect(() => {
    const alPreguntar = (ev: Event) => {
      const t = (ev as CustomEvent<{ texto?: string }>).detail?.texto;
      if (!t) return;
      abrir();
      void pedir(t);
    };
    const alDespertar = (ev: Event) => {
      abrir();
      voz.despertar((ev as CustomEvent<{ comando?: string | null }>).detail?.comando);
    };
    window.addEventListener('mecha-chispa-open', abrir);
    window.addEventListener(CHISPA_CONFIG_GUIADA_EVENT, abrir);
    window.addEventListener(CHISPA_ASK_EVENT, alPreguntar);
    window.addEventListener(CHISPA_WAKE_EVENT, alDespertar);
    return () => {
      window.removeEventListener('mecha-chispa-open', abrir);
      window.removeEventListener(CHISPA_CONFIG_GUIADA_EVENT, abrir);
      window.removeEventListener(CHISPA_ASK_EVENT, alPreguntar);
      window.removeEventListener(CHISPA_WAKE_EVENT, alDespertar);
    };
  }, [abrir, pedir, voz.despertar]); // eslint-disable-line react-hooks/exhaustive-deps

  // En un mostrador compartido, la conversacion de una persona no la hereda la siguiente.
  useEffect(() => { reiniciar(); setConversando(false); }, [reiniciar, usuarioLocal]);

  // Una ficha abierta desde otra pantalla (avisos, agenda) tambien cuenta como reciente.
  useEffect(() => { if (clienteEnUrl) anotar(clienteEnUrl); }, [anotar, clienteEnUrl]);

  // --- Lo que hace cada fila ---------------------------------------------------------------------
  const ir = useCallback((ruta: string, params?: Record<string, string>) => {
    cerrar();
    router.replace(conParametros(ruta, params) as never);
  }, [cerrar, router]);

  const nuevaCita = useCallback((detalle: { clienteId?: string; servicioId?: string }) => {
    cerrar();
    const lanzar = () => window.dispatchEvent(new CustomEvent('agenda-nueva-cita', { detail: detalle }));
    const agendaMontada = () => !!(window as unknown as Record<string, boolean>)[CHISPA_ORGANIZAR_FLAG];
    if (agendaMontada()) { lanzar(); return; }
    router.replace('/(tabs)' as never);
    const limite = Date.now() + ESPERA_AGENDA_MS;
    const esperar = () => {
      if (agendaMontada()) setTimeout(lanzar, PASO_ESPERA_MS);
      else if (Date.now() < limite) setTimeout(esperar, PASO_ESPERA_MS);
    };
    esperar();
  }, [cerrar, router]);

  const obedecer = (i: Intencion) => {
    switch (i.tipo) {
      case 'abrir-clienta':
        anotar(i.id);
        ir('/(tabs)/clientes', { clienteId: i.id });
        return;
      case 'abrir-cita':
        if (i.cita.cliente_id) anotar(i.cita.cliente_id);
        ir('/(tabs)', { cita: i.cita.id, fecha: diaClave(new Date(i.cita.inicio)) });
        return;
      case 'nueva-cita': nuevaCita({ clienteId: i.clienteId, servicioId: i.servicioId }); return;
      case 'ir': ir(i.ruta, i.params); return;
      case 'pedir': void pedir(i.frase, imagen); return;
      case 'seguir-conversacion': setConversando(true); return;
      case 'hacer':
        if (i.hacer === 'ensenar-pantalla') { cerrar(); lanzarCoach(); return; }
        // Bloquear y dar de alta se hacen aqui mismo: dos campos no merecen cambiar de pantalla.
        setTexto('');
        setConversando(true);
        if (i.hacer === 'bloquear') asistente.abrirBloqueo();
        if (i.hacer === 'anadir-clienta') asistente.abrirAltaClienta(i.nombre, i.telefono);
        return;
      default:
    }
  };

  const ejecutar = (f: Fila, conModificador: boolean) => obedecer(conModificador && f.conModificador ? f.conModificador : f.intencion);

  // --- Filas -------------------------------------------------------------------------------------
  const permisos = useMemo(
    () => ({ profile: perfil, demo: IS_DEMO_MODE, puedeEscribirAgenda: escritura !== 'none', club: !!club }),
    [perfil, escritura, club],
  );
  const catalogo = useMemo(() => catalogoPermitido(permisos), [permisos]);
  const indice = useMemo(() => crearIndice({
    clientes: datos.clientes, servicios: datos.servicios, profesionales: datos.profesionales, citas: datos.citas, catalogo,
  }), [datos.clientes, datos.servicios, datos.profesionales, datos.citas, catalogo]);

  // Primero las preguntas de la pantalla en la que se esta.
  const pagina = normalizarPathname(pathname);
  const preguntas = useMemo((): Pregunta[] => BIBLIOTECA_PROMPTS
    .filter((p) => !p.soloGestor || verCaja)
    .sort((a, b) => Number(!!b.paginas?.includes(pagina)) - Number(!!a.paginas?.includes(pagina)))
    .map((p) => ({ id: p.id, titulo: p.label, detalle: p.descripcion, frase: p.prompt })), [pagina, verCaja]);

  const cobros = useMemo(() => {
    const grupo = verCaja ? avisos.items.find((a) => a.id === 'cobros_pendientes_grupo') : undefined;
    if (!grupo?.subItems?.length) return null;
    return { total: grupo.subItems.length, nombres: grupo.subItems.map((s) => s.titulo.replace(' — ', ' · ')) };
  }, [avisos.items, verCaja]);

  const clasificacion = useMemo(() => clasificarEntrada(texto), [texto]);
  const ordenLocal = useMemo(
    () => escritura !== 'none' && clasificacion.tipo === 'frase' && !!interpretarOrden(texto, new Date()),
    [clasificacion.tipo, escritura, texto],
  );
  const ultimoTurno = asistente.turnos[asistente.turnos.length - 1];

  const contexto = useMemo((): ContextoFilas => ({
    indice,
    catalogo,
    ahora,
    conversando,
    conversacion: ultimoTurno ? (ultimoTurno.pregunta || asistente.turnos.find((t) => t.pregunta)?.pregunta || '') : null,
    asistenteActivo,
    ordenLocal,
    puedeAjustes: verCaja,
    recientes,
    cobros,
    senales: senales.map(senalAFila),
    preguntas,
    ajustes: (q, hay) => ajustesPermitidos(q, permisos, hay),
  }), [ahora, asistente.turnos, asistenteActivo, catalogo, cobros, conversando, indice, ordenLocal, permisos, preguntas, recientes, senales, ultimoTurno, verCaja]);

  const secciones = useMemo(() => construirSecciones(texto, contexto), [contexto, texto]);
  const filas = useMemo(() => secciones.flatMap((s) => s.filas), [secciones]);
  useEffect(() => { setSel(0); }, [texto]);
  const seleccionada = filas[Math.min(sel, Math.max(filas.length - 1, 0))];
  const idFila = (f: Fila) => `${idBase}-${f.clave}`;
  const idTurno = (t: Turno) => `${idBase}-turno-${t.id}`;

  useEffect(() => {
    if (!abierto || !seleccionada) return;
    document.getElementById(idFila(seleccionada))?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, seleccionada?.clave]);

  // La respuesta se lee desde el principio de la pregunta, no desde el final.
  useEffect(() => {
    if (!conversando || !ultimoTurno) return;
    document.getElementById(idTurno(ultimoTurno))?.scrollIntoView({ block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversando, ultimoTurno?.id, ultimoTurno?.pensando]);

  // --- Teclado -----------------------------------------------------------------------------------
  const alTeclear = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (filas.length === 0) return;
      const paso = e.key === 'ArrowDown' ? 1 : -1;
      setSel((i) => (Math.min(i, filas.length - 1) + paso + filas.length) % filas.length);
      return;
    }
    // Intro durante una composicion (acentos muertos, teclados moviles) no es enviar.
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    voz.alEscribir();
    const mod = e.metaKey || e.ctrlKey;
    // Una escritura nunca se confirma con un Intro suelto: un doble toque no puede mover una cita.
    if (mod && !texto.trim() && asistente.pendiente) { void asistente.confirmar(asistente.pendiente.id); return; }
    if (imagen) { void pedir(texto, imagen); return; }
    if (seleccionada) ejecutar(seleccionada, mod);
  };

  // Mantiene el foco dentro de la ventana mientras esta abierta.
  const alTabular = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !ventana.current) return;
    const focables = Array.from(ventana.current.querySelectorAll<HTMLElement>(FOCABLES));
    if (focables.length === 0) return;
    const primero = focables[0];
    const ultimo = focables[focables.length - 1];
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  };

  const adjuntar = async (f: File | null | undefined) => {
    if (!f || !asistenteActivo) return;
    setFalloImagen(false);
    try {
      setImagen(await reducirImagen(f));
    } catch {
      setFalloImagen(true);
    }
    entrada.current?.focus();
  };

  const alPegar = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const f = Array.from(e.clipboardData.files).find((x) => x.type.startsWith('image/'));
    if (!f) return;
    e.preventDefault();
    void adjuntar(f);
  };

  if (typeof document === 'undefined' || !document.body || !abierto) return null;

  const aviso = voz.error
    ?? (falloImagen ? 'No se ha podido leer esa imagen. Prueba con otra.' : null)
    ?? (voz.estado === 'transcribiendo' ? 'Pasando tu voz a texto…' : null)
    ?? (voz.estado === 'escuchando' ? (voz.parcial || 'Te escucho…') : null)
    ?? (datos.fallo ? vozNegocio('No se han podido cargar tus clientas. Comprueba la conexión.', 'No se han podido cargar tus clientes. Comprueba la conexión.') : null)
    ?? (datos.cargando && texto.trim() ? vozNegocio('Cargando tus clientas…', 'Cargando tus clientes…') : null);
  const esClienta = seleccionada?.conModificador?.tipo === 'nueva-cita';
  const nada = filas.length === 0 && clasificacion.tipo !== 'vacio' && !conversando;

  return createPortal(
    <div className="m-bp-velo" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <div ref={ventana} className="m-bp" role="dialog" aria-modal="true" aria-label="Busca o pide algo" onKeyDown={alTabular}>
        <div className="m-bp-entrada">
          <Ionicons name="search-outline" size={18} color="var(--m-tinta-2)" />
          <input
            ref={entrada}
            type="text"
            role="combobox"
            aria-expanded={filas.length > 0}
            aria-controls={idLista}
            aria-autocomplete="list"
            aria-activedescendant={seleccionada ? idFila(seleccionada) : undefined}
            aria-label="Busca o pide algo"
            placeholder={conversando ? 'Sigue pidiendo o busca algo' : 'Busca o pide algo'}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint={conversando ? 'send' : 'go'}
            value={texto}
            onChange={(e) => { setTexto(e.target.value); voz.alEscribir(); }}
            onKeyDown={alTeclear}
            onPaste={alPegar}
          />
          {asistenteActivo ? (
            <>
              <input
                ref={fichero}
                type="file"
                accept="image/*"
                hidden
                aria-hidden="true"
                tabIndex={-1}
                onChange={(e) => { void adjuntar(e.target.files?.[0]); e.target.value = ''; }}
              />
              <button type="button" className="m-bp-boton" aria-label="Adjuntar una imagen" onClick={() => fichero.current?.click()}>
                <Ionicons name="image-outline" size={19} color="var(--m-tinta-2)" />
              </button>
              <button
                type="button"
                className="m-bp-boton"
                aria-label={voz.estado === 'escuchando' ? 'Terminar y enviar' : 'Dictar'}
                aria-pressed={voz.estado === 'escuchando'}
                disabled={voz.estado === 'transcribiendo'}
                onClick={voz.pulsarMicro}
              >
                <Ionicons name="mic-outline" size={19} color={voz.estado === 'escuchando' ? 'var(--m-acento)' : 'var(--m-tinta-2)'} />
              </button>
            </>
          ) : null}
          <button type="button" className="m-bp-cancelar" onClick={cerrar}>{conversando ? 'Cerrar' : 'Cancelar'}</button>
          {voz.estado === 'escuchando' ? <span className="m-bp-nivel" style={{ transform: `scaleX(${Math.min(1, 0.08 + voz.nivel * 4)})` }} aria-hidden="true" /> : null}
        </div>

        {aviso ? <div className={`m-bp-aviso${voz.error || falloImagen || datos.fallo ? ' error' : ''}`} role="status">{aviso}</div> : null}
        {imagen ? (
          <div className="m-bp-adjunto">
            <img src={imagen} alt="Imagen adjunta" />
            <span>Imagen lista. Dime qué quieres saber o pulsa Intro.</span>
            <button type="button" onClick={() => setImagen(null)}>Quitar</button>
          </div>
        ) : null}

        <div className="m-bp-cuerpo">
          <div className={`m-bp-lista${conversando ? ' fija' : ''}`} id={idLista} role="listbox" aria-label="Resultados" hidden={conversando && filas.length === 0}>
            {secciones.map((s) => (
              <div key={s.id} role="group" aria-label={s.titulo}>
                {s.titulo ? <div className="m-bp-grupo" role="presentation">{s.titulo}</div> : null}
                {s.filas.map((f) => (
                  <div
                    key={f.clave}
                    id={idFila(f)}
                    role="option"
                    aria-selected={f === seleccionada}
                    className={`m-bp-fila${f.pedir ? ' pedir' : ''}`}
                    onMouseMove={() => { const i = filas.indexOf(f); if (i !== sel) setSel(i); }}
                    onClick={(e) => ejecutar(f, e.metaKey || e.ctrlKey)}
                  >
                    <span className="m-bp-fila-texto">
                      <span className="m-bp-titulo">{f.titulo}</span>
                      {f.detalle ? <span className="m-bp-detalle">{f.detalle}</span> : null}
                    </span>
                    {f.pista ? <span className="m-bp-pista">{f.pista}</span> : null}
                  </div>
                ))}
              </div>
            ))}
            {nada ? <div className="m-bp-nada">Nada con «{texto.trim()}». Prueba con el teléfono o con otra palabra.</div> : null}
          </div>
          <div className="m-bp-oculto" role="status">{clasificacion.tipo === 'vacio' ? '' : `${filas.length} ${filas.length === 1 ? 'resultado' : 'resultados'}`}</div>

          {conversando ? (
            <ConversacionMecha
              turnos={asistente.turnos}
              respuestas={asistente.respuestas}
              puedeEscuchar={asistenteActivo}
              leyendo={leyendo}
              idTurno={idTurno}
              onConfirmar={asistente.confirmar}
              onCancelar={asistente.cancelar}
              onDeshacer={asistente.deshacer}
              onResponder={asistente.responder}
              onEscuchar={leer}
              onParar={pararLectura}
              onNavegar={cerrar}
            />
          ) : null}
        </div>

        {conversando ? (
          <div className="m-bp-pie">
            <button type="button" onClick={() => { reiniciar(); setConversando(false); entrada.current?.focus(); }}>Empezar de nuevo</button>
            {asistenteActivo ? <button type="button" aria-pressed={voz.manosLibres} onClick={voz.alternarManosLibres}>Manos libres</button> : null}
            <span className="m-bp-pie-hueco" />
            {asistente.pendiente ? <span className="solo-teclado" aria-hidden="true"><kbd>{CTRL} ↵</kbd> confirmar</span> : null}
            <span className="solo-teclado" aria-hidden="true"><kbd>esc</kbd> cerrar</span>
          </div>
        ) : (
          <div className="m-bp-pie teclas" aria-hidden="true">
            <span><kbd>↑↓</kbd> moverte</span>
            <span><kbd>↵</kbd> {seleccionada?.pedir ? 'pedir' : 'abrir'}</span>
            {esClienta ? <span><kbd>{CTRL} ↵</kbd> nueva cita</span> : null}
            <span className="m-bp-pie-hueco" />
            <span><kbd>esc</kbd> cerrar</span>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export default BuscaPide;
