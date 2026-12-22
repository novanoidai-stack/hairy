// Decide si quien entra tiene que pasar por Inicio. Se monta una vez en el layout raiz.
// Quien ya tiene su salon montado no paga nada: el veredicto queda en el navegador y ni
// se consulta la base de datos ni se tapa la pantalla.
import { useEffect, useState } from 'react';
import { useRouter, useSegments } from 'expo-router';
import { IS_DEMO_MODE, supabaseTipado } from '@/lib/supabase';
import { getUserProfile } from '@/lib/auth';
import { tieneAcceso } from '@/lib/planes';
import { SESION_LUEGO, SESION_RED } from '@/lib/inicio/claves';
import { decidirInicio, motivoEsDefinitivo } from '@/lib/inicio/decidir';
import { nucleoListo } from '@/lib/inicio/falta';
import { leerHechos } from '@/lib/inicio/hechos';
import './inicio.css';

const CLAVE = 'mecha-inicio-decidido';
const TOPE_CUBIERTA_MS = 3000;

function recordado(uid?: string): boolean {
  try {
    const v = window.localStorage.getItem(CLAVE);
    return uid ? v === uid : !!v;
  } catch {
    return false;
  }
}

function recordar(uid: string) {
  try { window.localStorage.setItem(CLAVE, uid); } catch { /* modo privado: se decide en cada carga */ }
}

export function GuardaInicio() {
  const router = useRouter();
  const segments = useSegments();
  const [cubrir, setCubrir] = useState(() => !IS_DEMO_MODE && !recordado());
  const enTabs = String(segments[0]) === '(tabs)';

  useEffect(() => {
    if (IS_DEMO_MODE || !enTabs) { setCubrir(false); return; }
    let vivo = true;
    // Si algo tarda, la agenda se abre igual: nadie se queda mirando un blanco.
    const tope = setTimeout(() => { if (vivo) setCubrir(false); }, TOPE_CUBIERTA_MS);

    (async () => {
      const p = await getUserProfile();
      if (!vivo) return;
      if (!p?.negocio_id || recordado(p.id)) { setCubrir(false); return; }
      if (window.sessionStorage.getItem(SESION_LUEGO) === '1') { setCubrir(false); return; }
      const gestor = p.role === 'owner' || p.role === 'admin';
      // A quien no gestiona no se le hace ni una consulta.
      if (!gestor) { recordar(p.id); setCubrir(false); return; }

      const h = await leerHechos(supabaseTipado, p.negocio_id, p.id);
      if (!vivo) return;
      const perfil = p as typeof p & { suscripcion_estado?: string | null; trial_ends_at?: string | null };
      const d = decidirInicio({
        esDemo: IS_DEMO_MODE,
        negocioId: p.negocio_id,
        rol: p.role,
        conAcceso: tieneAcceso(perfil.suscripcion_estado)
          && (perfil.suscripcion_estado !== 'prueba' || !perfil.trial_ends_at || new Date(perfil.trial_ends_at).getTime() > Date.now()),
        nucleoListo: nucleoListo(h),
        bienvenidaVista: h.bienvenidaVista,
        estado: h.inicio.estado,
      });
      if (d.ver) {
        if (/\/red\/?$/.test(window.location.pathname)) window.sessionStorage.setItem(SESION_RED, '1');
        router.replace('/inicio' as never);
        return;
      }
      if (motivoEsDefinitivo(d.motivo)) recordar(p.id);
      setCubrir(false);
    })().catch(() => { if (vivo) setCubrir(false); });

    return () => { vivo = false; clearTimeout(tope); };
  }, [enTabs, router]);

  if (!cubrir || !enTabs) return null;
  return <div className="i-cubierta" aria-hidden="true" />;
}
