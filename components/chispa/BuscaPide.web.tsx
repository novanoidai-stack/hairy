// "Busca o pide algo". Una sola ventana que es a la vez buscador, lanzador de acciones y asistente.
// Sustituye al panel de chat con mascota: se abre con Cmd/Ctrl+K o desde el buscador de la barra.
//
// Lo que se decide aqui es solo la presentacion. Buscar, clasificar y filtrar por permisos son
// funciones puras de lib/buscador; los datos llegan ya cargados de useBuscadorDatos, asi que al
// teclear no hay red. Por eso responde en milisegundos.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
// @ts-ignore react-dom no tiene @types instalado en este proyecto; createPortal existe en runtime.
import { createPortal } from 'react-dom';
import { usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { IS_DEMO_MODE } from '@/lib/supabase';
import { BIBLIOTECA_PROMPTS, normalizarPathname } from '@/lib/chispaPrompts';
import { cargarClientesRecuperar, cargarNoShowInminente, cargarSenalesOperativas, type BriefingSignal } from '@/lib/briefing';
import { asistenteWriteScope, can } from '@/lib/permissions';
import type { UserProfile } from '@/lib/auth';
import { usePrivacyConsent } from '@/lib/privacyConsentContext';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { useAvisos } from '@/lib/hooks/useAvisos';
import { useBuscadorDatos, useClientasRecientes } from '@/lib/hooks/useBuscadorDatos.web';
import { useAsistenteMecha, type Turno } from '@/lib/hooks/useAsistenteMecha.web';
import { useChispaVoz } from '@/lib/hooks/useChispaVoz.web';
import { useChispaWakeWord } from '@/lib/hooks/useChispaWakeWord.web';
import { useLeerEnVoz } from '@/lib/hooks/useLeerEnVoz.web';
import { BloqueRenderer } from '@/components/chispa/BloqueRenderer.web';
import { CHISPA_ASK_EVENT, CHISPA_ORGANIZAR_FLAG, CHISPA_CONFIG_GUIADA_EVENT, CHISPA_WAKE_EVENT } from '@/lib/chispaBloques';
import { lanzarCoach } from '@/lib/coachGuias';
import { catalogoPermitido, type Destino, type EntradaCatalogo } from '@/lib/buscador/catalogo';
import { clasificarEntrada, leerDirecta } from '@/lib/buscador/clasificar';
import { interpretarOrden } from '@/lib/buscador/ordenes';
import { normalizar, palabras, puntuar } from '@/lib/buscador/texto';
import { formatearTelefono } from '@/lib/buscador/telefono';
import { buscar, citaPorCobrar, crearIndice, euros, fechaCorta, siguienteCita, type CitaBusqueda, type Resultado } from '@/lib/buscador/indice';
import './busca.css';

type Fila = {
  clave: string;
  titulo: string;
  detalle?: string;
  pista?: string;
  pedir?: boolean;
  ejecutar: (conModificador: boolean) => void;
};
type Seccion = { id: string; titulo?: string; filas: Fila[] };

export interface BuscaPideProps {
  perfil: UserProfile;
  profesionalEscribe: boolean;
  asistenteActivo: boolean;
  briefingActivo: boolean;
  vozId?: string;
  onAgendaChanged: () => void;
}

const ANCHO_ESCRITORIO = 1024;
const MANOS_LIBRES_CLAVE = 'mecha-chispa-modo-conversacion';
// Lado mayor de una foto adjunta. Una foto de movil pesa megas y al modelo le da igual.
const LADO_IMAGEN = 1600;

function reducirImagen(fichero: File): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onerror = () => rechazar(lector.error);
    lector.onload = () => {
      const img = new Image();
      img.onerror = () => resolver(String(lector.result));
      img.onload = () => {
        const escala = Math.min(1, LADO_IMAGEN / Math.max(img.width, img.height));
        if (escala === 1) { resolver(String(lector.result)); return; }
        const lienzo = document.createElement('canvas');
        lienzo.width = Math.round(img.width * escala);
        lienzo.height = Math.round(img.height * escala);
        lienzo.getContext('2d')?.drawImage(img, 0, 0, lienzo.width, lienzo.height);
        resolver(lienzo.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(lector.result);
    };
    lector.readAsDataURL(fichero);
  });
}
const ES_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');

