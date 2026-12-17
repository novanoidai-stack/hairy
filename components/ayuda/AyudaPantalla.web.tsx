// Ayuda en el sitio donde se necesita. Escucha la orden «ensename esta pantalla» y abre la
// hoja de esa pantalla sin sacarte de ella. Si la pantalla no tiene ayuda propia, a la Ayuda.
import { useEffect, useState } from 'react';
import { useRouter, useSegments } from 'expo-router';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { AYUDA_PANTALLA_EVENT } from '@/lib/coachGuias';
import { TODOS_LOS_MANUALES } from '@/lib/manuals';
import type { ManualContent } from '@/lib/manuals/types';

export function AyudaPantalla() {
  const router = useRouter();
  const segments = useSegments() as readonly string[];
  const [manual, setManual] = useState<ManualContent | null>(null);
  const pagina = segments[0] === '(tabs)' ? segments[1] ?? 'index' : '';

  useEffect(() => {
    const abrir = () => {
      const propio = TODOS_LOS_MANUALES[pagina === 'index' ? 'agenda' : pagina];
      if (propio) setManual(propio);
      else router.push('/(tabs)/ayuda' as never);
    };
    window.addEventListener(AYUDA_PANTALLA_EVENT, abrir);
    return () => window.removeEventListener(AYUDA_PANTALLA_EVENT, abrir);
  }, [pagina, router]);

  if (!manual) return null;
  return <ManualPanel content={manual} isMobile={false} onClose={() => setManual(null)} />;
}
