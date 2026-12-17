// El perfil del negocio dentro de React. Quien lo usa se repinta cuando cambia un modulo
// (el vocabulario no: ese pide recargar, ver perfil.ts).
import { useSyncExternalStore } from 'react';
import { perfilActual, suscribirPerfil, type Modulo, type PerfilNegocio } from './perfil';

export function usePerfilNegocio(): PerfilNegocio {
  return useSyncExternalStore(suscribirPerfil, perfilActual, perfilActual);
}

export function useModulo(m: Modulo): boolean {
  return usePerfilNegocio().modulos[m];
}
