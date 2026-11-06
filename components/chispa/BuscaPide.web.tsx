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
import { asistenteWriteScope, can } from '@/lib/permissions';
import type { UserProfile } from '@/lib/auth';
import { usePrivacyConsent } from '@/lib/privacyConsentContext';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { useAvisos } from '@/lib/hooks/useAvisos';
import { useBuscadorDatos, useClientasRecientes } from '@/lib/hooks/useBuscadorDatos.web';
import { CHISPA_ORGANIZAR_FLAG, CHISPA_CONFIG_GUIADA_EVENT } from '@/lib/chispaBloques';
import { lanzarCoach } from '@/lib/coachGuias';
import { catalogoPermitido, type Destino, type EntradaCatalogo } from '@/lib/buscador/catalogo';
import { clasificarEntrada } from '@/lib/buscador/clasificar';
import { formatearTelefono } from '@/lib/buscador/telefono';
import { buscar, crearIndice, euros, fechaCorta, siguienteCita, type CitaBusqueda, type Resultado } from '@/lib/buscador/indice';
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
}

const ANCHO_ESCRITORIO = 1024;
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

export function BuscaPide({ perfil, profesionalEscribe }: BuscaPideProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { width } = useResponsive();
  const { accepted, isDemo } = usePrivacyConsent();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const [sel, setSel] = useState(0);
  const entrada = useRef<HTMLInputElement>(null);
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
    const previo = focoPrevio.current;
    focoPrevio.current = null;
    if (previo && document.contains(previo)) setTimeout(() => previo.focus?.(), 0);
  }, []);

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
        e.preventDefault();
        cerrar();
      }
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [abierto, abrir, cerrar]);

  useEffect(() => {
    const alPedirAbrir = () => abrir();
    window.addEventListener('mecha-chispa-open', alPedirAbrir);
    window.addEventListener(CHISPA_CONFIG_GUIADA_EVENT, alPedirAbrir);
    return () => {
      window.removeEventListener('mecha-chispa-open', alPedirAbrir);
      window.removeEventListener(CHISPA_CONFIG_GUIADA_EVENT, alPedirAbrir);
    };
  }, [abrir]);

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
    if (d.hacer === 'anadir-clienta') { ir('/(tabs)/clientes'); return; }
    if (d.hacer === 'bloquear') { ir('/(tabs)'); }
  }, [cerrar, ir, nuevaCita]);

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
        detalle: cobros.subItems?.slice(0, 2).map((s) => s.titulo).join(', '),
        pista: 'Ir a Caja',
        ejecutar: () => ir('/(tabs)/caja'),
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
    const secciones: Seccion[] = [
      { id: 'ahora', titulo: 'Ahora', filas: ahora },
      { id: 'recientes', titulo: 'Últimas clientas', filas: ultimas },
      { id: 'hacer', titulo: 'Hacer', filas: hacer },
    ];
    return secciones.filter((s) => s.filas.length > 0);
  }, [abrirClienta, avisos.items, catalogo, datos.citas, filaCita, filaEntrada, indice, ir, nuevaCita, recientes, verCaja]);

  const clasificacion = useMemo(() => clasificarEntrada(texto), [texto]);

  const secciones = useMemo((): Seccion[] => {
    if (clasificacion.tipo === 'vacio') return seccionesAhora;
    return buscar(indice, texto).map((g) => ({ id: g.id, titulo: g.titulo, filas: g.filas.map(filaResultado) }));
  }, [clasificacion.tipo, filaResultado, indice, seccionesAhora, texto]);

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
      seleccionada?.ejecutar(e.metaKey || e.ctrlKey);
    }
  };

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
              <button type="button" className="m-bp-cancelar" onClick={cerrar}>Cancelar</button>
            </div>

            <div className="m-bp-cuerpo">
              <div className="m-bp-lista" id={idLista} role="listbox" aria-label="Resultados">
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
            </div>

            <div className="m-bp-pie teclas" aria-hidden="true">
              <span><kbd>↑↓</kbd> moverte</span>
              <span><kbd>↵</kbd> abrir</span>
              {seleccionada?.clave.startsWith('clienta-') || seleccionada?.clave.startsWith('reciente-')
                ? <span><kbd>{ES_MAC ? '⌘' : 'Ctrl'} ↵</kbd> nueva cita</span> : null}
              <span className="m-bp-pie-hueco" />
              <span><kbd>esc</kbd> cerrar</span>
            </div>
          </div>
        </div>
      ) : null}
    </>,
    document.body,
  );
}

export default BuscaPide;
