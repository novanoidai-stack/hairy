// Los vales del club dentro de un cobro: los de quien paga y los que se buscan por el codigo que ensena en su
// movil. CobroSheet cuenta el ticket; de aqui sale cuanto baja, en que cita, y que se da por entregado al
// terminar. Que vale casa con que ticket lo decide lib/club/vales.
import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { consultaSocio, pedir } from '@/lib/club/useClub';
import { cuando } from '@/lib/club/textos';
import type { ValePorDar } from '@/lib/club/tipos';
import { limpiarCodigo, porQueNoSeDa, usoDelVale, type TicketParaVale, type UsoVale, type ValeConDueno } from '@/lib/club/vales';
import { formatEUR } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import { supabase } from '@/lib/supabase';
import { Boton, Entrada, Fila, Lista, Pliegue } from '@/components/numeros/kit.web';

export interface QuienPaga { id: string; nombre: string | null }

const euros = (cents: number) => formatEUR(cents, { decimales: 'auto' });

function detalleDe(v: ValeConDueno, uso: UsoVale): string {
  if (uso.como === 'no') return uso.por;
  let que = '';
  if (uso.como === 'anade') que = 'Entra en la venta y no se cobra.';
  else if (uso.como === 'entrega') que = uso.nota ?? '';
  else if (uso.dudoso) que = `${uso.nota} Quitaría ${euros(uso.cents)}.`;
  else que = uso.nota ?? `Quita ${euros(uso.cents)}.`;
  return `${que} Caduca ${cuando(v.caduca)}.`.trim();
}

