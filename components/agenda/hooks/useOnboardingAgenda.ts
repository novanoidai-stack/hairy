// Puesta en marcha desde la agenda: solo para gestores de un salon propio, nunca en la
// demo. Sale del componente sin cambios: lo rehace el frente Inicio.
import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { IS_DEMO_MODE } from '@/lib/supabase';
import { useOnboardingStatus } from '@/lib/hooks/useOnboardingStatus';
import { ONBOARDING_STEPS, type OnboardingStepId } from '@/lib/onboarding';

export function useOnboardingAgenda(negocioId: string, perfil: any | null) {
  const esGestor = perfil?.role === 'owner' || perfil?.role === 'admin';
  const elegible = !!perfil && esGestor && !IS_DEMO_MODE && negocioId !== 'demo_salon_001';
  const onboarding = useOnboardingStatus(elegible ? negocioId : null, elegible);
  const [abierto, setAbierto] = useState(false);
  const [omitidos, setOmitidos] = useState<OnboardingStepId[]>([]);
  const [oculto, setOculto] = useState(false);
  const clave = negocioId ? `mecha-onboarding:${negocioId}` : '';

  useEffect(() => {
    if (!elegible || !clave) {
      setOmitidos([]);
      setOculto(false);
      return;
    }
    try {
      const raw = localStorage.getItem(clave);
      const v = raw ? JSON.parse(raw) : null;
      setOmitidos(v && Array.isArray(v.skipped) ? v.skipped : []);
    } catch {
      setOmitidos([]);
    }
    setOculto(false);
  }, [clave, elegible]);

  const guardar = useCallback(
    (lista: OnboardingStepId[]) => {
      try {
        if (clave) localStorage.setItem(clave, JSON.stringify({ skipped: lista }));
      } catch {
        /* sin persistencia si el navegador la bloquea */
      }
    },
    [clave],
  );
  const omitir = useCallback(
    (id: OnboardingStepId) =>
      setOmitidos((prev) => {
        const next = prev.includes(id) ? prev : [...prev, id];
        guardar(next);
        return next;
      }),
    [guardar],
  );
  const recuperar = useCallback(
    (id: OnboardingStepId) =>
      setOmitidos((prev) => {
        const next = prev.filter((x) => x !== id);
        guardar(next);
        return next;
      }),
    [guardar],
  );

  useFocusEffect(
    useCallback(() => {
      if (elegible) onboarding.refresh();
    }, [elegible, onboarding.refresh]),
  );

  const pendientes = ONBOARDING_STEPS.filter((s) => !onboarding.done[s.id] && !omitidos.includes(s.id)).length;
  return {
    onboarding,
    elegible,
    abierto,
    setAbierto,
    omitidos,
    omitir,
    recuperar,
    ocultar: useCallback(() => setOculto(true), []),
    pendiente: elegible && onboarding.ready && pendientes > 0 && !oculto,
    considerados: ONBOARDING_STEPS.length - omitidos.filter((id) => !onboarding.done[id]).length,
    completados: ONBOARDING_STEPS.filter((s) => onboarding.done[s.id]).length,
  };
}
