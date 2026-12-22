// Un servicio, abierto. Lo que se toca a diario a la vista y lo demas plegado por temas.
//
// Sirve para dos cosas: el catalogo del salon y lo que cambia para una persona concreta.
import { useEffect, useMemo, useState } from 'react';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { CATEGORIAS_PROFESIONAL } from '@/lib/constants';
import { mensajeDeError } from '@/lib/errores';
import { categoryColorHex, type CategoryColorToken } from '@/lib/categoryColors';
import { RECURSO_LABEL, TIPOS_RECURSO, type FaseRecurso, type TipoRecurso } from '@/lib/recursos';
import { listarAddonsDeServicio, type Addon } from '@/lib/datos/addons';
import { euros } from '@/lib/ajustes/efectos';
import {
  desajusteDeServicio, duracionesDeFases, fasesDeServicio, fasesParaGuardar, mismaSecuencia, problemaDeFases, totalDeFases, type Fase,
} from '@/lib/ajustes/fases';
import {
  Badge, Btn, FieldRow, IconBtn, NumberInput, Segmented, SSelect, STextInput, Toggle,
} from '@/components/ui/SettingsAtoms';
import { useAjustes, type Profesional } from '@/components/config/AjustesContexto.web';
import { BotonArchivo, Mensaje, PanelLateral, Plegable } from '@/components/config/piezas.web';
import { EditorFases } from './EditorFases.web';
import { SelectorColor } from './HojaCategorias.web';
import { voz } from '@/lib/negocio/voz';
import { useModulo } from '@/lib/negocio/usePerfil';
import { local } from '@/lib/negocio/local';

export interface CategoriaServicio {
  id: string;
  negocio_id?: string;
  nombre: string;
  color: CategoryColorToken | string;
  orden: number;
  activo?: boolean;
  icono?: string;
}

export interface Servicio {
  id?: string;
  nombre: string;
  precio: number;
  duracion_activa_min: number;
  categoria_id?: string | null;
  duracion_espera_min?: number;
  duracion_activa_extra_min?: number;
  duracion?: number;
  duracion_minima_min?: number | null;
  min_antelacion_min?: number;
  activo?: boolean;
  reservable_online?: boolean;
  prepago_requerido?: boolean;
  prepago_porcentaje?: number | null;
  prepago_cantidad_fija?: number | null;
  cancelacion_horas?: number | null;
  categoria_minima?: string | null;
  foto_url?: string | null;
  es_puntual?: boolean;
  recurso_tipo?: TipoRecurso | null;
  recurso_fase?: FaseRecurso | null;
  fases?: Fase[] | null;
}

export interface Override {
  id?: string;
  professional_id: string;
  service_id: string;
  duracion?: number | null;
  duracion_espera_min?: number | null;
  duracion_activa_extra_min?: number | null;
  precio?: number | null;
  activo?: boolean | null;
}

export interface DuracionProf {
  id?: string;
  profesional_id: string;
  servicio_id: string;
  duracion_activa_min: number;
  duracion_espera_min: number;
  duracion_activa_extra_min: number;
}

// Mismo orden que `duracion_efectiva_profesional` en la BD: override, luego la duracion antigua por
// profesional, luego el catalogo. Lo que se ve tiene que ser lo que usan la agenda y el portal.
export function efectivoDe(s: Servicio, ov?: Override, dp?: DuracionProf) {
  const activa = ov?.duracion ?? dp?.duracion_activa_min ?? s.duracion_activa_min ?? s.duracion ?? 0;
  const espera = ov?.duracion_espera_min ?? dp?.duracion_espera_min ?? s.duracion_espera_min ?? 0;
  const extra = ov?.duracion_activa_extra_min ?? dp?.duracion_activa_extra_min ?? s.duracion_activa_extra_min ?? 0;
  return {
    activa,
    espera,
    extra,
    total: activa + espera + extra,
    precio: ov?.precio ?? s.precio,
    activo: ov?.activo ?? (s.activo !== false),
  };
}

// El indice `service_addons_salon_nombre_uk` impide dos extras de salon con el mismo nombre, y el
// otro puede colgar de un servicio que no tienes delante: por eso este caso se explica aparte.
function errorDeExtra(error: unknown): string {
  const texto = `${(error as { code?: string })?.code ?? ''} ${(error as { message?: string })?.message ?? ''}`;
  if (texto.includes('service_addons_salon_nombre_uk')) {
    return local('Ya hay un extra con ese nombre para todo el salón. Edita el que existe en vez de crear otro.');
  }
  return mensajeDeError(error);
}

