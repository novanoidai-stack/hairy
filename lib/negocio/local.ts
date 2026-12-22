// Como se llama el sitio. En una barberia nadie dice «salon»: `local('Horario del salón')`.
//
// Un solo texto, y no dos como en voz(): aqui cambia siempre el mismo nombre con lo que lleva
// pegado, y la tabla entera cabe en esta pagina. La prueba (local.test.ts) pasa por ella todos los
// textos del programa y falla si alguno sale a medias. Con huecos se usa como etiqueta,
// local`${nombre} no está en el salón`, para no tocar lo que ha escrito una persona.
import { tipoActual } from './perfil.ts';

const ARTICULOS: Record<string, string> = {
  el: 'la', del: 'de la', al: 'a la', un: 'una', este: 'esta', ese: 'esa', otro: 'otra', nuestro: 'nuestra',
  los: 'las', unos: 'unas', otros: 'otras', nuestros: 'nuestras',
};

// Mantiene la mayuscula del principio: «El salón» es «La barbería».
function comoEra(antes: string, despues: string): string {
  return antes[0] !== antes[0].toLowerCase() ? despues[0].toUpperCase() + despues.slice(1) : despues;
}

// Sin «mirar atras» en las expresiones: un Safari de hace unos anos no sabe leerlas y no abriria la app.
export function enBarberia(texto: string): string {
  if (!/sal[oó]n/i.test(texto)) return texto;
  return texto
    // «todo el salón», «todo tu salón»
    .replace(/(^|[^\p{L}])(todo)(?= (?:el|tu|su|mi|este) salón(?!\p{L}))/giu, (_, a, t) => a + comoEra(t, 'toda'))
    .replace(/(^|[^\p{L}])(el|del|al|un|este|ese|otro|nuestro|los|unos|otros|nuestros)(?= (?:siguiente )?sal(?:ón|ones)(?!\p{L}))/giu, (_, a, d) => a + comoEra(d, ARTICULOS[d.toLowerCase()]))
    .replace(/(^|[^\p{L}])(salón|salones)(?!\p{L})/giu, (_, a, s) => a + comoEra(s, s.length === 5 ? 'barbería' : 'barberías'))
    // Lo que concuerda detras: «el salón está cerrado», «salones encontrados». Con «ha» no cambia.
    .replace(/(barberías? (?:está |estaba |queda )?)(cerrad|abiert|list|asignad|nuev|enter|encontrad)o(s?)(?!\p{L})/giu, '$1$2a$3');
}

export function local(texto: string | TemplateStringsArray, ...huecos: unknown[]): string {
  const barberia = tipoActual() === 'barberia';
  if (typeof texto === 'string') return barberia ? enBarberia(texto) : texto;
  return texto.reduce((s, trozo, i) => s + (barberia ? enBarberia(trozo) : trozo) + (i < huecos.length ? String(huecos[i]) : ''), '');
}
