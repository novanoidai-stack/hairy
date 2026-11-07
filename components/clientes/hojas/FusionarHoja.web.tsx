// Fusionar una duplicada: la ficha abierta se queda con todo y la otra desaparece.
// Sugiere sola a las que comparten telefono, correo o nombre. Antes comparaba el telefono tal cual
// y "600666777" no casaba con "+34600666777", que es justo como nacen las duplicadas.
import { useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { buscar, normalizarTexto } from '@/lib/clientes/busqueda';
import { euros, haceTexto, type ClienteCartera } from '@/lib/clientes/cartera';
import { mismoTelefono, telefonoLegible } from '@/lib/clientes/telefono';
import { Boton, Campo, Hoja, useTostada } from '../kit.web';

export function FusionarHoja({ maestra, cartera, onCerrar, onHecho }: {
  maestra: ClienteCartera; cartera: ClienteCartera[]; onCerrar: () => void; onHecho: () => void;
}) {
  const [q, setQ] = useState('');
  const [elegida, setElegida] = useState<ClienteCartera | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const avisar = useTostada();

  const candidatas = useMemo(() => {
    const otras = cartera.filter((c) => c.id !== maestra.id);
    if (q.trim()) return buscar(otras, q, (c) => c.indice).slice(0, 8);
    const nombre = normalizarTexto(maestra.nombre);
    const correo = normalizarTexto(maestra.email);
    return otras.filter((c) => mismoTelefono(c.telefono, maestra.telefono) || c.indice.nombre === nombre || (!!correo && normalizarTexto(c.email) === correo)).slice(0, 8);
  }, [q, cartera, maestra]);

  async function fusionar() {
    if (!elegida) return;
    setGuardando(true);
    setError('');
    const { data, error: e } = await supabase.rpc('fusionar_clientes', { p_maestro: maestra.id, p_duplicado: elegida.id });
    const r = data as { ok: boolean; error?: string; citas_movidas?: number } | null;
    if (e || !r?.ok) {
      setError(e ? mensajeDeError(e, 'No se ha podido fusionar.') : r?.error || 'No se ha podido fusionar.');
      setGuardando(false);
      return;
    }
    avisar({ texto: `Fusionada. Se han movido ${r.citas_movidas ?? 0} citas.` });
    onHecho();
  }

  return (
    <Hoja
      titulo="Fusionar una duplicada"
      subtitulo={`Todo pasará a ${maestra.nombre}`}
      onCerrar={onCerrar}
      bloqueada={guardando}
      pie={(
        <>
          <Boton tipo="texto" onClick={onCerrar}>Cancelar</Boton>
          <Boton tipo="primario" onClick={() => void fusionar()} disabled={!elegida || guardando}>{guardando ? 'Fusionando…' : 'Fusionar'}</Boton>
        </>
      )}
    >
      <p className="mc-segundo">Citas, cobros, fórmulas, fotos y notas pasan a esta ficha y la otra se borra. No se puede deshacer.</p>
      <Campo etiqueta="Busca la duplicada">
        <input className="mc-entrada" value={q} onChange={(e) => { setQ(e.target.value); setElegida(null); }} placeholder="Nombre o teléfono" />
      </Campo>
      <div style={{ marginTop: 10 }}>
        {candidatas.length === 0 ? (
          <p className="mc-segundo" style={{ fontSize: 13 }}>{q.trim() ? 'Nadie coincide.' : 'No hay ninguna con su mismo teléfono, correo o nombre. Busca arriba.'}</p>
        ) : candidatas.map((c) => (
          <button key={c.id} type="button" className="mc-recordar" aria-pressed={elegida?.id === c.id} style={{ width: '100%' }} onClick={() => setElegida(c)}>
            <span className="mc-recordar-texto">
              <strong style={elegida?.id === c.id ? { color: 'var(--m-acento)' } : undefined}>{c.nombre}</strong>
              <span>{telefonoLegible(c.telefono) || 'Sin teléfono'} · {c.visitas} visitas · {haceTexto(c.dias)}{c.gasto_cents ? ` · ${euros(c.gasto_cents)}` : ''}</span>
            </span>
            {elegida?.id === c.id ? <span style={{ fontSize: 13, color: 'var(--m-acento)' }}>Elegida</span> : null}
          </button>
        ))}
      </div>
      {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
    </Hoja>
  );
}
