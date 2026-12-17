// Dos formas de decir lo mismo, y se elige la del negocio: `voz('Sin clienta', 'Sin cliente')`.
//
// Van las dos escritas enteras y a mano. Una regla que masculinizase sola acertaria casi
// siempre, y ese «casi» son frases como «la clienta nuevo» delante de quien paga. Con las dos
// a la vista, quien cambia un texto ve que hay otro que cambiar.
//
// La primera es la de siempre (peluqueria, estetica, unas). La segunda, la de la barberia.
// Lo vigila `scripts/vigilantes/voz.mjs`: un «clienta» nuevo sin su pareja no pasa.
import { tratamientoActual } from './perfil.ts';

export function voz(f: string, m: string): string {
  return tratamientoActual() === 'clientes' ? m : f;
}
