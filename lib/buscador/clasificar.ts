// ¿Lo escrito se busca, se ejecuta o se le pide al asistente? Se decide en cada tecla y sin red,
// asi que son reglas: el primer verbo, los signos y la longitud. Si hay duda se trata como busqueda
// y el asistente queda a una fila: una busqueda que no encuentra se ve, una frase mal mandada gasta.
import { normalizar } from './texto.ts';
import { pareceTelefono } from './telefono.ts';

export type TipoEntrada = 'vacio' | 'telefono' | 'busqueda' | 'accion' | 'frase';

export interface Clasificacion {
  tipo: TipoEntrada;
  normal: string;
  palabras: number;
}

// Empiezan una orden o una pregunta. Solo cuentan con mas palabras detras: "confirma" a secas es
// una busqueda; "confirma las de manana" es una orden.
const ARRANQUES = new Set([
  'mueve', 'muevo', 'mover', 'muevela', 'muevelo', 'pasa', 'pasame', 'cambia', 'cambiame', 'retrasa', 'adelanta', 'aplaza',
  'reprograma', 'reagenda', 'cancela', 'cancelame', 'anula', 'confirma', 'confirmame', 'reenvia', 'avisa', 'avisame',
  'recuerda', 'recuerdale', 'bloquea', 'bloqueame', 'desbloquea', 'libera', 'apunta', 'apuntame', 'crea', 'creame',
  'anade', 'anademe', 'pon', 'ponme', 'ponle', 'quita', 'quitame', 'borra', 'elimina', 'envia', 'enviale', 'manda',
  'mandale', 'escribe', 'escribele', 'dame', 'dime', 'muestra', 'muestrame', 'ensename', 'ensena', 'explica',
  'explicame', 'hazme', 'haz', 'calcula', 'compara', 'analiza', 'resume', 'resumeme', 'optimiza', 'organiza',
  'compacta', 'sugiere', 'sugiereme', 'recomienda', 'recomiendame', 'redacta', 'prepara', 'preparame', 'genera',
  'revisa', 'ayuda', 'ayudame', 'necesito', 'quiero', 'quisiera', 'puedes', 'podrias', 'tengo', 'tenemos', 'hay',
  'cuanto', 'cuanta', 'cuantos', 'cuantas', 'que', 'quien', 'quienes', 'cual', 'cuales', 'cuando', 'donde', 'como',
  'porque', 'por', 'sabes', 'lista', 'listame',
]);

// Ordenes que el catalogo resuelve solo: se ejecutan sin asistente.
const DIRECTAS = [
  /^(nueva|nuevo|crear) (cita|reserva)\b/,
  /^(anadir|nueva|nuevo|crear) (clienta?|cliente)\b/,
  /^cobra(r|le)?\b/,
  /^bloquear\b/,
  /^abrir caja\b/,
  /^(ir|ve|vete|voy|llevame|abre|abrir) (a|al|la|el)?\s?\S+/,
];

const HORA_O_DIA = /\b(a las?|de las?|hoy|manana|pasado|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/;

export function clasificarEntrada(texto: string): Clasificacion {
  const bruto = (texto ?? '').trim();
  const normal = normalizar(bruto);
  const lista = normal ? normal.split(' ') : [];
  const n = lista.length;
  if (!normal) return { tipo: 'vacio', normal, palabras: 0 };
  if (pareceTelefono(bruto)) return { tipo: 'telefono', normal, palabras: n };
  if (bruto.includes('?') || bruto.includes('¿')) return { tipo: 'frase', normal, palabras: n };
  if (DIRECTAS.some((r) => r.test(normal))) return { tipo: 'accion', normal, palabras: n };
  if (n >= 2 && ARRANQUES.has(lista[0])) return { tipo: 'frase', normal, palabras: n };
  if (n >= 5) return { tipo: 'frase', normal, palabras: n };
  if (n >= 3 && HORA_O_DIA.test(normal)) return { tipo: 'frase', normal, palabras: n };
  return { tipo: 'busqueda', normal, palabras: n };
}

export type VerboDirecto = 'ir' | 'cobrar' | 'nueva-cita';

// "ir a caja", "cobrar a Marta", "nueva cita para Marta": el verbo dice que hacer y el resto, con que.
// El resto se busca como cualquier otra cosa; sin esto, la busqueda exigiria encontrar tambien el verbo.
export function leerDirecta(texto: string): { verbo: VerboDirecto; resto: string } | null {
  const n = normalizar(texto);
  let m = /^(?:ir|ve|vete|voy|llevame|abre|abrir)(?: a la| a el| al| a| la| el)?\s+(.+)$/.exec(n);
  if (m) return { verbo: 'ir', resto: m[1] };
  m = /^cobra(?:r|le)?(?: a la| a)?\s+(.+)$/.exec(n);
  if (m) return { verbo: 'cobrar', resto: m[1] };
  m = /^(?:nueva|nuevo|crear|apuntar) (?:cita|reserva)(?: para la| para| a la| a| de)?\s+(.+)$/.exec(n);
  if (m) return { verbo: 'nueva-cita', resto: m[1] };
  return null;
}
