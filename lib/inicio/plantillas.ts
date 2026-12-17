// Para quien no tiene nada que subir: una carta de partida por tipo de salon. Los
// precios son orientativos y se ven antes de guardar, cada uno se cambia de un toque.
// Los tiempos de color llevan su reposo puesto: es justo lo que nadie rellena a mano.

import type { ServicioBorrador, TipoSalon } from './tipos';

type Fila = [nombre: string, minutos: number, precio: number, categoria: string, tramos?: [number, number, number]];

const CARTAS: Record<TipoSalon, Fila[]> = {
  peluqueria: [
    ['Corte de mujer', 45, 25, 'Corte'],
    ['Corte de caballero', 30, 15, 'Corte'],
    ['Corte infantil', 30, 12, 'Corte'],
    ['Lavar y peinar', 30, 18, 'Peinado'],
    ['Recogido', 60, 45, 'Peinado'],
    ['Tinte de raíz', 75, 38, 'Color', [25, 35, 15]],
    ['Tinte completo', 90, 48, 'Color', [30, 40, 20]],
    ['Mechas', 115, 75, 'Color', [50, 35, 30]],
    ['Balayage', 140, 95, 'Color', [60, 45, 35]],
    ['Matiz', 40, 20, 'Color', [15, 15, 10]],
    ['Alisado de keratina', 115, 120, 'Tratamientos', [40, 30, 45]],
    ['Tratamiento reconstructor', 35, 25, 'Tratamientos', [10, 15, 10]],
  ],
  barberia: [
    ['Corte', 30, 15, 'Corte'],
    ['Corte con degradado', 40, 18, 'Corte'],
    ['Corte infantil', 25, 12, 'Corte'],
    ['Corte y barba', 45, 22, 'Corte y barba'],
    ['Arreglo de barba', 20, 10, 'Barba'],
    ['Afeitado clásico', 30, 15, 'Barba'],
    ['Cejas', 10, 5, 'Barba'],
  ],
  estetica: [
    ['Limpieza facial', 60, 45, 'Facial'],
    ['Lifting de pestañas', 60, 45, 'Facial'],
    ['Diseño de cejas', 20, 12, 'Facial'],
    ['Depilación de piernas', 40, 28, 'Depilación'],
    ['Depilación de ingles', 20, 14, 'Depilación'],
    ['Depilación de axilas', 15, 10, 'Depilación'],
    ['Masaje relajante', 60, 45, 'Corporal'],
    ['Maquillaje', 45, 35, 'Maquillaje'],
  ],
  unas: [
    ['Manicura', 30, 14, 'Manos'],
    ['Manicura semipermanente', 45, 20, 'Manos'],
    ['Uñas de gel', 75, 35, 'Manos'],
    ['Relleno de gel', 60, 28, 'Manos'],
    ['Retirada', 20, 10, 'Manos'],
    ['Pedicura', 45, 22, 'Pies'],
    ['Pedicura semipermanente', 60, 28, 'Pies'],
  ],
};

export const TIPOS_SALON: { id: TipoSalon; nombre: string }[] = [
  { id: 'peluqueria', nombre: 'Peluquería' },
  { id: 'barberia', nombre: 'Barbería' },
  { id: 'estetica', nombre: 'Estética' },
  { id: 'unas', nombre: 'Uñas' },
];

export function cartaDe(tipo: TipoSalon): ServicioBorrador[] {
  return CARTAS[tipo].map(([nombre, minutos, precio, categoria, tramos], i) => ({
    id: `plantilla-${tipo}-${i}`,
    nombre,
    minutos,
    precio,
    categoria,
    antes: tramos ? tramos[0] : null,
    reposo: tramos ? tramos[1] : null,
    despues: tramos ? tramos[2] : null,
    reposoOrigen: tramos ? 'plantilla' : null,
  }));
}

// Lo mas probable, primero: un salon que se llama «Barbería Sol» no tiene por que buscarla.
export function tiposEnOrden(probable: TipoSalon | null): { id: TipoSalon; nombre: string }[] {
  return [...TIPOS_SALON].sort((a, b) => Number(b.id === probable) - Number(a.id === probable));
}

// El nombre suele decirlo todo, y ahorra una pregunta.
export function tipoProbable(nombreSalon: string): TipoSalon | null {
  const n = nombreSalon.toLowerCase();
  if (/barber|barbero|barbershop/.test(n)) return 'barberia';
  if (/u[ñn]as|nails|manicura/.test(n)) return 'unas';
  if (/est[eé]tica|beauty|belleza|spa\b/.test(n)) return 'estetica';
  if (/pelu|hair|estilist|coiffure/.test(n)) return 'peluqueria';
  return null;
}
