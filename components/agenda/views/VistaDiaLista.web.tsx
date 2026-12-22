// El dia en lista: lo que hay, en orden, y los huecos de 15 minutos o mas para llenarlos.
// En movil, para quien prefiere leer el dia a verlo.
import { EstadoCita } from '../ui/EstadoCita.web';
import { MarcaLista } from '../rejilla/tono.web';
import { useMemo } from 'react';
import { formaDeCita, type ModoForma } from '@/lib/agenda/formaCita';
import { enDia, horaDe, minutosAHora, type RangoDia } from '@/lib/agenda/tiempo';
import { voz } from '@/lib/negocio/voz';

export function DayListView({ citas, rango, dia, profesionalId, clienteMap, servicioMap, profesionalMap, modoForma, onAbrir, onHueco }: {
  modoForma: ModoForma;
  citas: any[];
  rango: RangoDia;
  dia: Date;
  profesionalId: string;
  clienteMap: Map<string, any>;
  servicioMap: Map<string, any>;
  profesionalMap: Map<string, any>;
  onAbrir: (c: any) => void;
  onHueco: (d: { hora: string; profId: string }) => void;
}) {
  const filas = useMemo(() => {
    const ordenadas = [...citas].sort((a, b) => +new Date(a.inicio) - +new Date(b.inicio));
    const res: ({ tipo: 'cita'; c: any } | { tipo: 'hueco'; ini: number; fin: number })[] = [];
    let ultimo = enDia(dia, rango.iniMin).getTime();
    for (const c of ordenadas) {
      const ini = +new Date(c.inicio);
      if (ini - ultimo >= 15 * 60000) res.push({ tipo: 'hueco', ini: ultimo, fin: ini });
      res.push({ tipo: 'cita', c });
      ultimo = Math.max(ultimo, +new Date(c.fin));
    }
    const fin = enDia(dia, rango.finMin).getTime();
    if (fin - ultimo >= 15 * 60000) res.push({ tipo: 'hueco', ini: ultimo, fin });
    return res;
  }, [citas, dia, rango]);
  const ahora = Date.now();

  return (
    <div className="ag-lienzo">
      <div className="ag-lista">
        {filas.map((f) => {
          if (f.tipo === 'hueco') {
            const d = new Date(f.ini);
            return (
              <button
                key={`h${f.ini}`}
                type="button"
                className="ag-lista-hueco"
                onClick={() => onHueco({ hora: minutosAHora(d.getHours() * 60 + d.getMinutes()), profId: profesionalId })}
              >
                <span>Libre de {horaDe(f.ini)} a {horaDe(f.fin)}</span>
                <span>{Math.round((f.fin - f.ini) / 60000)} min</span>
              </button>
            );
          }
          const c = f.c;
          const v = formaDeCita(c, ahora, modoForma);
          return (
            <button key={c.id} type="button" className="ag-lista-fila" data-mecha-cita={c.id} data-mecha-estado={c.estado} onClick={() => onAbrir(c)}>
              <MarcaLista cita={c} forma={v.forma} pendienteCobro={v.pendienteCobro} />
              <span className="ag-lista-hora">
                {horaDe(c.inicio)}
                <small>{Math.round((+new Date(c.fin) - +new Date(c.inicio)) / 60000)} min</small>
              </span>
              <span className="ag-lista-datos">
                <strong>{clienteMap.get(c.cliente_id)?.nombre ?? voz('Sin clienta', 'Sin cliente')}</strong>
                <span>{[servicioMap.get(c.servicio_id)?.nombre, (profesionalMap.get(c.profesional_id)?.nombre ?? '').split(' ')[0]].filter(Boolean).join(' · ')}</span>
              </span>
              {v.etiqueta ? <EstadoCita vista={v} /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
