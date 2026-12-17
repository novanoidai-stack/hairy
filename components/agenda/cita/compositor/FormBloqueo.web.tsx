// Poner un bloqueo desde el hueco. Lo normal es un rato de una persona: tipo, cuanto
// dura y listo. Lo demas (todo el dia, hasta otra fecha, varias personas, repetir),
// plegado. Si hay citas debajo se dice antes de guardar, y no se cancelan solas:
// esa decision la toma quien las ve. Equipo puede usar este mismo formulario.
import { useMemo, useState } from 'react';
import { mensajeDeError } from '@/lib/errores';
import {
  DURACIONES_BLOQUEO,
  errorDePlan,
  sumarHora,
  TIPOS_BLOQUEO,
  type FrecuenciaBloqueo,
  type PlanBloqueo,
} from '@/lib/agenda/bloqueos';
import { claveDia, etiquetaBloqueo, hhmm, type BloqueoAgenda } from '@/lib/agenda/reglasCita';
import { citasDebajoDelBloqueo, crearBloqueos, quitarBloqueo } from '@/lib/agenda/operacionesCompositor';
import { AvisosAgendaPanel } from '../../AvisosAgendaPanel.web';
import { Aviso, Boton, Interruptor } from '../controles.web';
import { voz } from '@/lib/negocio/voz';

const DIAS = [
  [1, 'L'], [2, 'M'], [3, 'X'], [4, 'J'], [5, 'V'], [6, 'S'], [0, 'D'],
] as const;

