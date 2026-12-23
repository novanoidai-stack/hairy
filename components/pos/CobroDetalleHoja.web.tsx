// Un cobro del dia: que se cobro, como, y deshacerlo si hace falta. Antes solo se podia reembolsar
// lo online, y anular un cobro en efectivo obligaba a ir a la cita en la agenda.
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { formatEUR } from '@/lib/dinero';
import { comoSePago, porFormaDePago, regaloDe, vendeRegalo, type CobroDia } from '@/lib/caja/resumenDia';
import { olvidarClub, useTieneClub } from '@/lib/club/useClub';
import { Boton, Campo, Dialogo, Entrada, Fila, Hoja, Lista, Vacio } from '@/components/numeros/kit.web';
import { voz } from '@/lib/negocio/voz';

export type CobroListado = CobroDia & {
  id: string;
  cobrado_at: string;
  total_cents: number;
  cita_id?: string | null;
  idempotency_key?: string | null;
  clienteNombre?: string | null;
  profesionalNombre?: string | null;
};

type Linea = { nombre: string; precio_cents: number; cantidad: number };

const ERRORES_ANULAR: Record<string, string> = {
  no_autorizado: 'Solo dirección puede anular cobros.',
  motivo_requerido: 'Escribe por qué se anula.',
  cobro_no_encontrado: 'Ese cobro ya no está.',
  usa_reembolso: 'Este cobro se pagó online: se devuelve con Reembolsar.',
};

