// Montaje global de "Busca o pide algo" (web), en app/_layout.tsx. El nombre del fichero se queda
// para no tocar el layout de todos; en pantalla ya no hay Chispa.
//
// Antes esto solo se montaba con el addon de IA contratado, porque era un chat. Buscar y lanzar
// acciones no usa IA, asi que ahora lo tiene todo el mundo; lo que depende del addon es el asistente.
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { useSegments } from 'expo-router';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { getUserProfile, type UserProfile } from '@/lib/auth';
import { suscribirIdentidad } from '@/lib/identidadActiva';
import { useCalendarRefresh } from '@/lib/calendarContext';
import { escanearHallazgosAhora } from '@/lib/hallazgos';
import { incluyePlan } from '@/lib/planes';
import { BuscaPide } from '@/components/chispa/BuscaPide.web';

export function ChispaLauncher() {
  const segments = useSegments();
  const [perfil, setPerfil] = useState<UserProfile | null>(null);
  const { triggerRefresh } = useCalendarRefresh();
  const [profesionalEscribe, setProfesionalEscribe] = useState(false);
  const [asistenteActivo, setAsistenteActivo] = useState(false);
  // El briefing va por defecto: una clave ausente en negocio_config no debe apagarlo a nadie.
  const [briefingActivo, setBriefingActivo] = useState(true);
  const [vozId, setVozId] = useState('ef_dora');

  // Mismo criterio de rutas publicas que app/_layout.tsx: en ellas no hay sesion de staff.
  const grupo = String(segments[0]);
  const isPublicRoute = ['r', 'resena', 'cita', 'pago', 'pagar', 'presupuesto', 'contacto'].includes(grupo);
  const isLogin = grupo === 'login';

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let cancel = false;

    async function cargar() {
      const p = await getUserProfile();
      if (cancel) return;
      if (!p || !p.negocio_id) { setPerfil(null); return; }
      const { data: cfgRow } = await supabase
        .from('negocio_config')
        .select('config')
        .eq('negocio_id', p.negocio_id)
        .maybeSingle();
      if (cancel) return;
      const cfg = (cfgRow?.config ?? {}) as Record<string, unknown>;
      setPerfil(p);
      setProfesionalEscribe(cfg.asistenteProfesionalEscribe === true);
      // El addon se paga aparte del plan, y la edge lo vuelve a comprobar: esto solo decide que se
      // ofrece. La demo queda exenta porque es el escaparate.
      setAsistenteActivo(IS_DEMO_MODE || (incluyePlan(p, 'ia_chispa') && cfg.asistenteAgendaActivo === true));
      setBriefingActivo(cfg.briefingProactivoActivo !== false);
      setVozId((cfg.chispaVozId as string) || 'ef_dora');

      // Barrido proactivo al abrir: refresca los hallazgos para que Avisos los tenga al dia sin
      // esperar al cron. Idempotente en servidor y exento en la demo compartida.
      if (!IS_DEMO_MODE && p.negocio_id !== 'demo_salon_001') {
        void escanearHallazgosAhora().catch((e) =>
          console.error('[buscador] barrido de hallazgos al abrir fallo:', e),
        );
      }
    }

    void cargar();
    // La demo compartida entra sola tras el montaje; reintenta al cambiar la sesion para no
    // quedarnos sin perfil por la carrera inicial.
    const { data: sub } = supabase.auth.onAuthStateChange(() => { void cargar(); });
    // Acceso compartido: el rol es el de la persona identificada, que se resuelve en paralelo.
    const unsub = suscribirIdentidad(() => { void cargar(); });
    return () => { cancel = true; sub.subscription.unsubscribe(); unsub(); };
  }, []);

  if (Platform.OS !== 'web') return null;
  if (isPublicRoute || isLogin || !perfil) return null;

  return (
    <BuscaPide
      perfil={perfil}
      profesionalEscribe={profesionalEscribe}
      asistenteActivo={asistenteActivo}
      briefingActivo={briefingActivo}
      vozId={vozId}
      onAgendaChanged={triggerRefresh}
    />
  );
}

export default ChispaLauncher;
