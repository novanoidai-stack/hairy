// La cola del dia: lo que el mostrador tiene que resolver, en una columna que no tapa la
// agenda, la encoge. Reservas por confirmar, clientas que no llegan, turnos sin cita y
// lista de espera. Antes eran un banner rojo, un modal y un desplegable.
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { fundirPorConfirmar, type PorConfirmar, type SinLlegar } from '@/lib/agenda/colaDia';
import { horaDe } from '@/lib/agenda/tiempo';
import { ColaDiaPanel } from '@/components/cola/ColaDiaPanel.web';
import { Trazo } from '../ui/Trazo.web';
import { voz } from '@/lib/negocio/voz';

interface EnEspera {
  id: string;
  cliente_id: string | null;
  nombre: string | null;
  telefono: string | null;
  servicio_id: string | null;
  profesional_id: string | null;
  franja: string | null;
  nota: string | null;
}

const FRANJA: Record<string, string> = { manana: 'Por la mañana', tarde: 'Por la tarde', cualquiera: 'Cualquier hora' };

export function PanelCola({
  negocioId,
  porConfirmarLocal,
  sinLlegar,
  clienteMap,
  servicioMap,
  profesionales,
  servicios,
  conListaEspera,
  refresco,
  onConfirmar,
  onVerCita,
  onLlegada,
  onHaLlegado,
  onAgendar,
  onCobrar,
  onCerrar,
}: {
  negocioId: string;
  porConfirmarLocal: PorConfirmar[];
  sinLlegar: SinLlegar<any>[];
  clienteMap: Map<string, any>;
  servicioMap: Map<string, any>;
  profesionales: any[];
  servicios: any[];
  conListaEspera: boolean;
  refresco: number;
  onConfirmar: (c: PorConfirmar) => Promise<boolean>;
  onVerCita: (id: string, inicio: string) => void;
  onLlegada: (cita: any) => void;
  onHaLlegado: (cita: any) => void;
  onAgendar: (d: { clienteId?: string | null; servicioId?: string | null; notas?: string | null; profId?: string | null; waitlistId?: string }) => void;
  onCobrar: () => void;
  onCerrar: () => void;
}) {
  const router = useRouter();
  const [remota, setRemota] = useState<PorConfirmar[] | null>(null);
  const [lista, setLista] = useState<EnEspera[]>([]);
  const [confirmando, setConfirmando] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    // Una llamada al abrir, no un sondeo: la campana ya hace el suyo (CLAUDE.md 7bis).
    const { data } = await supabase.rpc('avisos_del_negocio');
    const res = data as { ok?: boolean; por_confirmar?: PorConfirmar[] } | null;
    setRemota(res?.ok && Array.isArray(res.por_confirmar) ? res.por_confirmar : null);
  }, []);

  const cargarLista = useCallback(async () => {
    if (!conListaEspera) return;
    const { data } = await supabase
      .from('lista_espera')
      .select('id, cliente_id, nombre, telefono, servicio_id, profesional_id, franja, nota')
      .eq('negocio_id', negocioId)
      .eq('estado', 'esperando')
      .order('prioridad', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(20);
    setLista((data ?? []) as EnEspera[]);
  }, [conListaEspera, negocioId]);

  useEffect(() => {
    void cargar();
    void cargarLista();
  }, [cargar, cargarLista, refresco]);

  const porConfirmar = fundirPorConfirmar(remota, porConfirmarLocal);

  return (
    <aside className="ag-panel" aria-label="Cola del día">
      <div className="ag-panel-cabeza">
        <span>Cola del día</span>
        <button type="button" className="ag-boton ag-boton-icono" aria-label="Cerrar la cola" onClick={onCerrar}>
          <Trazo nombre="cerrar" />
        </button>
      </div>
      <div className="ag-panel-cuerpo">
        {porConfirmar.length > 0 ? (
          <div className="ag-panel-seccion" style={{ marginTop: 4 }}>
            <h4><span>Por confirmar</span><span>{porConfirmar.length}</span></h4>
            {porConfirmar.map((c) => {
              const d = new Date(c.inicio);
              return (
                <div key={c.id} className="ag-persona">
                  <div className="ag-persona-datos" style={{ cursor: 'pointer' }} onClick={() => onVerCita(c.id, c.inicio)}>
                    <strong>{(c.cliente_id && clienteMap.get(c.cliente_id)?.nombre) || voz('Clienta', 'Cliente')}</strong>
                    <span>{d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })} · {horaDe(d)}</span>
                    {c.vencida ? <em>Lleva demasiado sin responder</em> : null}
                  </div>
                  <div className="ag-persona-acciones">
                    <button
                      type="button"
                      className="ag-mini"
                      data-principal="si"
                      disabled={confirmando === c.id}
                      onClick={() => {
                        setConfirmando(c.id);
                        onConfirmar(c)
                          .then((ok) => {
                            if (ok) setRemota((r) => (r ? r.filter((x) => x.id !== c.id) : r));
                          })
                          .catch(() => {})
                          .finally(() => setConfirmando(null));
                      }}
                    >
                      Confirmar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        {sinLlegar.length > 0 ? (
          <div className="ag-panel-seccion">
            <h4><span>Sin llegar</span><span>{sinLlegar.length}</span></h4>
            {sinLlegar.map(({ cita, llegada }) => (
              <div key={cita.id} className="ag-persona">
                <div className="ag-persona-datos" style={{ cursor: 'pointer' }} onClick={() => onLlegada(cita)}>
                  <strong>{clienteMap.get(cita.cliente_id)?.nombre || voz('Clienta', 'Cliente')}</strong>
                  <span>{horaDe(cita.inicio)} · {servicioMap.get(cita.servicio_id)?.nombre || ''}</span>
                  <em>{llegada.texto}</em>
                </div>
                <div className="ag-persona-acciones">
                  <button type="button" className="ag-mini" data-principal="si" onClick={() => onHaLlegado(cita)}>Ha llegado</button>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        <ColaDiaPanel negocioId={negocioId} profesionales={profesionales} servicios={servicios} onCobrar={onCobrar} />

        <div className="ag-panel-seccion">
          <h4>
            <span>Lista de espera</span>
            <button type="button" className="ag-enlace" onClick={() => router.push('/(tabs)/lista-espera' as never)}>Ver toda</button>
          </h4>
          {!conListaEspera ? (
            <div className="ag-vacio">La lista de espera va incluida en el plan Estudio.</div>
          ) : lista.length === 0 ? (
            <div className="ag-vacio">Nadie espera un hueco.</div>
          ) : (
            lista.map((it) => {
              const datos = { clienteId: it.cliente_id, servicioId: it.servicio_id, notas: it.nota, profId: it.profesional_id, waitlistId: it.id };
              return (
                <div
                  key={it.id}
                  className="ag-persona"
                  draggable
                  title="Arrástrala a un hueco de la agenda"
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-mecha-espera', JSON.stringify(datos));
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                >
                  <div className="ag-persona-datos">
                    <strong>{it.nombre || (it.cliente_id && clienteMap.get(it.cliente_id)?.nombre) || 'Sin nombre'}</strong>
                    <span>
                      {[it.servicio_id ? servicioMap.get(it.servicio_id)?.nombre : null, FRANJA[it.franja ?? ''] || null].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  <div className="ag-persona-acciones">
                    <button type="button" className="ag-mini" onClick={() => onAgendar(datos)}>Agendar</button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}
