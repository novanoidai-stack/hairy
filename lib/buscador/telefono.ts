// Telefonos en el buscador: lo que hace falta para compararlos a cada tecla sin limpiar veinte mil
// numeros cada vez. La regla de que es el mismo numero vive en lib/clientes/telefono.ts, que dice lo
// mismo que public.normalizar_telefono() de la BD; aqui solo se prepara para ir rapido.
import { normalizarTelefono } from '../clientes/telefono.ts';

export interface TelefonoIndexado {
  // Tal como esta guardado, solo los digitos: lo que hay que recorrer para "+34 612".
  digitos: string;
  // Sin el prefijo de Espana: lo que escribe quien busca.
  nacional: string;
}

export function indexarTelefono(telefono: string | null | undefined): TelefonoIndexado {
  const digitos = normalizarTelefono(telefono);
  return { digitos, nacional: digitos.replace(/^34(?=\d{9}$)/, '') };
}

// ¿Lo escrito es un telefono o un trozo? Tres digitos como poco y nada que no sea de telefono.
export function pareceTelefono(consulta: string): boolean {
  const c = (consulta ?? '').trim();
  return /^[+(]?[\d\s().\-]+$/.test(c) && c.replace(/\D/g, '').length >= 3;
}

// Lo escrito con prefijo explicito se compara sin el: "+34 612" tiene que encontrar 612 345 678
// aunque este guardado sin prefijo. Un trozo sin + se queda como esta: "346" puede ser del medio.
export function consultaTelefono(consulta: string): string {
  const c = (consulta ?? '').trim();
  const d = normalizarTelefono(c);
  if (c.startsWith('+34') || c.startsWith('0034')) return d.replace(/^34/, '');
  return d.replace(/^34(?=\d{9}$)/, '');
}

export function casaTelefono(t: TelefonoIndexado, consulta: string): boolean {
  return consulta.length >= 3 && !!t.digitos && (t.nacional.includes(consulta) || t.digitos.includes(consulta));
}