function diaLocal(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function conParametros(ruta: string, params?: Record<string, string>): string {
  if (!params) return ruta;
  return `${ruta}?${new URLSearchParams(params).toString()}`;
}

function duracion(activa?: number | null, espera?: number | null): string {
  const m = Number(activa ?? 0) + Number(espera ?? 0);
  return m > 0 ? `${m} min` : '';
}

export function BuscaPide({ perfil, profesionalEscribe, asistenteActivo, briefingActivo, vozId, onAgendaChanged }: BuscaPideProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { width } = useResponsive();
  const { accepted, isDemo } = usePrivacyConsent();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const [sel, setSel] = useState(0);
  // En conversacion la ventana enseña los turnos; al reabrir vuelve a buscar y la conversacion queda
  // a una fila de distancia.
  const [charlando, setCharlando] = useState(false);
  const [imagen, setImagen] = useState<string | null>(null);
  const [senales, setSenales] = useState<BriefingSignal[]>([]);
  const [manosLibres, setManosLibresEstado] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const fichero = useRef<HTMLInputElement>(null);
  const cuerpo = useRef<HTMLDivElement>(null);
  const ventana = useRef<HTMLDivElement>(null);
  const focoPrevio = useRef<HTMLElement | null>(null);
  const idBase = useId();
  const idLista = `${idBase}-lista`;

  const negocioId = perfil.negocio_id;
  const escritura = asistenteWriteScope(perfil, profesionalEscribe);
  const verClientes = (accepted || isDemo) && can(perfil, 'clientes.ver');
  const verCaja = can(perfil, 'config.ver');

  const datos = useBuscadorDatos({
    negocioId,
    verClientes,
    soloPropias: !can(perfil, 'agenda.ver_todas'),
    usuarioId: perfil.id,
    identidadProfesionalId: perfil.identidad_profesional_id,
    abierto,
  });
  const usuarioLocal = perfil.identidad_profesional_id ?? perfil.id;
  const { recientes, anotar } = useClientasRecientes(negocioId, usuarioLocal);
  const avisos = useAvisos(abierto && verCaja && (accepted || isDemo));

  const asistente = useAsistenteMecha({
    perfilId: perfil.id,
    negocioId,
    asistenteActivo,
    alcance: escritura,
    miProfesionalId: datos.miProfesionalId,
    clientes: datos.clientes,
    citas: datos.citas,
    profesionales: datos.profesionales,
    puedeActivarAsistente: can(perfil, 'config.ver'),
    onAgendaChanged,
  });
  const voz = useChispaVoz();
  const { leyendo, leer, parar: pararLectura } = useLeerEnVoz(vozId);
  // Sesion abierta con "Hola Mecha": encadena turnos aunque manos libres este apagado.
  const sesionVoz = useRef(false);
  const ultimoPorVoz = useRef(false);
  useChispaWakeWord(asistenteActivo && !IS_DEMO_MODE);

  useEffect(() => {
    try { setManosLibresEstado(localStorage.getItem(MANOS_LIBRES_CLAVE) === '1'); } catch { /* no critico */ }
  }, []);

  // En un mostrador compartido, la conversacion de una persona no la hereda la siguiente.
  const { reiniciar } = asistente;
  useEffect(() => { reiniciar(); setCharlando(false); }, [reiniciar, usuarioLocal]);
  const alternarManosLibres = () => {
    setManosLibresEstado((v) => {
      try { localStorage.setItem(MANOS_LIBRES_CLAVE, v ? '0' : '1'); } catch { /* no critico */ }
      return !v;
    });
  };

  const catalogo = useMemo(
    () => catalogoPermitido({ profile: perfil, demo: IS_DEMO_MODE, puedeEscribirAgenda: escritura !== 'none' }),
    [perfil, escritura],
  );
  const indice = useMemo(() => crearIndice({
    clientes: datos.clientes, servicios: datos.servicios, profesionales: datos.profesionales,
    citas: datos.citas, catalogo,
  }), [datos.clientes, datos.servicios, datos.profesionales, datos.citas, catalogo]);

  // --- Abrir y cerrar ----------------------------------------------------------------------------
  const abrir = useCallback(() => {
    if (typeof document !== 'undefined') focoPrevio.current = document.activeElement as HTMLElement | null;
    setAbierto(true);
  }, []);

  const cerrar = useCallback(() => {
    setAbierto(false);
    setTexto('');
    setSel(0);
    setCharlando(false);
    sesionVoz.current = false;
    voz.detenerEscucha();
    pararLectura();
    const previo = focoPrevio.current;
    focoPrevio.current = null;
    if (previo && document.contains(previo)) setTimeout(() => previo.focus?.(), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pararLectura]);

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

  // --- Pedir ---------------------------------------------------------------------------------------
  const pedir = useCallback(async (frase: string, conImagen?: string | null) => {
    // Una pregunta cada vez: dos a la vez se mezclarian en el historial.
    if (asistente.ocupado) return;
    setTexto('');
    setImagen(null);
    setCharlando(true);
    const r = await asistente.enviar(frase, { imagen: conImagen ?? null });
    if (r === 'cerrar') cerrar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asistente.enviar, asistente.ocupado, cerrar]);

  const iniciarTurnoVoz = useCallback(() => {
    if (voz.estado !== 'inactivo') return;
    void voz.iniciarEscucha((oido: string) => {
      const t = oido.trim();
      if (!t) return;
      ultimoPorVoz.current = true;
      // Dictar un nombre es buscar; dictar una frase, o estar en manos libres, es pedir.
      if (sesionVoz.current || manosLibres || clasificarEntrada(t).tipo === 'frase') void pedir(t);
      else setTexto(t);
    });
  }, [manosLibres, pedir, voz]);

  // Manos libres: al llegar la respuesta a un turno hablado, el microfono se reabre solo. Solo tras
  // hablar: escribir una pregunta no puede abrir el microfono de sopeton.
  const ocupadoAntes = useRef(false);
  useEffect(() => {
    const antes = ocupadoAntes.current;
    ocupadoAntes.current = asistente.ocupado;
    if (antes && !asistente.ocupado && abierto && ultimoPorVoz.current && (manosLibres || sesionVoz.current)) {
      const t = setTimeout(() => iniciarTurnoVoz(), 500);
      return () => clearTimeout(t);
    }
  }, [abierto, asistente.ocupado, iniciarTurnoVoz, manosLibres]);

  useEffect(() => {
    const alPedirAbrir = () => abrir();
    const alPreguntar = (ev: Event) => {
      const t = (ev as CustomEvent<{ texto?: string }>).detail?.texto;
      if (!t) return;
      abrir();
      void pedir(t);
    };
    const alDespertar = (ev: Event) => {
      const comando = (ev as CustomEvent<{ comando?: string | null }>).detail?.comando;
      abrir();
      sesionVoz.current = true;
      ultimoPorVoz.current = true;
      if (comando) void pedir(comando);
      else setTimeout(() => iniciarTurnoVoz(), 400);
    };
    window.addEventListener('mecha-chispa-open', alPedirAbrir);
    window.addEventListener(CHISPA_CONFIG_GUIADA_EVENT, alPedirAbrir);
    window.addEventListener(CHISPA_ASK_EVENT, alPreguntar);
    window.addEventListener(CHISPA_WAKE_EVENT, alDespertar);
    return () => {
      window.removeEventListener('mecha-chispa-open', alPedirAbrir);
      window.removeEventListener(CHISPA_CONFIG_GUIADA_EVENT, alPedirAbrir);
      window.removeEventListener(CHISPA_ASK_EVENT, alPreguntar);
      window.removeEventListener(CHISPA_WAKE_EVENT, alDespertar);
    };
  }, [abrir, iniciarTurnoVoz, pedir]);

  // Lo que antes era el briefing del panel: avisos operativos, sin IA. Se pide al abrir, no al cargar.
  useEffect(() => {
    if (!abierto || !briefingActivo || !(accepted || isDemo)) return;
    let cancelado = false;
    const alcance: 'all' | 'self' = can(perfil, 'agenda.ver_todas') ? 'all' : 'self';
    void Promise.all([cargarSenalesOperativas(alcance), cargarNoShowInminente(alcance), cargarClientesRecuperar(alcance)])
      .then(([operativas, ausencias, recuperar]) => {
        if (cancelado) return;
        setSenales([...operativas.filter((s) => s.count > 0), ...(ausencias ? [ausencias] : []), ...(recuperar ? [recuperar] : [])]);
      });
    return () => { cancelado = true; };
  }, [abierto, accepted, briefingActivo, isDemo, perfil]);

  // --- Lo que hace cada fila ---------------------------------------------------------------------
  const ir = useCallback((ruta: string, params?: Record<string, string>) => {
    cerrar();
    router.replace(conParametros(ruta, params) as never);
  }, [cerrar, router]);

  // El alta de cita vive en la agenda. Si no estamos en ella hay que esperar a que monte, o el
  // evento se perderia: la bandera la pone la propia agenda al montarse.
  const nuevaCita = useCallback((detalle: { clienteId?: string; servicioId?: string; profId?: string }) => {
    cerrar();
    const lanzar = () => window.dispatchEvent(new CustomEvent('agenda-nueva-cita', { detail: detalle }));
    const agendaMontada = () => !!(window as unknown as Record<string, boolean>)[CHISPA_ORGANIZAR_FLAG];
    if (agendaMontada()) { lanzar(); return; }
    router.replace('/(tabs)' as never);
    const limite = Date.now() + 6000;
    const esperar = () => {
      if (agendaMontada()) setTimeout(lanzar, 50);
      else if (Date.now() < limite) setTimeout(esperar, 60);
    };
    esperar();
  }, [cerrar, router]);

  const abrirClienta = useCallback((id: string) => {
    anotar(id);
    ir('/(tabs)/clientes', { clienteId: id });
  }, [anotar, ir]);

  const abrirCita = useCallback((c: CitaBusqueda) => {
    if (c.cliente_id) anotar(c.cliente_id);
    ir('/(tabs)', { cita: c.id, fecha: diaLocal(c.inicio) });
  }, [anotar, ir]);

  const irDestino = useCallback((d: Destino) => {
    if ('ruta' in d) { ir(d.ruta, d.params); return; }
    if (d.hacer === 'nueva-cita') { nuevaCita({}); return; }
    if (d.hacer === 'ensenar-pantalla') { cerrar(); setTimeout(() => lanzarCoach(), 60); return; }
    // Bloquear y dar de alta se hacen aqui mismo: dos campos no merecen cambiar de pantalla.
    setTexto('');
    setCharlando(true);
    if (d.hacer === 'anadir-clienta') asistente.abrirAltaClienta();
    if (d.hacer === 'bloquear') asistente.abrirBloqueo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asistente.abrirAltaClienta, asistente.abrirBloqueo, cerrar, ir, nuevaCita]);

  // --- Filas -------------------------------------------------------------------------------------
  const filaCita = useCallback((c: CitaBusqueda, clave = `cita-${c.id}`): Fila => {
    const nombre = c.cliente_id ? indice.clientePorId.get(c.cliente_id)?.nombre : null;
    const servicio = c.servicio_id ? indice.servicioPorId.get(c.servicio_id)?.nombre : null;
    const pro = c.profesional_id ? indice.profesionalPorId.get(c.profesional_id)?.nombre : null;
    return {
      clave,
      titulo: [nombre || 'Sin clienta', servicio].filter(Boolean).join(' · '),
      detalle: [fechaCorta(c.inicio), pro ? `con ${pro}` : ''].filter(Boolean).join(' · '),
      pista: 'Abrir',
      ejecutar: () => abrirCita(c),
    };
  }, [abrirCita, indice]);

  const filaEntrada = useCallback((e: EntradaCatalogo): Fila => ({
    clave: e.id, titulo: e.titulo, detalle: e.detalle, pista: 'Abrir', ejecutar: () => irDestino(e.destino),
  }), [irDestino]);

  const filaResultado = useCallback((r: Resultado): Fila => {
    if (r.tipo === 'clienta') {
      const proxima = siguienteCita(datos.citas.filter((c) => c.cliente_id === r.id));
      return {
        clave: `clienta-${r.id}`,
        titulo: r.cliente.nombre || 'Sin nombre',
        detalle: [r.telefono, proxima ? fechaCorta(proxima.inicio) : ''].filter(Boolean).join(' · '),
        pista: 'Abrir ficha',
        ejecutar: (mod) => (mod ? nuevaCita({ clienteId: r.id }) : abrirClienta(r.id)),
      };
    }
    if (r.tipo === 'cita') return filaCita(r.cita);
    if (r.tipo === 'servicio') {
      const s = r.servicio;
      return {
        clave: `servicio-${s.id}`,
        titulo: s.nombre,
        detalle: [duracion(s.duracion_activa_min, s.duracion_espera_min), s.precio != null ? euros(s.precio) : ''].filter(Boolean).join(' · '),
        pista: 'Nueva cita',
        ejecutar: () => nuevaCita({ servicioId: s.id }),
      };
    }
    return filaEntrada(r.entrada);
  }, [abrirClienta, datos.citas, filaCita, filaEntrada, nuevaCita]);

  // La biblioteca de preguntas ya no es una pantalla de chips: son filas que se buscan como lo demas.
  const pagina = normalizarPathname(pathname);
  const sugerencias = useMemo((): Fila[] => {
    if (!asistenteActivo) return [];
    const gestor = can(perfil, 'config.ver');
    return BIBLIOTECA_PROMPTS
      .filter((p) => !p.soloGestor || gestor)
      .sort((a, b) => Number(!!b.paginas?.includes(pagina)) - Number(!!a.paginas?.includes(pagina)))
      .map((p): Fila => ({ clave: `prompt-${p.id}`, titulo: p.label, detalle: p.descripcion.replace(/Chispa/g, 'Mecha'), pista: 'Pedir', ejecutar: () => { void pedir(p.prompt); } }));
  }, [asistenteActivo, pagina, pedir, perfil]);

  // Sin nada escrito: lo que hace falta ahora mismo.
  const seccionesAhora = useMemo((): Seccion[] => {
    const ahora: Fila[] = [];
    const siguiente = siguienteCita(datos.citas);
    if (siguiente) ahora.push({ ...filaCita(siguiente, 'ahora-siguiente'), detalle: `Siguiente cita · ${filaCita(siguiente).detalle}` });
    const cobros = verCaja ? avisos.items.find((a) => a.id === 'cobros_pendientes_grupo') : undefined;
    if (cobros) {
      const n = cobros.subItems?.length ?? 0;
      ahora.push({
        clave: 'ahora-cobros',
        titulo: n === 1 ? '1 cobro pendiente' : `${n} cobros pendientes`,
        detalle: cobros.subItems?.slice(0, 2).map((s) => s.titulo.replace(' — ', ' · ')).join(', '),
        pista: 'Ir a Caja',
        ejecutar: () => ir('/(tabs)/caja'),
      });
    }
    for (const s of senales.slice(0, 2)) {
      ahora.push({
        clave: `senal-${s.tipo}`,
        titulo: s.titulo.replace(/manana/g, 'mañana'),
        detalle: s.detalle,
        pista: 'Abrir',
        ejecutar: () => {
          const p = s.accion?.payload as { pathname?: string; params?: Record<string, string>; destino?: string } | undefined;
          if (p?.pathname) ir(p.pathname, p.params);
          else ir(p?.destino === 'bandeja' ? '/(tabs)/bandeja' : p?.destino === 'clientes' ? '/(tabs)/clientes' : '/(tabs)');
        },
      });
    }
    const ultimas = recientes
      .map((id) => indice.clientePorId.get(id))
      .filter((c): c is NonNullable<typeof c> => !!c)
      .slice(0, 3)
      .map((c): Fila => ({
        clave: `reciente-${c.id}`,
        titulo: c.nombre || 'Sin nombre',
        detalle: formatearTelefono(c.telefono),
        pista: 'Abrir ficha',
        ejecutar: (mod) => (mod ? nuevaCita({ clienteId: c.id }) : abrirClienta(c.id)),
      }));
    const hacer = catalogo.filter((e) => e.tipo === 'accion' && e.id !== 'ensenar' && e.id !== 'abrir-caja').map(filaEntrada);
    const seguir: Fila[] = asistente.turnos.length > 0
      ? [{ clave: 'seguir-charla', titulo: 'Volver a la conversación', detalle: asistente.turnos[asistente.turnos.length - 1].pregunta || undefined, pista: 'Abrir', ejecutar: () => setCharlando(true) }]
      : [];
    const secciones: Seccion[] = [
      { id: 'seguir', filas: seguir },
      { id: 'ahora', titulo: 'Ahora', filas: ahora },
      { id: 'recientes', titulo: 'Últimas clientas', filas: ultimas },
      { id: 'hacer', titulo: 'Hacer', filas: hacer },
      { id: 'pedir', titulo: 'Puedes pedir', filas: sugerencias.slice(0, 3) },
    ];
    return secciones.filter((s) => s.filas.length > 0);
  }, [abrirClienta, asistente.turnos, avisos.items, catalogo, datos.citas, filaCita, filaEntrada, indice, ir, nuevaCita, recientes, senales, sugerencias, verCaja]);

  const clasificacion = useMemo(() => clasificarEntrada(texto), [texto]);

  // Una orden que se resuelve aqui no necesita el addon; una pregunta abierta, si.
  const ordenLocal = useMemo(
    () => (escritura !== 'none' && clasificacion.tipo === 'frase' ? interpretarOrden(texto, new Date()) : null),
    [clasificacion.tipo, escritura, texto],
  );

  const secciones = useMemo((): Seccion[] => {
    if (clasificacion.tipo === 'vacio') return charlando ? [] : seccionesAhora;
    const directa = leerDirecta(texto);
    // "ir a caja" busca "caja" solo entre lo que se puede abrir.
    if (directa?.verbo === 'ir') {
      return buscar(indice, directa.resto)
        .filter((g) => g.id === 'ir' || g.id === 'ajustes' || g.id === 'hacer')
        .map((g) => ({ id: g.id, titulo: g.titulo, filas: g.filas.map(filaResultado) }));
    }
    // "cobrar a Marta" y "nueva cita para Marta": la accion ya lleva puesta a la clienta.
    const permitida = directa && catalogo.some((e) => e.id === (directa.verbo === 'cobrar' ? 'cobrar' : 'nueva-cita'));
    if (directa && permitida) {
      const clientas = buscar(indice, directa.resto).find((g) => g.id === 'clientas')?.filas ?? [];
      const filasDirectas = clientas.flatMap((r): Fila[] => {
        if (r.tipo !== 'clienta') return [];
        const nombre = r.cliente.nombre || 'Sin nombre';
        if (directa.verbo === 'nueva-cita') {
          return [{ clave: `directa-${r.id}`, titulo: `Nueva cita para ${nombre}`, detalle: r.telefono, pista: 'Abrir', ejecutar: () => nuevaCita({ clienteId: r.id }) }];
        }
        const cita = citaPorCobrar(datos.citas, r.id);
        return [{
          clave: `directa-${r.id}`,
          titulo: `Cobrar a ${nombre}`,
          detalle: cita ? filaCita(cita).titulo.split(' · ').slice(1).join(' · ') || fechaCorta(cita.inicio) : 'Sin citas por cobrar: ir a Caja',
          pista: 'Abrir',
          // La cita lleva su cobro como accion principal, con el importe y la senal ya calculados.
          ejecutar: () => (cita ? abrirCita(cita) : ir('/(tabs)/caja')),
        }];
      });
      if (filasDirectas.length > 0) return [{ id: 'hacer', titulo: 'Hacer', filas: filasDirectas }];
    }
    const encontrados: Seccion[] = buscar(indice, texto).map((g) => ({ id: g.id, titulo: g.titulo, filas: g.filas.map(filaResultado) }));
    const q = normalizar(texto);
    const tokens = palabras(q);
    const preguntas = sugerencias.filter((f) => {
      const titulo = normalizar(f.titulo);
      return puntuar(q, tokens, titulo, palabras(titulo)) >= 80;
    }).slice(0, 2);
    if (preguntas.length > 0) encontrados.push({ id: 'preguntas', titulo: 'Puedes pedir', filas: preguntas });
    const sePuedePedir = asistenteActivo || !!ordenLocal || clasificacion.tipo === 'frase';
    if (!sePuedePedir) return encontrados;
    const filaPedir: Fila = {
      clave: 'pedir',
      titulo: texto.trim(),
      detalle: ordenLocal ? 'Lo preparo y tú confirmas' : 'Pedírselo a Mecha',
      pista: 'Pedir',
      pedir: true,
      ejecutar: () => { void pedir(texto, imagen); },
    };
    const pedirSeccion: Seccion = { id: 'pedir', filas: [filaPedir] };
    // En conversacion o con una frase, Enter sigue hablando; "nueva cita" sigue siendo una accion
    // aunque se escriba a mitad de conversacion. Con un nombre, abre el primer resultado.
    if ((charlando && clasificacion.tipo !== 'accion') || clasificacion.tipo === 'frase') return [pedirSeccion, ...encontrados.map((s) => ({ ...s, filas: s.filas.slice(0, 3) }))];
    return [...encontrados, pedirSeccion];
  }, [abrirCita, asistenteActivo, catalogo, charlando, clasificacion.tipo, datos.citas, filaCita, filaResultado, imagen, indice, ir, nuevaCita, ordenLocal, pedir, seccionesAhora, sugerencias, texto]);

  const filas = useMemo(() => secciones.flatMap((s) => s.filas), [secciones]);
  useEffect(() => { setSel(0); }, [texto]);
  const seleccionada = filas[Math.min(sel, Math.max(filas.length - 1, 0))];
  const idFila = (f: Fila) => `${idBase}-${f.clave}`;

  useEffect(() => {
    if (!abierto || !seleccionada) return;
    document.getElementById(idFila(seleccionada))?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, seleccionada?.clave]);

  const alTeclear = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (filas.length === 0) return;
      const paso = e.key === 'ArrowDown' ? 1 : -1;
      setSel((i) => (Math.min(i, filas.length - 1) + paso + filas.length) % filas.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      ultimoPorVoz.current = false;
      if (imagen && !texto.trim()) { void pedir('', imagen); return; }
      seleccionada?.ejecutar(e.metaKey || e.ctrlKey);
    }
  };

  // La respuesta se lee desde el principio de la pregunta, no desde el final.
  const ultimoTurno = asistente.turnos[asistente.turnos.length - 1];
  useEffect(() => {
    if (!charlando || !ultimoTurno) return;
    document.getElementById(`${idBase}-turno-${ultimoTurno.id}`)?.scrollIntoView({ block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [charlando, ultimoTurno?.id, ultimoTurno?.pensando]);

  const alElegirFichero = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setImagen(await reducirImagen(f));
    entrada.current?.focus();
  };

  const pulsarMicro = () => {
    if (voz.estado === 'escuchando') { voz.finalizarEscucha(); return; }
    if (voz.estado === 'transcribiendo') return;
    iniciarTurnoVoz();
  };

  const textoDeTurno = (t: Turno) => t.bloques
    .map((b) => (b.tipo === 'texto' ? b.texto.replace(/\*\*/g, '') : ''))
    .filter(Boolean).join('. ');

  // Mantiene el foco dentro de la ventana mientras esta abierta.
  const alTabular = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !ventana.current) return;
    const focables = Array.from(ventana.current.querySelectorAll<HTMLElement>('input:not([type=file]), button:not([disabled]), select, a[href]'));
    if (focables.length === 0) return;
    const primero = focables[0];
    const ultimo = focables[focables.length - 1];
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  };

  if (typeof document === 'undefined' || !document.body) return null;
  const enTabs = pathname !== '/login';
  const sinBarra = width < ANCHO_ESCRITORIO;

  return createPortal(
    <>
      {sinBarra && enTabs && !abierto ? (
        <button type="button" className="m-bp-fab" aria-label="Busca o pide algo" aria-haspopup="dialog" data-coach="chispa-bubble" onClick={abrir}>
          <Ionicons name="search-outline" size={21} color="#1D1D1F" />
        </button>
      ) : null}

      {abierto ? (
        <div className="m-bp-velo" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
          <div ref={ventana} className="m-bp" role="dialog" aria-modal="true" aria-label="Busca o pide algo" onKeyDown={alTabular}>
            <div className="m-bp-entrada">
              <Ionicons name="search-outline" size={18} color="#6E6E73" />
              <input
                ref={entrada}
                type="text"
                role="combobox"
                aria-expanded={filas.length > 0}
                aria-controls={idLista}
                aria-autocomplete="list"
                aria-activedescendant={seleccionada ? idFila(seleccionada) : undefined}
                aria-label="Busca o pide algo"
                placeholder="Busca o pide algo"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={alTeclear}
              />
              {asistenteActivo ? (
                <>
                  <input ref={fichero} type="file" accept="image/*" hidden onChange={alElegirFichero} aria-hidden="true" tabIndex={-1} />
                  <button type="button" className="m-bp-boton" aria-label="Adjuntar una imagen" onClick={() => fichero.current?.click()}>
                    <Ionicons name="image-outline" size={19} color="#6E6E73" />
                  </button>
                  <button
                    type="button"
                    className="m-bp-boton"
                    aria-label={voz.estado === 'escuchando' ? 'Terminar y enviar' : 'Dictar'}
                    aria-pressed={voz.estado === 'escuchando'}
                    disabled={voz.estado === 'transcribiendo'}
                    onClick={pulsarMicro}
                  >
                    <Ionicons name="mic-outline" size={19} color={voz.estado === 'escuchando' ? '#D83A00' : '#6E6E73'} />
                  </button>
                </>
              ) : null}
              <button type="button" className="m-bp-cancelar" onClick={cerrar}>Cancelar</button>
              {voz.estado === 'escuchando' ? <span className="m-bp-nivel" style={{ transform: `scaleX(${Math.min(1, 0.08 + voz.nivelAudio * 4)})` }} aria-hidden="true" /> : null}
            </div>

            {voz.estado !== 'inactivo' || voz.errorVoz ? (
              <div className={`m-bp-aviso${voz.errorVoz ? ' error' : ''}`} role="status">
                {voz.errorVoz ?? (voz.estado === 'transcribiendo' ? 'Pasando tu voz a texto…' : (voz.transcripcionParcial || 'Te escucho…'))}
              </div>
            ) : null}
            {imagen ? (
              <div className="m-bp-adjunto">
                <img src={imagen} alt="Imagen adjunta" />
                <span style={{ flex: 1 }}>Imagen lista. Dime qué quieres saber o pulsa Intro.</span>
                <button type="button" onClick={() => setImagen(null)}>Quitar</button>
              </div>
            ) : null}

            <div className="m-bp-cuerpo" ref={cuerpo}>
              <div className={`m-bp-lista${charlando ? ' fija' : ''}`} id={idLista} role="listbox" aria-label="Resultados" hidden={charlando && filas.length === 0}>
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
                        onClick={(e) => f.ejecutar(e.metaKey || e.ctrlKey)}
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
                {filas.length === 0 && clasificacion.tipo !== 'vacio' ? (
                  <div className="m-bp-nada" role="status">Nada con «{texto.trim()}». Prueba con el teléfono o con otra palabra.</div>
                ) : null}
              </div>

              {charlando ? (
                <div className="m-bp-charla" aria-live="polite">
                  {asistente.turnos.map((t) => (
                    <div key={t.id} id={`${idBase}-turno-${t.id}`} className="m-bp-turno">
                      {t.pregunta ? (
                        <div className="m-bp-pregunta">
                          {t.pregunta}
                          {t.imagen ? <img src={t.imagen} alt="" /> : null}
                        </div>
                      ) : null}
                      {t.pensando ? <div className="m-bp-pensando" role="status">Un momento…</div> : (
                        <div className="m-bp-respuesta">
                          {t.bloques.map((b, i) => (
                            <BloqueRenderer
                              key={i}
                              bloque={b}
                              accionEstado={t.accionEstado ?? 'pendiente'}
                              onConfirmar={() => asistente.confirmar(t.id)}
                              onCancelar={() => asistente.cancelar(t.id)}
                              anchoAmplio
                              respuestasInteractivas={asistente.respuestas}
                              onRespuestaInteractiva={asistente.responder}
                              onNavegar={cerrar}
                            />
                          ))}
                        </div>
                      )}
                      {t.resultado || t.deshacer || (t.accionEstado === null && !t.pensando && textoDeTurno(t) && asistenteActivo) ? (
                        <div className="m-bp-tras">
                          {t.resultado ? <span>{t.resultado}</span> : null}
                          {t.deshacer ? (
                            <button type="button" disabled={t.deshaciendo} onClick={() => asistente.deshacer(t.id)}>
                              {t.deshaciendo ? 'Deshaciendo…' : 'Deshacer'}
                            </button>
                          ) : null}
                          {t.accionEstado === null && !t.pensando && textoDeTurno(t) && asistenteActivo ? (
                            <button type="button" className="quieto" onClick={() => (leyendo === t.id ? pararLectura() : leer(t.id, textoDeTurno(t)))}>
                              {leyendo === t.id ? 'Parar' : 'Escuchar'}
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            {charlando ? (
              <div className="m-bp-pie">
                <button type="button" onClick={() => { asistente.reiniciar(); setCharlando(false); entrada.current?.focus(); }}>Empezar de nuevo</button>
                {asistenteActivo ? <button type="button" aria-pressed={manosLibres} onClick={alternarManosLibres}>Manos libres</button> : null}
                <span className="m-bp-pie-hueco" />
                <span className="solo-teclado" aria-hidden="true"><kbd>esc</kbd> cerrar</span>
              </div>
            ) : (
              <div className="m-bp-pie teclas" aria-hidden="true">
                <span><kbd>↑↓</kbd> moverte</span>
                <span><kbd>↵</kbd> {seleccionada?.pedir ? 'pedir' : 'abrir'}</span>
                {seleccionada?.clave.startsWith('clienta-') || seleccionada?.clave.startsWith('reciente-')
                  ? <span><kbd>{ES_MAC ? '⌘' : 'Ctrl'} ↵</kbd> nueva cita</span> : null}
                <span className="m-bp-pie-hueco" />
                <span><kbd>esc</kbd> cerrar</span>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </>,
    document.body,
  );
}

export default BuscaPide;
