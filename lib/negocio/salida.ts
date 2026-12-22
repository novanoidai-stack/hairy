// Salir del programa. Con la marca del negocio puesta no se sale de su casa: «Volver a la web» lleva a la
// suya y «Cerrar sesion» a su pantalla de entrar. Sin marca, o en la demo, a la portada de Mecha.
import { AUTH_STORAGE_KEY, IS_DEMO_MODE } from '@/lib/supabase';
import { signOut } from '@/lib/auth';
import { salida } from './enlaces';
import { marcaActual } from './marca';
import { miNegocioRecordado } from './miNegocio';

const deQuien = (negocioId: string | null | undefined) =>
  (!IS_DEMO_MODE && marcaActual() ? miNegocioRecordado(negocioId) : null);

function ir(destino: string): void {
  if (typeof window === 'undefined' || !window.location) return;
  try { (window.top || window).location.href = destino; } catch { window.location.href = destino; }
}

export function volverALaWeb(negocioId: string | null | undefined): void {
  ir(salida(deQuien(negocioId), 'web'));
}

export async function cerrarSesion(negocioId: string | null | undefined): Promise<void> {
  // Antes de salir: despues ya no se sabe de que negocio era.
  const destino = salida(deQuien(negocioId), 'entrar');
  // Salir sale siempre: sin red, o con una que no contesta, se borra al menos lo de este aparato.
  await Promise.race([signOut(), new Promise((ya) => setTimeout(ya, 3000))]).catch(() => {});
  try { window.localStorage.removeItem(AUTH_STORAGE_KEY); } catch { /* sin almacen no hay nada guardado */ }
  ir(destino);
}
