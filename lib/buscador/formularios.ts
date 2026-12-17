// Los dos formularios que salen en la propia ventana: bloquear y dar de alta. Solo su forma; lo que
// se hace con ellos vive en useAsistenteMecha.
import type { Bloque } from '@/lib/chispaBloques';
import { diaClave } from './fechaHora.ts';
import type { ProfesionalBusqueda } from './indice.ts';
import { voz } from '../negocio/voz.ts';

type Formulario = Extract<Bloque, { tipo: 'formulario' }>;

export function formularioBloqueo(id: string, d: {
  profesionales: ProfesionalBusqueda[];
  profesionalId: string;
  fecha: Date;
  motivo: string | null;
}): Formulario {
  return {
    tipo: 'formulario', id, titulo: '', enviarLabel: 'Seguir',
    campos: [
      {
        key: 'profesional', label: 'Quién', tipo: 'select', requerido: true, valor: d.profesionalId,
        opciones: [
          ...d.profesionales.map((p) => ({ valor: p.id, label: p.nombre })),
          ...(d.profesionales.length > 1 ? [{ valor: '*', label: 'Todo el equipo' }] : []),
        ],
      },
      { key: 'fecha', label: 'Día', tipo: 'fecha', requerido: true, valor: diaClave(d.fecha) },
      { key: 'desde', label: 'Desde', tipo: 'hora', requerido: true, valor: '' },
      { key: 'hasta', label: 'Hasta', tipo: 'hora', requerido: true, valor: '' },
      { key: 'motivo', label: 'Motivo (opcional)', tipo: 'texto', valor: d.motivo ?? '' },
    ],
  };
}

export function formularioAlta(id: string, nombre: string, telefono: string): Formulario {
  return {
    tipo: 'formulario', id, titulo: '', enviarLabel: voz('Añadir clienta', 'Añadir cliente'),
    campos: [
      { key: 'nombre', label: 'Nombre', tipo: 'texto', requerido: true, valor: nombre },
      { key: 'telefono', label: 'Teléfono', tipo: 'tel', valor: telefono },
    ],
  };
}
