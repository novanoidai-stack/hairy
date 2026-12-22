// La leyenda de la agenda: que significa cada forma. Las muestras llevan las mismas clases que
// la rejilla (agenda.css), asi que si cambia como se pinta una cita, la leyenda cambia con ella.
// Con `cuenta` dice ademas cuantas hay de cada una en el dia que se esta viendo.
import { colorDeTono } from '../rejilla/tono.web';
import type { TonoCita } from '@/lib/agenda/colorCita';
import {
  formasDeLeyenda, marcasDeLeyenda, piezasDeLeyenda,
  type CuentaFormas, type FormaLeyenda, type OpcionesLeyenda,
} from '@/lib/agenda/leyenda';

const ATRIBUTOS: Record<FormaLeyenda, { forma: string; cobro: 'pendiente' | 'no' }> = {
  sin_confirmar: { forma: 'sin_confirmar', cobro: 'no' },
  confirmada: { forma: 'confirmada', cobro: 'no' },
  en_salon: { forma: 'en_salon', cobro: 'no' },
  sin_cobrar: { forma: 'terminada', cobro: 'pendiente' },
  cobrada: { forma: 'cobrada', cobro: 'no' },
  no_vino: { forma: 'no_vino', cobro: 'no' },
};

function MuestraCita({ id }: { id: FormaLeyenda }) {
  const a = ATRIBUTOS[id];
  return (
    <span className="ag-cita ag-ley-muestra" data-forma={a.forma} data-cobro={a.cobro} aria-hidden>
      <span className="ag-tramo" data-tipo="trabajo" />
      {id === 'cobrada' ? <span className="ag-ley-hecha">✓</span> : null}
    </span>
  );
}

function MuestraPieza({ id }: { id: string }) {
  if (id === 'reposo') {
    return (
      <span className="ag-cita ag-ley-muestra" data-forma="confirmada" data-cobro="no" aria-hidden>
        <span className="ag-tramo" data-tipo="reposo" />
      </span>
    );
  }
  if (id === 'cadena') {
    return (
      <svg className="ag-cadenas ag-ley-cadena" width="52" height="28" viewBox="0 0 52 28" aria-hidden>
        <path className="ag-cadena-halo" d="M7 8 C 26 8, 26 20, 45 20" />
        <path d="M7 8 C 26 8, 26 20, 45 20" />
        <circle cx="7" cy="8" r="3" />
        <circle cx="45" cy="20" r="3" />
      </svg>
    );
  }
  if (id === 'trayecto') return <span className="ag-trayecto ag-ley-muestra" aria-hidden />;
  if (id === 'ahora') return <span className="ag-ley-ahora" aria-hidden />;
  return <span className="ag-franja ag-ley-muestra" data-clase={id} aria-hidden />;
}

function MuestraMarca({ id }: { id: string }) {
  if (id === 'domicilio') {
    return (
      <span className="ag-marca" data-tipo="domicilio" aria-hidden>
        <svg width="10" height="10" viewBox="0 0 10 10"><path d="M1.5 4.6 5 1.6l3.5 3V8.6H6.2V6.2H3.8v2.4H1.5z" fill="currentColor" /></svg>
      </span>
    );
  }
  return <span className="ag-marca" data-tipo={id} aria-hidden>{id === 'alergia' ? '!' : '€'}</span>;
}

export function Leyenda({ opciones, cuenta, colores }: { opciones: OpcionesLeyenda; cuenta: CuentaFormas | null; colores: TonoCita[] }) {
  return (
    <div className="ag-ley">
      {colores.length > 0 ? (
        <>
          <div className="ag-seccion">Los colores de hoy</div>
          <div className="ag-ley-colores">
            {colores.map((c) => (
              <span key={c.nombre}><i style={{ background: colorDeTono(c.color) }} aria-hidden />{c.nombre}</span>
            ))}
          </div>
          <div className="ag-separador" />
        </>
      ) : null}
      <div className="ag-seccion">La cita, de un vistazo</div>
      {formasDeLeyenda(opciones).map((f) => (
        <div key={f.id} className="ag-ley-fila">
          <MuestraCita id={f.id} />
          <span className="ag-ley-texto"><strong>{f.titulo}</strong><small>{f.texto}</small></span>
          {cuenta ? <span className="ag-ley-cuenta" data-cero={cuenta[f.id] === 0 ? 'si' : 'no'}>{cuenta[f.id]}</span> : null}
        </div>
      ))}
      {cuenta ? <div className="ag-ley-nota">Las cifras son las del día que estás viendo.</div> : null}

      <div className="ag-separador" />
      <div className="ag-seccion">Lo demás</div>
      {piezasDeLeyenda(opciones).map((p) => (
        <div key={p.id} className="ag-ley-fila">
          <MuestraPieza id={p.id} />
          <span className="ag-ley-texto"><strong>{p.titulo}</strong><small>{p.texto}</small></span>
        </div>
      ))}

      <div className="ag-separador" />
      <div className="ag-seccion">Junto al nombre</div>
      {marcasDeLeyenda(opciones).map((m) => (
        <div key={m.id} className="ag-ley-fila">
          <span className="ag-ley-marca"><MuestraMarca id={m.id} /></span>
          <span className="ag-ley-texto"><strong>{m.titulo}</strong><small>{m.texto}</small></span>
        </div>
      ))}
    </div>
  );
}
