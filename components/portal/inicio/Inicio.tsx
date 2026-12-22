import type { WebNegocio } from '@/lib/portal/web';

// Se pinta tambien en el build, sin navegador: ni `window` al pintar, ni `style={...}`.
export function Inicio({ datos }: { datos: WebNegocio; propio: boolean }) {
  return <section className="pantalla"><h1 className="titular">{datos.nombre}</h1><p className="entradilla">{datos.descripcion}</p></section>;
}
