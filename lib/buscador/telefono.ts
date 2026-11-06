// Telefonos en el buscador. Se guardan como cada cual los apunto ("612 34 56 78", "+34612345678",
// "0034 612-345-678"), asi que lo unico fiable son los digitos, y sin el prefijo de Espana: quien
// busca escribe el numero nacional, o un trozo.

export function soloDigitos(s: string | null | undefined): string {
  return (s ?? '').replace(/\D/g, '');
}

// Numero nacional sin prefijo. Uno de fuera se queda como esta, sin el 00.
export function normalizarTelefono(s: string | null | undefined): string {
  let d = soloDigitos(s);
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('34') && d.length === 11) d = d.slice(2);
  return d;
}

// ¿Lo escrito es un telefono o un trozo? Tres digitos como poco y nada que no sea de telefono.
export function pareceTelefono(consulta: string): boolean {
  const c = (consulta ?? '').trim();
  return /^[+(]?[\d\s().\-]+$/.test(c) && soloDigitos(c).length >= 3;
}

// Lo escrito con prefijo explicito se compara sin el: "+34 612" tiene que encontrar 612 345 678.
export function consultaNacional(consulta: string): string {
  const c = (consulta ?? '').trim();
  const d = soloDigitos(c);
  if (c.startsWith('+34')) return d.slice(2);
  if (d.startsWith('0034')) return d.slice(4);
  return d;
}

export function coincideTelefono(guardado: string | null | undefined, consulta: string): boolean {
  const q = consultaNacional(consulta);
  if (q.length < 3) return false;
  const nacional = normalizarTelefono(guardado);
  if (!nacional) return false;
  return nacional.includes(q) || soloDigitos(guardado).includes(q);
}

// 612 345 678 para enseñarlo. Lo que no sea un numero nacional de nueve cifras se deja tal cual.
export function formatearTelefono(s: string | null | undefined): string {
  const d = normalizarTelefono(s);
  if (d.length === 9) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  return (s ?? '').trim();
}
