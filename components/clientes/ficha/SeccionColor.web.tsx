// Color: la ultima formula como objeto real, lo demas a un gesto.
import { useMemo, useState } from 'react';
import { supabase, SUPABASE_ANON_KEY } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { useQueryClient } from '@tanstack/react-query';
import { evaluarPruebaMechon } from '@/lib/fichas/diagnosticoCapilar';
import { recomendarProductosHomecare } from '@/lib/fichas/recomendarHomecare';
import {
  esSimulacion, estadoPrueba, formulaAntiguaEnUnaLinea, formulasAntiguas, mezclaTexto, TIPOS_COLOR,
  type CitaFicha, type FichaColor, type NombreId, type PruebaAlergia,
} from '@/lib/clientes/ficha';
import { useFichasColor, usePruebasAlergia, useCitasCliente } from '@/lib/datos/fichaCliente';
import { FichaColorModal } from '../FichaColorModal.web';
import { ColorTryOnModal } from '../ColorTryOnModal.web';
import { Boton, Campo, Fila, Hoja, Opciones, Seccion, useTostada } from '../kit.web';

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

function PruebaHoja({ negocioId, clienteId, prueba, onCerrar }: { negocioId: string; clienteId: string; prueba: PruebaAlergia | null; onCerrar: () => void }) {
  const pendiente = !!prueba && !prueba.resultado;
  const [resultado, setResultado] = useState<string | null>(null);
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  async function guardar() {
    setGuardando(true);
    setError('');
    const ahora = new Date().toISOString();
    const { error: e } = pendiente
      ? await supabase.from('pruebas_alergia').update({ resultado, realizada_at: ahora, nota: nota.trim() || null }).eq('id', prueba!.id)
      : await supabase.from('pruebas_alergia').insert({ negocio_id: negocioId, cliente_id: clienteId, solicitada_at: ahora, realizada_at: resultado ? ahora : null, resultado, nota: nota.trim() || null });
    setGuardando(false);
    if (e) { setError(mensajeDeError(e)); return; }
    onCerrar();
  }

  return (
    <Hoja
      titulo="Prueba de alergia"
      onCerrar={onCerrar}
      bloqueada={guardando}
      pie={(
        <>
          <Boton tipo="texto" onClick={onCerrar}>Cancelar</Boton>
          <Boton tipo="primario" onClick={() => void guardar()} disabled={guardando || (pendiente && !resultado)}>{resultado ? 'Guardar resultado' : 'Apuntar que se ha hecho'}</Boton>
        </>
      )}
    >
      <p className="mc-segundo">{pendiente ? `Pedida el ${fecha(prueba!.solicitada_at)}. El resultado se lee a las 48 horas.` : 'Apúntala al hacerla y vuelve a las 48 horas para poner el resultado.'}</p>
      <div className="mc-campo">
        <span className="mc-etiqueta">Resultado</span>
        <Opciones valor={resultado} etiqueta="Resultado" onCambio={setResultado} opciones={[{ id: 'negativa', etiqueta: 'Negativa' }, { id: 'positiva', etiqueta: 'Positiva' }, { id: 'no_concluyente', etiqueta: 'No concluyente' }]} />
      </div>
      <Campo etiqueta="Nota"><textarea className="mc-entrada" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Producto probado, zona…" /></Campo>
      {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
    </Hoja>
  );
}

function TraducirHoja({ ficha, onCerrar, onTraducida }: { ficha: FichaColor; onCerrar: () => void; onTraducida: (f: Partial<FichaColor>) => void }) {
  const [marca, setMarca] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState('');

  async function traducir() {
    setTrabajando(true);
    setError('');
    try {
      const { data: s } = await supabase.auth.getSession();
      const token = s.session?.access_token;
      if (!token) throw new Error('Sin sesión');
      const r = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/traductor-marcas`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ formula: ficha, marca_destino: marca.trim() }),
      });
      if (!r.ok) throw new Error('No se ha podido traducir');
      const res = await r.json();
      const vol = parseInt(String(res.oxidante ?? ''), 10);
      onTraducida({
        ...ficha,
        marca_producto: res.producto || marca.trim(),
        formula: [{ numero: res.tono || '', gramos: res.gramos ? String(res.gramos) : '' }],
        oxidante_volumen: [10, 20, 30, 40].includes(vol) ? vol : null,
        resultado_notas: `Traducción: ${res.formula_nueva}\n\n${res.disclaimer || 'Orientativo: compruébalo con tu carta de color.'}`,
      });
    } catch (e) {
      setError(mensajeDeError(e, 'No se ha podido traducir la fórmula.'));
      setTrabajando(false);
    }
  }

  return (
    <Hoja
      titulo="Traducir a otra marca"
      onCerrar={onCerrar}
      bloqueada={trabajando}
      pie={<><Boton tipo="texto" onClick={onCerrar}>Cancelar</Boton><Boton tipo="primario" onClick={() => void traducir()} disabled={!marca.trim() || trabajando}>{trabajando ? 'Traduciendo…' : 'Traducir'}</Boton></>}
    >
      <p className="mc-segundo">El resultado es orientativo. Compruébalo con tu carta de color antes de mezclar.</p>
      <Campo etiqueta="¿A qué marca?"><input className="mc-entrada" value={marca} onChange={(e) => setMarca(e.target.value)} placeholder="Wella, Schwarzkopf…" /></Campo>
      {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
    </Hoja>
  );
}

function Diagnostico({ clienteId }: { clienteId: string }) {
  const [porosidad, setPorosidad] = useState<'baja' | 'media' | 'alta'>('media');
  const [elasticidad, setElasticidad] = useState<'excelente' | 'normal' | 'fragil' | 'quebradizo'>('normal');
  const [tonos, setTonos] = useState(2);
  const [decolorado, setDecolorado] = useState(false);
  const r = useMemo(() => evaluarPruebaMechon({ clienteId, porosidad, elasticidad, historialDecoloracion: decolorado, tonosAclaradosDeseados: tonos }), [clienteId, porosidad, elasticidad, decolorado, tonos]);
  const casa = useMemo(() => recomendarProductosHomecare({ clienteId, porosidad, elasticidad, servicioRealizado: 'Color / Decoloración' }), [clienteId, porosidad, elasticidad]);
  return (
    <div>
      <div className="mc-dos-campos">
        <Campo etiqueta="Porosidad">
          <select className="mc-entrada" value={porosidad} onChange={(e) => setPorosidad(e.target.value as typeof porosidad)}>
            <option value="baja">Baja</option><option value="media">Media</option><option value="alta">Alta</option>
          </select>
        </Campo>
        <Campo etiqueta="Elasticidad">
          <select className="mc-entrada" value={elasticidad} onChange={(e) => setElasticidad(e.target.value as typeof elasticidad)}>
            <option value="excelente">Excelente</option><option value="normal">Normal</option><option value="fragil">Frágil</option><option value="quebradizo">Quebradizo</option>
          </select>
        </Campo>
      </div>
      <div className="mc-dos-campos">
        <Campo etiqueta="Tonos a aclarar"><input className="mc-entrada" type="number" min={1} max={8} value={tonos} onChange={(e) => setTonos(parseInt(e.target.value, 10) || 1)} /></Campo>
        <label className="mc-campo" style={{ display: 'flex', alignItems: 'center', gap: 8, alignSelf: 'end', minHeight: 44 }}>
          <input type="checkbox" checked={decolorado} onChange={(e) => setDecolorado(e.target.checked)} /> Decoloración previa
        </label>
      </div>
      <p style={{ marginTop: 12, fontWeight: 500 }}>{r.aptoParaDecolorar ? 'Se puede decolorar' : 'No se recomienda decolorar'}</p>
      <p className="mc-segundo" style={{ fontSize: 13 }}>{r.tratamientoRecomendado}</p>
      {r.advertencias.map((a) => <p key={a} className="mc-texto-error" style={{ marginTop: 4 }}>{a}</p>)}
      <p className="mc-segundo" style={{ fontSize: 13, marginTop: 8 }}>Para casa: {casa.map((p) => p.nombre).join(', ')}.</p>
    </div>
  );
}

export function SeccionColor({ negocioId, clienteId, alergias, consienteIa, nombreProf, servicios, profesionales, refCaja }: {
  negocioId: string; clienteId: string; alergias: string | null; consienteIa: boolean;
  nombreProf: (id: string | null) => string | null; servicios: NombreId[]; profesionales: NombreId[]; refCaja?: (el: HTMLElement | null) => void;
}) {
  const fichas = useFichasColor(negocioId, clienteId);
  const citas = useCitasCliente(negocioId, clienteId);
  const pruebas = usePruebasAlergia(negocioId, clienteId);
  const qc = useQueryClient();
  const avisar = useTostada();

  const [editar, setEditar] = useState<{ modo: 'add' | 'edit'; ficha: Partial<FichaColor> | null } | null>(null);
  const [traducir, setTraducir] = useState<FichaColor | null>(null);
  const [hojaPrueba, setHojaPrueba] = useState(false);
  const [probarColor, setProbarColor] = useState(false);
  const [todas, setTodas] = useState(false);

  const lista = fichas.data ?? [];
  const reales = lista.filter((f) => !esSimulacion(f));
  const ultima = reales[0] ?? null;
  const resto = [...reales.slice(1), ...lista.filter(esSimulacion)];
  // Solo con las fichas ya cargadas: mientras llegan no hay que ensenar las antiguas como si fueran todo.
  const antiguas = fichas.isSuccess && reales.length === 0 ? formulasAntiguas((citas.data ?? []) as CitaFicha[]) : [];
  const { estado, prueba } = estadoPrueba(pruebas.data ?? []);
  const textoPrueba = {
    sin_prueba: 'Sin prueba de alergia',
    pendiente: `Alergia: pendiente desde el ${prueba ? fecha(prueba.solicitada_at) : ''}`,
    negativa: `Alergia: negativa, ${prueba?.realizada_at ? fecha(prueba.realizada_at) : ''}`,
    positiva: `Alergia: positiva, ${prueba?.realizada_at ? fecha(prueba.realizada_at) : ''}`,
    no_concluyente: 'Alergia: no concluyente',
  }[estado];

  return (
    <Seccion
      id="ficha-color"
      titulo="Color"
      refCaja={refCaja}
      nota={reales.length ? `${reales.length} ${reales.length === 1 ? 'fórmula' : 'fórmulas'}` : undefined}
      acciones={<button type="button" className="mc-enlace" onClick={() => setEditar({ modo: 'add', ficha: null })}>Nueva fórmula</button>}
    >
      {ultima ? (
        <div className="mc-objeto">
          <div className="mc-objeto-cabeza">
            <h3>{TIPOS_COLOR[ultima.tipo_servicio] ?? ultima.tipo_servicio}{ultima.marca_producto ? ` · ${ultima.marca_producto}` : ''}</h3>
            <span className="mc-segundo" style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{fecha(ultima.created_at)}</span>
          </div>
          <p className="mc-mezcla">{mezclaTexto(ultima) || 'Sin mezcla apuntada'}</p>
          <div className="mc-datos">
            {ultima.oxidante_volumen != null ? <span><b>{ultima.oxidante_volumen} vol</b>{ultima.oxidante_proporcion ? ` · ${ultima.oxidante_proporcion}` : ''}</span> : null}
            {ultima.tiempo_exposicion_min != null ? <span><b>{ultima.tiempo_exposicion_min} min</b></span> : null}
            {ultima.tecnica_aplicacion?.length ? <span>{ultima.tecnica_aplicacion.join(', ')}</span> : null}
            {ultima.base_natural ? <span>Base {ultima.base_natural}</span> : null}
            {ultima.porcentaje_canas != null ? <span>{ultima.porcentaje_canas} % canas</span> : null}
            {nombreProf(ultima.profesional_id) ? <span>{nombreProf(ultima.profesional_id)}</span> : null}
          </div>
          {ultima.resultado_notas ? <p className="mc-segundo" style={{ marginTop: 8, fontSize: 13, whiteSpace: 'pre-wrap' }}>{ultima.resultado_notas}</p> : null}
          {ultima.incidencias ? <p className="mc-texto-error" style={{ marginTop: 6 }}>{ultima.incidencias}</p> : null}
          <div className="mc-objeto-acciones">
            <button type="button" className="mc-enlace" onClick={() => setEditar({ modo: 'add', ficha: { ...ultima, id: undefined, cita_id: null, resultado_notas: null, resultado_color: null, resultado_satisfactorio: null, incidencias: null } as Partial<FichaColor> })}>Repetir</button>
            <button type="button" className="mc-enlace" onClick={() => setEditar({ modo: 'edit', ficha: ultima })}>Editar</button>
            <button type="button" className="mc-enlace" onClick={() => setTraducir(ultima)}>Traducir a otra marca</button>
          </div>
        </div>
      ) : (
        !fichas.isLoading && antiguas.length === 0 ? <p className="mc-segundo" style={{ padding: '12px 0' }}>Aún no tiene fórmulas. La próxima vez sabrás exactamente qué se le hizo.</p> : null
      )}

      {(todas ? resto : resto.slice(0, 2)).map((f) => (
        <Fila key={f.id} etiqueta={fecha(f.created_at)} onClick={() => setEditar({ modo: 'edit', ficha: f })}>
          {TIPOS_COLOR[f.tipo_servicio] ?? f.tipo_servicio}<small>{esSimulacion(f) ? 'Prueba virtual' : mezclaTexto(f) || f.marca_producto}</small>
        </Fila>
      ))}
      {resto.length > 2 && !todas ? <button type="button" className="mc-enlace" style={{ marginTop: 8 }} onClick={() => setTodas(true)}>Ver las {resto.length}</button> : null}

      {antiguas.map((f) => (
        <Fila key={f.id} etiqueta={fecha(f.fecha)}>{formulaAntiguaEnUnaLinea(f) || 'Fórmula'}{f.resultado || f.notas ? <small>{[f.resultado, f.notas].filter(Boolean).join(' · ')}</small> : null}</Fila>
      ))}

      <Fila etiqueta="Prueba" onClick={() => setHojaPrueba(true)}>
        <span style={estado === 'positiva' ? { color: 'var(--mc-error)', fontWeight: 500 } : undefined}>{textoPrueba}</span>
      </Fila>

      <details className="mc-pliegue">
        <summary>Diagnóstico capilar</summary>
        <Diagnostico clienteId={clienteId} />
      </details>
      <button type="button" className="mc-enlace" style={{ minHeight: 32 }} onClick={() => setProbarColor(true)}>Probar un color en su foto</button>

      {editar ? (
        <FichaColorModal
          mode={editar.modo}
          ficha={editar.ficha}
          clienteId={clienteId}
          cliente={{ alergias }}
          negocioId={negocioId}
          citasCliente={(citas.data ?? []) as CitaFicha[]}
          servicios={servicios}
          profesionales={profesionales}
          onClose={() => setEditar(null)}
          onSaved={() => { setEditar(null); avisar({ texto: 'Fórmula guardada' }); }}
        />
      ) : null}
      {traducir ? <TraducirHoja ficha={traducir} onCerrar={() => setTraducir(null)} onTraducida={(f) => { setTraducir(null); setEditar({ modo: 'add', ficha: { ...f, id: undefined } as Partial<FichaColor> }); }} /> : null}
      {hojaPrueba ? <PruebaHoja negocioId={negocioId} clienteId={clienteId} prueba={prueba} onCerrar={() => setHojaPrueba(false)} /> : null}
      {probarColor ? (
        <ColorTryOnModal
          cliente={{ id: clienteId, consiente_ia: consienteIa }}
          negocioId={negocioId}
          onClose={() => setProbarColor(false)}
          onSaved={() => qc.invalidateQueries({ queryKey: ['fichas_tecnicas_color', negocioId, clienteId] })}
        />
      ) : null}
    </Seccion>
  );
}
