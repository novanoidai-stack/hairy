// Telefonos de la cartera.
//
// Por que existe: la lista buscaba con `telefono.includes(lo_que_escribes)`, asi
// que "600 666 777" no encontraba a quien tenia guardado "+34600666777" (H-2.6).
// En un mostrador el numero se dicta y se teclea con espacios: era el caso normal.
//
// `normalizarTelefono` tiene que decir LO MISMO que public.normalizar_telefono() de la BD:
// solo digitos y fuera el prefijo internacional 00. Si cambia alli, cambia aqui.
// Modulo puro: `deno test lib/clientes/`.

/** Mismo criterio que public.normalizar_telefono(): digitos y sin el 00 inicial. */
export function normalizarTelefono(valor: string | null | undefined): string {
  return (valor ?? '').replace(/\D/g, '').replace(/^00/, '');
}

/** Lo mismo sin el 34 de Espana: un mismo numero puede estar guardado con y sin prefijo. */
function sinPrefijoEspana(digitos: string): string {
  return digitos.replace(/^34(?=\d{9}$)/, '');
}

/**
 * Si `consulta` es un trozo del telefono. La consulta llega con espacios, guiones o
 * parentesis; el telefono, como este guardado. Vale para numeros enteros y para trozos.
 */
export function telefonoCoincide(telefono: string | null | undefined, consulta: string): boolean {
  const q = normalizarTelefono(consulta);
  if (!q) return false;
  const t = normalizarTelefono(telefono);
  if (!t) return false;
  return t.includes(q) || t.includes(sinPrefijoEspana(q));
}

/** Dos telefonos son el mismo aunque uno lleve prefijo y el otro no. */
export function mismoTelefono(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = sinPrefijoEspana(normalizarTelefono(a));
  const y = sinPrefijoEspana(normalizarTelefono(b));
  return x.length >= 7 && x === y;
}

/** Para leerlo en voz alta en el mostrador: 600 666 777. */
export function telefonoLegible(valor: string | null | undefined): string {
  const original = (valor ?? '').trim();
  if (!original) return '';
  const d = normalizarTelefono(original);
  const nacional = sinPrefijoEspana(d);
  if (nacional.length === 9) return `${nacional.slice(0, 3)} ${nacional.slice(3, 6)} ${nacional.slice(6)}`;
  return original.startsWith('+') || d.length > 9 ? `+${d}` : original;
}

/** Numero para un enlace de WhatsApp: con prefijo de pais y sin el signo +. */
export function telefonoParaWhatsapp(valor: string | null | undefined): string | null {
  const d = normalizarTelefono(valor);
  if (d.length < 8) return null;
  return /^[6789]\d{8}$/.test(d) ? `34${d}` : d;
}

/**
 * Como se guarda un telefono que entra por importacion. La cartera vive en E.164
 * (+34...), que es lo que usan el portal y WhatsApp para reconocer a una clienta.
 * Lo que no se entiende se deja tal cual: un dato raro es mejor que un dato perdido.
 */
export function telefonoParaGuardar(valor: string | null | undefined): string | null {
  const original = (valor ?? '').trim();
  if (!original) return null;
  const d = normalizarTelefono(original);
  if (/^[6789]\d{8}$/.test(d)) return `+34${d}`;
  if (/^34[6789]\d{8}$/.test(d)) return `+${d}`;
  if ((original.startsWith('+') || original.startsWith('00')) && d.length >= 8 && d.length <= 15) return `+${d}`;
  return original;
}
