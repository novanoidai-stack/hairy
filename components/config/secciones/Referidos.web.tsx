// Invita y gana: la red de referidos del salon. Los porcentajes de este texto estan anclados por
// scripts/vigilantes/referidos.mjs contra la tabla oficial: cambiarlos aqui solos rompe la CI, y
// tiene que ser asi, porque viven en cuatro sitios a la vez.
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Badge, Btn, FieldRow, Section } from '@/components/ui/SettingsAtoms';
import { Ajuste, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { local } from '@/lib/negocio/local';

interface Referido { nivel: number; nombre_negocio: string; created_at: string; plan: string; paga: boolean }

const estiloDato = { fontSize: 15, color: 'var(--m-tinta-2)' };

export function SeccionReferidos() {
  const { avisar } = useAjustes();
  const [cargando, setCargando] = useState(true);
  const [stats, setStats] = useState<any>(null);
  const [red, setRed] = useState<Referido[]>([]);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      const [s, t] = await Promise.all([
        supabase.rpc('get_my_referral_stats'),
        supabase.rpc('get_my_referrals'),
      ]);
      if (cancelado) return;
      setStats(s.data || null);
      setRed(Array.isArray(t.data) ? (t.data as Referido[]) : []);
      setCargando(false);
    })();
    return () => { cancelado = true; };
  }, []);

  const codigo: string = stats?.codigo || '';
  const pct = Number(stats?.descuento_pct || 0);
  const aplicado = stats?.descuento_aplicado === true;
  const total = Number(stats?.total || 0);
  const pagando = Number(stats?.pagando || 0);
  // Por encima del tope el descuento ya no sube: lo que entra se paga en meses gratis.
  const tope = Number(stats?.descuento_tope || 30);
  const mesesPendientes = Number(stats?.meses_pendientes || 0);
  const alTope = pct >= tope;
  const enlace = codigo && typeof window !== 'undefined' ? `${window.location.origin}/demo.html?share=1&ref=${codigo}` : '';

  const copiar = () => {
    if (!enlace) return;
    try { void navigator.clipboard?.writeText(enlace); avisar('Enlace copiado'); } catch { /* sin portapapeles */ }
  };

  return (
    <>
      <Mensaje>
        {local`Por cada salón que entra contigo y paga su plan tu cuota baja un 10%, un 4% por los que traigan ellos y un 2% por el tercer nivel, hasta un máximo del ${tope}%. Al llegar al tope, cada salón nuevo te da un mes gratis. Quien entra con tu enlace se lleva su 15% de bienvenida y la configuración hecha.`}
      </Mensaje>

      <Section title="Tu enlace">
        <Ajuste id="enlace_referido" full>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 15, color: 'var(--m-tinta-2)', overflowWrap: 'anywhere' }}>
              {enlace || (cargando ? 'Cargando…' : 'Aún no tienes enlace.')}
            </span>
            <Btn variant="primary" size="sm" onClick={copiar} disabled={!enlace}>Copiar</Btn>
          </div>
        </Ajuste>
      </Section>

      <Section title="Lo que llevas ganado">
        <div className="aj-ancla">
          <FieldRow
            label="Tu descuento"
            hint={pct > 0 ? (alTope ? `Es el máximo, el ${tope} %.` : (aplicado ? 'Activo en tu plan.' : 'Acumulado en tu plan.')) : 'Aún sin descuento.'}
          >
            <span style={estiloDato}>{pct > 0 ? `−${pct} %` : '0 %'}</span>
          </FieldRow>
        </div>
        <div className="aj-ancla">
          <FieldRow
            label="Meses gratis"
            hint={mesesPendientes > 0 ? 'Pendientes de aplicar.' : (alTope ? local('El siguiente salón que entre te da uno.') : `Empiezan al llegar al ${tope} %.`)}
          >
            <span style={estiloDato}>{mesesPendientes}</span>
          </FieldRow>
        </div>
        <div className="aj-ancla">
          <FieldRow label={local('Salones en tu red')} hint={pagando === 1 ? '1 ya paga su plan.' : `${pagando} ya pagan su plan.`}>
            <span style={estiloDato}>{total}</span>
          </FieldRow>
        </div>
      </Section>

      <Section title="Tu red" desc="El descuento se activa cuando empiezan a pagar su plan.">
        {cargando ? (
          <Mensaje>Cargando tu red…</Mensaje>
        ) : red.length === 0 ? (
          <Mensaje>Aún no ha entrado nadie con tu enlace.</Mensaje>
        ) : red.map((r, i) => (
          <div
            key={`${r.nombre_negocio}-${i}`}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 56, padding: '10px 0', borderBottom: '1px solid var(--m-linea)' }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 15, overflowWrap: 'anywhere' }}>{r.nombre_negocio}</div>
              <div style={{ marginTop: 2, fontSize: 13, color: 'var(--m-tinta-2)' }}>
                {r.nivel === 1 ? 'Directo' : `Nivel ${r.nivel}`}, {new Date(r.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
              </div>
            </div>
            <Badge tone={r.paga ? 'success' : 'neutral'}>{r.paga ? 'Plan activo' : 'Sin plan'}</Badge>
          </div>
        ))}
      </Section>
    </>
  );
}
