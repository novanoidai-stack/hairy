// ¿Cabe la cita donde se pide? Con datos recien traidos de la BD, no con la foto en memoria: entre
// proponer y confirmar pueden entrar citas por el portal o por WhatsApp.
//
// No hay regla nueva. La decide pisaOtraCitaAlSoltar (la misma que el arrastre de la agenda, y por
// debajo citaSolapaOcupacion), y la alternativa, mejorAlternativaSlot. Caer en el reposo de otra cita
// no cuenta como pisar: es el hueco que Mecha aprovecha.
import { pisaOtraCitaAlSoltar, type FilaSolape } from '../agenda/solapeAlSoltar.ts';
import { HORARIO_APERTURA, HORARIO_CIERRE } from '../constants.ts';
import { mejorAlternativaSlot } from '../retrasos.ts';
import type { PropuestaMover } from './ordenes.ts';

export type Hueco = { libre: true } | { libre: false; alternativa: Date | null };

export function decidirHueco(
  p: PropuestaMover,
  citaId: string,
  profesionalId: string,
  delDia: (FilaSolape & { fin: string })[],
  ahora: number,
): Hueco {
  const inicio = new Date(p.nuevo_inicio);
  const fin = new Date(p.nuevo_fin);
  const finActiva = p.nuevo_fin_activa ? new Date(p.nuevo_fin_activa) : fin;
  const finEspera = p.nuevo_fin_espera ? new Date(p.nuevo_fin_espera) : finActiva;
  if (!pisaOtraCitaAlSoltar({ inicio, finActiva, finEspera, fin }, delDia, profesionalId, citaId)) return { libre: true };

  // Igual que al arrastrar: no se fuerza. Se ofrece el hueco bueno mas cercano.
  const apertura = new Date(inicio);
  apertura.setHours(HORARIO_APERTURA.horas, HORARIO_APERTURA.minutos, 0, 0);
  const cierre = new Date(inicio);
  cierre.setHours(HORARIO_CIERRE.horas, HORARIO_CIERRE.minutos, 0, 0);
  const iso = mejorAlternativaSlot(
    { id: citaId, inicio: p.nuevo_inicio, fin: p.nuevo_fin, fin_activa: p.nuevo_fin_activa, fin_espera: p.nuevo_fin_espera },
    inicio.getTime(),
    delDia.map((f) => ({ id: f.id, inicio: f.inicio, fin: f.fin, fin_activa: f.fin_activa ?? null, fin_espera: f.fin_espera ?? null })),
    { aperturaMs: apertura.getTime(), cierreMs: cierre.getTime() },
  );
  const alternativa = iso ? new Date(iso) : null;
  return { libre: false, alternativa: alternativa && alternativa.getTime() > ahora ? alternativa : null };
}
