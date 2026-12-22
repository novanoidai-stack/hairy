// Cloudflare Turnstile para las paginas publicas. El script pesa 28 KB y solo hace falta al
// confirmar, asi que no entra en la carga inicial: se pide cuando la clienta ya va por la hora.
//
// El widget va en modo `execute`, invisible salvo que Cloudflare pida interaccion. Su token se
// cambia por uno de un solo uso en validate-captcha, que es el que comprueba la RPC.

import { llamarEdge } from './red';

interface Turnstile {
  render(contenedor: HTMLElement, opciones: Record<string, unknown>): string;
  execute(id: string): void;
  reset(id: string): void;
  remove(id: string): void;
}

// Publica y global: un dominio, una clave. El secreto vive en Supabase (TURNSTILE_SECRET_KEY).
const CLAVE_SITIO = '0x4AAAAAAEN33iLdZO1Ao1bD';
const ESPERA_MS = 8000;
const ESPERA_INTERACCION_MS = 90000;

let script: Promise<Turnstile | null> | null = null;
let widget: string | null = null;
let resolver: ((token: string) => void) | null = null;
let reloj: ReturnType<typeof setTimeout> | null = null;
let avisarInteraccion: (() => void) | undefined;

function turnstile(): Turnstile | undefined {
  return (window as { turnstile?: Turnstile }).turnstile;
}

function cargar(): Promise<Turnstile | null> {
  if (turnstile()) return Promise.resolve(turnstile()!);
  if (script) return script;
  script = new Promise((listo) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => listo(turnstile() ?? null);
    s.onerror = () => {
      script = null;
      listo(null);
    };
    document.head.appendChild(s);
  });
  return script;
}

export function precargarCaptcha(): void {
  void cargar();
}

function acabar(token: string): void {
  if (reloj) clearTimeout(reloj);
  reloj = null;
  const r = resolver;
  resolver = null;
  r?.(token);
}

function armarReloj(ms: number): void {
  if (reloj) clearTimeout(reloj);
  reloj = setTimeout(() => acabar(''), ms);
}

// Va dentro del formulario, encima del boton: si Cloudflare pide la casilla, sale donde esta mirando
// la clienta y no tapa nada. El formulario se monta y desmonta con cada paso, asi que el widget se
// crea de nuevo en cada intento: uno antiguo apuntaria a un sitio que ya no existe.
function crearWidget(ts: Turnstile, claveSitio?: string | null): string | null {
  try {
    if (widget) ts.remove(widget);
  } catch {
    // Si ya no existe, mejor.
  }
  widget = null;
  try {
    const sitio = document.getElementById('captcha-sitio');
    if (!sitio) return null;
    sitio.textContent = '';
    widget = ts.render(sitio, {
      sitekey: claveSitio || CLAVE_SITIO,
      execution: 'execute',
      appearance: 'interaction-only',
      size: 'flexible',
      theme: document.documentElement.dataset.tema === 'oscuro' ? 'dark' : 'light',
      callback: (token: string) => acabar(token),
      'error-callback': () => acabar(''),
      'timeout-callback': () => acabar(''),
      // Si hay que pulsar la casilla, 8 segundos no llegan.
      'before-interactive-callback': () => {
        armarReloj(ESPERA_INTERACCION_MS);
        avisarInteraccion?.();
        // El aviso y la casilla empujan el boton: que no queden por debajo del borde de la pantalla.
        setTimeout(() => document.getElementById('captcha-sitio')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
      },
    });
    return widget;
  } catch {
    return null;
  }
}

// Devuelve el token de un solo uso, o undefined si no se ha podido. No se lanza nada: es la RPC la
// que decide si lo exige, y un salon sin captcha no tiene por que quedarse sin reservas.
export async function obtenerTokenCaptcha(claveSitio?: string | null, alPedirInteraccion?: () => void): Promise<string | undefined> {
  avisarInteraccion = alPedirInteraccion;
  const ts = await cargar();
  if (!ts) return undefined;
  const id = crearWidget(ts, claveSitio);
  if (!id) return undefined;
  const token = await new Promise<string>((listo) => {
    resolver = listo;
    armarReloj(ESPERA_MS);
    try {
      ts.execute(id);
    } catch {
      acabar('');
    }
  });
  try {
    ts.reset(id);
  } catch {
    // Un widget que no se deja reiniciar no debe tumbar la reserva.
  }
  if (!token) return undefined;
  try {
    const { datos } = await llamarEdge<{ ok?: boolean; captcha_token?: string }>('validate-captcha', { token, contexto: 'cita' });
    return datos?.ok && datos.captcha_token ? datos.captcha_token : undefined;
  } catch {
    return undefined;
  }
}
