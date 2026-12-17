// Lo que quedo sin cobrar de otros dias, o los servicios de un concepto para cobrar solo algunos.
// Es trabajo de repaso: va en una hoja, con buscador y seleccion, y no tapa el dia.
import { useMemo, useState } from 'react';
import { endOfMonth, format, isSameDay, parseISO, startOfMonth, subDays, subMonths } from 'date-fns';
import { es } from 'date-fns/locale';
import { contar, formatEUR } from '@/lib/dinero';
import type { CitaPendiente } from '@/lib/caja/pendientes';
import { Boton, Buscador, Fila, Hoja, Lista, Segmento, Vacio } from '@/components/numeros/kit.web';
import { voz } from '@/lib/negocio/voz';

type Rango = 'todo' | 'ayer' | 'mes' | 'anterior';

const TOPE_FILAS = 200;

export function PendientesHoja({ citas, titulo, preseleccion, onCobrar, onCerrar }: {
  citas: CitaPendiente[];
  titulo: string;
  preseleccion?: string[];
  onCobrar: (ids: string[]) => void;
  onCerrar: () => void;
}) {
  const [texto, setTexto] = useState('');
  const [rango, setRango] = useState<Rango>('todo');
  const [elegidas, setElegidas] = useState<Set<string>>(new Set(preseleccion ?? []));

  const visibles = useMemo(() => {
    const q = texto.trim().toLowerCase();
    const hoy = new Date();
    return citas.filter((c) => {
      const d = parseISO(c.inicio);
      if (rango === 'ayer' && !isSameDay(d, subDays(hoy, 1))) return false;
      if (rango === 'mes' && (d < startOfMonth(hoy) || d > endOfMonth(hoy))) return false;
      if (rango === 'anterior' && d >= startOfMonth(hoy)) return false;
      if (rango === 'anterior' && d < startOfMonth(subMonths(hoy, 1))) return false;
      if (!q) return true;
      return [c.clienteNombre, c.servicioNombre, c.profesionalNombre].some((v) => (v ?? '').toLowerCase().includes(q));
    });
  }, [citas, texto, rango]);

  const cambiar = (id: string) => setElegidas((prev) => {
    const copia = new Set(prev);
    if (copia.has(id)) copia.delete(id); else copia.add(id);
    return copia;
  });

  const total = citas.filter((c) => elegidas.has(c.id)).reduce((s, c) => s + c.pendienteCents, 0);
  const todasMarcadas = visibles.length > 0 && visibles.every((c) => elegidas.has(c.id));

  return (
    <Hoja
      titulo={titulo}
      detalle={contar(citas.length, 'cita sin cobrar', 'citas sin cobrar')}
      tamano="ancha"
      alta
      onCerrar={onCerrar}
      pie={(
        <Boton tipo="principal" grande ancho disabled={elegidas.size === 0} onClick={() => onCobrar(Array.from(elegidas))}>
          {elegidas.size === 0 ? 'Elige lo que vas a cobrar' : `Cobrar ${contar(elegidas.size, 'cita')} · ${formatEUR(total, { decimales: 'auto' })}`}
        </Boton>
      )}
    >
      {citas.length > 6 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
          <Buscador valor={texto} onCambio={setTexto} placeholder={voz('Clienta, servicio o profesional', 'Cliente, servicio o profesional')} />
          <Segmento
            ancho etiqueta="Fecha" valor={rango} onCambio={setRango}
            opciones={[
              { valor: 'todo', etiqueta: 'Todo' },
              { valor: 'ayer', etiqueta: 'Ayer' },
              { valor: 'mes', etiqueta: 'Este mes' },
              { valor: 'anterior', etiqueta: 'Mes pasado' },
            ]}
          />
        </div>
      ) : null}

      {visibles.length === 0 ? <Vacio>Nada con ese filtro.</Vacio> : (
        <>
          <Lista>
            <Fila
              titulo={todasMarcadas ? 'Quitar todas' : `Elegir ${visibles.length > TOPE_FILAS ? `las ${TOPE_FILAS} primeras` : 'todas'}`}
              inicio={<input type="checkbox" className="n-casilla" checked={todasMarcadas} readOnly tabIndex={-1} aria-hidden="true" />}
              onPress={() => setElegidas((prev) => {
                const copia = new Set(prev);
                visibles.slice(0, TOPE_FILAS).forEach((c) => { if (todasMarcadas) copia.delete(c.id); else copia.add(c.id); });
                return copia;
              })}
            />
            {visibles.slice(0, TOPE_FILAS).map((c) => (
              <Fila
                key={c.id}
                titulo={c.clienteNombre || voz('Sin clienta', 'Sin cliente')}
                detalle={[format(parseISO(c.inicio), "d MMM · H:mm", { locale: es }), c.servicioNombre, c.profesionalNombre].filter(Boolean).join(' · ')}
                valor={formatEUR(c.pendienteCents)}
                inicio={<input type="checkbox" className="n-casilla" checked={elegidas.has(c.id)} readOnly tabIndex={-1} aria-hidden="true" />}
                marcada={elegidas.has(c.id)}
                onPress={() => cambiar(c.id)}
              />
            ))}
          </Lista>
          {visibles.length > TOPE_FILAS ? (
            <p className="n-t13 n-suave" style={{ margin: '12px 0 0' }}>Se enseñan {TOPE_FILAS} de {visibles.length}. Busca para acotar.</p>
          ) : null}
        </>
      )}
    </Hoja>
  );
}
