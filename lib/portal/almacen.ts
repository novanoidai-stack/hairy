// sessionStorage y localStorage con red de seguridad. En un navegador privado o dentro de la app de
// Instagram pueden fallar, y un portal de reservas no se cae por no poder recordar algo.

export function leerSesion<T>(clave: string): T | null {
  try {
    const v = sessionStorage.getItem(clave);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

export function guardarSesion(clave: string, valor: unknown): void {
  try {
    sessionStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    // Sin memoria de sesion el flujo funciona igual: solo se pierde al recargar.
  }
}

export function borrarSesion(clave: string): void {
  try {
    sessionStorage.removeItem(clave);
  } catch {
    // Nada que limpiar.
  }
}

export function leerLocal<T>(clave: string): T | null {
  try {
    const v = localStorage.getItem(clave);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

export function guardarLocal(clave: string, valor: unknown): void {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    // Solo es una aceleracion para la proxima visita.
  }
}
