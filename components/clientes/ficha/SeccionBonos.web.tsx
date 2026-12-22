// Bonos y recompensas. Sin recompensas configuradas no se pinta nada: antes salia una tarjeta de diez
// sellos inventada, que prometia un premio que el salon no habia definido.
//
// Con club de fichas las recompensas por visitas dejan de ofrecerse: no puede haber dos sistemas contando a la
// vez. La que ya se habia ganado se sigue viendo y se canjea igual.
import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { euros } from '@/lib/clientes/cartera';
import { bonoTexto } from '@/lib/clientes/ficha';
import { useTieneClub } from '@/lib/club/useClub';
import { useBonos, useRecompensas } from '@/lib/datos/fichaCliente';
import { Boton, Seccion, useTostada } from '../kit.web';

export function SeccionBonos({ negocioId, clienteId, citasCompletadas, refCaja }: { negocioId: string; clienteId: string; citasCompletadas: number; refCaja?: (el: HTMLElement | null) => void }) {
  const bonos = useBonos(negocioId, clienteId);
  const rec = useRecompensas(negocioId, clienteId);
  const qc = useQueryClient();
  const avisar = useTostada();
  const router = useRouter();
  const conClub = useTieneClub();
  const [canjeando, setCanjeando] = useState(false);

  const lista = bonos.data ?? [];
  const recompensas = rec.data?.recompensas ?? [];
  const canjes = rec.data?.canjes ?? [];
  const canjeadas = new Set(canjes.map((c) => c.recompensa_id));
  const disponible = recompensas.find((r) => citasCompletadas >= r.umbral_visitas && !canjeadas.has(r.id));
  const siguiente = recompensas.find((r) => citasCompletadas < r.umbral_visitas);
  const conRecompensas = conClub ? !!disponible : recompensas.length > 0;

  async function canjear(id: string) {
    setCanjeando(true);
    try {
      const { data, error } = await supabase.rpc('canjear_recompensa', { p_recompensa_id: id, p_cliente_id: clienteId });
      const r = data as { ok?: boolean; error?: string } | null;
      if (error) throw error;
      if (!r?.ok) { avisar({ texto: r?.error || 'No se ha podido canjear.' }); return; }
      avisar({ texto: 'Recompensa canjeada' });
      await qc.invalidateQueries({ queryKey: ['recompensas_canjeadas', negocioId, clienteId] });
    } catch (e) {
      avisar({ texto: mensajeDeError(e, 'No se ha podido canjear.') });
    } finally {
      setCanjeando(false);
    }
  }

  return (
    <Seccion id="ficha-bonos" titulo={conClub && !disponible ? 'Bonos' : 'Bonos y recompensas'} refCaja={refCaja} acciones={<button type="button" className="mc-enlace" onClick={() => router.push('/(tabs)/caja' as never)}>Vender bono</button>}>
      {lista.length === 0 && !conRecompensas ? <p className="mc-segundo" style={{ padding: '12px 0' }}>Sin bonos.</p> : null}
      {lista.map((b) => (
        <div key={b.id} className="mc-objeto">
          <div className="mc-objeto-cabeza"><h3>{b.servicio ?? 'Bono'}</h3><span className="mc-segundo" style={{ fontSize: 13 }}>{euros(b.precio_cents)}</span></div>
          <div className="mc-sesiones" aria-hidden="true">
            {Array.from({ length: b.sesiones_totales }).map((_, i) => <i key={i} className={i < b.sesiones_totales - b.sesiones_disponibles ? 'hecha' : ''} />)}
          </div>
          <p className="mc-segundo" style={{ marginTop: 6, fontSize: 13 }}>{bonoTexto(b, new Date())}</p>
          {b.sesiones.length > 0 ? (
            <details className="mc-pliegue" style={{ marginTop: 4 }}>
              <summary>Sesiones</summary>
              {b.sesiones.map((s) => (
                <p key={s.id} className="mc-segundo" style={{ fontSize: 13, padding: '2px 0' }}>
                  {s.numero}. {s.consumida_at
                    ? `Hecha el ${new Date(s.consumida_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`
                    : s.prevista_para ? `Prevista el ${new Date(s.prevista_para).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}` : 'Por agendar'}
                </p>
              ))}
            </details>
          ) : null}
        </div>
      ))}
      {conRecompensas ? (
        <div className="mc-fila mc-sinlinea" style={{ marginTop: 4 }}>
          <span className="mc-fila-valor">
            {disponible ? `Tiene lista: ${disponible.nombre}` : siguiente ? `${citasCompletadas} de ${siguiente.umbral_visitas} visitas para ${siguiente.nombre}` : 'Ha conseguido todas las recompensas'}
            {canjes.length ? <small>Ha canjeado {canjes.length}</small> : null}
          </span>
          {disponible ? <span className="mc-fila-accion"><Boton pequeno onClick={() => void canjear(disponible.id)} disabled={canjeando}>Canjear</Boton></span> : null}
        </div>
      ) : null}
    </Seccion>
  );
}
