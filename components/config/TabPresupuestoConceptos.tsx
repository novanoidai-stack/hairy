import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { getUserProfile, isOwner } from '@/lib/auth';
import { parseEurToCents, type Concepto } from '@/lib/presupuestos';
import { Btn, IconBtn, Section, Segmented, STextInput } from '@/components/ui/SettingsAtoms';
import { Ajuste, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { local } from '@/lib/negocio/local';

// Catálogo de "conceptos de presupuesto" (nombre + precio reutilizables).
// Se rellena solo cuando guardas un concepto nuevo desde el editor de presupuestos;
// aquí puedes revisarlos, ajustar el precio o eliminarlos.

export function TabPresupuestoConceptos({ negocioId }: { negocioId: string }) {
  const { confirmar } = useAjustes();
  const [conceptos, setConceptos] = useState<Concepto[]>([]);
  const [loading, setLoading] = useState(true);
  const [nombre, setNombre] = useState('');
  const [precio, setPrecio] = useState('');
  const [precios, setPrecios] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  // Politica de Reply-To de los presupuestos (solo el propietario la ve/edita).
  const [replyTo, setReplyTo] = useState<'profesional' | 'salon'>('profesional');
  const [salonEmail, setSalonEmail] = useState('');
  const [showPolicy, setShowPolicy] = useState(false);
  const [policyMsg, setPolicyMsg] = useState('');

  const cargar = useCallback(async () => {
    if (!negocioId) return;
    setLoading(true);
    const { data } = await supabase
      .from('presupuesto_conceptos')
      .select('id, nombre, precio_cents, activo')
      .eq('negocio_id', negocioId)
      .eq('activo', true)
      .order('nombre');
    const lista = (data || []) as Concepto[];
    setConceptos(lista);
    setPrecios(Object.fromEntries(lista.map(c => [c.id, (c.precio_cents / 100).toString()])));
    setLoading(false);
  }, [negocioId]);

  useEffect(() => { cargar(); }, [cargar]);

  useEffect(() => {
    if (!negocioId) return;
    let cancel = false;
    (async () => {
      const [{ data: cfgRow }, profile] = await Promise.all([
        supabase.from('negocio_config').select('config').eq('negocio_id', negocioId).maybeSingle(),
        getUserProfile(),
      ]);
      if (cancel) return;
      const cfg = (cfgRow?.config || {}) as Record<string, unknown>;
      setReplyTo(String(cfg.presupuesto_reply_to || 'profesional') === 'salon' ? 'salon' : 'profesional');
      setSalonEmail(String(cfg.email || '').trim());
      // Solo el propietario decide la politica; se oculta para el visitante de la demo compartida.
      const esDemo = profile?.email === 'demo.publico@mecha.app';
      setShowPolicy(isOwner(profile) && !esDemo);
    })();
    return () => { cancel = true; };
  }, [negocioId]);

  const cambiarReplyTo = async (val: 'profesional' | 'salon') => {
    setReplyTo(val); setPolicyMsg('');
    const { data: cfgRow } = await supabase.from('negocio_config').select('config').eq('negocio_id', negocioId).maybeSingle();
    const cfg = (cfgRow?.config || {}) as Record<string, unknown>;
    const { error: e } = await supabase.from('negocio_config').upsert(
      { negocio_id: negocioId, config: { ...cfg, presupuesto_reply_to: val }, updated_at: new Date().toISOString() },
      { onConflict: 'negocio_id' },
    );
    setPolicyMsg(e ? mensajeDeError(e) : 'Guardado');
  };

  const anadir = async () => {
    setError('');
    const n = nombre.trim();
    const p = parseEurToCents(precio);
    if (!n) { setError('Indica un nombre.'); return; }
    const { error: e } = await supabase
      .from('presupuesto_conceptos')
      .upsert({ negocio_id: negocioId, nombre: n, precio_cents: p }, { onConflict: 'negocio_id,nombre' });
    if (e) { setError(mensajeDeError(e)); return; }
    setNombre(''); setPrecio('');
    cargar();
  };

  const guardarPrecio = async (c: Concepto) => {
    const p = parseEurToCents(precios[c.id] ?? '');
    if (p === c.precio_cents) return;
    const { error: e } = await supabase.from('presupuesto_conceptos').update({ precio_cents: p }).eq('id', c.id);
    if (e) { setError(mensajeDeError(e)); return; }
    setConceptos(prev => prev.map(x => x.id === c.id ? { ...x, precio_cents: p } : x));
  };

  const eliminar = async (c: Concepto) => {
    const seguir = await confirmar({
      titulo: `Quitar «${c.nombre}»`,
      texto: 'Deja de salir al hacer un presupuesto. Los presupuestos ya hechos no cambian.',
      accion: 'Quitar',
      peligro: true,
    });
    if (!seguir) return;
    const { error: e } = await supabase.from('presupuesto_conceptos').delete().eq('id', c.id);
    if (e) { setError(mensajeDeError(e)); return; }
    setConceptos(prev => prev.filter(x => x.id !== c.id));
  };

  return (
    <>
      {showPolicy && (
        <Section title="Respuestas">
          <Ajuste
            id="presupuesto_reply_to"
            full
            efecto={replyTo === 'salon'
              ? (salonEmail ? `Llegan a ${salonEmail}.` : local('Pon el correo en Datos del salón para que puedan llegar.'))
              : local('Llegan a quien hizo el presupuesto. Si no tiene correo, al del salón.')}
          >
            <Segmented
              value={replyTo}
              onChange={(v: 'profesional' | 'salon') => { cambiarReplyTo(v).catch((e) => setPolicyMsg(mensajeDeError(e))); }}
              options={[
                { value: 'profesional', label: 'Al profesional' },
                { value: 'salon', label: local('Al correo del salón') },
              ]}
            />
          </Ajuste>
          {policyMsg && policyMsg !== 'Guardado' ? <Mensaje tono="error">{policyMsg}</Mensaje> : null}
        </Section>
      )}

      <Section
        title="Conceptos guardados"
        desc="Importes que reutilizas, como «Tratamiento de pelo, 20 €». Se guardan solos al crearlos en un presupuesto."
      >
        <div data-ajuste="presupuesto_conceptos" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <STextInput value={nombre} onChange={setNombre} placeholder="Nombre del concepto" />
          </div>
          <STextInput value={precio} onChange={setPrecio} placeholder="Precio €" width={110} />
          <Btn variant="primary" onClick={() => { anadir().catch((e) => setError(mensajeDeError(e))); }}>Añadir</Btn>
        </div>
        {error ? <Mensaje tono="error">{error}</Mensaje> : null}

        {loading ? (
          <Mensaje>Cargando…</Mensaje>
        ) : conceptos.length === 0 ? (
          <Mensaje>Aún no hay conceptos. Al crear un presupuesto, marca «Guardar este concepto».</Mensaje>
        ) : conceptos.map((c) => (
          <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 56, borderBottom: '1px solid var(--m-linea)' }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 15, overflowWrap: 'anywhere' }}>{c.nombre}</span>
            <div className="sa-caja sa-campo" style={{ width: 92 }}>
              <input
                value={precios[c.id] ?? ''}
                aria-label={`Precio de ${c.nombre}`}
                inputMode="decimal"
                style={{ textAlign: 'right' }}
                onChange={(e) => setPrecios((prev) => ({ ...prev, [c.id]: e.target.value }))}
                onBlur={() => { guardarPrecio(c).catch((e) => setError(mensajeDeError(e))); }}
              />
            </div>
            <span style={{ fontSize: 15, color: 'var(--m-tinta-2)' }}>€</span>
            <IconBtn icon="trash" tone="danger" size={36} title={`Quitar ${c.nombre}`} onClick={() => { eliminar(c).catch((e) => setError(mensajeDeError(e))); }} />
          </div>
        ))}
      </Section>
    </>
  );
}
