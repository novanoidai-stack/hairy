// Catalogo del salon. La lista se mira y una fila se abre: lo demas vive en el inspector.
import { useRef, useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { categoryColorHex } from '@/lib/categoryColors';
import { euros } from '@/lib/ajustes/efectos';
import { Btn, ScopeChip, STextInput } from '@/components/ui/SettingsAtoms';
import { ModalTecnificarCatalogo } from '@/components/config/ModalTecnificarCatalogo';
import { SugerenciasServicios } from '@/components/config/SugerenciasServicios.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { FilaIr, Mensaje, Flotante } from '@/components/config/piezas.web';
import { HojaCategorias } from './HojaCategorias.web';
import {
  InspectorServicio, efectivoDe, type CategoriaServicio, type DuracionProf, type Override, type Servicio,
} from './InspectorServicio.web';
import { useModulo } from '@/lib/negocio/usePerfil';
import { local } from '@/lib/negocio/local';

// Estos ajustes viven dentro de cada servicio. El buscador lleva hasta aqui, y sin esta pista la
// persona se quedaria mirando una lista sin saber donde esta lo que ha buscado.
const DENTRO_DEL_SERVICIO: Record<string, string> = {
  extras: 'Los extras se ponen dentro de cada servicio: ábrelo y despliega «Extras».',
  variantes: 'Las variantes se ponen dentro de cada servicio: ábrelo y despliega «Variantes».',
  precios_categoria: 'Abre un servicio y despliega «Precio por categoría profesional».',
};

export function SeccionServicios() {
  const { negocioId, profesionales, esPropietario, avisar, confirmar, ir, foco } = useAjustes();
  const conFases = useModulo('fases');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [servicios, setServicios] = useState<Servicio[]>([]);
  const [categorias, setCategorias] = useState<CategoriaServicio[]>([]);
  const [overrides, setOverrides] = useState<Override[]>([]);
  const [duraciones, setDuraciones] = useState<DuracionProf[]>([]);
  const [variantes, setVariantes] = useState<Record<string, number>>({});
  const [personaId, setPersonaId] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [abierto, setAbierto] = useState<Servicio | null>(null);
  const focoAbierto = useRef<string | null>(null);
  const [verCategorias, setVerCategorias] = useState(false);
  const [verTecnificar, setVerTecnificar] = useState(false);

  const persona = useMemo(() => profesionales.find((p) => p.id === personaId) ?? null, [profesionales, personaId]);

  const cargar = useCallback(async () => {
    const ids = profesionales.map((p) => p.id);
    const sinFilas = Promise.resolve({ data: [] as never[], error: null });
    const [srv, cat, varia, ov, dur] = await Promise.all([
      supabase.from('servicios').select('*').eq('negocio_id', negocioId).order('nombre'),
      supabase.from('categorias_servicio').select('*').eq('negocio_id', negocioId).eq('activo', true).order('orden'),
      supabase.from('service_variants').select('servicio_id').eq('negocio_id', negocioId),
      ids.length ? supabase.from('professional_service_overrides').select('*').in('professional_id', ids) : sinFilas,
      ids.length ? supabase.from('duraciones_profesional').select('*').in('profesional_id', ids) : sinFilas,
    ]);
    const fallo = srv.error || cat.error || varia.error || ov.error || dur.error;
    if (fallo) {
      reportarError(fallo, { origen: 'app', tipo: 'operativo' });
      setError(mensajeDeError(fallo, 'No se ha podido cargar el catálogo.'));
    } else {
      setError('');
    }
    setServicios((srv.data ?? []) as Servicio[]);
    setCategorias((cat.data ?? []) as CategoriaServicio[]);
    setOverrides((ov.data ?? []) as Override[]);
    setDuraciones((dur.data ?? []) as DuracionProf[]);
    const cuenta: Record<string, number> = {};
    ((varia.data ?? []) as { servicio_id: string }[]).forEach((v) => { cuenta[v.servicio_id] = (cuenta[v.servicio_id] || 0) + 1; });
    setVariantes(cuenta);
    setCargando(false);
  }, [negocioId, profesionales]);

  useEffect(() => { void cargar(); }, [cargar]);

  // El buscador de la portada puede traer aqui un servicio concreto: se abre directamente.
  useEffect(() => {
    if (!foco?.startsWith('servicio:') || focoAbierto.current === foco) return;
    const encontrado = servicios.find((x) => x.id === foco.slice('servicio:'.length));
    if (!encontrado) return;
    focoAbierto.current = foco;
    setAbierto(encontrado);
  }, [foco, servicios]);

  const overrideDe = (servicioId?: string) => overrides.find((o) => o.professional_id === personaId && o.service_id === servicioId);
  const duracionDe = (servicioId?: string) => duraciones.find((d) => d.profesional_id === personaId && d.servicio_id === servicioId);

  const enDemo = () => {
    if (!IS_DEMO_MODE) return false;
    avisar('En la demo no se guarda');
    return true;
  };

  const guardarServicio = async (s: Servicio) => {
    if (enDemo()) { setAbierto(null); return; }
    const campos = {
      nombre: s.nombre,
      precio: s.precio,
      duracion_activa_min: s.duracion_activa_min,
      categoria_id: s.categoria_id ?? null,
      duracion_espera_min: s.duracion_espera_min || 0,
      duracion_activa_extra_min: s.duracion_activa_extra_min || 0,
      duracion_minima_min: s.duracion_minima_min ?? null,
      min_antelacion_min: s.min_antelacion_min || 0,
      activo: s.activo !== false,
      reservable_online: s.reservable_online ?? false,
      prepago_requerido: s.prepago_requerido ?? false,
      prepago_porcentaje: s.prepago_porcentaje ?? null,
      prepago_cantidad_fija: s.prepago_cantidad_fija ?? null,
      cancelacion_horas: s.cancelacion_horas ?? null,
      categoria_minima: s.categoria_minima ?? null,
      foto_url: s.foto_url ?? null,
      recurso_tipo: s.recurso_tipo ?? null,
      recurso_fase: s.recurso_fase ?? 'final',
      // undefined deja la columna como esta: un servicio al que no se le han tocado las fases.
      ...(s.fases !== undefined ? { fases: s.fases } : {}),
    };
    const { error: e } = s.id
      ? await supabase.from('servicios').update(campos).eq('id', s.id)
      : await supabase.from('servicios').insert({ ...campos, negocio_id: negocioId });
    if (e) { avisar(mensajeDeError(e, 'No se pudo guardar el servicio.')); return; }
    setAbierto(null);
    avisar('Guardado');
    await cargar();
  };

  const eliminarServicio = async (id: string) => {
    const s = servicios.find((x) => x.id === id);
    const nombre = s?.nombre || 'este servicio';
    const { count, error: e } = await supabase.from('citas').select('id', { count: 'exact', head: true }).eq('servicio_id', id);
    if (e) { avisar(mensajeDeError(e)); return; }
    // Con citas no se borra: el historial perderia el nombre de lo que se hizo.
    if (count && count > 0) {
      const ok = await confirmar({
        titulo: `¿Apagar «${nombre}»?`,
        texto: `Se usa en ${count} ${count === 1 ? 'cita' : 'citas'}, así que no se puede borrar. Dejará de ofrecerse y las citas pasadas seguirán mostrando su nombre.`,
        accion: 'Apagar servicio',
      });
      if (!ok || enDemo()) return;
      const { error: e2 } = await supabase.from('servicios').update({ activo: false }).eq('id', id);
      if (e2) { avisar(mensajeDeError(e2, 'No se pudo apagar el servicio.')); return; }
      setServicios((prev) => prev.map((x) => (x.id === id ? { ...x, activo: false } : x)));
      setAbierto(null);
      return;
    }
    const ok = await confirmar({
      titulo: `¿Eliminar «${nombre}»?`,
      texto: 'No se puede deshacer.',
      accion: 'Eliminar servicio',
      peligro: true,
    });
    if (!ok || enDemo()) return;
    const { error: e2 } = await supabase.from('servicios').delete().eq('id', id);
    if (e2) { avisar(mensajeDeError(e2, 'No se pudo eliminar el servicio.')); return; }
    setServicios((prev) => prev.filter((x) => x.id !== id));
    setAbierto(null);
  };

  // Un solo sitio para lo de una persona. Antes habia dos editores en dos tablas, y como el override
  // gana en `duracion_efectiva_profesional`, tocar el otro podia no hacer nada.
  const guardarOverride = async (servicioId: string, patch: Partial<Override>) => {
    if (!personaId) return;
    if (enDemo()) { setAbierto(null); return; }
    const { data, error: e } = await supabase
      .from('professional_service_overrides')
      .upsert({ professional_id: personaId, service_id: servicioId, ...patch }, { onConflict: 'professional_id,service_id' })
      .select()
      .single();
    if (e || !data) { avisar(mensajeDeError(e, 'No se pudo guardar.')); return; }
    setOverrides((prev) => [
      ...prev.filter((o) => !(o.professional_id === personaId && o.service_id === servicioId)),
      data as Override,
    ]);
    setAbierto(null);
    avisar('Guardado');
  };

  const restablecer = async (servicioId: string) => {
    if (!personaId) return;
    if (enDemo()) { setAbierto(null); return; }
    const [a, b] = await Promise.all([
      supabase.from('professional_service_overrides').delete().eq('professional_id', personaId).eq('service_id', servicioId),
      supabase.from('duraciones_profesional').delete().eq('profesional_id', personaId).eq('servicio_id', servicioId),
    ]);
    if (a.error || b.error) { avisar(mensajeDeError(a.error || b.error, 'No se pudo restablecer.')); return; }
    setOverrides((prev) => prev.filter((o) => !(o.professional_id === personaId && o.service_id === servicioId)));
    setDuraciones((prev) => prev.filter((d) => !(d.profesional_id === personaId && d.servicio_id === servicioId)));
    setAbierto(null);
  };

  const guardarCategoria = async (c: { id?: string; nombre: string; color: string; orden?: number; icono?: string }) => {
    if (enDemo()) return null;
    const { data, error: e } = c.id
      ? await supabase.from('categorias_servicio').update({ nombre: c.nombre, color: c.color, icono: c.icono }).eq('id', c.id).select().single()
      : await supabase.from('categorias_servicio')
        .insert({ negocio_id: negocioId, nombre: c.nombre, color: c.color, orden: c.orden ?? categorias.length, icono: c.icono || 'general' })
        .select().single();
    if (e || !data) { avisar(mensajeDeError(e, 'No se pudo guardar la categoría.')); return null; }
    const fila = data as CategoriaServicio;
    setCategorias((prev) => (c.id ? prev.map((x) => (x.id === fila.id ? fila : x)) : [...prev, fila]).sort((x, y) => x.orden - y.orden));
    return fila;
  };

  const reordenarCategorias = async (ids: string[]) => {
    if (enDemo()) return;
    setCategorias((prev) => {
      const porId = new Map(prev.map((c) => [c.id, c]));
      return ids.map((id, i) => ({ ...porId.get(id)!, orden: i }));
    });
    const resultados = await Promise.all(ids.map((id, i) => supabase.from('categorias_servicio').update({ orden: i }).eq('id', id)));
    const fallo = resultados.find((r) => r.error)?.error;
    if (fallo) avisar(mensajeDeError(fallo, 'No se pudo cambiar el orden.'));
  };

  const eliminarCategoria = async (id: string) => {
    const c = categorias.find((x) => x.id === id);
    const nombre = c?.nombre || 'esta categoría';
    const afectados = servicios.filter((s) => s.categoria_id === id).length;
    const ok = await confirmar({
      titulo: `¿Eliminar «${nombre}»?`,
      texto: afectados > 0
        ? `Tiene ${afectados} ${afectados === 1 ? 'servicio, que quedará' : 'servicios, que quedarán'} sin categoría.`
        : 'No tiene servicios.',
      accion: 'Eliminar categoría',
      peligro: true,
    });
    if (!ok || enDemo()) return;
    const { error: e } = await supabase.from('categorias_servicio').delete().eq('id', id);
    if (e) { avisar(mensajeDeError(e, 'No se pudo eliminar la categoría.')); return; }
    setCategorias((prev) => prev.filter((x) => x.id !== id));
    setServicios((prev) => prev.map((s) => (s.categoria_id === id ? { ...s, categoria_id: null } : s)));
  };

  const sinReposo = useMemo(
    () => servicios.filter((s) => s.activo !== false && !s.es_puntual && !(s.duracion_espera_min && s.duracion_espera_min > 0)).length,
    [servicios],
  );

  const grupos = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const nombreCategoria = new Map(categorias.map((c) => [c.id, c.nombre.toLowerCase()]));
    const visibles = q
      ? servicios.filter((s) => s.nombre.toLowerCase().includes(q) || (s.categoria_id && nombreCategoria.get(s.categoria_id)?.includes(q)))
      : servicios;
    const normales = visibles.filter((s) => !s.es_puntual);
    const lista: { clave: string; titulo: string; color: string | null; nota?: string; filas: Servicio[] }[] = categorias
      .map((c) => ({ clave: c.id, titulo: c.nombre, color: categoryColorHex(c.color), filas: normales.filter((s) => s.categoria_id === c.id) }))
      .filter((g) => g.filas.length > 0);
    const sueltos = normales.filter((s) => !s.categoria_id || !nombreCategoria.has(s.categoria_id));
    if (sueltos.length) lista.push({ clave: 'sin', titulo: 'Sin categoría', color: null, filas: sueltos });
    const puntuales = visibles.filter((s) => s.es_puntual);
    if (puntuales.length) {
      lista.push({
        clave: 'puntuales',
        titulo: 'Servicios puntuales',
        color: null,
        nota: 'Creados desde una cita para un caso concreto. No salen en el catálogo.',
        filas: puntuales,
      });
    }
    return lista;
  }, [servicios, categorias, busca]);

  if (cargando) return <Mensaje>Cargando el catálogo…</Mensaje>;

  return (
    <>
      {foco && DENTRO_DEL_SERVICIO[foco] ? (
        <div className="aj-ancla" data-ajuste={foco} style={{ padding: '8px 0' }}>
          <Mensaje>{DENTRO_DEL_SERVICIO[foco]}</Mensaje>
        </div>
      ) : null}
      {error ? <Mensaje tono="error">{error}</Mensaje> : null}

      {!persona ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <Btn variant="primary" icon="plus" onClick={() => setAbierto({ nombre: '', precio: 0, duracion_activa_min: 30, categoria_id: null })}>
            Nuevo servicio
          </Btn>
          <Btn variant="soft" onClick={() => ir('migracion_magica')}>Traer tu carta de otro programa</Btn>
        </div>
      ) : null}

      {profesionales.length > 0 ? (
        <div className="aj-ancla" data-ajuste="overrides" style={{ borderBottom: 0, marginBottom: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <ScopeChip label={local('Todo el salón')} active={personaId === null} onClick={() => setPersonaId(null)} />
            {profesionales.map((p) => (
              <ScopeChip
                key={p.id}
                label={p.nombre}
                active={personaId === p.id}
                badge={overrides.filter((o) => o.professional_id === p.id).length}
                onClick={() => setPersonaId(p.id)}
              />
            ))}
          </div>
        </div>
      ) : null}

      {persona ? <Mensaje>Lo que cambies aquí solo afecta a {persona.nombre}. El catálogo no cambia.</Mensaje> : null}

      <div style={{ marginBottom: 20 }}>
        <STextInput value={busca} onChange={setBusca} placeholder="Buscar servicio" leadingIcon="search" />
      </div>

      <div className="aj-ancla" data-ajuste="servicios_catalogo" style={{ borderBottom: 0 }}>
        {servicios.length === 0 ? (
          <Mensaje>Todavía no hay servicios. Crea el primero o tráelos de otro programa.</Mensaje>
        ) : grupos.length === 0 ? (
          <Mensaje>Ningún servicio se llama así.</Mensaje>
        ) : (
          grupos.map((g, i) => (
            <section key={g.clave} {...(i === 0 ? { 'data-demo-config': 'servicios' } : {})} style={{ marginBottom: 28 }}>
              <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 2px', fontSize: 17, fontWeight: 600, letterSpacing: '-.015em' }}>
                {g.color ? <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: g.color }} /> : null}
                {g.titulo}
              </h2>
              {g.nota ? <p className="sa-fila-ayuda" style={{ margin: '2px 0 6px' }}>{g.nota}</p> : null}
              {g.filas.map((s) => {
                const ov = overrideDe(s.id);
                const dp = duracionDe(s.id);
                const e = efectivoDe(s, persona ? ov : undefined, persona ? dp : undefined);
                const propio = Boolean(persona && (ov || dp));
                const cuantas = !persona && s.id ? variantes[s.id] : 0;
                return (
                  <FilaIr
                    key={s.id}
                    titulo={s.nombre}
                    sub={[
                      !e.activo ? (persona ? 'No lo hace' : 'Apagado') : null,
                      propio ? 'Tiene lo suyo' : null,
                      cuantas ? `${cuantas} ${cuantas === 1 ? 'variante' : 'variantes'}` : null,
                      e.activo && !persona && s.reservable_online === false ? 'No sale en el portal' : null,
                    ].filter(Boolean).join(' · ') || undefined}
                    valor={`${e.total} min · ${euros(Number(e.precio) || 0)}`}
                    onClick={() => setAbierto(s)}
                  />
                );
              })}
            </section>
          ))
        )}
      </div>

      {!persona ? (
        <div style={{ marginBottom: 40 }}>
          {esPropietario ? (
            <div className="aj-ancla" data-ajuste="categorias">
              <FilaIr titulo="Categorías" sub="Agrupan el catálogo en la agenda y en el portal." valor={String(categorias.length)} onClick={() => setVerCategorias(true)} />
            </div>
          ) : null}
          {conFases ? (
          <div className="aj-ancla" data-ajuste="tecnificar">
            <FilaIr
              titulo="Completar tiempos de reposo"
              sub="Propone las fases de cada servicio para poder dar citas en los reposos."
              valor={sinReposo > 0 ? `${sinReposo} sin reposo` : undefined}
              onClick={() => setVerTecnificar(true)}
            />
          </div>
          ) : null}
        </div>
      ) : null}

      {!persona ? <SugerenciasServicios negocioId={negocioId} services={servicios} /> : null}

      {abierto ? (
        <InspectorServicio
          servicio={abierto}
          categorias={categorias}
          persona={persona}
          override={overrideDe(abierto.id)}
          duracionProf={duracionDe(abierto.id)}
          onCerrar={() => setAbierto(null)}
          onGuardar={guardarServicio}
          onEliminar={eliminarServicio}
          onGuardarOverride={guardarOverride}
          onRestablecer={restablecer}
          onCrearCategoria={guardarCategoria}
        />
      ) : null}

      {verCategorias ? (
        <HojaCategorias
          categorias={categorias}
          servicios={servicios}
          onCerrar={() => setVerCategorias(false)}
          onGuardar={guardarCategoria}
          onEliminar={eliminarCategoria}
          onReordenar={reordenarCategorias}
        />
      ) : null}

      <Flotante>
        <ModalTecnificarCatalogo
          isOpen={verTecnificar}
          negocioId={negocioId}
          servicios={servicios as never}
          onClose={() => setVerTecnificar(false)}
          onApplied={cargar}
        />
      </Flotante>
    </>
  );
}
