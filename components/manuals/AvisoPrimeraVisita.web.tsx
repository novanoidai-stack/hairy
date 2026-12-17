// Los avisos de primera visita salian en quince pantallas y empujaban el contenido hacia
// abajo. La ayuda sigue a un gesto en cada pantalla (ManualPanel). Este componente se
// queda vacio porque esas pantallas lo importan y son de otros frentes: al rehacerlas,
// se quita el import y se borra.
import type { ManualContent } from '@/lib/manuals/types';

export function AvisoPrimeraVisita(_props: {
  content: ManualContent;
  isMobile: boolean;
  onVerManual: () => void;
  onCerrar: () => void;
}) {
  return null;
}
