// Telefono de la clienta. Logica pura: la usa el portal y la prueban los tests de Deno.
//
// La version anterior daba por bueno cualquier numero de 8 a 15 cifras y le ponia un `+`
// delante: un fijo 912 345 678 salia como +912345678, que es un numero de la India. El
// WhatsApp no llegaba y la clienta quedaba duplicada, porque el servidor ya no la reconocia.
// Ahora, sin prefijo solo vale un numero espanol. Quien es de fuera escribe su `+`.

export interface TelefonoNormalizado {
  e164: string;
  esValido: boolean;
  esMovilEspana: boolean;
}

const MOVIL_ES = /^[67]\d{8}$/;
const NUMERO_ES = /^[6-9]\d{8}$/;

export function normalizarTelefonoE164(tel: string): TelefonoNormalizado {
  const limpio = (tel || '').trim();
  const invalido = { e164: limpio, esValido: false, esMovilEspana: false };
  if (!limpio) return { e164: '', esValido: false, esMovilEspana: false };

  const cifras = limpio.replace(/\D/g, '');
  const internacional = limpio.startsWith('+') || cifras.startsWith('00');
  const sinCeros = cifras.replace(/^00/, '');

  if (internacional) {
    if (sinCeros.startsWith('34')) {
      const nacional = sinCeros.slice(2);
      if (!NUMERO_ES.test(nacional)) return invalido;
      return { e164: `+${sinCeros}`, esValido: true, esMovilEspana: MOVIL_ES.test(nacional) };
    }
    if (sinCeros.length < 8 || sinCeros.length > 15) return invalido;
    return { e164: `+${sinCeros}`, esValido: true, esMovilEspana: false };
  }

  // 34 612 345 678 escrito sin el +: es lo que pega quien copia de la agenda del movil.
  const nacional = /^34[6-9]\d{8}$/.test(cifras) ? cifras.slice(2) : cifras;
  if (!NUMERO_ES.test(nacional)) return invalido;
  return { e164: `+34${nacional}`, esValido: true, esMovilEspana: MOVIL_ES.test(nacional) };
}

// Agrupa de tres en tres mientras se escribe. Un numero con + se deja como lo escribe ella:
// cada pais agrupa a su manera y equivocarse aqui es peor que no agrupar.
export function formatearTelefono(valor: string): string {
  const limpio = valor.replace(/[^\d+\s]/g, '');
  if (limpio.trimStart().startsWith('+') || limpio.trimStart().startsWith('00')) return limpio;
  const cifras = limpio.replace(/\D/g, '').slice(0, 9);
  return cifras.replace(/(\d{3})(?=\d)/g, '$1 ');
}
