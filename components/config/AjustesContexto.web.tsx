// Estado compartido de Ajustes: quien entra, la configuracion del salon y como se guarda.
//
// Se guarda solo, clave a clave, sin boton. Antes habia un «Guardar cambios» que hacia upsert del
// blob entero leido al entrar: pisaba lo que Clientes, Presupuestos, onboarding o Chispa hubieran
// escrito despues, y de paso escribia los defectos de la pantalla en salones que no los habian
// elegido. Ahora cada guardado relee la fila y fusiona solo lo tocado (lib/ajustes/guardado.ts).
//
// No usa `set_negocio_config_key`: esa RPC solo admite al propietario y Direccion tambien entra
// aqui, y al ir por /rpc no invalida la cache de lecturas de `negocio_config`.
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { Btn, STextInput } from '@/components/ui/SettingsAtoms';
import { Flotante } from '@/components/config/piezas.web';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { incluyePlan, type FuncionPlan } from '@/lib/planes';
import type { UserProfile } from '@/lib/auth';
import {
  conDefectos, esValorGuardable, slugDe, type ClaveAjuste, type ConfigAjustes,
} from '@/lib/ajustes/config';
import { ColaDeGuardado } from '@/lib/ajustes/guardado';
import { useAjustesTienda, type AjustesDeTienda, type FalloAlGuardar } from '@/lib/tienda/useAjustesTienda';

export interface Profesional {
  id: string;
  nombre: string;
  color: string;
  categoria: string | null;
  comision_pct: number | null;
  activo: boolean | null;
}

export type Portal = Record<string, any> & { negocio_id: string; slug: string };

export type EstadoGuardado = 'quieto' | 'guardando' | 'guardado' | 'demo' | 'error';

export interface OpcionesConfirmar {
  titulo: string;
  texto: string;
  accion: string;
  cancelar?: string;
  peligro?: boolean;
  // Si viene, hay que escribir esto tal cual para poder confirmar: para lo que no tiene vuelta.
  escribir?: string;
}

interface Contexto {
  negocioId: string;
  userId: string;
  perfil: UserProfile;
  esPropietario: boolean;
  cfg: ConfigAjustes;
  poner: <K extends ClaveAjuste>(clave: K, valor: ConfigAjustes[K] | '') => void;
  ponerVarias: (cambios: Partial<Record<ClaveAjuste, unknown>>) => void;
  // Escribe ya lo que estuviera esperando y dice si ha quedado guardado. Para antes de recargar.
  guardarYa: () => Promise<boolean>;
  portal: Portal | null;
  ponerPortal: (cambios: Record<string, unknown>) => void;
  asegurarPortal: () => Promise<Portal | null>;
  setPortal: (p: Portal | null) => void;
  // La tienda se guarda por su cuenta, pero lo que falle sale en la misma linea que lo demas.
  tienda: AjustesDeTienda;
  profesionales: Profesional[];
  recargarProfesionales: () => Promise<void>;
  incluye: (funcion: FuncionPlan) => boolean;
  estado: EstadoGuardado;
  avisar: (texto: string) => void;
  confirmar: (o: OpcionesConfirmar) => Promise<boolean>;
  ir: (tab: string | null, ajuste?: string) => void;
  foco: string | null;
}

const AjustesContext = createContext<Contexto | null>(null);

export function useAjustes(): Contexto {
  const c = useContext(AjustesContext);
  if (!c) throw new Error('useAjustes fuera de AjustesProvider');
  return c;
}

const ESPERA_TEXTO_MS = 600;

