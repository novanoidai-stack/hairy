// Puestos fisicos del salon: lavacabezas, cabinas, sillones y aparatos.
//
// Para que sirve: la agenda sabia si la profesional estaba libre, pero no si
// quedaba sitio donde sentar a la clienta. Con tres tintes saliendo del reposo a
// la vez y dos pilas, la tercera espera con el color pasado de tiempo.
//
// Dar de alta puestos es OPCIONAL. Mientras no haya ninguno, nada cambia: la
// agenda no avisa de nada. Se dice en pantalla para que nadie lo active a
// ciegas pensando que ya estaba funcionando.

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { mensajeDeError } from '@/lib/errores';
import { RECURSO_LABEL, TIPOS_RECURSO, type Recurso, type TipoRecurso } from '@/lib/recursos';
import {
  Section, FieldRow, NumberInput, STextInput, SSelect, Toggle, Badge, Btn, IconBtn,
} from '@/components/ui/SettingsAtoms';
import { Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';

const AYUDA_TIPO: Record<TipoRecurso, string> = {
  lavacabezas: 'Se ocupa al salir del reposo, en el lavado y el acabado.',
  cabina: 'Se ocupa toda la cita, de principio a fin.',
  sillon: 'Puesto de trabajo con espejo.',
  aparatologia: 'Laser, presoterapia, radiofrecuencia.',
};

type Borrador = { nombre: string; tipo: TipoRecurso; capacidad: number };

const BORRADOR_VACIO: Borrador = { nombre: '', tipo: 'lavacabezas', capacidad: 1 };

export function TabRecursos({ negocioId }: { negocioId: string }) {
  const { confirmar } = useAjustes();
  const { isMobile } = useResponsive();
  const [recursos, setRecursos] = useState<Recurso[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [borrador, setBorrador] = useState<Borrador>(BORRADOR_VACIO);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    const { data, error: err } = await supabase
      .from('recursos')
      .select('id, nombre, tipo, capacidad, activo')
      .order('tipo')
      .order('orden');
    if (err) setError(mensajeDeError(err));
    else setRecursos((data ?? []) as Recurso[]);
    setCargando(false);
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  const anadir = async () => {
    const nombre = borrador.nombre.trim() || RECURSO_LABEL[borrador.tipo];
    setGuardando(true);
    setError(null);
    const { error: err } = await supabase.from('recursos').insert({
      negocio_id: negocioId,
      nombre,
      tipo: borrador.tipo,
      capacidad: borrador.capacidad,
      orden: recursos.length,
    });
    setGuardando(false);
    if (err) { setError(mensajeDeError(err)); return; }
    setBorrador(BORRADOR_VACIO);
    void cargar();
  };

  const actualizar = async (id: string, cambios: Partial<Recurso>) => {
    // Optimista: el interruptor tiene que responder al dedo, no al servidor.
    setRecursos((prev) => prev.map((r) => (r.id === id ? { ...r, ...cambios } : r)));
    const { error: err } = await supabase.from('recursos').update(cambios).eq('id', id);
    if (err) { setError(mensajeDeError(err)); void cargar(); }
  };

  const borrar = async (id: string) => {
    const seguir = await confirmar({
      titulo: 'Quitar este puesto',
      texto: 'La agenda y el portal dejan de contar con él.',
      accion: 'Quitar',
      peligro: true,
    });
    if (!seguir) return;
    const { error: err } = await supabase.from('recursos').delete().eq('id', id);
    if (err) { setError(mensajeDeError(err)); return; }
    setRecursos((prev) => prev.filter((r) => r.id !== id));
  };

  const totalActivos = recursos.filter((r) => r.activo).length;

  return (
    <>
      <Section
        title="Tus puestos"
        desc="Cuántos lavacabezas, cabinas o sillones tienes. La agenda avisa cuando una hora concreta se queda sin sitio."
      >
        {error ? <Mensaje tono="error">{error}</Mensaje> : null}

        {!cargando && totalActivos === 0 && (
          <Mensaje>Todavía no tienes puestos, así que la agenda no controla el sitio.</Mensaje>
        )}

        {recursos.map((r) => (
          <div
            key={r.id}
            style={{
              display: 'flex', flexDirection: isMobile ? 'column' : 'row',
              alignItems: isMobile ? 'stretch' : 'center', gap: 10,
              padding: '12px 0', borderBottom: '1px solid var(--m-linea)',
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <STextInput
                value={r.nombre}
                onChange={(v) => actualizar(r.id, { nombre: v })}
                placeholder={RECURSO_LABEL[r.tipo]}
              />
            </div>
            <Badge tone="neutral">{RECURSO_LABEL[r.tipo]}</Badge>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 13, color: 'var(--m-tinta-2)' }}>Puestos</span>
              <NumberInput
                value={r.capacidad}
                onChange={(v) => actualizar(r.id, { capacidad: Math.max(1, Number(v) || 1) })}
                min={1}
                max={50}
                width={92}
              />
            </div>
            <Toggle
              on={r.activo}
              onChange={(v) => actualizar(r.id, { activo: v })}
              label="En uso"
            />
            <IconBtn icon="trash" tone="danger" title="Quitar" onClick={() => { borrar(r.id).catch((e) => setError(mensajeDeError(e))); }} />
          </div>
        ))}
      </Section>

      <Section title="Añadir un puesto" desc={AYUDA_TIPO[borrador.tipo]}>
        <FieldRow label="Tipo">
          <SSelect
            value={borrador.tipo}
            onChange={(v) => setBorrador((b) => ({ ...b, tipo: v as TipoRecurso }))}
            options={TIPOS_RECURSO.map((t) => ({ value: t, label: RECURSO_LABEL[t] }))}
          />
        </FieldRow>
        <FieldRow label="Nombre" hint="Si lo dejas vacío se llama como el tipo.">
          <STextInput
            value={borrador.nombre}
            onChange={(v) => setBorrador((b) => ({ ...b, nombre: v }))}
            placeholder={RECURSO_LABEL[borrador.tipo]}
          />
        </FieldRow>
        <FieldRow label="Cuántos" hint="Puestos idénticos que puedes usar a la vez.">
          <NumberInput
            value={borrador.capacidad}
            onChange={(v) => setBorrador((b) => ({ ...b, capacidad: Math.max(1, Number(v) || 1) }))}
            min={1}
            max={50}
            width={110}
          />
        </FieldRow>
        <div style={{ height: 12 }} />
        <Btn variant="primary" icon="plus" onClick={anadir} disabled={guardando}>
          {guardando ? 'Añadiendo...' : 'Añadir puesto'}
        </Btn>
      </Section>
    </>
  );
}
