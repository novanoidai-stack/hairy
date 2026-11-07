// Fases de un servicio: la secuencia de trabajo y reposo que manda en la agenda.
//
// Un servicio guarda dos cosas que tienen que decir lo mismo: tres tiempos resumidos (activa,
// espera, extra) y, si hace falta mas detalle, una plantilla en `servicios.fases`. Si hay plantilla,
// `sembrar_fases_de_cita` usa esa y el reposo sale de ella: cambiar solo los tres numeros dejaba la
// cita con el reposo antiguo sin que nadie se enterase. Por eso aqui se edita siempre la secuencia y
// los tres numeros se derivan de ella.
//
// Las reglas son las del CHECK `fases_servicio_validas`. Si cambian alli, cambian aqui.

export type TipoFase = 'activa' | 'reposo' | 'transicion';

export interface Fase {
  tipo: TipoFase;
  min: number;
  etiqueta?: string | null;
  recurso_tipo?: string | null;
}

export interface TiemposServicio {
  duracion_activa_min?: number | null;
  duracion_espera_min?: number | null;
  duracion_activa_extra_min?: number | null;
  fases?: unknown;
}

const TIPOS: TipoFase[] = ['activa', 'reposo', 'transicion'];

export const ETIQUETA_TIPO: Record<TipoFase, string> = { activa: 'Trabajo', reposo: 'Reposo', transicion: 'Cambio' };

// Lo que hay en la columna, tal cual, o nada si no se puede leer como secuencia.
function plantillaDe(valor: unknown): Fase[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((f) => {
    const o = f as Partial<Fase> | null;
    const min = Number(o?.min);
    if (!o || !TIPOS.includes(o.tipo as TipoFase) || !(min > 0)) return [];
    return [{
      tipo: o.tipo as TipoFase,
      min,
      ...(o.etiqueta ? { etiqueta: o.etiqueta } : {}),
      ...(o.recurso_tipo ? { recurso_tipo: o.recurso_tipo } : {}),
    }];
  });
}

// La plantilla manda si la hay. Sin ella, la secuencia sale de los tres tiempos.
export function fasesDeServicio(s: TiemposServicio): Fase[] {
  const plantilla = plantillaDe(s.fases);
  if (plantilla.length) return plantilla;
  const activa = Number(s.duracion_activa_min) || 30;
  const espera = Number(s.duracion_espera_min) || 0;
  const extra = Number(s.duracion_activa_extra_min) || 0;
  // Sin reposo no hay nada que separe el trabajo de antes del de despues: es un solo tramo.
  if (espera <= 0) return [{ tipo: 'activa', min: activa + extra }];
  const lista: Fase[] = [{ tipo: 'activa', min: activa }, { tipo: 'reposo', min: espera }];
  if (extra > 0) lista.push({ tipo: 'activa', min: extra });
  return lista;
}

const suma = (fases: Fase[]) => fases.reduce((t, f) => t + (Number(f.min) || 0), 0);

export const totalDeFases = suma;

// La cita dura lo que dicen las tres columnas, no la plantilla: si no cuadran, la agenda conserva los
// reposos y encoge el trabajo para que quepa. No esta roto, pero nadie lo ve, y al editar una fase la
// cita saltaria a durar lo que sumen. Devuelve los dos numeros para poder decirlo antes.
export function desajusteDeServicio(s: TiemposServicio): { cita: number; fases: number } | null {
  const plantilla = plantillaDe(s.fases);
  if (!plantilla.length) return null;
  const cita = (Number(s.duracion_activa_min) || 0) + (Number(s.duracion_espera_min) || 0) + (Number(s.duracion_activa_extra_min) || 0);
  const fases = suma(plantilla);
  return cita === fases ? null : { cita, fases };
}
export const reposoDeFases = (fases: Fase[]) => suma(fases.filter((f) => f.tipo === 'reposo'));

// Igual que el servidor: `duracion_espera_min` es el primer reposo. Lo de despues va a `extra` entero
// para que la suma de los tres sea la duracion real de la cita.
export function duracionesDeFases(fases: Fase[]) {
  const i = fases.findIndex((f) => f.tipo === 'reposo');
  if (i < 0) return { duracion_activa_min: suma(fases), duracion_espera_min: 0, duracion_activa_extra_min: 0 };
  return {
    duracion_activa_min: suma(fases.slice(0, i)),
    duracion_espera_min: Number(fases[i].min) || 0,
    duracion_activa_extra_min: suma(fases.slice(i + 1)),
  };
}

export function problemaDeFases(fases: Fase[]): string | null {
  if (fases.length === 0) return 'Añade al menos una fase.';
  if (fases.length > 12) return 'Un servicio admite hasta 12 fases.';
  if (fases[0].tipo === 'reposo') return 'La primera fase tiene que ser de trabajo.';
  for (let i = 0; i < fases.length; i++) {
    const min = Number(fases[i].min);
    if (!Number.isInteger(min) || min < 1 || min > 300) return 'Cada fase va de 1 a 300 minutos.';
    if ((fases[i].etiqueta ?? '').length > 40) return 'El nombre de una fase no puede pasar de 40 letras.';
    if (i > 0 && fases[i].tipo === 'reposo' && fases[i - 1].tipo === 'reposo') return 'Dos reposos seguidos son uno solo: júntalos.';
  }
  if (suma(fases) > 600) return 'Un servicio no puede pasar de 10 horas.';
  return null;
}

// Lo que se guarda en la columna. null es «sin plantilla»: una secuencia que los tres tiempos ya
// describen no la necesita, y asi la cita coge las etiquetas de siempre.
export function fasesParaGuardar(fases: Fase[]): Fase[] | null {
  const limpias = fases.map((f) => {
    const etiqueta = (f.etiqueta ?? '').trim();
    return {
      tipo: f.tipo,
      min: Number(f.min),
      ...(etiqueta ? { etiqueta } : {}),
      ...(f.recurso_tipo ? { recurso_tipo: f.recurso_tipo } : {}),
    };
  });
  const forma = limpias.map((f) => f.tipo).join('>');
  const sinDetalle = limpias.every((f) => !('etiqueta' in f) && !('recurso_tipo' in f));
  return sinDetalle && ['activa', 'activa>reposo', 'activa>reposo>activa'].includes(forma) ? null : limpias;
}

export function mismaSecuencia(a: Fase[], b: Fase[]): boolean {
  const huella = (l: Fase[]) => JSON.stringify(l.map((f) => [f.tipo, Number(f.min), (f.etiqueta ?? '').trim(), f.recurso_tipo ?? '']));
  return huella(a) === huella(b);
}

// El siguiente paso natural: tras un reposo se vuelve a trabajar, y tras trabajar suele tocar reposo.
export function faseNueva(fases: Fase[]): Fase {
  const ultima = fases[fases.length - 1];
  return ultima?.tipo === 'reposo' ? { tipo: 'activa', min: 15 } : { tipo: 'reposo', min: 15 };
}

export function siguienteTipo(tipo: TipoFase): TipoFase {
  return TIPOS[(TIPOS.indexOf(tipo) + 1) % TIPOS.length];
}