export function AjustesProvider({ perfil, configInicial, portalInicial, profesionalesIniciales, ir, foco, children }: {
  perfil: UserProfile;
  configInicial: Record<string, unknown> | null;
  portalInicial: Portal | null;
  profesionalesIniciales: Profesional[];
  ir: (tab: string | null, ajuste?: string) => void;
  foco: string | null;
  children: ReactNode;
}) {
  const negocioId = perfil.negocio_id as string;
  const [cfg, setCfg] = useState<ConfigAjustes>(() => conDefectos(configInicial));
  const [portal, setPortalEstado] = useState<Portal | null>(portalInicial);
  const [profesionales, setProfesionales] = useState(profesionalesIniciales);
  const [estado, setEstado] = useState<EstadoGuardado>('quieto');
  const [errorTexto, setErrorTexto] = useState('');
  const [avisoTexto, setAvisoTexto] = useState('');
  const [dialogo, setDialogo] = useState<(OpcionesConfirmar & { resolver: (ok: boolean) => void }) | null>(null);
  const [escrito, setEscrito] = useState('');

  const portalRef = useRef(portal);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);
  const relojEstado = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nombrePendiente = useRef('');

  const setPortal = useCallback((p: Portal | null) => { portalRef.current = p; setPortalEstado(p); }, []);

  const terminar = useCallback((nuevo: EstadoGuardado) => {
    setEstado(nuevo);
    if (relojEstado.current) clearTimeout(relojEstado.current);
    if (nuevo !== 'error') relojEstado.current = setTimeout(() => setEstado('quieto'), 1600);
  }, []);

  const asegurarPortal = useCallback(async (): Promise<Portal | null> => {
    if (portalRef.current) return portalRef.current;
    if (IS_DEMO_MODE) return null;
    const nombre = nombrePendiente.current || cfgRef.current.nombre || perfil.nombre_negocio || '';
    const base = slugDe(nombre) || 'mi-salon';
    // Nace apagado: subir un logo no puede abrir las reservas de un salon sin servicios.
    for (let i = 0; i < 6; i++) {
      const { data, error } = await supabase
        .from('negocio_portal')
        .insert({
          negocio_id: negocioId,
          slug: i === 0 ? base : `${base}-${i + 1}`,
          nombre_publico: nombre || null,
          direccion: cfgRef.current.direccion || null,
          telefono: cfgRef.current.telefono || null,
          portal_activo: false,
        })
        .select('*')
        .single();
      if (!error && data) { setPortal(data as Portal); return data as Portal; }
      if ((error as { code?: string })?.code !== '23505') throw error;
    }
    throw new Error('No se pudo crear tu enlace.');
  }, [negocioId, perfil.nombre_negocio, setPortal]);

  // Se crea una vez. Los destinos leen `asegurarPortal` por referencia para no rehacer la cola,
  // que perderia lo pendiente.
  const asegurar = useRef(asegurarPortal);
  asegurar.current = asegurarPortal;
  const cola = useRef<ColaDeGuardado | null>(null);
  if (!cola.current) {
    cola.current = new ColaDeGuardado({
      leerConfig: async () => {
        const { data, error } = await supabase.from('negocio_config').select('config').eq('negocio_id', negocioId).maybeSingle();
        if (error) throw error;
        return (data?.config as Record<string, unknown> | null) ?? null;
      },
      escribirConfig: async (config) => {
        const { error } = await supabase.from('negocio_config').upsert(
          { negocio_id: negocioId, config, updated_at: new Date().toISOString() },
          { onConflict: 'negocio_id' },
        );
        if (error) throw error;
      },
      escribirPortal: async (cambios) => {
        const fila = await asegurar.current();
        const { error } = await supabase
          .from('negocio_portal')
          .update({ ...cambios, updated_at: new Date().toISOString() })
          .eq('negocio_id', negocioId);
        if (error) throw error;
        // Si la fila acaba de nacer, lo escrito aun no esta en pantalla.
        if (fila) setPortal({ ...fila, ...portalRef.current, ...cambios } as Portal);
      },
    }, {
      alEmpezar: () => setEstado('guardando'),
      alTerminar: () => terminar('guardado'),
      alFallar: (e) => {
        reportarError(e, { origen: 'app', tipo: 'operativo' });
        setErrorTexto(mensajeDeError(e, 'No se ha podido guardar.'));
        setEstado('error');
      },
    });
  }

  const escribir = useCallback((): Promise<void> => {
    if (reloj.current) { clearTimeout(reloj.current); reloj.current = null; }
    const c = cola.current as ColaDeGuardado;
    if (IS_DEMO_MODE) {
      if (c.hayPendientes()) terminar('demo');
      c.descartar();
      return Promise.resolve();
    }
    return c.vaciar();
  }, [terminar]);

  const programar = useCallback((espera: number) => {
    if (reloj.current) clearTimeout(reloj.current);
    reloj.current = setTimeout(() => { void escribir(); }, espera);
  }, [escribir]);

  // Un interruptor se guarda al momento; lo que se escribe espera a que paren de teclear.
  const ponerVarias = useCallback((cambios: Partial<Record<ClaveAjuste, unknown>>) => {
    setCfg((prev) => ({ ...prev, ...cambios }) as ConfigAjustes);
    const guardables = Object.entries(cambios).filter(([k, v]) => esValorGuardable(k, v));
    if (!guardables.length) return;
    if (typeof cambios.nombre === 'string') nombrePendiente.current = cambios.nombre;
    (cola.current as ColaDeGuardado).anotarConfig(Object.fromEntries(guardables));
    programar(guardables.every(([, v]) => typeof v === 'boolean') ? 0 : ESPERA_TEXTO_MS);
  }, [programar]);

  const guardarYa = useCallback(async (): Promise<boolean> => {
    if (IS_DEMO_MODE) return false;
    await escribir();
    return !(cola.current as ColaDeGuardado).hayPendientes();
  }, [escribir]);

  const poner = useCallback(<K extends ClaveAjuste>(clave: K, valor: ConfigAjustes[K] | '') => {
    ponerVarias({ [clave]: valor } as Partial<Record<ClaveAjuste, unknown>>);
  }, [ponerVarias]);

  const ponerPortal = useCallback((cambios: Record<string, unknown>) => {
    setPortalEstado((prev) => {
      const siguiente = prev ? { ...prev, ...cambios } : prev;
      portalRef.current = siguiente;
      return siguiente;
    });
    (cola.current as ColaDeGuardado).anotarPortal(cambios);
    programar(Object.values(cambios).every((v) => typeof v === 'boolean') ? 0 : ESPERA_TEXTO_MS);
  }, [programar]);

  // Al salir de la pantalla o cerrar la pestana no se pierde lo que estaba esperando.
  useEffect(() => {
    const vaciar = () => { void escribir(); };
    window.addEventListener('pagehide', vaciar);
    return () => { window.removeEventListener('pagehide', vaciar); vaciar(); };
  }, [escribir]);

  const recargarProfesionales = useCallback(async () => {
    const { data, error } = await supabase
      .from('profesionales').select('id, nombre, color, categoria, comision_pct, activo').eq('negocio_id', negocioId).order('nombre');
    if (error) { reportarError(error, { origen: 'app', tipo: 'operativo' }); return; }
    setProfesionales((data ?? []) as Profesional[]);
  }, [negocioId]);

  const avisar = useCallback((texto: string) => {
    setAvisoTexto(texto);
    setTimeout(() => setAvisoTexto((t) => (t === texto ? '' : t)), 2200);
  }, []);
  const { tienda, fallo: falloTienda } = useAjustesTienda(negocioId, avisar);

  const confirmar = useCallback((o: OpcionesConfirmar) => new Promise<boolean>((resolver) => {
    setEscrito('');
    setDialogo({ ...o, resolver });
  }), []);

  const cerrarDialogo = (ok: boolean) => { dialogo?.resolver(ok); setDialogo(null); };

  const valor = useMemo<Contexto>(() => ({
    negocioId,
    userId: perfil.id,
    perfil,
    esPropietario: perfil.role === 'owner',
    cfg,
    poner,
    ponerVarias,
    guardarYa,
    portal,
    ponerPortal,
    asegurarPortal,
    setPortal,
    tienda,
    profesionales,
    recargarProfesionales,
    // La demo lo ensena todo: es el escaparate.
    incluye: (funcion) => IS_DEMO_MODE || incluyePlan(perfil, funcion),
    estado,
    avisar,
    confirmar,
    ir,
    foco,
  }), [negocioId, perfil, cfg, poner, ponerVarias, guardarYa, portal, ponerPortal, asegurarPortal, setPortal, tienda, profesionales,
    recargarProfesionales, estado, avisar, confirmar, ir, foco]);

  const fallo: FalloAlGuardar | null = estado === 'error' ? { texto: errorTexto, reintentar: escribir } : falloTienda;
  const puedeConfirmar = !dialogo?.escribir || escrito.trim().toLowerCase() === dialogo.escribir.trim().toLowerCase();

  return (
    <AjustesContext.Provider value={valor}>
      {children}

      {/* Una sola linea flotante para todo lo que pasa sin que se haya pedido ver. */}
      <Flotante>
      <div aria-live="polite">
        {fallo ? (
          <div className="aj-estado" role="alert">
            <span>{fallo.texto}</span>
            {fallo.reintentar ? <button type="button" onClick={() => { void fallo.reintentar?.(); }}>Reintentar</button> : null}
          </div>
        ) : avisoTexto ? (
          <div className="aj-estado">{avisoTexto}</div>
        ) : estado === 'demo' ? (
          <div className="aj-estado">En la demo no se guarda</div>
        ) : estado === 'guardado' ? (
          <div className="aj-estado">Guardado</div>
        ) : null}
      </div>

      {dialogo ? (
        <>
          <div className="aj-velo" style={{ zIndex: 500 }} onClick={() => cerrarDialogo(false)} />
          <div className="aj-dialogo" role="alertdialog" aria-modal="true" aria-label={dialogo.titulo}>
            <h2>{dialogo.titulo}</h2>
            <p>{dialogo.texto}</p>
            {dialogo.escribir ? (
              <div style={{ marginBottom: 12 }}>
                <STextInput value={escrito} onChange={setEscrito} placeholder={dialogo.escribir} />
              </div>
            ) : null}
            <div className="aj-dialogo-botones">
              <Btn variant="soft" onClick={() => cerrarDialogo(false)}>{dialogo.cancelar ?? 'Cancelar'}</Btn>
              <Btn variant={dialogo.peligro ? 'danger' : 'primary'} disabled={!puedeConfirmar} onClick={() => cerrarDialogo(true)}>
                {dialogo.accion}
              </Btn>
            </div>
          </div>
        </>
      ) : null}
      </Flotante>
    </AjustesContext.Provider>
  );
}
