// La mascota ya no existe. Este componente queda solo mientras la agenda, los avisos y el coach (de
// otros frentes) lo sigan importando: pinta la marca de Mecha quieta, sin imagen, nombre ni brillos.
// Cuando nadie lo importe, se borra.
import { MechaMark } from '@/components/ui/MechaMark';

export type ChispaMood = 'idle' | 'wave' | 'think' | 'happy' | 'confused';

export function ChispaMascota({ size = 80 }: { mood?: ChispaMood; size?: number; showLabel?: boolean; animar?: boolean }) {
  return <MechaMark size={Math.round(size * 0.7)} />;
}

export default ChispaMascota;
