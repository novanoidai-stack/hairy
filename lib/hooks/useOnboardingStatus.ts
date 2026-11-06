import { useCallback, useEffect, useState } from 'react';
import { supabaseTipado } from '@/lib/supabase';
import { getUserProfile } from '@/lib/auth';
import { CORE_STEP_IDS, ONBOARDING_STEPS, type OnboardingStepId } from '@/lib/onboarding';
import { leerHechos } from '@/lib/inicio/hechos';

export interface OnboardingStatus {
  loading: boolean;
  ready: boolean;                                 // datos cargados al menos una vez
  done: Record<OnboardingStepId, boolean>;
  coreDone: boolean;                              // nucleo (pasos 1-5) completo -> operativo
  coreTotal: number;
  coreCompletados: number;
  refresh: () => void;
}

const emptyDone = (): Record<OnboardingStepId, boolean> =>
  ONBOARDING_STEPS.reduce((acc, s) => { acc[s.id] = false; return acc; }, {} as Record<OnboardingStepId, boolean>);

// Que pasos estan hechos, leido de los datos reales del negocio. La lectura es la misma
// que usan Inicio y su lista (lib/inicio/hechos.ts): antes cada uno decidia por su cuenta.
export function useOnboardingStatus(negocioId: string | null, enabled: boolean): OnboardingStatus {
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState<Record<OnboardingStepId, boolean>>(emptyDone);
  const [nonce, setNonce] = useState(0);

  const refresh = useCallback(() => setNonce(n => n + 1), []);

  useEffect(() => {
    if (!enabled || !negocioId) { setReady(false); setDone(emptyDone()); return; }
    let cancel = false;
    (async () => {
      setLoading(true);
      try {
        const perfil = await getUserProfile();
        const h = await leerHechos(supabaseTipado, negocioId, perfil?.id ?? '');
        const next = emptyDone();
        next.servicios = h.servicios > 0;
        next.equipo = h.personas > 0;
        next.horarios_profesional = h.personas > 0 && h.personasSinHorario === 0;
        next.horario_salon = h.horarioSalon;
        next.datos_negocio = h.nombre && h.direccion && h.telefono;
        next.reserva_online = h.enlaceActivo;
        next.fotos_servicios = h.conFoto;
        next.notificaciones = h.recordatorios;
        if (!cancel) { setDone(next); setReady(true); }
      } catch {
        // No bloquear la UI si una consulta falla: dejamos ready para no mostrar la tarjeta en falso.
        if (!cancel) setReady(true);
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => { cancel = true; };
  }, [negocioId, enabled, nonce]);

  const coreCompletados = CORE_STEP_IDS.filter((id) => done[id]).length;
  const coreDone = ready && coreCompletados === CORE_STEP_IDS.length;

  return { loading, ready, done, coreDone, coreTotal: CORE_STEP_IDS.length, coreCompletados, refresh };
}
