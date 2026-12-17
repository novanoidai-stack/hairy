// supabase/functions/shared/limiteIA.ts
//
// Freno comun de los asistentes publicos (chispa-landing, chispa-recepcionista,
// chispa-dudas-demo): no piden sesion, asi que cada llamada es dinero de Mecha.
//
// POR QUE EXISTE (6 nov 2026)
// Las tres funciones usaban `x-forwarded-for` como clave del limite. Esa cabecera
// lleva la cadena de proxies y cambia entre peticiones: 20 llamadas seguidas desde
// el mismo equipo cayeron en 8 "IPs" distintas y ninguna llego a 15 (H-4.2). Y su
// primer valor lo pone el cliente, asi que tampoco vale cogerlo solo a el.
// `cf-connecting-ip` lo fija Cloudflare delante de Supabase y no se falsifica.

import type { MensajeIA, ResultadoIA } from './openrouterClient.ts';

// Lo unico de SupabaseClient que hace falta: asi este modulo no arrastra el SDK.
interface ClienteRpc {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

/** IP real del visitante, o '' si no llega ninguna cabecera. */
export function ipDelVisitante(req: Request): string {
  return (
    req.headers.get('cf-connecting-ip')?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim()
  );
}

/**
 * Solo pasan turnos de usuario y asistente, recortados. El historial lo manda el
 * navegador: sin esto, cualquiera mete un rol `system` y reescribe las reglas del
 * asistente o lo usa de LLM gratis.
 */
export function sanearHistorial(historial: unknown, maxTurnos = 8, maxChars = 1200): MensajeIA[] {
  if (!Array.isArray(historial)) return [];
  const limpio: MensajeIA[] = [];
  for (const m of historial.slice(-maxTurnos)) {
    if (!m || typeof m !== 'object') continue;
    const { role, content } = m as { role?: unknown; content?: unknown };
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') continue;
    const texto = content.trim().slice(0, maxChars);
    if (texto) limpio.push({ role, content: texto });
  }
  return limpio;
}

/**
 * ¿Queda cupo? Falla CERRADO: si el contador no responde no se llama a la IA. Un
 * asistente mudo un rato es mejor que una factura sin techo.
 */
export async function quedaCupoIA(admin: ClienteRpc, ip: string): Promise<boolean> {
  const { data, error } = await admin.rpc('check_landing_rate_limit', { p_ip: ip || 'unknown' });
  if (error) {
    console.error('[limiteIA] el contador no responde:', error.message);
    return false;
  }
  return data === true;
}

/** Apunta lo gastado en chispa_auditoria. Nunca tumba la respuesta al visitante. */
export async function apuntarGastoPublico(
  admin: ClienteRpc,
  funcion: string,
  resultado: ResultadoIA,
): Promise<void> {
  const { error } = await admin.rpc('registrar_gasto_ia_publico', {
    p_funcion: funcion,
    p_modelo: resultado.modelo,
    p_tokens_input: resultado.tokensIn,
    p_tokens_output: resultado.tokensOut,
    p_coste_usd: resultado.costeUsd,
    p_latencia_ms: resultado.latenciaMs,
  });
  if (error) console.error('[limiteIA] gasto sin apuntar:', error.message);
}
