// Lo que queda despues de Inicio: el enlace de reservas y una lista corta de lo que falta,
// flotando sobre la agenda. Sale de los datos reales, asi que cada cosa desaparece sola al
// hacerse, y el panel entero se va cuando no queda nada.
//
// No se sondea (CLAUDE.md, 7bis): se lee al entrar en Hoy, al escribir en una tabla que
// importa y al volver a la pestana, con un minimo entre lecturas. Y cuando ya no hay nada
// que decir, se duerme: en ese navegador no vuelve a hacer ni una consulta. Es lo que pasa
// tambien con los salones que ya trabajaban antes de Inicio, desde su primera carga.
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useGlobalSearchParams } from 'expo-router';
import { alEscribirEnTabla, IS_DEMO_MODE, supabaseTipado } from '@/lib/supabase';
import { getUserProfile } from '@/lib/auth';
import { suscribirIdentidad } from '@/lib/identidadActiva';
import { ABRIR_LISTA_EVENT, SESION_LISTO } from '@/lib/inicio/claves';
import { calcularFalta, nucleoListo, type ItemFalta } from '@/lib/inicio/falta';
import { leerHechos, type HechosCompletos } from '@/lib/inicio/hechos';
import { crearPuertoReal } from '@/lib/inicio/puertoReal';
import { urlNegocio } from '@/lib/negocio/enlaces';
import { useDireccion } from '@/lib/negocio/miNegocio';
import { PanelLista } from './PanelLista.web';
import { local } from '@/lib/negocio/local';

const TABLAS = new Set(['citas', 'clientes', 'servicios', 'profesionales', 'horarios_profesional', 'negocio_horarios', 'negocio_config', 'negocio_portal', 'config_fiscal']);
const MIN_ENTRE_LECTURAS_MS = 8000;
const CLAVE_DORMIDA = 'mecha-inicio-lista-dormida';

function dormidaAqui(uid: string): boolean {
  try { return window.localStorage.getItem(CLAVE_DORMIDA) === uid; } catch { return false; }
}

function dormir(uid: string) {
  try { window.localStorage.setItem(CLAVE_DORMIDA, uid); } catch { /* sin almacen, se decide en cada carga */ }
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
  // Pedida a proposito desde Ayuda o Ajustes: sale aunque este dormida.
  const [pedida, setPedida] = useState(false);
  const ultimaLectura = useRef(0);
  // Sin hechos leidos no se pregunta: dormida, esta lista no hace ni una consulta.
  const dir = useDireccion(hechos ? perfil?.negocioId : null, hechos?.slug);

  useEffect(() => {
    if (IS_DEMO_MODE) return;
    let vivo = true;
    const cargar = () => {
      getUserProfile().then((p) => {
        if (!vivo) return;
        const gestor = p?.role === 'owner' || p?.role === 'admin';
        const ok = p?.negocio_id && p.negocio_id !== 'demo_salon_001' && gestor;
        setPerfil(ok ? { id: (p as { id: string }).id, negocioId: (p as { negocio_id: string }).negocio_id } : null);
      }).catch(() => {});
    };
    cargar();
    const soltar = suscribirIdentidad(cargar);
    return () => { vivo = false; soltar(); };
  }, []);

  const leer = useCallback(async (forzar = false) => {
    if (!perfil) return;
    if (!forzar && dormidaAqui(perfil.id)) return;
    if (!forzar && Date.now() - ultimaLectura.current < MIN_ENTRE_LECTURAS_MS) return;
    ultimaLectura.current = Date.now();
    try {
      const h = await leerHechos(supabaseTipado, perfil.negocioId, perfil.id);
      setHechos(h);
      const anterior = !h.inicio.estado && nucleoListo(h);
      const acabada = h.inicio.estado === 'terminado' && calcularFalta(h).length === 0;
      if (anterior || acabada || h.inicio.listaCerrada) dormir(perfil.id);
    } catch {
      /* Si no se puede leer, se queda lo ultimo: esta lista no merece un error en pantalla. */
    }
  }, [perfil]);

  // Al llegar desde Inicio el panel sale abierto, una vez.
  useEffect(() => {
    if (!perfil) return;
    let llega = false;
    try {
      llega = !!window.sessionStorage.getItem(SESION_LISTO);
      if (llega) window.sessionStorage.removeItem(SESION_LISTO);
    } catch { /* Sin almacen, la pastilla sigue llevando al panel. */ }
    if (llega) {
      setRecien(true);
      setAbierto(true);
    }
    void leer(llega);
  }, [perfil, leer]);

  // Solo se pinta en Hoy: leer en cualquier otra pantalla seria gastar para no ensenar nada.
  useEffect(() => {
    if (pathname === '/') void leer();
  }, [pathname, leer]);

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
    if (onboarding === '1' && perfil) {
      void leer(true);
      setPedida(true);
      setAbierto(true);
    }
  }, [onboarding, perfil, leer]);

  if (!perfil || !hechos || pathname !== '/') return null;
  if (dormidaAqui(perfil.id) && !pedida && !recien) return null;

  const puerto = () => crearPuertoReal({ cliente: supabaseTipado, negocioId: perfil.negocioId, usuarioId: perfil.id });
  const items = calcularFalta({ ...hechos, enlaceCompartido: hechos.enlaceCompartido || compartidoAqui });
  const visibles: ItemFalta[] = hechos.inicio.estado === 'en_curso'
    ? [{ id: 'servicios', titulo: local('Termina de preparar tu salón'), destino: { tipo: 'ruta', pathname: '/inicio' } }]
    : items;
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
      titulo={recien ? local('Tu salón está listo') : 'Lo que falta'}
      enlace={dir && hechos.enlaceActivo ? urlNegocio(dir, 'reservar') : null}
      nombreSalon={typeof hechos.config.nombre === 'string' ? hechos.config.nombre : local('el salón')}
      items={visibles}
      abierto={abierto}
      onAbrir={() => setAbierto(true)}
      onCerrar={() => { setAbierto(false); setRecien(false); }}
      onItem={alItem}
      onCompartido={() => {
        setCompartidoAqui(true);
        void puerto().marcarEnlaceCompartido().catch(() => {});
      }}
      onNoRecordar={() => {
        dormir(perfil.id);
        setPedida(false);
        setRecien(false);
        setAbierto(false);
        void puerto().cerrarLista().catch(() => {});
      }}
    />
  );
}
