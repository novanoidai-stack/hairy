// El tema de la app de gestion: Automatico, Claro u Oscuro. Se recuerda por dispositivo y no por
// cuenta, igual que el brillo de la pantalla: el mismo salon puede querer oscuro en la tableta del
// mostrador y claro en el movil.
//
// Sin dependencias de React Native: lo leen tambien los tests. El arranque sin destello no pasa por
// aqui, porque tiene que correr antes que el bundle: scripts/postbuild-web.mjs mete en el <head> un
// script con esta misma logica y scripts/vigilantes/tema.test.mjs comprueba que no se separen.

export type ThemeMode = 'system' | 'light' | 'dark';

/** Por defecto, claro: nadie ve un cambio que no ha pedido. */
export const TEMA_DEFECTO: ThemeMode = 'light';

/**
 * Clave en localStorage. Es nueva a proposito: `@hairy:theme` existio en web, y quien lo hubiera
 * tocado cuando el oscuro estaba a medias no debe encontrarse la app en negro al actualizar.
 */
export const CLAVE_TEMA = 'mecha:tema';

export const OPCIONES_TEMA: Array<{ value: ThemeMode; label: string }> = [
  { value: 'system', label: 'Automático' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
];

export function esModoTema(v: unknown): v is ThemeMode {
  return v === 'system' || v === 'light' || v === 'dark';
}

export function esOscuro(modo: ThemeMode, sistema: string | null | undefined): boolean {
  return modo === 'system' ? sistema === 'dark' : modo === 'dark';
}

export function leerTema(): ThemeMode {
  try {
    const guardado = globalThis.localStorage?.getItem(CLAVE_TEMA);
    return esModoTema(guardado) ? guardado : TEMA_DEFECTO;
  } catch {
    return TEMA_DEFECTO; // modo privado: sin almacen, se queda en claro
  }
}

export function guardarTema(modo: ThemeMode) {
  try { globalThis.localStorage?.setItem(CLAVE_TEMA, modo); } catch { /* modo privado */ }
}

/** Pinta el tema en la raiz. El CSS hace el resto: todos los colores cuelgan de este atributo. */
export function aplicarTema(oscuro: boolean) {
  if (typeof document === 'undefined') return;
  const raiz = document.documentElement;
  if (oscuro) raiz.setAttribute('data-tema', 'oscuro');
  else raiz.removeAttribute('data-tema');
  // La barra del navegador en el movil sigue al lienzo.
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.setAttribute('content', oscuro ? '#000000' : '#FFFFFF');
  });
}
