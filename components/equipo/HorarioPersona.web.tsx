// Horario de TRABAJO de una persona (horarios_profesional). No confundir con el de APERTURA del salon,
// que se toca en Ajustes: son dos cosas distintas y las dos se llamaban "horario".
import { useState } from 'react';
import { Aviso, Boton, Campo, Entrada, Enlace, Fila, Interruptor, Lista } from '@/components/numeros/kit.web';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { DIAS_LUNES_PRIMERO, INICIALES_DIA, NOMBRES_DIA, mayuscula, profesionalASalon } from '@/lib/equipo/fechas';
import { errorDeJornada, idsDeDias, jornadaDeFilas, jornadaDelSalon, planDeJornada, type Jornada } from '@/lib/equipo/horarioSemanal';
import { avisosDeHorario, textoAvisoSalon, tramoCorto, turnosDelDia, type FilaHorario, type FilaSalon } from '@/lib/equipo/turnos';
import { local } from '@/lib/negocio/local';

export function HorarioPersona({ personaId, horarios, salon, diaInicial, puedeVerAjustes, onAjustes, onGuardado }: {
  personaId: string;
  horarios: FilaHorario[];
  salon: FilaSalon[];
  diaInicial?: number | null;
  puedeVerAjustes: boolean;
  onAjustes: () => void;
  onGuardado: (texto: string, error?: boolean) => void;
}) {
  const inicial = (dia: number): Jornada => {
    const filas = horarios.filter((h) => h.profesional_id === personaId && h.dia_semana === dia);
    return jornadaDeFilas(filas) ?? jornadaDelSalon(salon.find((s) => s.dia_semana === profesionalASalon(dia)) ?? null);
  };
  const [dias, setDias] = useState<number[]>(diaInicial != null ? [diaInicial] : []);
  const [jornada, setJornada] = useState<Jornada>(() => inicial(diaInicial ?? 1));
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const abrir = (dia: number) => {
    if (dias[0] === dia) { setDias([]); return; }
    setDias([dia]);
    setJornada(inicial(dia));
    setError('');
  };

  const guardar = async () => {
    const fallo = errorDeJornada(jornada);
    if (fallo) { setError(fallo); return; }
    setGuardando(true);
    try {
      const plan = planDeJornada(horarios, personaId, dias, jornada);
      const { data, error: e1 } = await supabase.from('horarios_profesional')
        .upsert(plan.guardar, { onConflict: 'profesional_id,dia_semana,turno' }).select('id');
      if (e1) throw e1;
      if (!data?.length) throw new Error('sin_cambios');
      if (plan.borrar.length) {
        const { error: e2 } = await supabase.from('horarios_profesional').delete().in('id', plan.borrar);
        if (e2) throw e2;
      }
      setDias([]);
      onGuardado('Horario guardado.');
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo guardar el horario. Revisa los datos e inténtalo de nuevo.'));
    } finally {
      setGuardando(false);
    }
  };

  const librar = async () => {
    setGuardando(true);
    try {
      const ids = idsDeDias(horarios, personaId, dias);
      if (ids.length) {
        const { error: e } = await supabase.from('horarios_profesional').delete().in('id', ids);
        if (e) throw e;
      }
      setDias([]);
      onGuardado(dias.length === 1 ? 'Ese día ya no trabaja.' : 'Esos días ya no trabaja.');
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo quitar el turno.'));
    } finally {
      setGuardando(false);
    }
  };

  const avisos = avisosDeHorario(horarios, personaId, salon);
  const sinApertura = !salon.some((s) => s.abierto !== false);

  return (
    <>
      {avisos.length > 0 ? (
        <div className="eq-bloque">
          <Aviso tono="aviso" titulo={local('No cuadra con el horario del salón')} texto={`${avisos.map(textoAvisoSalon).join(' · ')}. El portal ofrece estas horas igualmente.`} />
        </div>
      ) : null}
      <Lista>
        {DIAS_LUNES_PRIMERO.map((dia) => {
          const turnos = turnosDelDia(horarios, personaId, dia);
          const abierto = dias[0] === dia;
          return (
            <div key={dia}>
              <Fila
                titulo={mayuscula(NOMBRES_DIA[dia])}
                valor={turnos.length ? turnos.map(tramoCorto).join(' · ') : <span className="n-pista">Libra</span>}
                onPress={() => abrir(dia)}
                marcada={abierto}
              />
              {abierto ? (
                <div className="eq-editor">
                  <div className="eq-bloque">
                    <span className="eq-etiqueta">Días a los que se aplica</span>
                    <div className="eq-chips">
                      {DIAS_LUNES_PRIMERO.map((d) => (
                        <button
                          key={d} type="button" className="eq-chip redondo" aria-pressed={dias.includes(d)} aria-label={mayuscula(NOMBRES_DIA[d])}
                          onClick={() => setDias((v) => (v.includes(d) ? (v.length > 1 ? v.filter((x) => x !== d) : v) : [...v, d]))}
                        >
                          {INICIALES_DIA[d]}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="n-rejilla-2">
                    <Campo etiqueta="Entrada"><Entrada type="time" step={900} value={jornada.entrada} onChange={(e) => setJornada({ ...jornada, entrada: e.target.value })} /></Campo>
                    <Campo etiqueta="Salida"><Entrada type="time" step={900} value={jornada.salida} onChange={(e) => setJornada({ ...jornada, salida: e.target.value })} /></Campo>
                  </div>
                  <div className="eq-linea">
                    <span>Pausa</span>
                    <Interruptor
                      etiqueta="Pausa en la jornada" activo={!!jornada.pausa}
                      onCambio={(v) => setJornada({ ...jornada, pausa: v ? { ini: '14:00', fin: '15:00' } : null })}
                    />
                  </div>
                  {jornada.pausa ? (
                    <div className="n-rejilla-2">
                      <Campo etiqueta="Empieza"><Entrada type="time" step={900} value={jornada.pausa.ini} onChange={(e) => setJornada({ ...jornada, pausa: { ini: e.target.value, fin: jornada.pausa?.fin ?? '' } })} /></Campo>
                      <Campo etiqueta="Acaba"><Entrada type="time" step={900} value={jornada.pausa.fin} onChange={(e) => setJornada({ ...jornada, pausa: { ini: jornada.pausa?.ini ?? '', fin: e.target.value } })} /></Campo>
                    </div>
                  ) : null}
                  {error ? <p className="n-error-texto" role="alert">{error}</p> : null}
                  <div className="eq-acciones">
                    <Boton tipo="principal" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar horario'}</Boton>
                    <Boton tipo="secundario" onClick={librar} disabled={guardando}>{dias.length === 1 ? 'Libra este día' : 'Libra estos días'}</Boton>
                    <Boton tipo="quieto" onClick={() => setDias([])}>Cancelar</Boton>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </Lista>
      {puedeVerAjustes ? (
        <p className="n-t13 n-suave eq-separado" style={{ margin: '12px 0 0' }}>
          {sinApertura ? local('Todavía no has definido cuándo abre el salón. ') : ''}
          <Enlace onClick={onAjustes}>{local('Horario de apertura del salón')}</Enlace>
        </p>
      ) : null}
    </>
  );
}
