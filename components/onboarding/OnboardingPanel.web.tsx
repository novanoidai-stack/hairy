// Sustituido por la lista de lo que falta. La agenda lo sigue montando con ?onboarding=1
// (Ajustes) y, hasta que el frente Agenda quite el import, abre la lista nueva y se cierra.
import { useEffect } from 'react';
import { abrirListaInicio } from '@/lib/inicio/claves';
import type { OnboardingStepDef, OnboardingStepId } from '@/lib/onboarding';

export default function OnboardingPanel({ onClose }: {
  isMobile: boolean;
  done: Record<OnboardingStepId, boolean>;
  coreCompletados: number;
  coreTotal: number;
  skipped: OnboardingStepId[];
  onSkip: (id: OnboardingStepId) => void;
  onUnskip: (id: OnboardingStepId) => void;
  onNavigate: (step: OnboardingStepDef) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    abrirListaInicio();
    onClose();
  }, [onClose]);
  return null;
}
