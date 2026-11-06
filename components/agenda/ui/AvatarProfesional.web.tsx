import { iniciales } from '@/lib/agenda/columnas';

// El color de cada profesional ya no pinta nada en la agenda: el color significa
// algo y de quien es una cita lo dice su columna.
export function AvatarProfesional({
  nombre,
  foto,
  size = 24,
}: {
  nombre?: string | null;
  foto?: string | null;
  size?: number;
}) {
  return (
    <span className="ag-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }} aria-hidden>
      {foto ? <img src={foto} alt="" loading="lazy" decoding="async" /> : iniciales(nombre)}
    </span>
  );
}
