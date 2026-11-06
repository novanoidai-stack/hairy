// Lo que queda despues de Inicio: el enlace de reservas y una lista corta de lo que falta,
// flotando sobre la agenda. Sale de los datos reales, asi que cada cosa desaparece sola al
// hacerse, y el panel entero se va cuando no queda nada.
//
// No se sondea: se vuelve a leer al escribir en una tabla que importa y al volver a la
// pestana, con un minimo entre lecturas (CLAUDE.md, 7bis). Cerrada la lista, no lee nada.
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useGlobalSearchParams } from 'expo-router';
import { alEscribirEnTabla, IS_DEMO_MODE, supabaseTipado } from '@/lib/supabase';
import { getUserProfile } from '@/lib/auth';
import { suscribirIdentidad } from '@/lib/identidadActiva';
import { ABRIR_LISTA_EVENT, SESION_LISTO } from '@/lib/inicio/claves';
import { calcularFalta, nucleoListo, type ItemFalta } from '@/lib/inicio/falta';
import { leerHechos, type HechosCompletos } from '@/lib/inicio/hechos';
import { crearPuertoReal } from '@/lib/inicio/puertoReal';
import { enlaceDeReservas } from '@/lib/inicio/salon';
import { PanelLista } from './PanelLista.web';

const TABLAS = new Set(['citas', 'clientes', 'servicios', 'profesionales', 'horarios_profesional', 'negocio_horarios', 'negocio_config', 'negocio_portal', 'config_fiscal']);
const MIN_ENTRE_LECTURAS_MS = 8000;

const CLAVE_CERRADA = 'mecha-inicio-lista-cerrada';

function cerradaAqui(uid: string): boolean {
  try { return window.localStorage.getItem(CLAVE_CERRADA) === uid; } catch { return false; }
}

export function ListaInicio() {
  const router = useRouter();
  const pathname = usePathname();
  const { onboarding } = useGlobalSearchParams<{ onboarding?: string }>();
  const [perfil, setPerfil] = useState<{ id: string; negocioId: string } | null>(null);
  const [hechos, setHechos] = useState<HechosCompletos | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [recien, setRecien] = useState(false);
  const [compartidoAqui, setCompartidoAqui] = useState(false);
  // Pedida a proposito desde Ayuda o Ajustes: sale aunque el salon sea anterior a Inicio.
  const [pedida, setPedida] = useState(false);
  const ultimaLectura = useRef(0);

  useEffect(() => {
    if (IS_DEMO_MODE) return;
    let vivo = true;
    const cargar = () => {
      getUserProfile().then((p) => {
        if (!vivo) return;
        const gestor = p?.role === 'owner' || p?.role === 'admin';
        const ok = p?.negocio_id && p.negocio_id !== 'demo_salon_001' && gestor && !cerradaAqui(p.id);
        setPerfil(ok ? { id: (p as { id: string }).id, negocioId: (p as { negocio_id: string }).negocio_id } : null);
      }).catch(() => {});
    };
    cargar();
    const soltar = suscribirIdentidad(cargar);
    return () => { vivo = false; soltar(); };
  }, []);

  const leer = useCallback(async (forzar = false) => {
    if (!perfil) return;
    if (!forzar && Date.now() - ultimaLectura.current < MIN_ENTRE_LECTURAS_MS) return;
    ultimaLectura.current = Date.now();
    try {
      setHechos(await leerHechos(supabaseTipado, perfil.negocioId, perfil.id));
    } catch {
      /* Si no se puede leer, se queda lo ultimo: esta lista no merece un error en pantalla. */
    }
  }, [perfil]);

  // Al llegar desde Inicio el panel sale abierto, una vez.
  useEffect(() => {
    if (!perfil) return;
    void leer(true);
    try {
      if (window.sessionStorage.getItem(SESION_LISTO)) {
        window.sessionStorage.removeItem(SESION_LISTO);
        setRecien(true);
        setAbierto(true);
      }
    } catch { /* Sin almacen, la pastilla sigue llevando al panel. */ }
  }, [perfil, leer, pathname]);

  useEffect(() => {
    if (!perfil) return;
    const soltar = alEscribirEnTabla((t) => {
      // Un momento despues: la escritura aun esta en camino cuando se avisa.
      if (TABLAS.has(t)) setTimeout(() => { void leer(); }, 900);
    });
    const alVolver = () => { if (document.visibilityState === 'visible') void leer(); };
    const abrir = () => { void leer(true); setPedida(true); setAbierto(true); };
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener(ABRIR_LISTA_EVENT, abrir);
    return () => {
      soltar();
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener(ABRIR_LISTA_EVENT, abrir);
    };
  }, [perfil, leer]);

  // Enlace antiguo de Ajustes para reabrir la lista.
  useEffect(() => {
    if (onboarding === '1') { setPedida(true); setAbierto(true); }
  }, [onboarding]);

  if (!perfil || !hechos) return null;
  if (hechos.inicio.listaCerrada && !pedida) return null;
  // Un salon que ya trabajaba antes de Inicio no se encuentra de golpe una lista nueva.
  if (!hechos.inicio.estado && nucleoListo(hechos) && !pedida) return null;
  if (pathname !== '/') return null;

  const puerto = () => crearPuertoReal({ cliente: supabaseTipado, negocioId: perfil.negocioId, usuarioId: perfil.id });
  const items = calcularFalta({ ...hechos, enlaceCompartido: hechos.enlaceCompartido || compartidoAqui });
  const enCurso = hechos.inicio.estado === 'en_curso';
  const visibles: ItemFalta[] = enCurso
    ? [{ id: 'servicios', titulo: 'Termina de preparar tu salón', destino: { tipo: 'ruta', pathname: '/inicio' } }]
    : items;
  if (visibles.length === 0 && !hechos.slug) return null;
  if (visibles.length === 0 && !recien) return null;

  const alItem = (i: ItemFalta) => {
    const d = i.destino;
    if (d.tipo === 'nueva_cita') {
      setAbierto(false);
      // Contrato con la agenda: el mismo evento que usa la lista de espera.
      window.dispatchEvent(new CustomEvent('agenda-nueva-cita', { detail: {} }));
    } else if (d.tipo === 'compartir') {
      setCompartidoAqui(true);
      void puerto().marcarEnlaceCompartido().catch(() => {});
    } else if (d.tipo === 'paso') {
      router.push({ pathname: '/inicio', params: { paso: d.paso, solo: '1' } } as never);
    } else {
      router.push({ pathname: d.pathname, params: d.params } as never);
    }
  };

  return (
    <PanelLista
      titulo={recien ? 'Tu salón está listo' : 'Lo que falta'}
      enlace={hechos.slug && hechos.enlaceActivo ? enlaceDeReservas(window.location.origin, hechos.slug) : null}
      nombreSalon={typeof hechos.config.nombre === 'string' ? hechos.config.nombre : 'el salón'}
      items={visibles}
      abierto={abierto}
      onAbrir={() => setAbierto(true)}
      onCerrar={() => setAbierto(false)}
      onItem={alItem}
      onCompartido={() => {
        setCompartidoAqui(true);
        void puerto().marcarEnlaceCompartido().catch(() => {});
      }}
      onNoRecordar={() => {
        try { window.localStorage.setItem(CLAVE_CERRADA, perfil.id); } catch { /* sigue en el servidor */ }
        setPerfil(null);
        void puerto().cerrarLista().catch(() => {});
      }}
    />
  );
}
