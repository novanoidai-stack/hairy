// Turnos sin cita: quien entra por la puerta y espera. Vive dentro de la cola del dia.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { agruparCola } from '@/lib/agenda/colaDia';

interface ColaItem {
  id: string;
  cliente_nombre: string;
  telefono: string | null;
  servicio_id: string | null;
  profesional_id: string | null;
  llegada_at: string;
  estado: 'esperando' | 'en_atencion' | 'completado' | 'cancelado' | 'no_presentado';
  orden: number;
}

interface ColaDiaPanelProps {
  negocioId: string;
  profesionales: Array<{ id: string; nombre: string }>;
  servicios: Array<{ id: string; nombre: string }>;
  onCobrar?: () => void;
  onCuenta?: (n: number) => void;
}

export function ColaDiaPanel({ negocioId, profesionales, servicios, onCobrar, onCuenta }: ColaDiaPanelProps) {
  const [items, setItems] = useState<ColaItem[]>([]);
  const [nombre, setNombre] = useState('');
  const [servicioId, setServicioId] = useState('');
  const [profId, setProfId] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    const hoy = new Date().toISOString().split('T')[0];
    const { data, error: e } = await supabase
      .from('cola_dia')
      .select('*')
      .eq('negocio_id', negocioId)
      .eq('fecha', hoy)
      .order('orden', { ascending: true });
    if (e) {
      setError(mensajeDeError(e, 'No se ha podido cargar la cola.'));
      return;
    }
    setItems((data || []) as ColaItem[]);
  }, [negocioId]);

  useEffect(() => {
    void cargar();
    const canal = supabase
      .channel(`cola-dia-${negocioId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cola_dia', filter: `negocio_id=eq.${negocioId}` }, () => {
        void cargar();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }, [negocioId, cargar]);

  const { esperando, enAtencion, esperaMin } = agruparCola(items);

  useEffect(() => {
    onCuenta?.(esperando.length);
  }, [esperando.length, onCuenta]);

  const agregar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) return;
    setEnviando(true);
    setError('');
    const { error: err } = await supabase.rpc('unirse_cola_dia', {
      p_cliente_nombre: nombre.trim(),
      p_telefono: null,
      p_servicio_id: servicioId || null,
      p_profesional_id: profId || null,
    });
    setEnviando(false);
    if (err) {
      setError(mensajeDeError(err, 'No se ha podido añadir a la cola.'));
      return;
    }
    setNombre('');
    setServicioId('');
    setProfId('');
    void cargar();
  };

  const cambiar = async (id: string, estado: ColaItem['estado']) => {
    const cambios: Record<string, string> = { estado };
    const ahora = new Date().toISOString();
    if (estado === 'en_atencion') cambios.llamado_at = ahora;
    if (estado === 'completado') cambios.atendido_at = ahora;
    if (estado === 'cancelado') cambios.cancelado_at = ahora;
    const { error: err } = await supabase.from('cola_dia').update(cambios).eq('id', id);
    if (err) {
      setError(mensajeDeError(err, 'No se ha podido actualizar el turno.'));
      return;
    }
    void cargar();
  };

  const detalle = (it: ColaItem) =>
    [servicios.find((s) => s.id === it.servicio_id)?.nombre, profesionales.find((p) => p.id === it.profesional_id)?.nombre]
      .filter(Boolean)
      .join(' · ');

  return (
    <div className="ag-panel-seccion">
      <h4>
        <span>Sin cita</span>
        {esperando.length > 0 ? <span>unos {esperaMin} min de espera</span> : null}
      </h4>
      {enAtencion.map((it) => (
        <div key={it.id} className="ag-persona">
          <div className="ag-persona-datos">
            <strong>{it.cliente_nombre}</strong>
            <span>En silla{detalle(it) ? ` · ${detalle(it)}` : ''}</span>
          </div>
          <div className="ag-persona-acciones">
            <button
              type="button"
              className="ag-mini"
              data-principal="si"
              onClick={() => {
                cambiar(it.id, 'completado')
                  .then(() => onCobrar?.())
                  .catch(() => setError('No se ha podido cerrar el turno.'));
              }}
            >
              Cobrar
            </button>
          </div>
        </div>
      ))}
      {esperando.map((it) => {
        const minutos = Math.round((Date.now() - new Date(it.llegada_at).getTime()) / 60000);
        return (
          <div key={it.id} className="ag-persona">
            <div className="ag-persona-datos">
              <strong>{it.cliente_nombre}</strong>
              <span>Lleva {minutos} min{detalle(it) ? ` · ${detalle(it)}` : ''}</span>
            </div>
            <div className="ag-persona-acciones">
              <button type="button" className="ag-mini" data-principal="si" onClick={() => cambiar(it.id, 'en_atencion')}>Pasar</button>
              <button type="button" className="ag-mini" aria-label={`Quitar a ${it.cliente_nombre}`} onClick={() => cambiar(it.id, 'cancelado')}>Quitar</button>
            </div>
          </div>
        );
      })}
      <form onSubmit={agregar} style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
        <input className="ag-campo" placeholder="Nombre de quien espera" aria-label="Nombre de quien espera" value={nombre} onChange={(e) => setNombre(e.target.value)} />
        {nombre.trim() ? (
          <>
            <select className="ag-campo" aria-label="Servicio" value={servicioId} onChange={(e) => setServicioId(e.target.value)}>
              <option value="">Cualquier servicio</option>
              {servicios.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
            <select className="ag-campo" aria-label="Profesional" value={profId} onChange={(e) => setProfId(e.target.value)}>
              <option value="">Con quien esté libre</option>
              {profesionales.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
            <button type="submit" className="ag-mini" data-principal="si" disabled={enviando}>{enviando ? 'Añadiendo…' : 'Dar turno'}</button>
          </>
        ) : null}
      </form>
      {error ? <div className="ag-vacio" style={{ color: 'var(--m-error)' }}>{error}</div> : null}
    </div>
  );
}
