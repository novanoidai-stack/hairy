// Guardar y recuperar el borrador. Dos copias con trabajos distintos:
//   - localStorage: al instante y sin red. Es la que permite cerrar la pestana a mitad
//     de una frase y seguir sin perder una letra.
//   - negocio_config.config.inicio: al cambiar de pregunta. Es la que permite empezar en
//     el movil y seguir en el ordenador del salon. Sin clientas: datos personales que
//     pesarian en un jsonb que la agenda lee en cada carga, y que aqui no hacen falta.

import { semanaPorDefecto } from './horario';
import { salonVacio } from './salon';
import type { Borrador, PasoId } from './tipos';

export function borradorVacio(): Borrador {
  return {
    version: 1,
    paso: 'salon',
    salon: salonVacio(),
    equipoModo: null,
    personas: [],
    servicios: [],
    origenServicios: null,
    horario: semanaPorDefecto(),
    horarioTocado: false,
    clientasModo: null,
    clientas: [],
    citas: [],
    clientasGuardadas: 0,
    quitados: { servicios: [], personas: [] },
    privacidadAceptada: false,
    actualizado: 0,
  };
}

const claveLocal = (negocioId: string) => `mecha-inicio-borrador:${negocioId}`;

interface Almacen {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

// Sobre lo que venga de fuera: un borrador de una version anterior o a medio escribir
// no puede tumbar la primera pantalla que ve un cliente.
export function sanearBorrador(valor: unknown): Borrador | null {
  if (!valor || typeof valor !== 'object') return null;
  const v = valor as Partial<Borrador>;
  if (v.version !== 1 || typeof v.paso !== 'string') return null;
  const base = borradorVacio();
  return {
    ...base,
    ...v,
    salon: { ...base.salon, ...(v.salon ?? {}) },
    personas: Array.isArray(v.personas) ? v.personas : [],
    servicios: Array.isArray(v.servicios) ? v.servicios : [],
    clientas: Array.isArray(v.clientas) ? v.clientas : [],
    citas: Array.isArray(v.citas) ? v.citas : [],
    quitados: { ...base.quitados, ...(v.quitados ?? {}) },
    horario: Array.isArray(v.horario) && v.horario.length === 7 ? v.horario : base.horario,
  };
}

export function leerLocal(negocioId: string, almacen: Almacen | null): Borrador | null {
  if (!almacen) return null;
  try {
    const crudo = almacen.getItem(claveLocal(negocioId));
    return crudo ? sanearBorrador(JSON.parse(crudo)) : null;
  } catch {
    return null;
  }
}

export function escribirLocal(negocioId: string, b: Borrador, almacen: Almacen | null): void {
  try {
    almacen?.setItem(claveLocal(negocioId), JSON.stringify(b));
  } catch {
    /* Modo privado o sin espacio: sigue la copia del servidor. */
  }
}

export function borrarLocal(negocioId: string, almacen: Almacen | null): void {
  try {
    almacen?.removeItem(claveLocal(negocioId));
  } catch {
    /* Nada que hacer: el borrador huerfano no se usa al estar terminado. */
  }
}

export function paraElServidor(b: Borrador): Omit<Borrador, 'clientas' | 'citas'> {
  const { clientas: _c, citas: _ci, ...resto } = b;
  return resto;
}

// De las dos copias manda la mas reciente. Si la del servidor gana, se conservan las
// clientas de la local: la del servidor no las lleva, y sin esto se perderian al abrir
// el mismo borrador en otra pestana.
export function elegirBorrador(local: Borrador | null, remoto: Borrador | null): Borrador | null {
  if (!local) return remoto;
  if (!remoto) return local;
  if (remoto.actualizado > local.actualizado) {
    return { ...remoto, clientas: local.clientas, citas: local.citas };
  }
  return local;
}

export function conPaso(b: Borrador, paso: PasoId): Borrador {
  return { ...b, paso };
}
