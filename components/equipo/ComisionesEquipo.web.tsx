// Comisiones del equipo: lo que se debe a cada persona, lo pagado, el "que pasa si" y las
// liquidaciones en una sola vista. Viene de Informes: quien paga las comisiones esta en Equipo.
// Esqueleto para que la pestana de Equipo pueda colocarlo ya; el contenido llega en el siguiente
// commit.
import { Cargando, Seccion } from '@/components/numeros/kit.web';

export function ComisionesEquipo({ isMobile: _isMobile, negocioId: _negocioId }: { isMobile: boolean; negocioId: string }) {
  return (
    <Seccion titulo="Comisiones">
      <Cargando lineas={4} />
    </Seccion>
  );
}