export function CobroDetalleHoja({ cobro, onCerrar, onCambio, onVerLibro }: {
  cobro: CobroListado;
  onCerrar: () => void;
  onCambio: (texto: string) => void;
  onVerLibro: () => void;
}) {
  const [lineas, setLineas] = useState<Linea[] | null>(null);
  const [anulando, setAnulando] = useState(false);
  const [reembolsando, setReembolsando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [quien, setQuien] = useState<string | null>(null);
  const qc = useQueryClient();
  const conClub = useTieneClub() && !!cobro.clienteNombre;

  useEffect(() => {
    let vivo = true;
    (async () => {
      const { data, error: err } = await supabase
        .from('cobro_lineas').select('nombre, precio_cents, cantidad').eq('cobro_id', cobro.id);
      if (!vivo) return;
      if (err) setError(mensajeDeError(err));
      setLineas((data ?? []) as Linea[]);

      // cobrado_por llega con la migracion cobros_quien_cobra_y_anular_venta. Sin ella la consulta
      // falla y aqui no se dice nada: es un dato de mas, no un error del cobro.
      const { data: fila, error: errQuien } = await supabase.from('cobros').select('cobrado_por').eq('id', cobro.id).maybeSingle();
      const uid = errQuien ? null : (fila as { cobrado_por?: string | null } | null)?.cobrado_por;
      if (!uid) return;
      const { data: persona } = await supabase.from('profiles').select('nombre, apellido').eq('id', uid).maybeSingle();
      const nombre = [persona?.nombre, persona?.apellido].filter(Boolean).join(' ').trim();
      if (vivo && nombre) setQuien(nombre);
    })();
    return () => { vivo = false; };
  }, [cobro.id]);

  // Lo cobrado por pasarela se devuelve por la pasarela; lo demas se anula en el libro.
  const porPasarela = (cobro.idempotency_key ?? '').startsWith('pago:');
  const pago = porFormaDePago(cobro);
  const alAnular = [
    'Queda anotado con tu nombre y el motivo.',
    cobro.cita_id ? 'La cita vuelve a estar por cobrar.' : '',
    regaloDe(cobro) > 0 ? `Los ${formatEUR(regaloDe(cobro), { decimales: 'auto' })} de la tarjeta regalo vuelven a su saldo.` : '',
    vendeRegalo(cobro) ? 'La tarjeta regalo se queda sin saldo.' : '',
    conClub ? 'Sus fichas del club se quitan y, si se usó un vale, vuelve a valer.' : '',
  ].filter(Boolean).join(' ');

  const anular = async () => {
    setOcupado(true);
    setError('');
    // Lo que viene de una cita se anula por la cita; una venta suelta, por su id. La segunda RPC llega
    // con la migracion cobros_quien_cobra_y_anular_venta: hasta entonces se dice y no se hace nada.
    const { data, error: err } = cobro.cita_id
      ? await supabase.rpc('anular_cobro', { p_cita_id: cobro.cita_id, p_motivo: motivo.trim() })
      : await supabase.rpc('anular_venta', { p_cobro_id: cobro.id, p_motivo: motivo.trim() });
    setOcupado(false);
    if (err?.code === 'PGRST202') { setError('Las ventas sin cita aún no se pueden anular desde aquí.'); return; }
    if (err) { setError(mensajeDeError(err, 'No se ha podido anular.')); return; }
    if (!data?.ok) { setError(ERRORES_ANULAR[data?.error] ?? 'No se ha podido anular.'); return; }
    setAnulando(false);
    if (conClub) olvidarClub(qc);
    onCambio(cobro.cita_id ? 'Cobro anulado. La cita vuelve a estar por cobrar.' : 'Venta anulada.');
  };

  const reembolsar = async () => {
    setOcupado(true);
    setError('');
    const { data, error: err } = await supabase.functions.invoke('reembolsar-cobro', { body: { cobro_id: cobro.id } });
    setOcupado(false);
    if (err || !(data as { ok?: boolean })?.ok) {
      setError(mensajeDeError(err ?? new Error((data as { error?: string })?.error), 'No se ha podido reembolsar.'));
      setReembolsando(false);
      return;
    }
    setReembolsando(false);
    if (conClub) olvidarClub(qc);
    onCambio('Reembolso hecho.');
  };

  return (
    <>
      <Hoja
        titulo={formatEUR(cobro.total_cents)}
        detalle={[format(parseISO(cobro.cobrado_at), "EEEE d 'a las' H:mm", { locale: es }), cobro.clienteNombre].filter(Boolean).join(' · ')}
        onCerrar={onCerrar}
        pie={(
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
            <Boton tipo="quieto" onClick={onVerLibro}>Ver en el libro de tickets</Boton>
            {porPasarela
              ? <Boton tipo="peligro" onClick={() => setReembolsando(true)}>Reembolsar</Boton>
              : <Boton tipo="peligro" onClick={() => setAnulando(true)}>Anular</Boton>}
          </div>
        )}
      >
        {lineas === null ? null : lineas.length === 0 ? <Vacio>Este cobro no tiene líneas guardadas.</Vacio> : (
          <Lista>
            {lineas.map((l, i) => (
              <Fila key={i} titulo={l.nombre} detalle={l.cantidad > 1 ? `${l.cantidad} unidades` : undefined} valor={formatEUR(l.precio_cents * (l.cantidad || 1))} />
            ))}
          </Lista>
        )}
        <div style={{ marginTop: 16 }}>
          <Lista sinLinea>
            <Fila titulo="Método" valor={comoSePago(cobro) || '—'} />
            {pago.regaloCents > 0 && pago.regaloCents < cobro.total_cents ? (
              <>
                <Fila titulo="Con tarjeta regalo" valor={formatEUR(pago.regaloCents)} />
                {pago.efectivoCents > 0 ? <Fila titulo="En efectivo" valor={formatEUR(pago.efectivoCents)} /> : null}
                {pago.tarjetaCents > 0 ? <Fila titulo="Con tarjeta" valor={formatEUR(pago.tarjetaCents)} /> : null}
                {pago.bizumCents > 0 ? <Fila titulo="Por Bizum" valor={formatEUR(pago.bizumCents)} /> : null}
                {pago.onlineCents > 0 ? <Fila titulo="Señal" valor={formatEUR(pago.onlineCents)} /> : null}
              </>
            ) : null}
            {cobro.profesionalNombre ? <Fila titulo="Profesional" valor={cobro.profesionalNombre} /> : null}
            {quien ? <Fila titulo="Lo cobró" valor={quien} /> : null}
            {cobro.descuento_cents ? <Fila titulo="Descuento" valor={`−${formatEUR(cobro.descuento_cents)}`} /> : null}
            {cobro.propina_cents ? <Fila titulo="Propina" valor={formatEUR(cobro.propina_cents)} /> : null}
          </Lista>
        </div>
        {error ? <p className="n-error-texto" role="alert" style={{ marginTop: 12 }}>{error}</p> : null}
      </Hoja>

      {anulando ? (
        <Dialogo
          titulo="Anular este cobro"
          texto={alAnular}
          confirmar={ocupado ? 'Anulando…' : 'Anular cobro'}
          peligro ocupado={ocupado || motivo.trim().length < 3}
          onConfirmar={anular}
          onCancelar={() => setAnulando(false)}
        >
          <Campo etiqueta="Motivo" error={error || undefined}>
            <Entrada autoFocus value={motivo} placeholder="Se cobró con el método equivocado" onChange={(e) => setMotivo(e.target.value)} />
          </Campo>
        </Dialogo>
      ) : null}

      {reembolsando ? (
        <Dialogo
          titulo={`Devolver ${formatEUR(cobro.total_cents)}`}
          texto={voz('El dinero vuelve a la clienta por la pasarela y la cita queda por cobrar.', 'El dinero vuelve al cliente por la pasarela y la cita queda por cobrar.')}
          confirmar={ocupado ? 'Reembolsando…' : 'Reembolsar'}
          peligro ocupado={ocupado}
          onConfirmar={reembolsar}
          onCancelar={() => setReembolsando(false)}
        />
      ) : null}
    </>
  );
}
