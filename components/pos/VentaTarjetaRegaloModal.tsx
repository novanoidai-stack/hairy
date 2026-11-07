import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { aCentimos, formatEUR } from '@/lib/dinero';
import { Boton, Campo, Entrada, Hoja, Segmento } from '@/components/numeros/kit.web';
import { BuscaClienta, type ClientaElegida } from './BuscaClienta.web';

interface VentaTarjetaRegaloModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

// Genera codigo alfanumerico no adivinable (TR-A8K9-M2P4)
const generateCode = (): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin I,O,0,1 para evitar confusion
  const rand = (len: number): string =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `TR-${rand(4)}-${rand(4)}`;
};

export function VentaTarjetaRegaloModal({ onClose, onSuccess }: VentaTarjetaRegaloModalProps) {
  const [clienta, setClienta] = useState<ClientaElegida | null>(null);

  const [precio, setPrecio] = useState('');
  const [codigo, setCodigo] = useState(generateCode());
  const [metodo, setMetodo] = useState<'efectivo' | 'datafono' | 'bizum'>('efectivo');

  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    const precioFloat = (aCentimos(precio) ?? 0) / 100;
    if (isNaN(precioFloat) || precioFloat <= 0) { setError('Importe inválido'); return; }
    if (!codigo.trim()) { setError('El código no puede estar vacío'); return; }

    setEnviando(true);
    setError('');

    try {
      const { error: rpcErr } = await supabase.rpc('vender_tarjeta_regalo', {
        p_cliente_id: clienta?.id ?? null,
        p_precio_cents: Math.round(precioFloat * 100),
        p_metodo: metodo,
        p_codigo: codigo.trim(),
      });

      if (rpcErr) throw rpcErr;

      onSuccess();
    } catch (err: unknown) {
      reportarError(err, { origen: 'app', tipo: 'operativo' });
      setError(mensajeDeError(err, 'Error al vender la tarjeta regalo.'));
    } finally {
      setEnviando(false);
    }
  };

  const importe = aCentimos(precio);
  const pie = (
    <>
      <div style={{ marginBottom: 10 }}>
        <Segmento
          ancho alto etiqueta="Método de pago" valor={metodo} onCambio={setMetodo}
          opciones={[{ valor: 'efectivo', etiqueta: 'Efectivo' }, { valor: 'datafono', etiqueta: 'Tarjeta' }, { valor: 'bizum', etiqueta: 'Bizum' }]}
        />
      </div>
      {error ? <div className="n-error-texto" role="alert" style={{ marginBottom: 8 }}>{error}</div> : null}
      <Boton tipo="principal" grande ancho onClick={handleSubmit} disabled={enviando}>
        {enviando ? 'Creando…' : importe ? `Cobrar ${formatEUR(importe, { decimales: 'auto' })} y emitir` : 'Cobrar y emitir'}
      </Boton>
    </>
  );

  return (
    <Hoja titulo="Tarjeta regalo" detalle="Se cobra hoy y se canjea en cualquier cobro." onCerrar={() => { if (!enviando) onClose(); }} pie={pie}>
      <>
          <Campo etiqueta="Saldo de la tarjeta">
            <Entrada importe autoFocus value={precio} placeholder="50" onChange={(e) => setPrecio(e.target.value)} />
          </Campo>
          <div className="n-campo">
            <span className="n-campo-etiqueta">Quién la compra</span>
            <BuscaClienta valor={clienta} onCambio={setClienta} placeholder="Opcional" />
          </div>
          <Campo etiqueta="Código" ayuda="Es lo que se entrega para canjear el saldo.">
            <div style={{ display: 'flex', gap: 8 }}>
              <Entrada value={codigo} onChange={(e) => setCodigo(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
              <Boton onClick={() => setCodigo(generateCode())}>Otro</Boton>
            </div>
          </Campo>
      </>
    </Hoja>
  );
}