export function useValesDelCobro({ activo, negocioId, quien, ticket, onCliente, onServicio }: {
  /** El negocio tiene club y en este cobro caben vales. */
  activo: boolean;
  negocioId: string;
  quien: QuienPaga[];
  ticket: Omit<TicketParaVale, 'conOtro'>;
  /** Una venta sin nadie puesto pasa a ser de quien trae el vale. */
  onCliente: (c: { id: string; nombre: string }) => void;
  /** El vale es de un servicio que no esta en la venta: hay que ponerlo. */
  onServicio: (v: ValeConDueno) => void;
}) {
  const [puestos, setPuestos] = useState<ValeConDueno[]>([]);
  const [codigo, setCodigo] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState('');
  const socios = useQueries({ queries: activo ? quien.map((p) => consultaSocio(negocioId, p.id)) : [] });

  // Al cambiar de persona en una venta, los vales de la anterior se van con ella.
  const vigentes = activo ? puestos.filter((v) => ticket.modo === 'cita' || v.cliente_id === ticket.clienteId) : [];
  const usoDe = (v: ValeConDueno, conOtro: boolean) => usoDelVale(v, { ...ticket, conOtro });
  const dinero = vigentes.find((v) => v.valor_cents > 0) ?? null;
  const usoDinero = dinero ? usoDe(dinero, false) : null;
  const deDinero = dinero && usoDinero?.como === 'descuenta'
    ? { vale: dinero, cents: usoDinero.cents, citaId: usoDinero.citaId } : null;
  const entregar = vigentes.filter((v) => usoDe(v, false).como === 'entrega');

  const disponibles: ValeConDueno[] = quien
    .flatMap((p, i) => (socios[i]?.data?.vales ?? []).map((v) => ({ ...v, cliente_id: p.id, cliente: p.nombre })))
    .filter((v) => !vigentes.some((x) => x.id === v.id));

  const usar = (v: ValeConDueno) => {
    const uso = usoDe(v, !!dinero);
    if (uso.como === 'no') { setAviso(uso.por); return; }
    if (uso.como === 'anade') onServicio(v);
    if (ticket.modo === 'venta' && ticket.clienteId === null && v.cliente_id) {
      onCliente({ id: v.cliente_id, nombre: v.cliente ?? 'Sin nombre' });
    }
    setAviso('');
    setPuestos((p) => [...p.filter((x) => x.id !== v.id), v]);
  };
  const quitar = (id: string) => setPuestos((p) => p.filter((x) => x.id !== id));
  // El boton que se pulsa desaparece. A quien va con el teclado se le perderia el foco: sigue al vale a su sitio nuevo.
  const seguir = (v: ValeConDueno) => {
    if (!document.activeElement?.matches(':focus-visible')) return;
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-vale="${v.codigo}"] button`)?.focus());
  };

  const buscar = async () => {
    const limpio = limpiarCodigo(codigo);
    if (limpio.length < 4 || buscando) return;
    setBuscando(true);
    setAviso('');
    try {
      const v = (await pedir<ValePorDar[] | null>('club_vales_por_dar', { p_codigo: limpio }))?.[0];
      if (!v) { setAviso('Con ese código no hay ningún vale por usar. Puede estar usado o caducado.'); return; }
      const uso = usoDe(v, !!dinero);
      setCodigo('');
      // Escribir el codigo ya es pedir que se use. Si no es de lo que se esta cobrando, lo decide quien cobra.
      if (uso.como === 'descuenta' && uso.dudoso) {
        if (ticket.modo === 'venta' && ticket.clienteId === null && v.cliente_id) onCliente({ id: v.cliente_id, nombre: v.cliente ?? 'Sin nombre' });
        setAviso(`${uso.nota} Si lo das por bueno, úsalo en la lista de sus vales.`);
        return;
      }
      usar(v);
    } catch (e) {
      setAviso(mensajeDeError(e, 'No se ha podido buscar el vale. Prueba otra vez.'));
    } finally {
      setBuscando(false);
    }
  };

  /** Marca como entregados los que no se cobran, cada uno con el cobro de su persona. Devuelve los que no han podido ser. */
  const entregarCon = async (cobroDe: (v: ValeConDueno) => string | null | undefined, tambien: ValeConDueno[] = []): Promise<string[]> => {
    const fallos: string[] = [];
    for (const v of [...tambien, ...entregar]) {
      const cobroId = cobroDe(v);
      if (cobroId === undefined) continue;
      const { data, error } = await supabase.rpc('club_dar_vale', { p_vale_id: v.id, p_cobro_id: cobroId });
      const codigoError = (data as { error?: string } | null)?.error;
      if (error || codigoError) {
        fallos.push(`${v.nombre}: ${codigoError ? porQueNoSeDa(codigoError) : 'no se ha podido marcar como entregado. Márcalo en Club.'}`);
      }
    }
    return fallos;
  };

  const enTicket = vigentes.map((v) => {
    const uso = usoDe(v, false);
    const detalle = uso.como === 'no' ? uso.por
      : uso.como === 'anade' ? 'Falta su servicio en la venta.'
        : uso.nota ?? (uso.como === 'entrega' ? 'Se entrega al cobrar.' : `Código ${v.codigo}`);
    return (
      <div key={v.id} className="n-fila" data-vale={v.codigo}>
        <span className="n-fila-principal">
          <span className="n-fila-titulo" style={{ whiteSpace: 'normal' }}>Vale: {v.nombre}</span>
          <span className="n-fila-detalle" style={{ whiteSpace: 'normal' }}>{detalle}</span>
        </span>
        {uso.como === 'descuenta' ? <span className="n-fila-valor">−{formatEUR(uso.cents)}</span> : null}
        <button type="button" className="n-hoja-cerrar" style={{ margin: 0, width: 44, height: 44 }} aria-label={`Quitar el vale ${v.nombre}`} onClick={() => { quitar(v.id); seguir(v); }}>
          <Ionicons color="currentColor" name="close" size={18} />
        </button>
      </div>
    );
  });

  const varias = quien.length > 1;
  const cuantos = disponibles.length;
  const tiene = varias ? 'Tienen' : 'Tiene';
  const titular = vigentes.length > 0
    ? (cuantos === 1 ? `${tiene} otro vale` : `${tiene} ${cuantos} vales más`)
    : (cuantos === 1 ? `${tiene} un vale` : `${tiene} ${cuantos} vales`);
  const lista = activo ? (
    <>
      {socios.some((s) => s.isError) ? (
        <Fila
          titulo="No se han podido cargar sus vales"
          accion={<Boton onClick={() => socios.forEach((s) => { if (s.isError) void s.refetch(); })}>Reintentar</Boton>}
        />
      ) : null}
      {cuantos > 0 ? (
        <div style={{ margin: '18px 0 4px' }}>
          <div className="n-t13 n-suave" style={{ marginBottom: 6 }}>{titular}</div>
          <Lista entera>
            {disponibles.map((v) => {
              const uso = usoDe(v, !!dinero);
              const detalle = detalleDe(v, uso);
              return (
                <Fila
                  key={v.id}
                  titulo={v.nombre}
                  detalle={varias && v.cliente ? `De ${v.cliente}. ${detalle}` : detalle}
                  accion={uso.como === 'no' ? undefined : (
                    <Boton aria-label={`${uso.como === 'entrega' ? 'Entregar' : 'Usar'} el vale ${v.nombre}`} onClick={() => { usar(v); seguir(v); }}>
                      {uso.como === 'entrega' ? 'Entregar' : uso.como === 'descuenta' && uso.dudoso ? 'Usar igual' : 'Usar'}
                    </Boton>
                  )}
                  data-vale={v.codigo}
                />
              );
            })}
          </Lista>
        </div>
      ) : null}
    </>
  ) : null;

  const porCodigo = activo ? (
    <Pliegue titulo="Código de un vale">
      <div style={{ display: 'flex', gap: 8 }}>
        <Entrada
          value={codigo} placeholder="Las 4 letras de su móvil" aria-label="Código del vale" autoCapitalize="characters" autoComplete="off" spellCheck={false}
          style={{ flex: 1, minWidth: 0, textTransform: codigo ? 'uppercase' : 'none' }}
          onChange={(e) => { setCodigo(e.target.value); setAviso(''); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void buscar(); } }}
        />
        <Boton onClick={() => void buscar()} disabled={buscando || limpiarCodigo(codigo).length < 4}>{buscando ? 'Buscando' : 'Usar'}</Boton>
      </div>
      {aviso ? <p className="n-error-texto" role="alert" style={{ margin: '8px 0 0' }}>{aviso}</p> : null}
    </Pliegue>
  ) : null;

  return { deDinero, entregar, hay: vigentes.length > 0, enTicket, lista, porCodigo, entregarCon };
}
