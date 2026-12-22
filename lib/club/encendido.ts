// Si este negocio tiene club, para quien lo pregunta sin poder esperar a la red: el mapa de Ajustes y su
// buscador son funciones puras. La respuesta la trae useClub(); aqui queda apuntada la ultima, tambien en
// este navegador, para que «Fidelización» no aparezca un instante y se vaya.
const CLAVE = 'mecha:club';

function leer(): boolean {
  try { return globalThis.localStorage?.getItem(CLAVE) === '1'; } catch { return false; }
}

let encendido = leer();

export const clubEncendido = (): boolean => encendido;

export function apuntarClub(tiene: boolean): void {
  if (tiene === encendido) return;
  encendido = tiene;
  try {
    if (tiene) globalThis.localStorage?.setItem(CLAVE, '1');
    else globalThis.localStorage?.removeItem(CLAVE);
  } catch { /* sin almacen se vuelve a preguntar */ }
}
