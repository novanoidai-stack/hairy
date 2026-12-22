// La semana en el movil con todo el equipo: siete dias en lista. Con tres personas, la rejilla
// eran veintiuna calles de un dedo de ancho y ningun nombre se podia leer. Eligiendo a una
// persona en la tira, la semana vuelve a ser rejilla: con una sola calle por dia si se lee.
import { EstadoCita } from '../ui/EstadoCita.web';
import { MarcaLista } from '../rejilla/tono.web';
import { diaPlegado, type ContextoDia } from '@/lib/agenda/contextoDia';
import { pasaFiltros, type FiltrosAgenda } from '@/lib/agenda/filtros';
import { formaDeCita, type ModoForma } from '@/lib/agenda/formaCita';
import { horaDe, mismoDia } from '@/lib/agenda/tiempo';
import { voz } from '@/lib/negocio/voz';

interface Props {
  dias: ContextoDia<any>[];
  foco: string;
  filtros: FiltrosAgenda;
  clienteMap: Map<string, any>;
  servicioMap: Map<string, any>;
  profesionalMap: Map<string, any>;
  modoForma: ModoForma;
  onAbrir: (c: any) => void;
  onElegirDia: (d: Date) => void;
}

function citasDelDia(x: ContextoDia<any>, foco: string, filtros: FiltrosAgenda): any[] {
  return x.citasDia
    .filter((c) => (c.estado !== 'cancelada' || filtros.estado === 'cancelada') && pasaFiltros(c, filtros))
    .filter((c) => foco === 'todos' || c.profesional_id === foco)
    .sort((a, b) => +new Date(a.inicio) - +new Date(b.inicio));
}

function nombreDia(d: Date): string {
  const t = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function resumenDia(n: number, cerrado: boolean): string {
  if (cerrado && n === 0) return 'Cerrado';
  if (n === 0) return 'Sin citas';
  return n === 1 ? '1 cita' : `${n} citas`;
}

function FilaCita({ c, p, ahora }: { c: any; p: Props; ahora: number }) {
  const v = formaDeCita(c, ahora, p.modoForma);
  const quien = (p.profesionalMap.get(c.profesional_id)?.nombre ?? '').split(' ')[0];
  return (
    <button type="button" className="ag-lista-fila" data-mecha-cita={c.id} onClick={() => p.onAbrir(c)}>
      <MarcaLista cita={c} forma={v.forma} pendienteCobro={v.pendienteCobro} />
      <span className="ag-lista-hora">{horaDe(c.inicio)}</span>
      <span className="ag-lista-datos">
        <strong>{p.clienteMap.get(c.cliente_id)?.nombre ?? voz('Sin clienta', 'Sin cliente')}</strong>
        <span>{[p.servicioMap.get(c.servicio_id)?.nombre, quien].filter(Boolean).join(' · ')}</span>
      </span>
      {v.etiqueta ? <EstadoCita vista={v} /> : null}
    </button>
  );
}

export function SemanaEnLista(p: Props) {
  const ahora = Date.now();
  const hoy = new Date(ahora);
  return (
    <div className="ag-lienzo">
      <div className="ag-lista ag-semana-lista">
        {p.dias.map((x) => {
          const citas = citasDelDia(x, p.foco, p.filtros);
          return (
            <section key={x.dia.toDateString()} className="ag-semana-bloque">
              <button type="button" className="ag-semana-dia" data-hoy={mismoDia(x.dia, hoy) ? 'si' : 'no'} onClick={() => p.onElegirDia(x.dia)}>
                <strong>{nombreDia(x.dia)}</strong>
                <span>{resumenDia(citas.length, diaPlegado(x))}</span>
              </button>
              {citas.map((c) => (
                <FilaCita key={c.id} c={c} p={p} ahora={ahora} />
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
