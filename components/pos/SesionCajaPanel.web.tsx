// Abrir la caja por la manana y cerrarla contando el dinero.
//
// Con la caja abierta se ve lo que deberia haber en el cajon (cambio + efectivo - gastos en efectivo),
// para que el arqueo no sea una sorpresa. Mientras se cuenta no: la hoja de contar tapa la pantalla y
// el descuadre llega del servidor despues de teclear lo contado (RPC cerrar_caja).
import { useCallback, useEffect, useState } from 'react';
import { format, formatDistanceToNow, isToday, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { aCentimos, centimosATexto, contar, formatEUR } from '@/lib/dinero';
import {
  DENOMINACIONES_EUR, efectivoEsperado, etiquetaDenominacion, resumenDeCierre, textoDescuadre, totalContado,
  type Conteo, type ResumenCierre,
} from '@/lib/caja/sesionCaja';
import {
  Aviso, Boton, Campo, Enlace, Entrada, Fila, Hoja, Lista, Paso, Punto, Segmento,
} from '@/components/numeros/kit.web';

type SesionAbierta = {
  abierta: boolean;
  sesion_id?: string;
  abierta_at?: string;
  fondo_inicial_cents?: number;
  efectivo_cents?: number;
  gastos_efectivo_cents?: number;
  /** Lo metido menos lo sacado a mano. Solo llega con la migracion caja_retiradas_e_ingresos. */
  movimientos_cents?: number;
  /** Pagado con tarjetas regalo: por eso hay cobros que no estan en el cajon. */
  regalo_cents?: number;
  cobros?: number;
};

const FONDO_POR_DEFECTO = 15000;

type UltimoCierre = { cerrada_at: string | null; descuadre_cents: number | null; fondo_inicial_cents: number | null };

// Quien cuenta por billetes lo hace siempre asi, y quien no, tampoco: se recuerda por dispositivo.
const CLAVE_MODO = 'mecha.caja.modo-contar';
function modoRecordado(): 'billetes' | 'total' {
  try { return window.localStorage.getItem(CLAVE_MODO) === 'total' ? 'total' : 'billetes'; } catch { return 'billetes'; }
}

export function SesionCajaPanel({ cobrosHoy = 0, fueraDeArqueo = 0, onCambio }: {
  /** Cambia con cada cobro: lo esperado en el cajon se vuelve a pedir. */
  cobrosHoy?: number;
  /** Cobros de hoy hechos con la caja cerrada: no entran en ningun arqueo, y hay que decirlo. */
  fueraDeArqueo?: number;
  onCambio?: () => void;
}) {
  const [sesion, setSesion] = useState<SesionAbierta | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  const [abriendo, setAbriendo] = useState(false);
  const [hojaAbrir, setHojaAbrir] = useState(false);
  const [fondo, setFondo] = useState(centimosATexto(FONDO_POR_DEFECTO));

  const [contando, setContando] = useState(false);
  const [modo, setModo] = useState<'billetes' | 'total'>(modoRecordado);
  const [ultimo, setUltimo] = useState<UltimoCierre | null>(null);
  const [conteo, setConteo] = useState<Conteo>({});
  const [totalTecleado, setTotalTecleado] = useState('');
  const [notas, setNotas] = useState('');
  const [cerrando, setCerrando] = useState(false);
  const [resumen, setResumen] = useState<ResumenCierre | null>(null);

  const [moviendo, setMoviendo] = useState(false);
  const [tipoMovimiento, setTipoMovimiento] = useState<'retirada' | 'ingreso'>('retirada');
  const [importeMovimiento, setImporteMovimiento] = useState('');
  const [notaMovimiento, setNotaMovimiento] = useState('');
  const [guardandoMovimiento, setGuardandoMovimiento] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    const { data, error: err } = await supabase.rpc('caja_sesion_abierta');
    if (err) setError(mensajeDeError(err));
    else if (data?.ok) setSesion(data as SesionAbierta);
    else setError(data?.error ?? '');
    const ultimoRes = await supabase
      .from('sesiones_caja').select('cerrada_at, descuadre_cents, fondo_inicial_cents')
      .eq('estado', 'cerrada').order('cerrada_at', { ascending: false }).limit(1).maybeSingle();
    setUltimo((ultimoRes.data as UltimoCierre | null) ?? null);
    setCargando(false);
  }, []);

  useEffect(() => { void cargar(); }, [cargar, cobrosHoy]);

  // El cambio con el que se abrio la ultima vez: casi siempre es el mismo.
  const prepararApertura = () => {
    setError('');
    if (ultimo?.fondo_inicial_cents != null) setFondo(centimosATexto(ultimo.fondo_inicial_cents));
    setHojaAbrir(true);
  };

  const cambiarModo = (m: 'billetes' | 'total') => {
    setModo(m);
    try { window.localStorage.setItem(CLAVE_MODO, m); } catch { /* sin almacenamiento se pregunta cada vez */ }
  };

  const fondoCents = aCentimos(fondo) ?? 0;

  const abrir = async () => {
    setError('');
    setAbriendo(true);
    const { data, error: err } = await supabase.rpc('abrir_caja', { p_fondo_inicial_cents: fondoCents });
    setAbriendo(false);
    if (err || !data?.ok) { setError(err ? mensajeDeError(err) : data?.error); return; }
    setHojaAbrir(false);
    await cargar();
    onCambio?.();
  };

  const movimientoCents = aCentimos(importeMovimiento) ?? 0;

  const moverDinero = async () => {
    setError('');
    setGuardandoMovimiento(true);
    const { data, error: err } = await supabase.rpc('registrar_movimiento_caja', {
      p_tipo: tipoMovimiento,
      p_importe_cents: movimientoCents,
      p_nota: notaMovimiento.trim() || null,
    });
    setGuardandoMovimiento(false);
    if (err || !data?.ok) { setError(err ? mensajeDeError(err) : data?.error); return; }
    setMoviendo(false);
    setImporteMovimiento('');
    setNotaMovimiento('');
    await cargar();
  };

  const contado = modo === 'billetes' ? totalContado(conteo) : (aCentimos(totalTecleado) ?? 0);
  // Un cajon vacio existe, pero hay que decirlo a proposito: tecleando 0 en "Solo el total".
  const sinContar = modo === 'billetes' ? contado === 0 : aCentimos(totalTecleado) == null;

  const cerrar = async () => {
    setError('');
    setCerrando(true);
    const { data, error: err } = await supabase.rpc('cerrar_caja', {
      p_contado_efectivo_cents: contado,
      p_contado_datafono_cents: null,
      p_notas: notas.trim() || null,
    });
    setCerrando(false);
    if (err || !data?.ok) { setError(err ? mensajeDeError(err) : data?.error); return; }
    setResumen(resumenDeCierre(data));
    setContando(false);
    setConteo({});
    setTotalTecleado('');
    setNotas('');
    await cargar();
    onCambio?.();
  };

  // Solo la primera vez: al recargar tras un cobro la linea no debe parpadear.
  if (cargando && !sesion) return null;

  const desde = sesion?.abierta_at ? parseISO(sesion.abierta_at) : null;
  const deOtroDia = !!desde && !isToday(desde);

  return (
    <>
      <Lista>
        {sesion?.abierta ? (
          <Fila
            inicio={<Punto abierto tono={deOtroDia ? undefined : 'bien'} />}
            titulo={deOtroDia
              ? `Caja abierta desde el ${format(desde!, "EEEE d 'a las' H:mm", { locale: es })}`
              : `Caja abierta desde las ${desde ? format(desde, 'H:mm') : ''}`}
            detalle={[
              `${formatEUR(sesion.fondo_inicial_cents ?? 0, { decimales: 'auto' })} de cambio`,
              sesion.gastos_efectivo_cents ? `${formatEUR(sesion.gastos_efectivo_cents, { decimales: 'auto' })} gastados del cajón` : '',
              sesion.movimientos_cents ? `${formatEUR(sesion.movimientos_cents, { decimales: 'auto', signo: true })} a mano` : '',
              contar(sesion.cobros ?? 0, 'cobro'),
              sesion.regalo_cents ? `${formatEUR(sesion.regalo_cents, { decimales: 'auto' })} con tarjeta regalo` : '',
            ].filter(Boolean).join(' · ')}
            cifra={formatEUR(efectivoEsperado(sesion), { decimales: 'auto' })}
            nota="en el cajón"
            accion={<Boton tipo={deOtroDia ? 'tinta' : 'secundario'} compacto onClick={() => { setError(''); setContando(true); }}>Cerrar caja</Boton>}
          />
        ) : (
          <Fila
            inicio={<Punto tono={fueraDeArqueo > 0 ? 'aviso' : undefined} />}
            titulo="La caja está cerrada"
            detalle={fueraDeArqueo > 0
              ? `${contar(fueraDeArqueo, 'cobro')} de hoy sin arqueo. Ábrela antes de cobrar.`
              : ultimo?.cerrada_at
                ? `Último cierre ${formatDistanceToNow(parseISO(ultimo.cerrada_at), { addSuffix: true, locale: es })}: ${textoDescuadre(ultimo.descuadre_cents ?? 0).toLowerCase()}`
                : 'Ábrela para poder cuadrarla al final del día.'}
            accion={<Boton compacto onClick={prepararApertura}>Abrir caja</Boton>}
          />
        )}
      </Lista>
      {sesion?.abierta && sesion.movimientos_cents !== undefined ? (
        <div style={{ marginTop: 8, textAlign: 'right' }}>
          <Enlace neutro onClick={() => { setError(''); setMoviendo(true); }}>Sacar o meter dinero</Enlace>
        </div>
      ) : null}
      {error && !hojaAbrir && !contando && !moviendo ? <div style={{ marginTop: 10 }}><Aviso tono="error" titulo={error} /></div> : null}

      {hojaAbrir ? (
        <Hoja
          titulo="Abrir la caja"
          detalle="Cuánto cambio dejas en el cajón."
          onCerrar={() => setHojaAbrir(false)}
          pie={(
            <>
              {error ? <div className="n-error-texto" style={{ marginBottom: 8 }}>{error}</div> : null}
              <Boton tipo="principal" grande ancho onClick={abrir} disabled={abriendo}>
                {abriendo ? 'Abriendo…' : `Abrir con ${formatEUR(fondoCents, { decimales: 'auto' })}`}
              </Boton>
            </>
          )}
        >
          <Campo etiqueta="Cambio inicial">
            <Entrada importe autoFocus value={fondo} onChange={(e) => setFondo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void abrir(); }} />
          </Campo>
        </Hoja>
      ) : null}

      {moviendo ? (
        <Hoja
          titulo="Mover dinero del cajón"
          detalle="Lo que no es venta ni gasto: llevarlo al banco, meter cambio."
          onCerrar={() => setMoviendo(false)}
          pie={(
            <>
              {error ? <div className="n-error-texto" style={{ marginBottom: 8 }}>{error}</div> : null}
              <Boton tipo="principal" grande ancho onClick={moverDinero} disabled={guardandoMovimiento || movimientoCents <= 0}>
                {guardandoMovimiento
                  ? 'Guardando…'
                  : movimientoCents > 0
                    ? `${tipoMovimiento === 'retirada' ? 'Sacar' : 'Meter'} ${formatEUR(movimientoCents, { decimales: 'auto' })}`
                    : tipoMovimiento === 'retirada' ? 'Sacar' : 'Meter'}
              </Boton>
            </>
          )}
        >
          <div style={{ marginBottom: 14 }}>
            <Segmento
              ancho etiqueta="Qué haces" valor={tipoMovimiento} onCambio={setTipoMovimiento}
              opciones={[{ valor: 'retirada', etiqueta: 'Sacar' }, { valor: 'ingreso', etiqueta: 'Meter' }]}
            />
          </div>
          <Campo etiqueta="Importe">
            <Entrada importe autoFocus value={importeMovimiento} placeholder="0" onChange={(e) => setImporteMovimiento(e.target.value)} />
          </Campo>
          <Campo etiqueta="Para qué">
            <Entrada value={notaMovimiento} placeholder="Ingreso en el banco" onChange={(e) => setNotaMovimiento(e.target.value)} />
          </Campo>
        </Hoja>
      ) : null}

      {contando ? (
        <Hoja
          titulo="Cuenta el cajón"
          detalle="Lo que debería haber te lo digo al terminar. Así el recuento sirve de algo."
          tamano="ancha"
          alta
          onCerrar={() => setContando(false)}
          pie={(
            <>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
                <span className="n-suave">Has contado</span>
                <span className="n-num" style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-.022em' }}>{formatEUR(contado)}</span>
              </div>
              {error ? <div className="n-error-texto" style={{ marginBottom: 8 }}>{error}</div> : null}
              {/* Un cierre no se puede deshacer: con todo a cero lo mas seguro es que no se haya contado. */}
              <Boton tipo="principal" grande ancho onClick={cerrar} disabled={cerrando || sinContar}>
                {cerrando ? 'Cerrando…' : sinContar ? 'Cuenta el cajón para cerrar' : 'Cerrar caja'}
              </Boton>
            </>
          )}
        >
          <div style={{ marginBottom: 14 }}>
            <Segmento
              ancho etiqueta="Cómo contar" valor={modo} onCambio={cambiarModo}
              opciones={[{ valor: 'billetes', etiqueta: 'Billetes y monedas' }, { valor: 'total', etiqueta: 'Solo el total' }]}
            />
          </div>
          {modo === 'billetes' ? (
            <div className="n-billetes">
              {[
                { titulo: 'Billetes', lista: DENOMINACIONES_EUR.filter((d) => d >= 500) },
                { titulo: 'Monedas', lista: DENOMINACIONES_EUR.filter((d) => d < 500) },
              ].map((g) => (
                <div key={g.titulo}>
                  <div className="n-t13 n-suave" style={{ marginBottom: 2 }}>{g.titulo}</div>
                  {g.lista.map((d) => (
                    <div key={d} className="n-billete">
                      <span>{etiquetaDenominacion(d)}</span>
                      <Paso
                        etiqueta={etiquetaDenominacion(d)} valor={conteo[d] ?? 0}
                        onCambio={(v) => setConteo((c) => ({ ...c, [d]: v }))}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <Campo etiqueta="Efectivo en el cajón">
              <Entrada importe autoFocus value={totalTecleado} placeholder="0" onChange={(e) => setTotalTecleado(e.target.value)} />
            </Campo>
          )}
          <div style={{ marginTop: 16 }}>
            <Campo etiqueta="Nota del día">
              <Entrada value={notas} placeholder="Opcional" onChange={(e) => setNotas(e.target.value)} />
            </Campo>
          </div>
        </Hoja>
      ) : null}

      {resumen ? (
        <Hoja
          titulo={`Cierre Z ${resumen.numeroZ}`}
          onCerrar={() => setResumen(null)}
          pie={<Boton tipo="tinta" grande ancho onClick={() => setResumen(null)}>Hecho</Boton>}
        >
          <div className="n-resultado" role="status">
            <strong>{resumen.texto}</strong>
          </div>
          <Lista>
            <Fila titulo="Cambio inicial" valor={formatEUR(resumen.fondoInicialCents)} />
            {resumen.gastosEfectivoCents ? <Fila titulo="Gastos pagados del cajón" valor={`−${formatEUR(resumen.gastosEfectivoCents)}`} /> : null}
            {resumen.movimientosCents ? <Fila titulo="Metido o sacado a mano" valor={formatEUR(resumen.movimientosCents, { signo: true })} /> : null}
            <Fila titulo="Debería haber" valor={formatEUR(resumen.teoricoEfectivoCents)} />
            <Fila titulo="Has contado" valor={formatEUR(resumen.contadoEfectivoCents)} />
            {resumen.teoricoDatafonoCents ? <Fila titulo="Tarjeta" valor={formatEUR(resumen.teoricoDatafonoCents)} /> : null}
            {resumen.teoricoBizumCents ? <Fila titulo="Bizum" valor={formatEUR(resumen.teoricoBizumCents)} /> : null}
            {resumen.teoricoOnlineCents ? <Fila titulo="Online" valor={formatEUR(resumen.teoricoOnlineCents)} /> : null}
            {resumen.teoricoRegaloCents ? <Fila titulo="Tarjeta regalo" valor={formatEUR(resumen.teoricoRegaloCents)} /> : null}
          </Lista>
        </Hoja>
      ) : null}
    </>
  );
}
