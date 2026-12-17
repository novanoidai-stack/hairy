// Que hay que hacer con cada presupuesto, en funciones puras.
//
// El estado de la base de datos no lo dice: nada pasa un presupuesto a 'caducado' (hay que deducirlo
// de valido_hasta) y "enviado" mezcla el que se mando ayer con el que lleva dos semanas sin respuesta.

const DIA_MS = 24 * 60 * 60 * 1000;
export const DIAS_SEGUIMIENTO = 3;

export type Situacion =
  | 'por_cobrar' | 'por_citar' | 'sin_respuesta' | 'por_enviar' | 'esperando' | 'caducado' | 'cobrado' | 'rechazado';

export interface DatosSituacion {
  estado: string;
  valido_hasta: string | null;
  cita_id: string | null;
  cobro_id: string | null;
  enviado_email_at: string | null;
  enviado_whatsapp_at: string | null;
  aceptado_at: string | null;
  created_at: string;
  total_cents: number;
}

/** Lo que importa arriba: primero el dinero ya ganado, luego lo que se enfria. */
export const ORDEN_SITUACIONES: Situacion[] = [
  'por_cobrar', 'por_citar', 'sin_respuesta', 'por_enviar', 'esperando', 'caducado', 'cobrado', 'rechazado',
];

export const TITULO_SITUACION: Record<Situacion, string> = {
  por_cobrar: 'Aceptados, por cobrar',
  por_citar: 'Aceptados, sin cita',
  sin_respuesta: 'Sin respuesta',
  por_enviar: 'Por enviar',
  esperando: 'Esperando respuesta',
  caducado: 'Caducados',
  cobrado: 'Cobrados',
  rechazado: 'Rechazados',
};

export function fechaLocal(ms: number): string {
  const d = new Date(ms);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

export function fechaValidez(dias: number, ahoraMs: number): string {
  const d = new Date(ahoraMs);
  d.setDate(d.getDate() + dias);
  return fechaLocal(d.getTime());
}

export function ultimoEnvioMs(p: DatosSituacion): number | null {
  const fechas = [p.enviado_email_at, p.enviado_whatsapp_at].filter(Boolean).map((f) => Date.parse(f as string));
  return fechas.length ? Math.max(...fechas) : null;
}

/** Dias desde el ultimo envio. Un reenvio vuelve a contar: antes se median desde que se creo. */
export function diasDesdeEnvio(p: DatosSituacion, ahoraMs: number): number {
  return Math.floor((ahoraMs - (ultimoEnvioMs(p) ?? Date.parse(p.created_at))) / DIA_MS);
}

export function situacionDe(p: DatosSituacion, ahoraMs: number, citaCobrada = false): Situacion {
  if (p.estado === 'cobrado' || p.cobro_id || citaCobrada) return 'cobrado';
  if (p.estado === 'rechazado') return 'rechazado';
  if (p.estado === 'aceptado') return p.cita_id ? 'por_cobrar' : 'por_citar';
  if (p.estado === 'borrador') return 'por_enviar';
  if (p.estado === 'caducado') return 'caducado';
  if (p.valido_hasta && p.valido_hasta < fechaLocal(ahoraMs)) return 'caducado';
  return diasDesdeEnvio(p, ahoraMs) >= DIAS_SEGUIMIENTO ? 'sin_respuesta' : 'esperando';
}

export function fraseSituacion(p: DatosSituacion, situacion: Situacion, ahoraMs: number): string {
  const dias = diasDesdeEnvio(p, ahoraMs);
  const hace = dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`;
  switch (situacion) {
    case 'por_cobrar': return 'Aceptado, con cita. Falta cobrarlo';
    case 'por_citar': return 'Aceptado. Falta darle cita';
    case 'sin_respuesta': return `Enviado ${hace}, sin respuesta`;
    case 'esperando': return `Enviado ${hace}`;
    case 'por_enviar': return 'Sin enviar';
    case 'caducado': return 'Caducado sin respuesta';
    case 'cobrado': return 'Cobrado';
    default: return 'Rechazado';
  }
}

export interface ResumenPresupuestos {
  abiertos: number;
  abiertosCents: number;
  aceptados: number;
  aceptadosCents: number;
  /** null hasta que haya alguno decidido: un porcentaje de nada no dice nada. */
  tasa: number | null;
  decididos: number;
  ganados: number;
}

export function resumenPresupuestos(lista: Array<{ p: DatosSituacion; situacion: Situacion }>): ResumenPresupuestos {
  const r: ResumenPresupuestos = { abiertos: 0, abiertosCents: 0, aceptados: 0, aceptadosCents: 0, tasa: null, decididos: 0, ganados: 0 };
  for (const { p, situacion } of lista) {
    if (situacion === 'por_enviar' || situacion === 'esperando' || situacion === 'sin_respuesta') {
      r.abiertos += 1;
      r.abiertosCents += p.total_cents;
    }
    if (situacion === 'por_cobrar' || situacion === 'por_citar') {
      r.aceptados += 1;
      r.aceptadosCents += p.total_cents;
    }
    // Solo los que ya se han decidido: lo que aun esta en el aire no ha dicho ni que si ni que no.
    if (situacion === 'por_cobrar' || situacion === 'por_citar' || situacion === 'cobrado') {
      r.decididos += 1;
      r.ganados += 1;
    }
    if (situacion === 'rechazado' || situacion === 'caducado') r.decididos += 1;
  }
  r.tasa = r.decididos > 0 ? (r.ganados / r.decididos) * 100 : null;
  return r;
}

/** Solo digitos, con prefijo de España si viene sin el. null si no llega a ser un telefono. */
export function telefonoWhatsapp(telefono?: string | null): string | null {
  const digitos = (telefono ?? '').replace(/\D/g, '').replace(/^00/, '');
  if (digitos.length < 9) return null;
  return digitos.length === 9 ? `34${digitos}` : digitos;
}

export function textoWhatsapp(o: { nombre?: string | null; salon: string; enlace: string }): string {
  const nombre = (o.nombre ?? '').trim().split(/\s+/)[0];
  return `${nombre ? `Hola, ${nombre}` : 'Hola'}. Te paso el presupuesto de ${o.salon}. Puedes verlo y aceptarlo aquí: ${o.enlace}`;
}