const AUN_NO = 'Aún no hace efecto: se guarda, pero todavía nada lo usa.';
const aNumero = (v: string | number) => parseFloat(String(v).replace(',', '.')) || 0;

export function InspectorServicio({
  servicio, categorias, persona, override, duracionProf,
  onCerrar, onGuardar, onEliminar, onGuardarOverride, onRestablecer, onCrearCategoria,
}: {
  servicio: Servicio;
  categorias: CategoriaServicio[];
  persona: Profesional | null;
  override?: Override;
  duracionProf?: DuracionProf;
  onCerrar: () => void;
  onGuardar: (s: Servicio) => Promise<void>;
  onEliminar: (id: string) => Promise<void>;
  onGuardarOverride: (servicioId: string, patch: Partial<Override>) => Promise<void>;
  onRestablecer: (servicioId: string) => Promise<void>;
  onCrearCategoria: (input: { nombre: string; color: string }) => Promise<CategoriaServicio | null>;
}) {
  const { negocioId, incluye, confirmar, ir, foco } = useAjustes();
  // Un servicio que ya tiene reposo lo sigue ensenando: esconderlo seria esconder por que dura lo que dura.
  const conFases = useModulo('fases');
  const nuevo = !servicio.id;
  const efectivo = efectivoDe(servicio, override, duracionProf);

  // Catalogo
  const [nombre, setNombre] = useState(servicio.nombre || '');
  const [precio, setPrecio] = useState(String(servicio.precio ?? ''));
  // Se edita la secuencia y los tres tiempos se derivan de ella: ver lib/ajustes/fases.ts.
  const fasesOriginales = useMemo(() => fasesDeServicio(servicio), [servicio]);
  const [fases, setFases] = useState<Fase[]>(fasesOriginales);
  // Una plantilla que no se ha tocado se deja como esta, con sus tiempos.
  const tocada = !mismaSecuencia(fases, fasesOriginales);
  const desajuste = useMemo(() => desajusteDeServicio(servicio), [servicio]);
  const [minima, setMinima] = useState<number | string>(servicio.duracion_minima_min ?? 0);
  const [antelacion, setAntelacion] = useState<number | string>(servicio.min_antelacion_min || 0);
  const [categoriaId, setCategoriaId] = useState<string | null>(servicio.categoria_id ?? null);
  const [activo, setActivo] = useState(servicio.activo !== false);
  // Un servicio nuevo sale en el portal: lo raro es tener que ir a encenderlo para que se vea.
  const [online, setOnline] = useState(servicio.reservable_online ?? !servicio.id);
  const [prepago, setPrepago] = useState(servicio.prepago_requerido ?? false);
  const [prepagoPct, setPrepagoPct] = useState(servicio.prepago_porcentaje != null ? String(servicio.prepago_porcentaje) : '');
  const [prepagoFijo, setPrepagoFijo] = useState(servicio.prepago_cantidad_fija != null ? String(servicio.prepago_cantidad_fija) : '');
  const [cancelacion, setCancelacion] = useState<number | string>(servicio.cancelacion_horas ?? 24);
  const [categoriaMinima, setCategoriaMinima] = useState(servicio.categoria_minima ?? '');
  const [fotoUrl, setFotoUrl] = useState<string | null>(servicio.foto_url ?? null);
  const [recursoTipo, setRecursoTipo] = useState<TipoRecurso | ''>(servicio.recurso_tipo ?? '');
  const [recursoFase, setRecursoFase] = useState<FaseRecurso>(servicio.recurso_fase ?? 'final');
  const [subiendo, setSubiendo] = useState(false);
  const [errorFoto, setErrorFoto] = useState('');
  const [creandoCategoria, setCreandoCategoria] = useState(false);
  const [nuevaCategoria, setNuevaCategoria] = useState('');
  const [colorCategoria, setColorCategoria] = useState<CategoryColorToken>('primary');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  // Solo para una persona
  const [ovActivo, setOvActivo] = useState(efectivo.activo !== false);
  const [ovPrecio, setOvPrecio] = useState(String(efectivo.precio ?? ''));
  const [ovActiva, setOvActiva] = useState<number | string>(efectivo.activa);
  const [ovEspera, setOvEspera] = useState<number | string>(efectivo.espera);
  const [ovExtra, setOvExtra] = useState<number | string>(efectivo.extra);

  // Extras
  const [extras, setExtras] = useState<Addon[]>([]);
  const [errorExtra, setErrorExtra] = useState('');
  const [editandoExtra, setEditandoExtra] = useState<string | 'nuevo' | null>(null);
  const [extraNombre, setExtraNombre] = useState('');
  const [extraPrecio, setExtraPrecio] = useState('');
  const [extraAmbito, setExtraAmbito] = useState<'servicio' | 'salon'>('servicio');

  // Variantes
  const [variantes, setVariantes] = useState<any[]>([]);
  const [editandoVariante, setEditandoVariante] = useState<string | 'nuevo' | null>(null);
  const [variante, setVariante] = useState({ nombre: '', precio: '', activa: 30 as number | string, espera: 0 as number | string, extra: 0 as number | string });
  const [errorVariante, setErrorVariante] = useState('');

  // Precio por categoria profesional
  const [precios, setPrecios] = useState<Record<string, string>>({});
  const [preciosBd, setPreciosBd] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!servicio.id || persona) return;
    let vigente = true;
    // Variante cruda a proposito: esta pantalla administra el catalogo, y una fila que no se ve
    // (apagada o repetida) no se puede borrar.
    listarAddonsDeServicio(negocioId, servicio.id)
      .then((filas) => { if (vigente) setExtras(filas); })
      .catch((e) => { if (vigente) setErrorExtra(mensajeDeError(e)); });
    supabase.from('service_variants')
      .select('id, nombre, precio, duracion_activa_min, duracion_espera_min, duracion_activa_extra_min, activo')
      .eq('servicio_id', servicio.id).order('nombre')
      .then(({ data, error: e }) => {
        if (!vigente) return;
        if (e) setErrorVariante(mensajeDeError(e));
        else setVariantes(data ?? []);
      });
    supabase.from('service_category_pricing').select('categoria, precio').eq('servicio_id', servicio.id)
      .then(({ data }) => {
        if (!vigente) return;
        const texto: Record<string, string> = {};
        const bd: Record<string, number> = {};
        (data ?? []).forEach((d: { categoria: string; precio: number }) => { texto[d.categoria] = String(d.precio); bd[d.categoria] = d.precio; });
        setPrecios(texto);
        setPreciosBd(bd);
      });
    return () => { vigente = false; };
  }, [servicio.id, persona, negocioId]);

  const subirFoto = async (archivos: FileList | null) => {
    const archivo = archivos?.[0];
    if (!archivo) return;
    if (!archivo.type.startsWith('image/')) { setErrorFoto('Elige una imagen.'); return; }
    if (archivo.size > 5 * 1024 * 1024) { setErrorFoto('La imagen pasa de 5 MB. Usa una más pequeña.'); return; }
    if (IS_DEMO_MODE) { setErrorFoto('En la demo no se guarda.'); return; }
    setSubiendo(true);
    setErrorFoto('');
    const ext = (archivo.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    // randomUUID solo existe en contexto seguro: por http en la red local no esta.
    const azar = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ruta = `${negocioId}/${azar}.${ext}`;
    const { error: e } = await supabase.storage.from('servicio-fotos').upload(ruta, archivo, { contentType: archivo.type || 'image/jpeg', upsert: false });
    setSubiendo(false);
    if (e) { setErrorFoto('No se pudo subir la foto. Inténtalo de nuevo.'); return; }
    setFotoUrl(supabase.storage.from('servicio-fotos').getPublicUrl(ruta).data.publicUrl);
  };

  const crearCategoria = async () => {
    if (!nuevaCategoria.trim()) return;
    const creada = await onCrearCategoria({ nombre: nuevaCategoria.trim(), color: colorCategoria });
    if (creada) { setCategoriaId(creada.id); setNuevaCategoria(''); setCreandoCategoria(false); }
  };

  const guardar = async () => {
    setError('');
    if (persona && servicio.id) {
      setGuardando(true);
      await onGuardarOverride(servicio.id, {
        duracion: Number(ovActiva) || 0,
        duracion_espera_min: Number(ovEspera) || 0,
        duracion_activa_extra_min: Number(ovExtra) || 0,
        precio: aNumero(ovPrecio),
        activo: ovActivo,
      });
      setGuardando(false);
      return;
    }
    if (!nombre.trim()) { setError('Ponle un nombre al servicio.'); return; }
    const problema = problemaDeFases(fases);
    if (problema) { setError(problema); return; }
    const tiempos = duracionesDeFases(fases);
    // El CHECK de la tabla lo rechazaria: mejor decirlo aqui, con el numero.
    if (Number(minima) > tiempos.duracion_activa_min) {
      setError(`«Se puede acortar hasta» no puede pasar de ${tiempos.duracion_activa_min} min, lo que dura el trabajo antes del reposo.`);
      return;
    }
    setGuardando(true);
    await onGuardar({
      ...servicio,
      ...(tocada ? { ...tiempos, fases: fasesParaGuardar(fases) } : {}),
      nombre: nombre.trim(),
      precio: aNumero(precio),
      duracion_minima_min: Number(minima) || null,
      min_antelacion_min: Number(antelacion) || 0,
      categoria_id: categoriaId,
      activo,
      reservable_online: online,
      prepago_requerido: prepago,
      prepago_porcentaje: prepagoPct.trim() ? aNumero(prepagoPct) : null,
      prepago_cantidad_fija: prepagoFijo.trim() ? aNumero(prepagoFijo) : null,
      cancelacion_horas: cancelacion === '' ? null : Number(cancelacion),
      categoria_minima: categoriaMinima || null,
      foto_url: fotoUrl,
      recurso_tipo: recursoTipo || null,
      recurso_fase: recursoFase,
    });
    setGuardando(false);
  };

  // --- Extras
  const abrirExtra = (a?: Addon) => {
    setEditandoExtra(a?.id ?? 'nuevo');
    setExtraNombre(a?.nombre ?? '');
    setExtraPrecio(a ? String(a.precio) : '');
    setExtraAmbito('servicio');
    setErrorExtra('');
  };
  const guardarExtra = async () => {
    const n = extraNombre.trim();
    if (!n) return;
    if (IS_DEMO_MODE) { setErrorExtra('En la demo no se guarda.'); return; }
    const p = aNumero(extraPrecio);
    if (editandoExtra === 'nuevo') {
      // duracion_min no se manda: los extras no ocupan agenda desde el 1 sep 2026.
      const { data, error: e } = await supabase.from('service_addons').insert({
        negocio_id: negocioId,
        servicio_id: extraAmbito === 'salon' ? null : servicio.id,
        nombre: n,
        precio: p,
      }).select('id, nombre, duracion_min, precio, activo, servicio_id').single();
      if (e || !data) { setErrorExtra(errorDeExtra(e)); return; }
      setExtras((prev) => [...prev, data as Addon].sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')));
    } else {
      const { error: e } = await supabase.from('service_addons').update({ nombre: n, precio: p }).eq('id', editandoExtra as string);
      if (e) { setErrorExtra(errorDeExtra(e)); return; }
      setExtras((prev) => prev.map((x) => (x.id === editandoExtra ? { ...x, nombre: n, precio: p } : x)));
    }
    setEditandoExtra(null);
    setErrorExtra('');
  };
  const borrarExtra = async (a: Addon) => {
    // Borrar uno de salon lo quita de TODOS los servicios, aunque se haga desde la ficha de uno.
    if (a.servicio_id === null && !(await confirmar({
      titulo: local`¿Quitar «${a.nombre}» de todo el salón?`,
      texto: local('Vale para todo el salón: si lo borras deja de ofrecerse en todos los servicios.'),
      accion: 'Quitar de todos',
      peligro: true,
    }))) return;
    if (IS_DEMO_MODE) { setErrorExtra('En la demo no se guarda.'); return; }
    const { error: e } = await supabase.from('service_addons').delete().eq('id', a.id);
    if (e) { setErrorExtra(errorDeExtra(e)); return; }
    setExtras((prev) => prev.filter((x) => x.id !== a.id));
  };

  // --- Variantes
  const abrirVariante = (v?: any) => {
    setEditandoVariante(v?.id ?? 'nuevo');
    setVariante({
      nombre: v?.nombre ?? '',
      precio: v ? String(v.precio) : '',
      activa: v?.duracion_activa_min ?? 30,
      espera: v?.duracion_espera_min ?? 0,
      extra: v?.duracion_activa_extra_min ?? 0,
    });
    setErrorVariante('');
  };
  const guardarVariante = async () => {
    const n = variante.nombre.trim();
    if (!n) return;
    if (IS_DEMO_MODE) { setErrorVariante('En la demo no se guarda.'); return; }
    const campos = {
      nombre: n,
      precio: aNumero(variante.precio),
      duracion_activa_min: Number(variante.activa) || 0,
      duracion_espera_min: Number(variante.espera) || 0,
      duracion_activa_extra_min: Number(variante.extra) || 0,
    };
    if (editandoVariante === 'nuevo') {
      const { data, error: e } = await supabase.from('service_variants')
        .insert({ ...campos, negocio_id: negocioId, servicio_id: servicio.id }).select().single();
      if (e || !data) { setErrorVariante(mensajeDeError(e)); return; }
      setVariantes((prev) => [...prev, data]);
    } else {
      const { error: e } = await supabase.from('service_variants').update(campos).eq('id', editandoVariante as string);
      if (e) { setErrorVariante(mensajeDeError(e)); return; }
      setVariantes((prev) => prev.map((x) => (x.id === editandoVariante ? { ...x, ...campos } : x)));
    }
    setEditandoVariante(null);
  };
  const borrarVariante = async (id: string) => {
    if (IS_DEMO_MODE) { setErrorVariante('En la demo no se guarda.'); return; }
    const { error: e } = await supabase.from('service_variants').delete().eq('id', id);
    if (e) { setErrorVariante(mensajeDeError(e)); return; }
    setVariantes((prev) => prev.filter((x) => x.id !== id));
  };

  // --- Precio por categoria profesional: se guarda al salir del campo
  const guardarPrecioCategoria = async (cat: string) => {
    if (IS_DEMO_MODE) return;
    const texto = (precios[cat] ?? '').trim();
    if ((texto || '') === (preciosBd[cat] != null ? String(preciosBd[cat]) : '')) return;
    if (!texto) {
      const { error: e } = await supabase.from('service_category_pricing').delete().eq('servicio_id', servicio.id!).eq('categoria', cat);
      if (e) { setError(mensajeDeError(e, 'No se ha podido guardar el precio.')); return; }
      setPreciosBd((prev) => { const n = { ...prev }; delete n[cat]; return n; });
      return;
    }
    const valor = aNumero(texto);
    const { error: e } = await supabase.from('service_category_pricing').upsert(
      { servicio_id: servicio.id, categoria: cat, precio: valor, negocio_id: negocioId },
      { onConflict: 'servicio_id,categoria' },
    );
    if (e) { setError(mensajeDeError(e, 'No se ha podido guardar el precio.')); return; }
    setPreciosBd((prev) => ({ ...prev, [cat]: valor }));
  };

  if (persona) {
    return (
      <PanelLateral
        titulo={servicio.nombre}
        onCerrar={onCerrar}
        pie={(
          <>
            {override || duracionProf
              ? <Btn variant="soft" onClick={() => { if (servicio.id) void onRestablecer(servicio.id); }}>Volver al catálogo</Btn>
              : <span />}
            <Btn variant="primary" disabled={guardando} onClick={() => { guardar().catch((e) => setError(mensajeDeError(e, 'No se ha podido guardar.'))); }}>
              {guardando ? 'Guardando…' : `Guardar para ${persona.nombre}`}
            </Btn>
          </>
        )}
      >
        <Mensaje>Solo para {persona.nombre}. El catálogo no cambia.</Mensaje>
        <FieldRow label="Lo hace" hint="Apagado, no se le ofrece este servicio.">
          <Toggle on={ovActivo} onChange={setOvActivo} />
        </FieldRow>
        <FieldRow label="Precio" hint={`En el catálogo, ${euros(servicio.precio)}.`}>
          <STextInput value={ovPrecio} onChange={setOvPrecio} width={110} />
        </FieldRow>
        <FieldRow label="Tiempo activo" hint={`En el catálogo, ${servicio.duracion_activa_min || 0} min.`}>
          <NumberInput value={ovActiva} onChange={setOvActiva} unit="min" step={5} min={0} max={600} />
        </FieldRow>
        <FieldRow label="Reposo" hint={`En el catálogo, ${servicio.duracion_espera_min || 0} min.`}>
          <NumberInput value={ovEspera} onChange={setOvEspera} unit="min" step={5} min={0} max={600} />
        </FieldRow>
        <FieldRow label="Tiempo activo después" hint={`En el catálogo, ${servicio.duracion_activa_extra_min || 0} min.`}>
          <NumberInput value={ovExtra} onChange={setOvExtra} unit="min" step={5} min={0} max={600} />
        </FieldRow>
      </PanelLateral>
    );
  }

  const conSenal = incluye('senales');

  return (
    <PanelLateral
      titulo={nuevo ? 'Nuevo servicio' : servicio.nombre}
      onCerrar={onCerrar}
      pie={(
        <>
          {nuevo
            ? <span />
            : <Btn variant="danger" onClick={() => { if (servicio.id) void onEliminar(servicio.id); }}>Eliminar</Btn>}
          <Btn variant="primary" disabled={guardando} onClick={() => { guardar().catch((e) => setError(mensajeDeError(e, 'No se ha podido guardar.'))); }}>
            {guardando ? 'Guardando…' : nuevo ? 'Crear servicio' : 'Guardar servicio'}
          </Btn>
        </>
      )}
    >
      {error ? <Mensaje tono="error">{error}</Mensaje> : null}

      <FieldRow label="Nombre" full><STextInput value={nombre} onChange={setNombre} placeholder="Corte y barba" /></FieldRow>
      <FieldRow label="Precio"><STextInput value={precio} onChange={setPrecio} placeholder="28" width={110} /></FieldRow>
      <FieldRow label="Tiempo" hint={fases.length > 1 ? 'Se reparte en las fases de abajo.' : undefined}>
        {fases.length === 1
          ? <NumberInput value={fases[0].min} onChange={(v) => setFases([{ ...fases[0], min: v === '' ? 0 : Number(v) }])} unit="min" step={5} min={1} max={300} />
          : <span style={{ fontSize: 15, color: 'var(--m-tinta-2)' }}>{desajuste && !tocada ? desajuste.cita : totalDeFases(fases)} min</span>}
      </FieldRow>
      <FieldRow label="Categoría">
        <SSelect
          width={200}
          value={categoriaId ?? ''}
          onChange={(v) => setCategoriaId(v || null)}
          options={[
            { value: '', label: 'Sin categoría' },
            ...categorias.map((c) => ({ value: c.id, label: c.nombre, dot: categoryColorHex(c.color) })),
          ]}
        />
      </FieldRow>
      <div style={{ padding: '4px 0 12px' }}>
        {creandoCategoria ? (
          <div>
            <STextInput value={nuevaCategoria} onChange={setNuevaCategoria} placeholder="Nombre de la categoría" />
            <div style={{ margin: '12px 0' }}><SelectorColor valor={colorCategoria} onCambiar={setColorCategoria} /></div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn variant="soft" size="sm" onClick={() => setCreandoCategoria(false)}>Cancelar</Btn>
              <Btn variant="primary" size="sm" disabled={!nuevaCategoria.trim()} onClick={() => { crearCategoria().catch((e) => setError(mensajeDeError(e, 'No se ha podido crear la categoría.'))); }}>Crear categoría</Btn>
            </div>
          </div>
        ) : (
          <Btn variant="soft" size="sm" icon="plus" onClick={() => setCreandoCategoria(true)}>Nueva categoría</Btn>
        )}
      </div>
      {!nuevo ? (
        <FieldRow label="Activo" hint="Apagado, no se ofrece al crear citas. Las pasadas no cambian.">
          <Toggle on={activo} onChange={setActivo} />
        </FieldRow>
      ) : null}

      <div style={{ height: 16 }} />

      {conFases || fases.length > 1 ? (
      <Plegable titulo="Fases y reposo" abierto={fases.length > 1}>
        {desajuste ? (
          <Mensaje tono="aviso">
            {tocada
              ? `Al guardar, la cita pasará de ${desajuste.cita} a ${totalDeFases(fases)} min.`
              : `La cita dura ${desajuste.cita} min, pero estas fases suman ${desajuste.fases}. La agenda encoge el trabajo para que quepa. Si cambias algo, la cita durará lo que sumen.`}
          </Mensaje>
        ) : null}
        <EditorFases fases={fases} onCambio={setFases} />
        <FieldRow label="Se puede acortar hasta" hint="Lo mínimo que acepta el organizador al reajustar el día. Con 0, no se acorta.">
          <NumberInput value={minima} onChange={setMinima} unit="min" step={5} min={0} max={600} />
        </FieldRow>
      </Plegable>
      ) : null}

      <Plegable titulo="Reserva y señal">
        <FieldRow label="Reservable online" hint="Sale en tu portal de reservas.">
          <Toggle on={online} onChange={setOnline} />
        </FieldRow>
        <FieldRow label="Antelación mínima" hint="Para este servicio. Con 0, vale la del portal.">
          <NumberInput value={antelacion} onChange={setAntelacion} unit="min" step={15} min={0} max={20160} />
        </FieldRow>
        <FieldRow label="Plazo para cancelar" hint={voz('Por debajo, se avisa a la clienta de tu política.', 'Por debajo, se avisa al cliente de tu política.')}>
          <NumberInput value={cancelacion} onChange={setCancelacion} unit="h" min={0} max={336} />
        </FieldRow>
        <FieldRow
          label="Pedir señal"
          hint={conSenal ? voz('La clienta paga una parte para reservar.', 'El cliente paga una parte para reservar.') : 'Pedir señal va con el plan Estudio.'}
          disabled={!conSenal}
        >
          <Toggle on={prepago} onChange={setPrepago} disabled={!conSenal} />
        </FieldRow>
        {!conSenal ? (
          <div style={{ padding: '4px 0 12px' }}><Btn variant="soft" size="sm" onClick={() => ir('plan')}>Ver los planes</Btn></div>
        ) : null}
        {prepago && conSenal ? (
          <>
            <FieldRow label="Porcentaje del precio"><STextInput value={prepagoPct} onChange={setPrepagoPct} placeholder="30" width={110} /></FieldRow>
            <FieldRow label="O una cantidad fija"><STextInput value={prepagoFijo} onChange={setPrepagoFijo} placeholder="20" width={110} /></FieldRow>
          </>
        ) : null}
        <FieldRow label="Lo hace a partir de" hint="La categoría mínima que usa el organizador al mover citas.">
          <SSelect
            width={190}
            value={categoriaMinima}
            onChange={setCategoriaMinima}
            options={[{ value: '', label: 'Cualquiera' }, ...CATEGORIAS_PROFESIONAL.map((c) => ({ value: c.value, label: c.label }))]}
          />
        </FieldRow>
      </Plegable>

      {!nuevo ? (
        <Plegable titulo="Extras" foco={foco} ids={['extras']}>
          <p className="sa-fila-ayuda" style={{ margin: '0 0 8px' }}>Suman precio, no tiempo en la agenda.</p>
          {errorExtra ? <Mensaje tono="error">{errorExtra}</Mensaje> : null}
          {extras.map((a) => (
            <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 48, borderBottom: '1px solid var(--m-linea)' }}>
              <button
                type="button"
                onClick={() => abrirExtra(a)}
                style={{ flex: 1, minWidth: 0, padding: '8px 0', border: 0, background: 'none', color: 'inherit', font: 'inherit', fontSize: 15, textAlign: 'left', cursor: 'pointer' }}
              >
                {a.nombre} <span style={{ color: 'var(--m-tinta-2)' }}>+{euros(a.precio)}</span>
              </button>
              {a.servicio_id === null ? <Badge>{local('Todo el salón')}</Badge> : null}
              {!a.activo ? <Badge>Apagado</Badge> : null}
              <IconBtn icon="trash" tone="danger" size={36} title={`Quitar ${a.nombre}`} onClick={() => { borrarExtra(a).catch((e) => setErrorExtra(mensajeDeError(e))); }} />
            </div>
          ))}
          {editandoExtra ? (
            <div style={{ padding: '12px 0' }}>
              <STextInput value={extraNombre} onChange={setExtraNombre} placeholder="Hidratación profunda" />
              <div style={{ margin: '8px 0' }}><STextInput value={extraPrecio} onChange={setExtraPrecio} placeholder="Precio" width={110} /></div>
              {editandoExtra === 'nuevo' ? (
                <div style={{ marginBottom: 8 }}>
                  <Segmented
                    value={extraAmbito}
                    onChange={setExtraAmbito}
                    options={[{ value: 'servicio', label: 'Solo este servicio' }, { value: 'salon', label: local('Todo el salón') }]}
                  />
                </div>
              ) : extras.find((x) => x.id === editandoExtra)?.servicio_id === null ? (
                <p className="sa-fila-ayuda" style={{ margin: '0 0 8px' }}>Lo que cambies aquí cambia en todos los servicios.</p>
              ) : null}
              <div style={{ display: 'flex', gap: 8 }}>
                <Btn variant="soft" size="sm" onClick={() => setEditandoExtra(null)}>Cancelar</Btn>
                <Btn variant="primary" size="sm" disabled={!extraNombre.trim()} onClick={() => { void guardarExtra(); }}>Guardar extra</Btn>
              </div>
            </div>
          ) : (
            <div style={{ paddingTop: 12 }}><Btn variant="soft" size="sm" icon="plus" onClick={() => abrirExtra()}>Nuevo extra</Btn></div>
          )}
        </Plegable>
      ) : null}

      {!nuevo ? (
        <Plegable titulo="Variantes" foco={foco} ids={['variantes']}>
          <p className="sa-fila-ayuda" style={{ margin: '0 0 4px' }}>Tipos de este servicio con su precio y su tiempo: melena corta, melena larga.</p>
          <p className="aj-nota pendiente" style={{ margin: '0 0 8px', padding: 0 }}>{AUN_NO}</p>
          {errorVariante ? <Mensaje tono="error">{errorVariante}</Mensaje> : null}
          {variantes.map((v) => (
            <div key={v.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 48, borderBottom: '1px solid var(--m-linea)' }}>
              <button
                type="button"
                onClick={() => abrirVariante(v)}
                style={{ flex: 1, minWidth: 0, padding: '8px 0', border: 0, background: 'none', color: 'inherit', font: 'inherit', fontSize: 15, textAlign: 'left', cursor: 'pointer' }}
              >
                {v.nombre}{' '}
                <span style={{ color: 'var(--m-tinta-2)' }}>
                  {v.duracion_activa_min + v.duracion_espera_min + v.duracion_activa_extra_min} min · {euros(v.precio)}
                </span>
              </button>
              <IconBtn icon="trash" tone="danger" size={36} title={`Quitar ${v.nombre}`} onClick={() => { void borrarVariante(v.id); }} />
            </div>
          ))}
          {editandoVariante ? (
            <div style={{ padding: '12px 0' }}>
              <STextInput value={variante.nombre} onChange={(n) => setVariante((p) => ({ ...p, nombre: n }))} placeholder="Melena larga" />
              <FieldRow label="Precio"><STextInput value={variante.precio} onChange={(n) => setVariante((p) => ({ ...p, precio: n }))} width={110} /></FieldRow>
              <FieldRow label="Tiempo activo"><NumberInput value={variante.activa} onChange={(n) => setVariante((p) => ({ ...p, activa: n }))} unit="min" step={5} max={600} /></FieldRow>
              <FieldRow label="Reposo"><NumberInput value={variante.espera} onChange={(n) => setVariante((p) => ({ ...p, espera: n }))} unit="min" step={5} max={600} /></FieldRow>
              <FieldRow label="Tiempo activo después"><NumberInput value={variante.extra} onChange={(n) => setVariante((p) => ({ ...p, extra: n }))} unit="min" step={5} max={600} /></FieldRow>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <Btn variant="soft" size="sm" onClick={() => setEditandoVariante(null)}>Cancelar</Btn>
                <Btn variant="primary" size="sm" disabled={!variante.nombre.trim()} onClick={() => { void guardarVariante(); }}>Guardar variante</Btn>
              </div>
            </div>
          ) : (
            <div style={{ paddingTop: 12 }}><Btn variant="soft" size="sm" icon="plus" onClick={() => abrirVariante()}>Nueva variante</Btn></div>
          )}
        </Plegable>
      ) : null}

      {!nuevo ? (
        <Plegable titulo="Precio por categoría profesional" foco={foco} ids={['precios_categoria']}>
          <p className="sa-fila-ayuda" style={{ margin: '0 0 4px' }}>Vacío, se usa el precio base.</p>
          <p className="aj-nota pendiente" style={{ margin: '0 0 8px', padding: 0 }}>{AUN_NO}</p>
          {CATEGORIAS_PROFESIONAL.map((c) => (
            <div key={c.value} onBlur={() => { void guardarPrecioCategoria(c.value); }}>
              <FieldRow label={c.label}>
                <STextInput
                  value={precios[c.value] ?? ''}
                  onChange={(n) => setPrecios((p) => ({ ...p, [c.value]: n }))}
                  placeholder={precio || '0'}
                  width={110}
                />
              </FieldRow>
            </div>
          ))}
        </Plegable>
      ) : null}

      <Plegable titulo="Foto y puesto">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0' }}>
          <div style={{ width: 64, height: 64, flexShrink: 0, overflow: 'hidden', borderRadius: 12, background: 'var(--m-superficie)' }}>
            {fotoUrl ? <img src={fotoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <BotonArchivo onArchivos={(a) => { void subirFoto(a); }} disabled={subiendo}>
              {subiendo ? 'Subiendo…' : fotoUrl ? 'Cambiar foto' : 'Subir foto'}
            </BotonArchivo>
            {fotoUrl && !subiendo ? <Btn variant="soft" size="sm" onClick={() => setFotoUrl(null)}>Quitar</Btn> : null}
          </div>
        </div>
        <p className="sa-fila-ayuda" style={{ margin: '0 0 8px' }}>Sale junto al servicio en tu portal. JPG o PNG, hasta 5 MB.</p>
        {errorFoto ? <Mensaje tono="error">{errorFoto}</Mensaje> : null}
        <FieldRow label="Puesto que ocupa" hint="Solo limita si tienes ese puesto dado de alta en Puestos.">
          <SSelect
            width={190}
            value={recursoTipo}
            onChange={(v) => setRecursoTipo(v as TipoRecurso | '')}
            options={[{ value: '', label: 'Ninguno' }, ...TIPOS_RECURSO.map((t) => ({ value: t, label: RECURSO_LABEL[t] }))]}
          />
        </FieldRow>
        {recursoTipo ? (
          <FieldRow label="Cuándo lo ocupa" hint="El lavacabezas se coge al salir del reposo; una cabina, de principio a fin." full>
            <Segmented
              value={recursoFase}
              onChange={(v) => setRecursoFase(v as FaseRecurso)}
              options={[{ value: 'final', label: 'Tras el reposo' }, { value: 'completa', label: 'Toda la cita' }]}
            />
          </FieldRow>
        ) : null}
      </Plegable>
    </PanelLateral>
  );
}
