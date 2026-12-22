// Cada pagina nueva trae sus propios textos: el diccionario comun (lib/portalI18n.ts) lo descarga
// tambien quien solo viene a reservar, y no tiene por que pagar los del club.
//
//   const { t } = textosDe(ES, EN, marca.idioma);
//
// `en` tiene que tener las mismas claves que `es`: si falta una, no compila. Reglas de LENGUAJE.md:
// frases cortas, tuteo, sin exclamaciones, el boton dice lo que pasa y un error dice que hacer. No se
// nombra a Mecha: aqui manda el negocio (lo vigila portal-ligero).

import { localeOf, normLang } from '@/lib/portalI18n';

export type Traducir<C extends string> = (clave: C, vars?: Record<string, string | number>) => string;

export function textosDe<C extends string>(es: Record<C, string>, en: Record<C, string>, idioma?: string | null): { t: Traducir<C>; loc: string } {
  const d = normLang(idioma) === 'en' ? en : es;
  return {
    loc: localeOf(idioma),
    t: (clave, vars) => {
      let s: string = d[clave] ?? es[clave] ?? clave;
      if (vars) for (const k of Object.keys(vars)) s = s.split(`{${k}}`).join(String(vars[k]));
      return s;
    },
  };
}
