// La formula de color. Se abre desde la ficha, desde la cita y desde Mi jornada.
//
// Hoja lateral en vez de modal: se rellena con la clienta delante y la agenda detras. Lo de todos
// los dias arriba; base, canas y resultado, plegado. Esos campos existian en la tabla y se pintaban
// en el detalle de una cita, pero ninguna pantalla web dejaba rellenarlos.
import { useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { evaluarSeguridadFormula } from '@/lib/fichas/colorAlergias';
import { useChispaVoz } from '@/lib/hooks/useChispaVoz.web';
import { TIPOS_COLOR } from '@/lib/clientes/ficha';
import { useCliente } from '@/lib/datos/fichaCliente';
import { Banda, Boton, Campo, Hoja, Icono, Opciones } from './kit.web';

const TECNICAS = ['Pincel', 'Peine', 'Mano', 'Papel meche', 'Gorro', 'Balayage libre', 'Foilyage'];
const VOLUMENES = [10, 20, 30, 40].map((v) => ({ id: v, etiqueta: `${v} vol` }));
const DANOS = [1, 2, 3, 4, 5].map((v) => ({ id: v, etiqueta: String(v) }));

type Mezcla = { numero: string; gramos: string };
const texto = (v: unknown) => (v === null || v === undefined ? '' : String(v));

export function FichaColorModal({ mode, ficha, clienteId, cliente, negocioId, citasCliente, servicios, profesionales, onClose, onSaved }: {
  mode: 'add' | 'edit';
  ficha: any | null;
  clienteId: string;
  cliente?: { alergias?: string | null } | null;
  negocioId: string;
  citasCliente: { id: string; inicio: string; servicio_id?: string | null }[];
  servicios: any[];
  profesionales: any[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onGoToNotas?: () => void;
}) {
  // Desde la agenda no llega la clienta: las alergias se avisan igual.
  const consulta = useCliente(negocioId, clienteId);
  const alergias = cliente?.alergias ?? consulta.data?.alergias ?? '';

  const [marca, setMarca] = useState<string>(ficha?.marca_producto ?? '');
  const [mezcla, setMezcla] = useState<Mezcla[]>(
    Array.isArray(ficha?.formula) && ficha.formula.length > 0
      ? ficha.formula.map((f: any) => ({ numero: f.numero ?? f.tono ?? '', gramos: texto(f.gramos) }))
      : [{ numero: '', gramos: '' }],
  );
  const [tipo, setTipo] = useState<string>(ficha?.tipo_servicio ?? 'coloracion_global');
  const [tecnicas, setTecnicas] = useState<string[]>(Array.isArray(ficha?.tecnica_aplicacion) ? ficha.tecnica_aplicacion : []);
  const [oxidante, setOxidante] = useState<number | null>(ficha?.oxidante_volumen ?? null);
  const [proporcion, setProporcion] = useState<string>(ficha?.oxidante_proporcion ?? '');
  const [tiempo, setTiempo] = useState<string>(texto(ficha?.tiempo_exposicion_min));
  const [notas, setNotas] = useState<string>(ficha?.resultado_notas ?? '');
  const [profesionalId, setProfesionalId] = useState<string>(ficha?.profesional_id ?? '');
  const [citaId, setCitaId] = useState<string>(ficha?.cita_id ?? '');
  const [base, setBase] = useState<string>(ficha?.base_natural ?? '');
  const [previo, setPrevio] = useState<string>(ficha?.color_previo ?? '');
  const [canas, setCanas] = useState<string>(texto(ficha?.porcentaje_canas));
  const [dano, setDano] = useState<number | null>(ficha?.nivel_dano ?? null);
  const [resultado, setResultado] = useState<string>(ficha?.resultado_color ?? '');
  const [satisfecha, setSatisfecha] = useState<string | null>(ficha?.resultado_satisfactorio == null ? null : ficha.resultado_satisfactorio ? 'si' : 'no');
  const [incidencias, setIncidencias] = useState<string>(ficha?.incidencias ?? '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [confirmarBorrar, setConfirmarBorrar] = useState(false);
  const [avisoDictado, setAvisoDictado] = useState('');

  const seguridad = useMemo(() => {
    const lista = alergias ? alergias.split(/[,;\n]+/).map((s: string) => s.trim()).filter(Boolean) : [];
    return evaluarSeguridadFormula({
      clienteId,
      fecha: new Date().toISOString(),
      profesionalId,
      marcaProducto: marca,
      tono: mezcla.map((m) => m.numero).filter(Boolean).join(' + ') || 'Color',
      volumenesOxigenada: oxidante ?? 0,
      tiempoExposicionMin: parseInt(tiempo, 10) || 0,
      sensibilidadCueroCabelludo: lista.some((a: string) => /cuero|sensib|dermat|pico/i.test(a)),
      alergiasRegistradas: lista,
    });
  }, [alergias, clienteId, profesionalId, marca, mezcla, oxidante, tiempo]);

  const voz = useChispaVoz();

  async function procesarDictado(dicho: string) {
    if (!dicho.trim()) return;
    setGuardando(true);
    setAvisoDictado('');
    setError('');
    try {
      const { data, error: e } = await supabase.functions.invoke('color-formula-parser', { body: { texto: dicho } });
      if (e) throw e;
      if (data?.health_warning) {
        setAvisoDictado('Lo que tenga que ver con la salud se apunta en sus alergias, a mano. No se ha guardado.');
        return;
      }
      if (data?.producto) setMarca(data.producto);
      if (data?.tono || data?.gramos) setMezcla([{ numero: data.tono || '', gramos: texto(data.gramos) }]);
      const vol = parseInt(String(data?.oxidante ?? ''), 10);
      if ([10, 20, 30, 40].includes(vol)) setOxidante(vol);
      const min = parseInt(String(data?.tiempos ?? ''), 10);
      if (Number.isFinite(min)) setTiempo(String(min));
      if (data?.notas) setNotas(data.notas);
    } catch (e) {
      setError(mensajeDeError(e, 'No se ha entendido el dictado. Prueba otra vez o escríbelo.'));
    } finally {
      setGuardando(false);
    }
  }

  async function copiarUltima() {
    setError('');
    const { data, error: e } = await supabase.from('fichas_tecnicas_color').select('*')
      .eq('cliente_id', clienteId).eq('negocio_id', negocioId).not('marca_producto', 'ilike', 'simulación%')
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (e) { setError(mensajeDeError(e)); return; }
    if (!data) { setError('Todavía no tiene ninguna fórmula que copiar.'); return; }
    setMarca(data.marca_producto ?? '');
    setMezcla(Array.isArray(data.formula) && data.formula.length > 0
      ? (data.formula as any[]).map((f) => ({ numero: f.numero ?? f.tono ?? '', gramos: texto(f.gramos) }))
      : [{ numero: '', gramos: '' }]);
    if (data.tipo_servicio) setTipo(data.tipo_servicio);
    setTecnicas(Array.isArray(data.tecnica_aplicacion) ? data.tecnica_aplicacion : []);
    setOxidante(data.oxidante_volumen ?? null);
    setProporcion(data.oxidante_proporcion ?? '');
    setTiempo(texto(data.tiempo_exposicion_min));
  }

  const entero = (v: string) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };

  async function guardar() {
    setGuardando(true);
    setError('');
    const canasNum = entero(canas);
    const fila = {
      negocio_id: negocioId,
      cliente_id: clienteId,
      tipo_servicio: tipo || 'otro',
      marca_producto: marca.trim() || null,
      formula: mezcla.filter((m) => m.numero.trim() || m.gramos.trim()).map((m) => ({ numero: m.numero.trim(), gramos: m.gramos.trim() ? Number(m.gramos.replace(',', '.')) : null })),
      oxidante_volumen: oxidante,
      oxidante_proporcion: proporcion.trim() || null,
      tiempo_exposicion_min: entero(tiempo),
      tecnica_aplicacion: tecnicas,
      base_natural: base.trim() || null,
      color_previo: previo.trim() || null,
      porcentaje_canas: canasNum === null ? null : Math.min(100, Math.max(0, canasNum)),
      nivel_dano: dano,
      resultado_color: resultado.trim() || null,
      resultado_satisfactorio: satisfecha === null ? null : satisfecha === 'si',
      resultado_notas: notas.trim() || null,
      incidencias: incidencias.trim() || null,
      profesional_id: profesionalId || null,
      cita_id: citaId || null,
    };
    try {
      const { error: e } = mode === 'edit' && ficha?.id
        ? await supabase.from('fichas_tecnicas_color').update(fila).eq('id', ficha.id)
        : await supabase.from('fichas_tecnicas_color').insert(fila);
      if (e) throw e;
      await onSaved();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  }

  async function borrar() {
    if (!ficha?.id) return;
    setGuardando(true);
    setError('');
    try {
      const { error: e } = await supabase.from('fichas_tecnicas_color').delete().eq('id', ficha.id);
      if (e) throw e;
      await onSaved();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  }

  const cambiarLinea = (i: number, campo: keyof Mezcla, v: string) =>
    setMezcla((m) => m.map((x, n) => (n === i ? { ...x, [campo]: v } : x)));

  const escuchando = voz.estado === 'escuchando';

  return (
    <Hoja
      titulo={mode === 'edit' ? 'Fórmula de color' : 'Nueva fórmula'}
      onCerrar={onClose}
      bloqueada={guardando}
      pie={confirmarBorrar ? (
        <>
          <span className="mc-empuja mc-segundo">¿Borrar esta fórmula?</span>
          <Boton tipo="texto" onClick={() => setConfirmarBorrar(false)}>No</Boton>
          <Boton tipo="peligro" onClick={() => void borrar()} disabled={guardando}>Borrar</Boton>
        </>
      ) : (
        <>
          {mode === 'edit' ? <Boton tipo="peligro-texto" className="mc-empuja" onClick={() => setConfirmarBorrar(true)}>Borrar</Boton> : null}
          <Boton tipo="texto" onClick={onClose}>Cancelar</Boton>
          <Boton tipo="primario" onClick={() => void guardar()} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar fórmula'}</Boton>
        </>
      )}
    >
      {seguridad.alertas.length > 0 ? (
        <Banda tipo={seguridad.requierePruebaAlergia ? 'error' : 'aviso'}>
          {seguridad.requierePruebaAlergia ? 'Haz una prueba de alergia 48 horas antes' : 'Revisa antes de aplicar'}
          {seguridad.alertas.map((a) => <small key={a}>{a}</small>)}
        </Banda>
      ) : null}

      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        {mode === 'add' ? <Boton pequeno onClick={() => void copiarUltima()}>Copiar la última</Boton> : null}
        <Boton
          pequeno
          disabled={guardando || voz.estado === 'transcribiendo'}
          onClick={() => { if (escuchando) voz.finalizarEscucha(); else void voz.iniciarEscucha((t) => { void procesarDictado(t); }); }}
        >
          <Icono nombre="microfono" tam={15} />
          {escuchando ? 'Terminar de dictar' : voz.estado === 'transcribiendo' ? 'Escribiendo…' : 'Dictar'}
        </Boton>
      </div>
      {escuchando ? <p className="mc-segundo" style={{ marginTop: 8, fontSize: 13 }}>{voz.transcripcionParcial || 'Te escucho: «treinta de siete tres con veinte volúmenes, treinta y cinco minutos».'}</p> : null}
      {voz.errorVoz ? <p className="mc-texto-error" style={{ marginTop: 8 }}>{voz.errorVoz}</p> : null}
      {avisoDictado ? <p className="mc-texto-error" style={{ marginTop: 8 }}>{avisoDictado}</p> : null}

      <div className="mc-dos-campos">
        <Campo etiqueta="Servicio">
          <select className="mc-entrada" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {Object.entries(TIPOS_COLOR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Profesional">
          <select className="mc-entrada" value={profesionalId} onChange={(e) => setProfesionalId(e.target.value)}>
            <option value="">Sin asignar</option>
            {profesionales.map((p: any) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </Campo>
      </div>

      <Campo etiqueta="Marca o producto">
        <input className="mc-entrada" value={marca} onChange={(e) => setMarca(e.target.value)} placeholder="Wella Koleston, Majirel…" />
      </Campo>

      <div className="mc-campo">
        <span className="mc-etiqueta">Mezcla</span>
        {mezcla.map((m, i) => (
          <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center' }}>
            <input className="mc-entrada" style={{ flex: 2, minWidth: 0 }} value={m.numero} onChange={(e) => cambiarLinea(i, 'numero', e.target.value)} placeholder="Tono: 7/3" aria-label={`Tono ${i + 1}`} />
            <input className="mc-entrada" style={{ flex: 1, minWidth: 0 }} inputMode="decimal" value={m.gramos} onChange={(e) => cambiarLinea(i, 'gramos', e.target.value)} placeholder="Gramos" aria-label={`Gramos ${i + 1}`} />
            {mezcla.length > 1 ? (
              <button type="button" className="mc-btn mc-btn-texto mc-btn-icono" aria-label={`Quitar tono ${i + 1}`} onClick={() => setMezcla((x) => x.filter((_, n) => n !== i))}>
                <Icono nombre="cerrar" tam={15} />
              </button>
            ) : null}
          </div>
        ))}
        <button type="button" className="mc-enlace" onClick={() => setMezcla((x) => [...x, { numero: '', gramos: '' }])}>Añadir otro tono</button>
      </div>

      <div className="mc-campo">
        <span className="mc-etiqueta">Oxidante</span>
        <Opciones valor={oxidante} opciones={VOLUMENES} onCambio={setOxidante} etiqueta="Volúmenes de oxidante" />
      </div>

      <div className="mc-dos-campos">
        <Campo etiqueta="Proporción">
          <input className="mc-entrada" value={proporcion} onChange={(e) => setProporcion(e.target.value)} placeholder="1:1,5" />
        </Campo>
        <Campo etiqueta="Tiempo (min)">
          <input className="mc-entrada" inputMode="numeric" value={tiempo} onChange={(e) => setTiempo(e.target.value)} placeholder="35" />
        </Campo>
      </div>

      <div className="mc-campo">
        <span className="mc-etiqueta">Técnica</span>
        <div className="mc-opciones" role="group" aria-label="Técnica de aplicación">
          {TECNICAS.map((t) => (
            <button key={t} type="button" className="mc-opcion" aria-pressed={tecnicas.includes(t)} onClick={() => setTecnicas((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))}>{t}</button>
          ))}
        </div>
      </div>

      <Campo etiqueta="Notas">
        <textarea className="mc-entrada" rows={3} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Lo que tendrías que saber la próxima vez" />
      </Campo>

      {citasCliente.length > 0 ? (
        <Campo etiqueta="De qué cita es">
          <select className="mc-entrada" value={citaId} onChange={(e) => setCitaId(e.target.value)}>
            <option value="">De ninguna en concreto</option>
            {citasCliente.slice(0, 60).map((c) => {
              const s = servicios.find((x: any) => x.id === c.servicio_id);
              return <option key={c.id} value={c.id}>{new Date(c.inicio).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })} · {s?.nombre ?? 'Servicio'}</option>;
            })}
          </select>
        </Campo>
      ) : null}

      <details className="mc-pliegue" open={!!(base || previo || canas || dano)}>
        <summary>Antes de aplicar</summary>
        <div className="mc-dos-campos">
          <Campo etiqueta="Base natural"><input className="mc-entrada" value={base} onChange={(e) => setBase(e.target.value)} placeholder="6" /></Campo>
          <Campo etiqueta="Canas (%)"><input className="mc-entrada" inputMode="numeric" value={canas} onChange={(e) => setCanas(e.target.value)} placeholder="30" /></Campo>
        </div>
        <Campo etiqueta="Color que traía"><input className="mc-entrada" value={previo} onChange={(e) => setPrevio(e.target.value)} placeholder="Medios con 7, puntas con reflejo cobre" /></Campo>
        <div className="mc-campo">
          <span className="mc-etiqueta">Daño del cabello, de 1 a 5</span>
          <Opciones valor={dano} opciones={DANOS} onCambio={setDano} etiqueta="Nivel de daño" />
        </div>
      </details>

      <details className="mc-pliegue" open={!!(resultado || satisfecha || incidencias)}>
        <summary>Resultado</summary>
        <Campo etiqueta="Cómo quedó"><input className="mc-entrada" value={resultado} onChange={(e) => setResultado(e.target.value)} placeholder="Rubio medio con reflejo dorado" /></Campo>
        <div className="mc-campo">
          <span className="mc-etiqueta">¿Salió como se quería?</span>
          <Opciones valor={satisfecha} opciones={[{ id: 'si', etiqueta: 'Sí' }, { id: 'no', etiqueta: 'Hay que revisarlo' }]} onCambio={setSatisfecha} etiqueta="Resultado" />
        </div>
        <Campo etiqueta="Incidencias"><textarea className="mc-entrada" rows={2} value={incidencias} onChange={(e) => setIncidencias(e.target.value)} /></Campo>
      </details>

      {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
    </Hoja>
  );
}
