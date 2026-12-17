import { useEffect, useState } from 'react';
import { getUserProfile, type UserProfile } from '@/lib/auth';

/** El perfil de quien mira. undefined mientras carga. */
export function usePerfil(): UserProfile | null | undefined {
  const [perfil, setPerfil] = useState<UserProfile | null | undefined>(undefined);
  useEffect(() => {
    let vivo = true;
    getUserProfile().then((p) => { if (vivo) setPerfil(p); }).catch(() => { if (vivo) setPerfil(null); });
    return () => { vivo = false; };
  }, []);
  return perfil;
}