export function FormBloqueo({
  negocioId,
  profesionales,
  fecha,
  hora,
  profesionalId,
  yaPuestos,
  onCreado,
}: {
  negocioId: string;
  profesionales: any[];
  fecha: Date;
  hora: string;
  profesionalId: string;
  /** Los bloqueos de esa persona ese dia. */
  yaPuestos: BloqueoAgenda[];
  onCreado: () => void;
}) {
  const [tipo, setTipo] = useState<string>('descanso');
  const [minutos, setMinutos] = useState<number>(60);
  const [motivo, setMotivo] = useState('');
  const [mas, setMas] = useState(false);
  const [todoElDia, setTodoElDia] = useState(false);
  const [desde, setDesde] = useState(() => claveDia(fecha));
  const [hasta, setHasta] = useState('');
  const [inicio, setInicio] = useState(hora || '09:00');
  const [quienes, setQuienes] = useState<string[]>(profesionalId ? [profesionalId] : []);
  const [repetir, setRepetir] = useState(false);
  const [frecuencia, setFrecuencia] = useState<FrecuenciaBloqueo>('semanal');
  const [diasSemana, setDiasSemana] = useState<number[]>([fecha.getDay()]);
  const [repetirHasta, setRepetirHasta] = useState(() => {
    const d = new Date(fecha);
    d.setDate(d.getDate() + 90);
    return claveDia(d);
  });
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [debajo, setDebajo] = useState<string[] | null>(null);
  const [quitando, setQuitando] = useState<string | null>(null);

  const quitar = async (id: string) => {
    setOcupado(true);
    setError('');
    try {
      await quitarBloqueo(id);
      onCreado();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo quitar el bloqueo.'));
      setOcupado(false);
    }
  };

  const plan = useMemo<PlanBloqueo>(
    () => ({
      desde,
      hasta: hasta || null,
      todoElDia,
      horaInicio: inicio,
      horaFin: sumarHora(inicio, minutos),
      repeticion: repetir ? { frecuencia, diasSemana, diaMes: new Date(`${desde}T12:00:00`).getDate(), hasta: repetirHasta } : null,
    }),
    [desde, hasta, todoElDia, inicio, minutos, repetir, frecuencia, diasSemana, repetirHasta],
  );

  const guardar = async (aceptado: boolean) => {
    const problema = errorDePlan(plan, quienes);
    if (problema) {
      setError(problema);
      return;
    }
    setOcupado(true);
    setError('');
    setDebajo(null);
    try {
      if (!aceptado) {
        const citas = await citasDebajoDelBloqueo(negocioId, plan, quienes);
        if (citas.length > 0) {
          setDebajo(
            citas.slice(0, 6).map((c) => `${hhmm(c.inicio)} · ${c.cliente?.nombre ?? voz('Sin clienta', 'Sin cliente')}${c.servicio?.nombre ? ` · ${c.servicio.nombre}` : ''}`),
          );
          return;
        }
      }
      await crearBloqueos(negocioId, plan, quienes, tipo, motivo);
      onCreado();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo poner el bloqueo.'));
    } finally {
      setOcupado(false);
    }
  };

  const nombreDe = profesionales.find((p: any) => p.id === quienes[0])?.nombre ?? 'Elige quién';
  const resumen = todoElDia ? 'Todo el día' : `${inicio}–${sumarHora(inicio, minutos)}`;

  return (
    <>
      <div className="ci-contexto" style={{ cursor: 'default' }}>
        <span className="ci-contexto-valor">{resumen}</span>
        <span className="ci-nota">{quienes.length > 1 ? `${quienes.length} personas` : nombreDe}</span>
      </div>
      <span className="ci-et">Qué es</span>
      <div className="ci-chips">
        {TIPOS_BLOQUEO.map((t) => (
          <button key={t.tipo} type="button" title={t.ayuda} className={`ci-chip${tipo === t.tipo ? ' ci-chip--activo' : ''}`} onClick={() => setTipo(t.tipo)}>
            {t.etiqueta}
          </button>
        ))}
      </div>
      {!todoElDia && (
        <>
          <span className="ci-et">Cuánto dura</span>
          <div className="ci-chips">
            {DURACIONES_BLOQUEO.map((m) => (
              <button key={m} type="button" className={`ci-chip${minutos === m ? ' ci-chip--activo' : ''}`} onClick={() => setMinutos(m)}>
                {m < 60 ? `${m} min` : `${m / 60} h`}
              </button>
            ))}
          </div>
        </>
      )}
      <label>
        <span className="ci-et">Nota (opcional)</span>
        <input className="ci-campo" value={motivo} placeholder="Dentista" onChange={(e) => setMotivo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); guardar(false); } }} />
      </label>

      <button type="button" className="ci-contexto" style={{ marginTop: 8 }} aria-expanded={mas} onClick={() => setMas((x) => !x)}>
        <span className="ci-nota">Más opciones</span>
        <span className="ci-nota">{mas ? 'Ocultar' : 'Días, personas, repetir'}</span>
      </button>
      {mas && (
        <>
          <Interruptor etiqueta="Todo el día" activo={todoElDia} onChange={setTodoElDia} />
          <div className="ci-rejilla-2">
            <label>
              <span className="ci-et">Desde</span>
              <input className="ci-campo" type="date" value={desde} onChange={(e) => e.target.value && setDesde(e.target.value)} />
            </label>
            {todoElDia ? (
              <label>
                <span className="ci-et">Hasta</span>
                <input className="ci-campo" type="date" value={hasta} min={desde} disabled={repetir} onChange={(e) => setHasta(e.target.value)} />
              </label>
            ) : (
              <label>
                <span className="ci-et">Empieza</span>
                <input className="ci-campo" type="time" step={300} value={inicio} onChange={(e) => e.target.value && setInicio(e.target.value)} />
              </label>
            )}
          </div>
          <span className="ci-et">Quién</span>
          <div className="ci-chips">
            {profesionales.map((p: any) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={quienes.includes(p.id)}
                className={`ci-chip${quienes.includes(p.id) ? ' ci-chip--activo' : ''}`}
                onClick={() => setQuienes((l) => (l.includes(p.id) ? l.filter((x) => x !== p.id) : [...l, p.id]))}
              >
                {p.nombre.split(' ')[0]}
              </button>
            ))}
          </div>
          <Interruptor etiqueta="Repetir" activo={repetir} onChange={setRepetir} />
          {repetir && (
            <>
              <div className="ci-segmento" role="tablist">
                {([['diaria', 'Cada día'], ['semanal', 'Semanal'], ['bisemanal', 'Cada 2 sem.'], ['mensual', 'Mensual']] as const).map(([v, t]) => (
                  <button key={v} type="button" role="tab" aria-selected={frecuencia === v} onClick={() => setFrecuencia(v)}>{t}</button>
                ))}
              </div>
              {(frecuencia === 'semanal' || frecuencia === 'bisemanal') && (
                <div className="ci-chips" style={{ marginTop: 8 }}>
                  {DIAS.map(([d, t]) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={diasSemana.includes(d)}
                      className={`ci-chip${diasSemana.includes(d) ? ' ci-chip--activo' : ''}`}
                      onClick={() => setDiasSemana((l) => (l.includes(d) ? l.filter((x) => x !== d) : [...l, d]))}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
              <label>
                <span className="ci-et">Hasta</span>
                <input className="ci-campo" type="date" value={repetirHasta} min={desde} onChange={(e) => e.target.value && setRepetirHasta(e.target.value)} />
              </label>
            </>
          )}
        </>
      )}
      {debajo && (
        <AvisosAgendaPanel
          avisos={debajo.map((d) => `Hay una cita debajo: ${d}.`)}
          etiquetaForzar="Bloquear igualmente"
          onCancelar={() => setDebajo(null)}
          onForzar={() => guardar(true)}
        />
      )}
      {error && <Aviso tono="error">{error}</Aviso>}
      {!debajo && (
        <div style={{ marginTop: 12 }}>
          <Boton variante="principal" cargando={ocupado} onClick={() => guardar(false)}>Bloquear</Boton>
        </div>
      )}
      {yaPuestos.length > 0 && (
        <>
          <span className="ci-et">Ya puesto ese día</span>
          {yaPuestos.map((b) => (
            <div className="ci-tramo" key={b.id}>
              <span>
                {b.motivo || etiquetaBloqueo(b.tipo)}
                <span className="ci-opcion-detalle">
                  {hhmm(b.inicio)}–{hhmm(b.fin)}{b.recurrencia || b.recurrencia_padre_id ? ' · se repite' : ''}
                </span>
              </span>
              {quitando === b.id ? (
                <button type="button" className="ci-chip ci-chip--activo" disabled={ocupado} onClick={() => quitar(b.id as string)}>¿Quitar?</button>
              ) : (
                <button type="button" className="ci-chip" onClick={() => setQuitando(b.id ?? null)}>Quitar</button>
              )}
            </div>
          ))}
        </>
      )}
    </>
  );
}
