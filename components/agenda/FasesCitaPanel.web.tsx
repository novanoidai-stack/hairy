// Las fases de una cita y su reloj de reposo.
//
// Mismas operaciones que antes (mover frontera, iniciar y cerrar reposo), con dos
// cambios de fondo: el catalogo llega por props, porque la agenda no trae
// `cita.negocio_id` y la cinta de «aqui cabe» no salia nunca, y al empezar o acabar
// un reposo tambien se cierra o se abre la fase de trabajo de al lado, asi queda
// medido lo que dura cada tramo de verdad.
import { useEffect, useMemo, useState } from 'react';
import { mensajeDeError } from '@/lib/errores';
import { type CitaFase } from '@/lib/agenda/citaFases';
import { serviciosQueCabenEnReposos } from '@/lib/agenda/serviciosCompatiblesReposo';
import {
  etiquetaDeFase,
  fasesProvisionales,
  fronteraMovible,
  fronteraValida,
  relojDeFase,
} from '@/lib/agenda/presentacionCita';
import { finalizarReposo, iniciarReposo, moverFrontera } from '@/lib/agenda/operacionesCita';
import { hhmm, textoDuracion } from '@/lib/agenda/reglasCita';
import { fasesOrdenadas } from '@/lib/agenda/estadoCita';
import { Aviso, Boton } from './cita/controles.web';

export function FasesCitaPanel({
  cita,
  servicios,
  onFasesUpdated,
}: {
  cita: any;
  servicios: any[];
  onFasesUpdated?: () => void;
}) {
  const fases = useMemo<CitaFase[]>(() => {
    const reales = fasesOrdenadas((cita.cita_fases ?? []) as CitaFase[]);
    return reales.length > 0 ? reales : fasesProvisionales(cita);
  }, [cita]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [ahora, setAhora] = useState(() => Date.now());

  const relojEnMarcha = fases.some((f) => f.tipo === 'reposo' && f.iniciada_at && !f.cerrada_at);
  useEffect(() => {
    if (!relojEnMarcha) return;
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [relojEnMarcha]);

  const catalogo = useMemo(
    () =>
      (servicios ?? [])
        .filter((s: any) => s.activo !== false)
        .map((s: any) => ({
          id: s.id,
          nombre: s.nombre,
          duracionTotalMin: (s.duracion_activa_min || 0) + (s.duracion_espera_min || 0),
        })),
    [servicios],
  );
  const encajes = useMemo(() => serviciosQueCabenEnReposos(fases, catalogo), [fases, catalogo]);

  const ejecutar = async (clave: string, fn: () => Promise<void>) => {
    setOcupado(clave);
    setError('');
    try {
      await fn();
      onFasesUpdated?.();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo cambiar la fase.'));
    } finally {
      setOcupado(null);
    }
  };

  return (
    <div data-zona="secuencia">
      {fases.map((fase, i) => {
        const reloj = relojDeFase(fase, ahora);
        const esReposo = fase.tipo === 'reposo';
        const siguiente = fases[i + 1];
        const movible = fronteraMovible(fases, i);
        return (
          <div className="ci-fase" key={fase.id ?? fase.orden} data-zona={esReposo ? 'secuencia-reposo' : i === 0 ? 'secuencia-activo' : 'secuencia-activo2'}>
            <div className="ci-fase-cab">
              <span>
                {etiquetaDeFase(fase)}
                {fase.recurso_tipo ? <span className="ci-nota"> · {fase.recurso_tipo}</span> : null}
              </span>
              <span className="ci-fase-hora">
                {hhmm(fase.inicio)}–{hhmm(fase.fin)} · {textoDuracion(reloj.tipo === 'sin_empezar' ? Math.round((new Date(fase.fin).getTime() - new Date(fase.inicio).getTime()) / 60000) : reloj.planMin)}
              </span>
            </div>
            {reloj.tipo === 'cerrado' && (
              <p className="ci-nota">
                Real {textoDuracion(reloj.realMin)}
                {reloj.desvioMin !== 0 ? ` (${reloj.desvioMin > 0 ? '+' : ''}${reloj.desvioMin} min)` : ''}
              </p>
            )}
            {!esReposo && reloj.tipo !== 'sin_empezar' && reloj.tipo !== 'cerrado' && (
              <p className="ci-nota">En marcha</p>
            )}
            {esReposo && reloj.tipo !== 'cerrado' && fase.id && (
              <div className="ci-fase-acciones">
                {reloj.tipo === 'corriendo' && <span className="ci-reloj">Quedan {reloj.restanteMin} min</span>}
                {reloj.tipo === 'pasado' && <span className="ci-reloj ci-reloj--pasado">Pasado {reloj.pasadoMin} min</span>}
                {reloj.tipo === 'sin_empezar' ? (
                  <Boton cargando={ocupado === `ini${fase.orden}`} onClick={() => ejecutar(`ini${fase.orden}`, () => iniciarReposo(cita.id, fases, fase))}>
                    Iniciar reposo
                  </Boton>
                ) : (
                  <Boton cargando={ocupado === `fin${fase.orden}`} onClick={() => ejecutar(`fin${fase.orden}`, () => finalizarReposo(cita.id, fases, fase))}>
                    Fin del reposo
                  </Boton>
                )}
              </div>
            )}
            {movible && siguiente && (
              <div className="ci-fase-acciones">
                <span className="ci-nota">Frontera con {etiquetaDeFase(siguiente).toLowerCase()}</span>
                <span className="ci-pasos">
                  {[-5, 5].map((d) => {
                    const nueva = fronteraValida(fase, siguiente, d);
                    return (
                      <button
                        key={d}
                        type="button"
                        disabled={!nueva || ocupado === `borde${fase.orden}`}
                        aria-label={d < 0 ? 'Acortar esta fase 5 minutos' : 'Alargar esta fase 5 minutos'}
                        onClick={() => nueva && ejecutar(`borde${fase.orden}`, () => moverFrontera(fase.id as string, siguiente.id as string, nueva))}
                      >
                        {d < 0 ? '−' : '+'}
                      </button>
                    );
                  })}
                </span>
              </div>
            )}
          </div>
        );
      })}
      {error && <Aviso tono="error">{error}</Aviso>}
      {encajes.length > 0 && (
        <>
          <span className="ci-et">Durante el reposo cabe</span>
          <p className="ci-nota">
            {encajes.slice(0, 6).map((e) => `${e.servicio.nombre} (${textoDuracion(e.servicio.duracionTotalMin)})`).join(' · ')}
          </p>
        </>
      )}
    </div>
  );
}
