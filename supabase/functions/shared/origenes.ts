// Que paginas pueden llamar a una funcion publica desde el navegador. Un negocio con su propia web la
// tiene en <slug>.mechaa.es: sin contar esas direcciones, su captcha y sus avisos no funcionan, y lo
// hacen en silencio. CORS no autoriza a nadie: solo dice a que paginas les deja leer la respuesta el navegador.

const FIJOS = ['https://www.mechaa.es', 'https://mechaa.es', 'https://hairy-two.vercel.app', 'https://www.novanoidai.com'];
const DE_UN_NEGOCIO = /^https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?\.mechaa\.es$/;
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export function origenPermitido(origen: string): boolean {
  return FIJOS.includes(origen) || DE_UN_NEGOCIO.test(origen) || LOCAL.test(origen);
}

export function corsPublico(req: Request): Record<string, string> {
  const origen = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': origenPermitido(origen) ? origen : FIJOS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-forwarded-for',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}
