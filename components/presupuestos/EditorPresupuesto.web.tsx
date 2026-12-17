// Crear y editar un presupuesto: quien, que y cuanto. Se escribe arriba en una frase y el formulario
// se rellena solo, o se busca en los servicios y conceptos del salon; nada se guarda hasta pulsar.
import { useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { centimosATexto, formatEUR, formatEuros } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import { useAyudaIA } from '@/lib/hooks/useAyudaIA';
import { useChispaSugerencia } from '@/lib/hooks/useChispaSugerencia';
import type { Bloque } from '@/lib/chispaBloques';
import { BloqueRenderer } from '@/components/chispa/BloqueRenderer.web';
import {
  guardarConcepto, guardarPresupuesto, lineasTotalCents, parseEurToCents,
  type Concepto, type Presupuesto, type PresupuestoLinea,
} from '@/lib/presupuestos';
import { fechaValidez, fechaLocal } from '@/lib/presupuestosEstado';
import {
  Area, Aviso, Boton, Buscador, Campo, Entrada, Enlace, Fila, Hoja, Lista, Paso, Pliegue, Segmento, Selector,
} from '@/components/numeros/kit.web';
import { voz } from '@/lib/negocio/voz';

export interface Prof { id: string; nombre: string; }
export interface Serv { id: string; nombre: string; precio: number; duracion_activa_min: number | null; }

interface Linea { concepto_id: string | null; nombre: string; precio: string; cantidad: number; libre: boolean; }

const VALIDECES = ['15', '30', '60'] as const;

function diasDeValidez(p: Presupuesto | null): string {
  if (!p?.valido_hasta) return '30';
  const dias = Math.round((Date.parse(p.valido_hasta) - Date.parse(fechaLocal(Date.now()))) / 86400000);
  return String(Math.max(dias, 0));
}

export function EditorPresupuesto({ negocioId, profesionales, servicios, conceptos, inicial, onCerrar, onGuardado }: {
  negocioId: string;
  profesionales: Prof[];
  servicios: Serv[];
  conceptos: Concepto[];
  inicial: Presupuesto | null;
  onCerrar: () => void;
  onGuardado: (p: Presupuesto) => void;
}) {
  const existente = inicial?.id ? inicial : null;
  const [nombre, setNombre] = useState(inicial?.contacto_nombre ?? '');
  const [telefono, setTelefono] = useState(inicial?.contacto_telefono ?? '');
  const [correo, setCorreo] = useState(inicial?.contacto_email ?? '');
  const [clienteId, setClienteId] = useState<string | null>(inicial?.cliente_id ?? null);
  const [profesionalId, setProfesionalId] = useState(inicial?.profesional_id ?? '');
  const [titulo, setTitulo] = useState(inicial?.titulo ?? '');
  const [notas, setNotas] = useState(inicial?.notas ?? '');
  // Editar no alarga la validez: antes cada guardado la devolvia a 30 dias sin decirlo.
  const [validez, setValidez] = useState(diasDeValidez(existente));
  const [guardarNuevos, setGuardarNuevos] = useState(true);
  const [lineas, setLineas] = useState<Linea[]>((inicial?.lineas ?? []).map((l) => ({
    concepto_id: l.concepto_id ?? null, nombre: l.nombre, precio: centimosATexto(l.precio_cents), cantidad: l.cantidad || 1, libre: false,
  })));
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState(false);

  // Clienta
  const [clienteQuery, setClienteQuery] = useState('');
  const [clientes, setClientes] = useState<Array<{ id: string; nombre: string; telefono: string | null; email: string | null }>>([]);
  useEffect(() => {
    const q = clienteQuery.trim();
    if (q.length < 2) { setClientes([]); return; }
    let cancelado = false;
    const reloj = setTimeout(async () => {
      const seguro = q.replace(/[,()%]/g, ' ');
      const { data } = await supabase.from('clientes').select('id, nombre, telefono, email')
        .eq('negocio_id', negocioId).or(`nombre.ilike.%${seguro}%,telefono.ilike.%${seguro}%`).limit(6);
      if (!cancelado) setClientes(data ?? []);
    }, 200);
    return () => { cancelado = true; clearTimeout(reloj); };
  }, [clienteQuery, negocioId]);

  // Que: servicios y conceptos en una sola busqueda.
  const [busca, setBusca] = useState('');
  const resultados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return [];
    return [
      ...servicios.filter((s) => s.nombre.toLowerCase().includes(q)).map((s) => ({
        clave: `s${s.id}`, nombre: s.nombre, concepto_id: null as string | null, cents: Math.round(s.precio * 100),
        detalle: s.duracion_activa_min ? `${s.duracion_activa_min} min` : 'Servicio', precio: formatEuros(s.precio),
      })),
      ...conceptos.filter((c) => c.nombre.toLowerCase().includes(q)).map((c) => ({
        clave: `c${c.id}`, nombre: c.nombre, concepto_id: c.id as string | null, cents: c.precio_cents,
        detalle: 'Concepto guardado', precio: formatEUR(c.precio_cents),
      })),
    ].slice(0, 8);
  }, [busca, servicios, conceptos]);

  const anadir = (l: Omit<Linea, 'cantidad'>) => { setLineas((v) => [...v, { ...l, cantidad: 1 }]); setBusca(''); };
  const poner = (i: number, cambio: Partial<Linea>) => setLineas((v) => v.map((l, x) => (x === i ? { ...l, ...cambio } : l)));

  const limpias = (): PresupuestoLinea[] => lineas
    .filter((l) => l.nombre.trim() && parseEurToCents(l.precio) > 0)
    .map((l) => ({ concepto_id: l.concepto_id, nombre: l.nombre.trim(), precio_cents: parseEurToCents(l.precio), cantidad: Math.max(1, l.cantidad) }));
  const total = lineasTotalCents(lineas.map((l) => ({ nombre: l.nombre, precio_cents: parseEurToCents(l.precio), cantidad: l.cantidad })));
  const hayLibres = lineas.some((l) => l.libre && l.nombre.trim());

  // Escribirlo en una frase
  const ayuda = useAyudaIA();
  const [frase, setFrase] = useState('');
  const [ultimaFrase, setUltimaFrase] = useState('');
  const [respuestas, setRespuestas] = useState<Record<string, unknown>>({});
  const pedir = (texto: string) => {
    const catalogo = conceptos.map((c) => `${c.nombre} (${formatEUR(c.precio_cents)})`).join(', ');
    ayuda.analizar(
      `Crea un presupuesto con esta descripción: "${texto}". Utiliza este catálogo como referencia para los precios: ${catalogo}. Propón siempre líneas concretas con lo que tengas; no pidas confirmación por chat.`,
      undefined, { tarea: 'accion', superficie: 'presupuestos' },
    );
  };
  const enviarFrase = () => {
    const texto = frase.trim();
    if (!texto) return;
    setUltimaFrase(texto); setRespuestas({}); pedir(texto);
  };
  useEffect(() => {
    if (ayuda.estado.tipo !== 'listo') return;
    const bloque = ayuda.estado.bloques.find((b): b is Extract<Bloque, { tipo: 'accion' }> => b.tipo === 'accion');
    const a = bloque?.accion;
    if (a?.tipo !== 'crear_presupuesto') return;
    if (a.cliente_nombre) setNombre(a.cliente_nombre);
    if (a.cliente_id) setClienteId(a.cliente_id);
    if (a.titulo) setTitulo(a.titulo);
    setLineas(a.lineas.map((l) => ({ concepto_id: null, nombre: l.nombre, precio: centimosATexto(l.precio_cents), cantidad: l.cantidad, libre: true })));
    setFrase('');
    ayuda.reset();
  }, [ayuda]);
  const onRespuesta = (bloque: Bloque, payload: unknown) => {
    if (bloque.tipo !== 'formulario') return;
    setRespuestas((r) => ({ ...r, [bloque.id]: payload }));
    const valores = payload as Record<string, string | number>;
    pedir(`${ultimaFrase}. Datos que faltaban: ${bloque.campos.map((c) => `${c.label}: ${valores[c.key] ?? ''}`).join('; ')}.`);
  };

  const { generar: generarComplemento, bloques: complemento } = useChispaSugerencia();
  const sugerir = () => {
    const nombres = lineas.filter((l) => l.nombre.trim()).map((l) => l.nombre).join(', ');
    if (nombres) generarComplemento(`Sugiéreme un único servicio complementario para añadir a este presupuesto que contiene: ${nombres}. Devuelve solo el nombre del servicio recomendado y su precio estimado o justificación muy breve en un bloque de texto.`);
  };

  const guardar = async (confirmado = false) => {
    setError('');
    const ls = limpias();
    if (ls.length === 0) { setError('Añade al menos una línea con precio.'); return; }
    // Lo aceptado es lo que la clienta vio: si cambia el importe, tiene que volver a aceptarlo.
    const cambiaAceptado = existente?.estado === 'aceptado' && lineasTotalCents(ls) !== existente.total_cents;
    if (cambiaAceptado && !confirmado) { setAviso(true); return; }
    setAviso(false); setOcupado(true);
    try {
      const dias = parseInt(validez, 10);
      const validoHasta = !dias || dias <= 0 ? (existente?.valido_hasta ?? null) : fechaValidez(dias, Date.now());
      const guardado = await guardarPresupuesto({
        id: existente?.id, negocioId, clienteId, estado: cambiaAceptado ? 'borrador' : undefined, anularAceptacion: cambiaAceptado,
        contactoNombre: nombre.trim() || null, contactoTelefono: telefono.trim() || null, contactoEmail: correo.trim() || null,
        profesionalId: profesionalId || null, titulo: titulo.trim() || null, notas: notas.trim() || null,
        validoHasta, citaId: inicial?.cita_id ?? null, lineas: ls,
      });
      // Despues del presupuesto: si falla, no se queda un concepto suelto en el catalogo.
      if (guardarNuevos) {
        for (const l of lineas) {
          if (l.libre && !l.concepto_id && l.nombre.trim() && parseEurToCents(l.precio) > 0) {
            await guardarConcepto(negocioId, l.nombre, parseEurToCents(l.precio)).catch(() => {});
          }
        }
      }
      onGuardado(guardado);
    } catch (e) {
      setError(mensajeDeError(e));
      setOcupado(false);
    }
  };

  return (
    <Hoja
      titulo={existente ? `Editar P-${existente.numero}` : 'Nuevo presupuesto'} onCerrar={onCerrar} alta tamano="ancha"
      detalle={inicial && !existente ? 'Revisa lo propuesto antes de guardar.' : undefined}
      pie={(
        <div>
          {/* En el pie y no arriba: el formulario es largo y el error se quedaria fuera de la vista. */}
          {error ? <Aviso tono="error" texto={error} /> : null}
          <div className="p-total"><span>Total</span><strong>{formatEUR(total)}</strong></div>
          <Boton tipo="principal" ancho grande onClick={() => guardar()} disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar'}</Boton>
        </div>
      )}
    >
      {aviso ? (
        <div style={{ marginBottom: 12 }}>
          <Aviso
            tono="aviso" titulo={voz('La clienta aceptó otro importe', 'El cliente aceptó otro importe')}
            texto="Si lo guardas, vuelve a por enviar y tendrá que aceptarlo de nuevo."
            acciones={<Boton compacto onClick={() => guardar(true)}>Guardar igual</Boton>}
          />
        </div>
      ) : null}

      {!existente ? (
        <>
          <p className="p-etiqueta">Cuéntalo en una frase</p>
          <div className="p-frase">
            <Entrada
              aria-label="Cuéntalo en una frase" value={frase} placeholder="María, balayage y corte de puntas"
              onChange={(e) => setFrase(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); enviarFrase(); } }}
            />
            <Boton onClick={enviarFrase} disabled={!frase.trim() || ayuda.estado.tipo === 'cargando'}>
              {ayuda.estado.tipo === 'cargando' ? 'Rellenando…' : 'Rellenar'}
            </Boton>
          </div>
          {ayuda.estado.tipo === 'vacio' ? <p className="n-parrafo">No he sacado líneas de eso. Prueba con los servicios y su precio, o rellénalo abajo.</p> : null}
          {ayuda.estado.tipo === 'error' ? (
            <Aviso tono="error" texto={ayuda.estado.mensaje} acciones={<Boton compacto onClick={() => ayuda.reintentar()}>Reintentar</Boton>} />
          ) : null}
          {ayuda.estado.tipo === 'listo' ? ayuda.estado.bloques.filter((b) => b.tipo !== 'accion').map((b, i) => (
            <BloqueRenderer key={i} bloque={b} isMobile={false} onConfirmar={async () => {}} onCancelar={() => ayuda.reset()} respuestasInteractivas={respuestas} onRespuestaInteractiva={onRespuesta} />
          )) : null}
        </>
      ) : null}

      <p className="p-etiqueta">Quién</p>
      <Buscador valor={clienteQuery} onCambio={setClienteQuery} placeholder={voz('Buscar clienta por nombre o teléfono', 'Buscar cliente por nombre o teléfono')} />
      {clientes.length > 0 ? (
        <div className="p-resultados">
          <Lista>
            {clientes.map((c) => (
              <Fila
                key={c.id} titulo={c.nombre} detalle={c.telefono ?? undefined}
                onPress={() => { setClienteId(c.id); setNombre(c.nombre ?? ''); setTelefono(c.telefono ?? ''); setCorreo(c.email ?? ''); setClienteQuery(''); setClientes([]); }}
              />
            ))}
          </Lista>
        </div>
      ) : null}
      <div style={{ height: 10 }} />
      <Campo etiqueta="Nombre" ayuda={clienteId ? 'Vinculado a su ficha: se le contará al cobrar.' : undefined}>
        <Entrada value={nombre} onChange={(e) => { setNombre(e.target.value); setClienteId(null); }} />
      </Campo>
      <div className="n-rejilla-2">
        <Campo etiqueta="Teléfono"><Entrada inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} /></Campo>
        <Campo etiqueta="Correo"><Entrada inputMode="email" value={correo} onChange={(e) => setCorreo(e.target.value)} /></Campo>
      </div>

      <p className="p-etiqueta">Qué</p>
      {lineas.map((l, i) => (
        <div className="p-linea" key={i}>
          <div className="p-linea-fila">
            <Entrada aria-label="Concepto" value={l.nombre} onChange={(e) => poner(i, { nombre: e.target.value, concepto_id: null, libre: true })} placeholder="Concepto" />
            <button type="button" className="p-quitar" aria-label={`Quitar ${l.nombre || 'esta línea'}`} onClick={() => setLineas((v) => v.filter((_, x) => x !== i))}>
              <Ionicons color="currentColor" name="close" size={18} />
            </button>
          </div>
          <div className="p-linea-fila">
            <Entrada importe aria-label="Precio" value={l.precio} onChange={(e) => poner(i, { precio: e.target.value })} placeholder="0,00" />
            <Paso etiqueta={`cantidad de ${l.nombre || 'esta línea'}`} valor={l.cantidad} minimo={1} onCambio={(v) => poner(i, { cantidad: v })} />
            <span className="n-derecha n-num" style={{ flex: 1 }}>{formatEUR(parseEurToCents(l.precio) * Math.max(1, l.cantidad))}</span>
          </div>
        </div>
      ))}
      <div style={{ height: 10 }} />
      <Buscador valor={busca} onCambio={setBusca} placeholder="Añadir un servicio o un concepto" />
      {busca.trim() ? (
        <div className="p-resultados">
          <Lista>
            {resultados.map((r) => (
              <Fila
                key={r.clave} titulo={r.nombre} detalle={r.detalle} valor={r.precio}
                onPress={() => anadir({ concepto_id: r.concepto_id, nombre: r.nombre, precio: centimosATexto(r.cents), libre: false })}
              />
            ))}
            <Fila titulo={`Añadir «${busca.trim()}» como línea libre`} onPress={() => anadir({ concepto_id: null, nombre: busca.trim(), precio: '', libre: true })} />
          </Lista>
        </div>
      ) : null}
      {hayLibres ? (
        <label className="n-t13 n-suave" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, cursor: 'pointer' }}>
          <input type="checkbox" checked={guardarNuevos} onChange={(e) => setGuardarNuevos(e.target.checked)} /> Guardar los conceptos nuevos para otros presupuestos
        </label>
      ) : null}
      {lineas.length > 0 ? (
        <div style={{ marginTop: 10 }}>
          <Enlace neutro onClick={sugerir}>Sugerir un complemento</Enlace>
          {complemento.map((b, i) => <BloqueRenderer key={i} bloque={b} onConfirmar={async () => {}} isMobile={false} />)}
        </div>
      ) : null}

      <p className="p-etiqueta">Hasta cuándo vale</p>
      <Segmento
        ancho etiqueta="Días de validez" valor={VALIDECES.includes(validez as '30') ? validez : 'otro'}
        onCambio={(v) => { if (v !== 'otro') setValidez(v); }}
        opciones={[...VALIDECES.map((d) => ({ valor: d as string, etiqueta: `${d} días` })), ...(VALIDECES.includes(validez as '30') ? [] : [{ valor: 'otro', etiqueta: `${validez} días` }])]}
      />

      <div style={{ height: 12 }} />
      <Pliegue titulo="Título, notas y profesional">
        <Campo etiqueta="Título"><Entrada value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Cambio de color completo" /></Campo>
        <Campo etiqueta="Notas"><Area value={notas} onChange={(e) => setNotas(e.target.value)} rows={2} /></Campo>
        <Campo etiqueta="Profesional">
          <Selector value={profesionalId} onChange={(e) => setProfesionalId(e.target.value)}>
            <option value="">Sin asignar</option>
            {profesionales.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </Selector>
        </Campo>
      </Pliegue>
    </Hoja>
  );
}
