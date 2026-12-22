// Avisar a Mecha cuando algo se rompe en casa de una clienta. Mismas reglas que lib/reportarError:
// nunca rompe nada, no repite, no manda datos de clientas, y ni en la demo ni desde un navegador
// automatizado (el canario provoca fallos a proposito y no son de nadie).

import { quien } from './sitio';

const yaEnviados = new Set<string>();

function ruta(): string {
  try {
    // Sin la query: en la gestion de la cita y en los pagos puede llevar referencias de la clienta.
    const { slug, propio } = quien();
    // En la direccion propia de un negocio la ruta (/club) no dice de quien es, y el servidor lo saca
    // de la ruta: sin esto, sus errores saldrian sin salon.
    return `${propio ? `/app/r/${slug}` : ''}${window.location.pathname}`.slice(0, 200);
  } catch {
    return '';
  }
}

export function estaEmbebido(): boolean {
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
}

function esAutomatizado(): boolean {
  try {
    return !!navigator.webdriver || (window as { __MECHA_SIN_TELEMETRIA__?: boolean }).__MECHA_SIN_TELEMETRIA__ === true;
  } catch {
    return false;
  }
}

export type TipoFallo = 'excepcion' | 'operativo' | 'red';

export function reportarErrorPortal(error: unknown, tipo: TipoFallo = 'excepcion'): void {
  try {
    if (estaEmbebido() || esAutomatizado()) return;
    const e = error as { message?: string; stack?: string } | null;
    const mensaje = String(e?.message ?? error ?? '').trim();
    if (!mensaje) return;
    const lugar = ruta();
    const clave = `${mensaje}|${lugar}`;
    if (yaEnviados.has(clave)) return;
    yaEnviados.add(clave);
    // Import tardio a proposito: red.ts importa este fichero.
    void import('./red').then(({ enviarSinEsperar }) =>
      enviarSinEsperar('registrar_error_cliente', {
        p_mensaje: mensaje,
        p_ruta: lugar,
        p_pila: (e?.stack ?? '').slice(0, 2000),
        p_origen: 'portal',
        p_navegador: navigator.userAgent.slice(0, 200),
        p_tipo: tipo,
      }),
    );
  } catch {
    // Un fallo del que avisa de fallos no puede tumbar la pantalla.
  }
}

export function vigilarErrores(): void {
  window.addEventListener('error', (ev) => reportarErrorPortal(ev.error ?? ev.message));
  window.addEventListener('unhandledrejection', (ev) => reportarErrorPortal(ev.reason));
}
