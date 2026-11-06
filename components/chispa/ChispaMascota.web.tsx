// Antes era un avatar animado con resplandores y cinco estados de animo. Lo prohibe
// LENGUAJE.md: la IA se nota porque resuelve, no porque se anuncie. Queda la marca, quieta
// y en tinta. El componente sigue porque lo usan los avisos y la rejilla de la agenda.
import { MECHA_MARK_PATH } from '@/components/ui/MechaMark';

export type ChispaMood = 'idle' | 'wave' | 'think' | 'happy' | 'confused';

export function ChispaMascota({ size = 80 }: { mood?: ChispaMood; size?: number; showLabel?: boolean; animar?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={{ display: 'block' }}>
      <path d={MECHA_MARK_PATH} fill="#1D1D1F" />
    </svg>
  );
}

export default ChispaMascota;
