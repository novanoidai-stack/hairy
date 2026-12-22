// Notas que ve todo el equipo y notas internas, que solo ve la direccion del salon.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { guardarCliente } from '@/lib/datos/cartera';
import { useNotasInternas } from '@/lib/datos/fichaCliente';
import { Seccion, useTostada } from '../kit.web';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

export function SeccionNotas({ negocioId, clienteId, notas, plantillas, verInternas }: {
  negocioId: string; clienteId: string; notas: string; plantillas: { nombre: string; texto: string }[]; verInternas: boolean;
}) {
  const [texto, setTexto] = useState(notas);
  const [estado, setEstado] = useState('');
  const avisar = useTostada();
  useEffect(() => { setTexto(notas); }, [clienteId, notas]);

  // La nota crece con lo escrito: una linea cortada a la mitad es justo lo que se deja de leer.
  const caja = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const t = caja.current;
    if (!t) return;
    t.style.height = 'auto';
    if (t.scrollHeight) t.style.height = `${Math.min(t.scrollHeight + 2, 360)}px`;
  }, [texto]);

  async function guardar(valor: string) {
    if (valor.trim() === notas.trim()) return;
    setEstado('Guardando…');
    try {
      await guardarCliente(clienteId, { notas: valor.trim() || null });
      setEstado('Guardado');
    } catch (e) {
      setEstado('');
      avisar({ texto: mensajeDeError(e, 'No se han podido guardar las notas.') });
    }
  }

  const internas = useNotasInternas(negocioId, clienteId, verInternas);
  const [nueva, setNueva] = useState('');

  async function anadirInterna() {
    const contenido = nueva.trim();
    if (!contenido) return;
    const { error } = await supabase.from('notas_internas_cliente').insert({ negocio_id: negocioId, cliente_id: clienteId, contenido });
    if (error) { avisar({ texto: mensajeDeError(error) }); return; }
    setNueva('');
  }

  async function borrarInterna(id: string) {
    const { error } = await supabase.from('notas_internas_cliente').delete().eq('id', id);
    if (error) avisar({ texto: mensajeDeError(error) });
  }

  return (
    <Seccion
      id="ficha-notas"
      titulo="Notas"
      nota={estado || undefined}
      acciones={plantillas.length > 0 ? (
        <select
          className="mc-enlace"
          style={{ border: 0, background: 'none', maxWidth: 110 }}
          value=""
          aria-label="Añadir una plantilla"
          onChange={(e) => {
            const p = plantillas.find((x) => x.nombre === e.target.value);
            if (!p) return;
            const siguiente = texto.trim() ? `${texto.trim()}\n${p.texto}` : p.texto;
            setTexto(siguiente);
            void guardar(siguiente);
          }}
        >
          <option value="">Plantillas</option>
          {plantillas.map((p) => <option key={p.nombre} value={p.nombre}>{p.nombre}</option>)}
        </select>
      ) : null}
    >
      <textarea
        ref={caja}
        className="mc-entrada"
        style={{ marginTop: 12 }}
        rows={4}
        value={texto}
        onChange={(e) => { setTexto(e.target.value); setEstado(''); }}
        onBlur={() => void guardar(texto)}
        placeholder="Cómo le gusta el pelo, de qué habla, qué bebe…"
        aria-label={voz('Notas de la clienta', 'Notas del cliente')}
      />
      {verInternas ? (
        <details className="mc-pliegue" open={(internas.data?.length ?? 0) > 0}>
          <summary>Notas internas{internas.data?.length ? ` · ${internas.data.length}` : ''}</summary>
          <p className="mc-segundo" style={{ fontSize: 13 }}>{local('Solo las ve la dirección del salón.')}</p>
          {(internas.data ?? []).map((n) => (
            <div key={n.id} className="mc-fila">
              <span className="mc-fila-valor" style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{n.contenido}<small>{new Date(n.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}</small></span>
              <span className="mc-fila-accion"><button type="button" className="mc-enlace" onClick={() => void borrarInterna(n.id)}>Borrar</button></span>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <input className="mc-entrada" value={nueva} onChange={(e) => setNueva(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void anadirInterna(); }} placeholder="Añadir nota interna" aria-label="Nueva nota interna" />
            <button type="button" className="mc-btn mc-btn-secundario" disabled={!nueva.trim()} onClick={() => void anadirInterna()}>Añadir</button>
          </div>
        </details>
      ) : null}
    </Seccion>
  );
}
