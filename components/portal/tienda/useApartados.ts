// Lo que esta persona tiene apartado, guardado en su movil: sin cuenta, el codigo solo lo sabe el. Se
// ve tambien sin conexion, que es cuando mas falta hace (en un local sin cobertura).

import { useEffect, useRef, useState } from 'react';
import { guardarLocal, leerLocal } from '@/lib/portal/almacen';
import { alDia, recordar, type Apartado } from '@/lib/portal/tienda';
import { misApartados } from '@/lib/portal/tiendaRed';

export function useApartados(slug: string) {
  const memoria = `tienda-mios:${slug}`;
  const [mios, setMios] = useState<Apartado[]>(() => alDia(leerLocal<Apartado[]>(memoria) ?? [], [], new Date()));
  const ultimos = useRef(mios);

  // Se parte de lo guardado, no de lo pintado: puede haber otra pestana abierta con la misma tienda.
  const cambiar = (como: (previos: Apartado[]) => Apartado[]) => {
    ultimos.current = como(leerLocal<Apartado[]>(memoria) ?? ultimos.current);
    guardarLocal(memoria, ultimos.current);
    setMios(ultimos.current);
  };

  const refrescar = () => {
    const ids = ultimos.current.map((a) => a.id);
    if (!ids.length) return;
    // Sin respuesta se queda lo que habia: es justo para lo que esta guardado.
    misApartados(ids).then((servidor) => cambiar((previos) => alDia(previos, servidor, new Date())), () => undefined);
  };

  useEffect(refrescar, []);

  return {
    mios,
    refrescar,
    apuntar: (a: Apartado) => cambiar((previos) => recordar(previos, a)),
    quitar: (a: Apartado) => cambiar((previos) => previos.filter((x) => x.id !== a.id)),
  };
}
