// Iconos de linea de la agenda: un solo grosor y sin color propio. Solo se usan
// cuando dicen algo que el texto no diga mejor. Ver docs/fase-b/LENGUAJE.md.
const TRAZOS: Record<string, string> = {
  izquierda: 'M15 6l-6 6 6 6',
  derecha: 'M9 6l6 6-6 6',
  abajo: 'M6 9l6 6 6-6',
  mas: 'M12 5v14M5 12h14',
  cerrar: 'M6 6l12 12M18 6L6 18',
  puntos: 'M5 12h.01M12 12h.01M19 12h.01',
  filtros: 'M4 7h16M7 12h10M10 17h4',
  check: 'M5 12.5l4.5 4.5L19 7.5',
};

export function Trazo({ nombre, size = 18, grosor = 1.6 }: { nombre: keyof typeof TRAZOS | string; size?: number; grosor?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={nombre === 'puntos' ? 2.6 : grosor}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={TRAZOS[nombre] ?? ''} />
    </svg>
  );
}
