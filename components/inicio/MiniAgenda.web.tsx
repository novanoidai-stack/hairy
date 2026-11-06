// La agenda del salon, montandose sola mientras se contesta. El producto se explica
// solo: quien escribe un nombre ve aparecer su columna, y quien pone un tinte ve el
// reposo y la cita que cabe dentro. Es un dibujo: no lee ni escribe nada.
import { useMemo } from 'react';
import { aMinutos } from '@/lib/inicio/horario';
import { Iniciales } from './piezas.web';
import type { Borrador, DiaHorario, ServicioBorrador } from '@/lib/inicio/tipos';

const MAX_COLUMNAS = 6;
const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

// Hoy, o el siguiente dia que abra: una agenda vacia por cerrado no ensena nada.
function diaAMostrar(semana: DiaHorario[]): { indice: number; dia: DiaHorario } {
  const hoy = (new Date().getDay() + 6) % 7;
  for (let i = 0; i < 7; i++) {
    const indice = (hoy + i) % 7;
    if (semana[indice].abierto && semana[indice].apertura && semana[indice].cierre) return { indice, dia: semana[indice] };
  }
  return { indice: hoy, dia: { abierto: true, apertura: '09:00', cierre: '20:00', pausaInicio: null, pausaFin: null } };
}

function nombreDe(nombre: string): string {
  return nombre.trim().split(/\s+/)[0] || 'Clienta';
}

export function MiniAgenda({ b, pie = 'Así se verá tu agenda' }: { b: Borrador; pie?: string }) {
  const { indice, dia } = useMemo(() => diaAMostrar(b.horario), [b.horario]);
  const apertura = aMinutos(dia.apertura) ?? 9 * 60;
  const cierre = aMinutos(dia.cierre) ?? 20 * 60;
  const total = Math.max(60, cierre - apertura);
  const pct = (min: number) => ((min - apertura) / total) * 100;

  const personas = b.personas.length ? b.personas : [{ id: 'hueco', nombre: '', esTitular: true }];
  const visibles = personas.slice(0, MAX_COLUMNAS);
  const resto = personas.length - visibles.length;
  const columnas = visibles.length + (resto > 0 ? 1 : 0);

  const conReposo: ServicioBorrador | undefined = b.servicios.find((s) => (s.reposo ?? 0) > 0 && s.nombre.trim());
  const corto = b.servicios.find((s) => !(s.reposo ?? 0) && s.minutos <= 45 && s.nombre.trim()) ?? b.servicios.find((s) => s.nombre.trim());
  const primera = b.clientas[0]?.nombre;
  const segunda = b.clientas[1]?.nombre;

  const horas: number[] = [];
  for (let h = Math.ceil(apertura / 60); h * 60 < cierre; h += 2) horas.push(h);

  const izq = (c: number) => `calc(${(c / columnas) * 100}% + 3px)`;
  const ancho = `calc(${100 / columnas}% - 6px)`;

  const inicioCita = Math.min(apertura + 60, cierre - 120);
  const cita = conReposo ?? corto;
  const antes = conReposo?.antes ?? cita?.minutos ?? 0;
  const reposo = conReposo?.reposo ?? 0;
  const despues = conReposo?.despues ?? 0;

  return (
    <div className="i-ma" aria-hidden="true">
      <div className="i-ma-cabeza">
        <strong>{b.salon.nombre.trim() || 'Tu salón'}</strong>
        <small>{b.salon.direccion.trim() || `Este ${DIAS[indice]}`}</small>
      </div>
      <div className="i-ma-cols" style={{ gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))` }}>
        {visibles.map((p) => (
          <div key={p.id} className="i-ma-col">
            {p.nombre ? <Iniciales nombre={p.nombre} /> : null}
            <span>{p.nombre}</span>
          </div>
        ))}
        {resto > 0 ? <div className="i-ma-col"><span>+{resto}</span></div> : null}
      </div>
      <div className="i-ma-rejilla">
        {horas.map((h) => (
          <div key={h}>
            <div className="i-ma-hora" style={{ top: `${pct(h * 60)}%` }}>{h}</div>
            <div className="i-ma-linea" style={{ top: `${pct(h * 60)}%` }} />
          </div>
        ))}
        {dia.pausaInicio && dia.pausaFin ? (
          <div
            className="i-ma-pausa"
            style={{
              top: `${pct(aMinutos(dia.pausaInicio) as number)}%`,
              height: `${pct(aMinutos(dia.pausaFin) as number) - pct(aMinutos(dia.pausaInicio) as number)}%`,
            }}
          />
        ) : null}
        {cita ? (
          <>
            <div
              className="i-ma-cita tinta"
              style={{ top: `${pct(inicioCita)}%`, height: `${pct(inicioCita + antes) - pct(inicioCita)}%`, left: izq(0), width: ancho }}
            >
              <strong>{nombreDe(primera ?? 'María')}</strong>
              <span>{cita.nombre}</span>
            </div>
            {reposo > 0 ? (
              <>
                <div
                  className="i-ma-reposo"
                  style={{ top: `${pct(inicioCita + antes)}%`, height: `${pct(inicioCita + antes + reposo) - pct(inicioCita + antes)}%`, left: izq(0), width: ancho }}
                />
                {despues > 0 ? (
                  <div
                    className="i-ma-cita tinta"
                    style={{ top: `${pct(inicioCita + antes + reposo)}%`, height: `${pct(inicioCita + antes + reposo + despues) - pct(inicioCita + antes + reposo)}%`, left: izq(0), width: ancho }}
                  />
                ) : null}
                {corto ? (
                  <div
                    className="i-ma-cita"
                    style={{
                      top: `calc(${pct(inicioCita + antes)}% + 3px)`,
                      height: `calc(${pct(inicioCita + antes + Math.min(reposo, corto.minutos)) - pct(inicioCita + antes)}% - 6px)`,
                      left: `calc(${izq(0)} + 10px)`,
                      width: `calc(${ancho} - 20px)`,
                    }}
                  >
                    <strong>{nombreDe(segunda ?? 'Lucía')}</strong>
                    <span>{corto.nombre}</span>
                  </div>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
      </div>
      <div className="i-ma-pie">{pie}</div>
    </div>
  );
}
