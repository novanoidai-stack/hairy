import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getUserProfile } from '@/lib/auth';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { aCentimos, formatEUR, formatEuros } from '@/lib/dinero';
import { BuscaClienta, type ClientaElegida } from './BuscaClienta.web';
import { Boton, Campo, Cargando, Entrada, Hoja, Interruptor, Segmento, Selector } from '@/components/numeros/kit.web';
import { voz } from '@/lib/negocio/voz';

interface VentaBonoModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

export function VentaBonoModal({ onClose, onSuccess }: VentaBonoModalProps) {
  const [servicios, setServicios] = useState<any[]>([]);
  
  const [clienta, setClienta] = useState<ClientaElegida | null>(null);
  const [servicioId, setServicioId] = useState('');
  const [sesiones, setSesiones] = useState('5');
  const [precio, setPrecio] = useState('');
  const [metodo, setMetodo] = useState<'efectivo' | 'datafono' | 'bizum'>('efectivo');

  // Spec 6: el bono de estetica no es un contador, es un calendario ("la sesion
  // 3 de 10 el jueves"). Si se agenda aqui, la venta deja las N citas puestas
  // con su cadencia clinica; si no, quedan las N sesiones sin fecha.
  const [agendar, setAgendar] = useState(false);
  const [inicioPrimera, setInicioPrimera] = useState('');
  const [cadenciaDias, setCadenciaDias] = useState('30');

  const [loading, setLoading] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const profile = await getUserProfile();
        if (!profile?.negocio_id) return;

        const resSer = await supabase.from('servicios').select('id, nombre, precio').eq('negocio_id', profile.negocio_id).eq('activo', true).order('nombre');

        if (resSer.data) setServicios(resSer.data);
        if (resSer.error) reportarError(resSer.error, { origen: 'app', tipo: 'operativo' });
      } catch (err) {
        console.error(err);
        reportarError(err, { origen: 'app', tipo: 'excepcion' });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleServicioChange = (sid: string) => {
    setServicioId(sid);
    const srv = servicios.find(s => s.id === sid);
    if (srv && srv.precio) {
      // Suggest a price
    }
  };

  const handleSubmit = async () => {
    if (!clienta) { setError(voz('Elige la clienta.', 'Elige el cliente.')); return; }
    if (!servicioId) { setError('Selecciona un servicio'); return; }
    const numSesiones = parseInt(sesiones, 10);
    if (isNaN(numSesiones) || numSesiones <= 0) { setError('Número de sesiones inválido'); return; }
    const precioFloat = (aCentimos(precio) ?? 0) / 100;
    if (isNaN(precioFloat) || precioFloat <= 0) { setError('Precio inválido'); return; }

    const numCadencia = parseInt(cadenciaDias, 10);
    if (agendar) {
      if (!inicioPrimera) { setError('Indica cuándo es la primera sesión'); return; }
      if (isNaN(numCadencia) || numCadencia <= 0) { setError('Cadencia inválida'); return; }
    }

    setEnviando(true);
    setError('');

    try {
      const { error: rpcErr } = await supabase.rpc('vender_bono', {
        p_cliente_id: clienta.id,
        p_servicio_id: servicioId,
        p_sesiones: numSesiones,
        p_precio_cents: Math.round(precioFloat * 100),
        p_metodo: metodo,
        // Sin agendar van como null y el servidor crea las sesiones sin fecha.
        p_inicio_primera: agendar ? new Date(inicioPrimera).toISOString() : null,
        p_cadencia_dias: agendar ? numCadencia : null
      });

      if (rpcErr) throw rpcErr;
      
      onSuccess();
    } catch (err: any) {
      reportarError(err, { origen: 'app', tipo: 'operativo' });
      setError(mensajeDeError(err, 'Error al vender el bono.'));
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
        {enviando ? 'Vendiendo…' : importe ? `Cobrar ${formatEUR(importe, { decimales: 'auto' })}` : 'Vender bono'}
      </Boton>
    </>
  );

  return (
    <Hoja titulo="Vender bono" alta onCerrar={() => { if (!enviando) onClose(); }} pie={pie}>
      {loading ? <Cargando lineas={4} /> : (
        <>
          <div className="n-campo">
            <span className="n-campo-etiqueta">{voz('Clienta', 'Cliente')}</span>
            <BuscaClienta valor={clienta} onCambio={setClienta} />
          </div>
          <Campo etiqueta="Servicio">
            <Selector value={servicioId} onChange={(e) => handleServicioChange(e.target.value)}>
              <option value="">Elige un servicio</option>
              {servicios.map((s) => <option key={s.id} value={s.id}>{s.nombre} ({formatEuros(s.precio, { decimales: 'auto' })})</option>)}
            </Selector>
          </Campo>
          <div className="n-rejilla-2">
            <Campo etiqueta="Sesiones">
              <Entrada type="number" min="1" value={sesiones} onChange={(e) => setSesiones(e.target.value)} />
            </Campo>
            <Campo etiqueta="Precio del bono">
              <Entrada importe value={precio} placeholder="0" onChange={(e) => setPrecio(e.target.value)} />
            </Campo>
          </div>
          <div className="n-fila" style={{ borderBottom: 0 }}>
            <span className="n-fila-principal">
              <span className="n-fila-titulo">Dar ya las citas</span>
              <span className="n-fila-detalle">Si no, las sesiones quedan sin fecha.</span>
            </span>
            <Interruptor etiqueta="Dar ya las citas" activo={agendar} onCambio={setAgendar} />
          </div>
          {agendar ? (
            <div className="n-rejilla-2" style={{ marginTop: 8 }}>
              <Campo etiqueta="Primera sesión">
                <Entrada type="datetime-local" value={inicioPrimera} onChange={(e) => setInicioPrimera(e.target.value)} />
              </Campo>
              <Campo etiqueta="Cada (días)">
                <Entrada type="number" min="1" value={cadenciaDias} onChange={(e) => setCadenciaDias(e.target.value)} />
              </Campo>
            </div>
          ) : null}
        </>
      )}
    </Hoja>
  );
}
