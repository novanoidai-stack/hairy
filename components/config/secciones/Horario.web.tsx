// Horario de apertura y cierres. Se guarda solo, pero nunca un dia a medias: una hora de cierre
// anterior a la de apertura dejaria el portal sin huecos sin que nadie sepa por que.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Btn, IconBtn, SSelect, STextInput, Section, TimeInput, Toggle } from '@/components/ui/SettingsAtoms';
import { Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { ajusteDe } from '@/lib/ajustes/registro';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { problemaDelDia, resumenHorario, type DiaHorario } from '@/lib/ajustes/horario';

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const SEMANA = [0, 1, 2, 3, 4, 5, 6];

const dia = (abierto: boolean, apertura: string, cierre: string, pausa_inicio = '', pausa_fin = ''): DiaHorario =>
  ({ abierto, apertura, cierre, pausa_inicio, pausa_fin });

const INICIAL: Record<number, DiaHorario> = {
  0: dia(true, '09:00', '20:00'), 1: dia(true, '09:00', '20:00'), 2: dia(true, '09:00', '20:00'),
  3: dia(true, '09:00', '20:00'), 4: dia(true, '09:00', '20:00'), 5: dia(true, '09:00', '15:00'),
  6: dia(false, '10:00', '14:00'),
};

const PLANTILLAS: Record<string, Record<number, DiaHorario>> = {
  'l-v': {
    ...Object.fromEntries([0, 1, 2, 3, 4].map((i) => [i, dia(true, '09:00', '20:00', '14:00', '16:00')])),
    5: dia(false, '10:00', '14:00'), 6: dia(false, '10:00', '14:00'),
  },
  'l-s': {
    ...Object.fromEntries([0, 1, 2, 3, 4].map((i) => [i, dia(true, '09:00', '20:00')])),
    5: dia(true, '09:00', '15:00'), 6: dia(false, '10:00', '14:00'),
  },
};

interface Cierre { id: string; fecha: string; motivo: string | null }

export function SeccionHorario() {
  const { negocioId, avisar } = useAjustes();
  const [dias, setDias] = useState<Record<number, DiaHorario>>(INICIAL);
  const [cargado, setCargado] = useState(false);
  const [conPausa, setConPausa] = useState<Record<number, boolean>>({});
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const { data, error } = await supabase.from('negocio_horarios').select('*').eq('negocio_id', negocioId);
      if (!vivo) return;
      if (error) reportarError(error, { origen: 'app', tipo: 'operativo' });
      if (data?.length) {
        const mapa = { ...INICIAL };
        data.forEach((r: any) => {
          mapa[r.dia_semana] = {
            abierto: r.abierto,
            apertura: (r.apertura || '09:00').slice(0, 5),
            cierre: (r.cierre || '20:00').slice(0, 5),
            pausa_inicio: (r.pausa_inicio || '').slice(0, 5),
            pausa_fin: (r.pausa_fin || '').slice(0, 5),
          };
        });
        setDias(mapa);
      }
      setCargado(true);
    })();
    return () => { vivo = false; };
  }, [negocioId]);

  const problemas = useMemo(() => SEMANA.map((i) => problemaDelDia(dias[i])), [dias]);

  const guardar = useCallback((siguiente: Record<number, DiaHorario>) => {
    if (reloj.current) clearTimeout(reloj.current);
    if (SEMANA.some((i) => problemaDelDia(siguiente[i]))) return;
    reloj.current = setTimeout(async () => {
      if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
      const filas = SEMANA.map((i) => ({
        negocio_id: negocioId,
        dia_semana: i,
        abierto: siguiente[i].abierto,
        apertura: siguiente[i].apertura || null,
        cierre: siguiente[i].cierre || null,
        pausa_inicio: siguiente[i].pausa_inicio || null,
        pausa_fin: siguiente[i].pausa_fin || null,
      }));
      const { error } = await supabase.from('negocio_horarios').upsert(filas, { onConflict: 'negocio_id,dia_semana' });
      if (error) {
        reportarError(error, { origen: 'app', tipo: 'operativo' });
        avisar(mensajeDeError(error, 'No se ha podido guardar el horario.'));
      } else avisar('Guardado');
    }, 500);
  }, [negocioId, avisar]);

  const cambiar = (siguiente: Record<number, DiaHorario>) => { setDias(siguiente); guardar(siguiente); };
  const ponerDia = (i: number, cambios: Partial<DiaHorario>) => cambiar({ ...dias, [i]: { ...dias[i], ...cambios } });
  const copiarATodos = (origen: number) => {
    const d = dias[origen];
    cambiar(Object.fromEntries(SEMANA.map((i) => [i, { ...dias[i], apertura: d.apertura, cierre: d.cierre, pausa_inicio: d.pausa_inicio, pausa_fin: d.pausa_fin }])));
    avisar('Copiado al resto de la semana');
  };
  const quitarPausa = (i: number) => {
    setConPausa((p) => ({ ...p, [i]: false }));
    ponerDia(i, { pausa_inicio: '', pausa_fin: '' });
  };

  const ayuda = ajusteDe('horario');

  return (
    <>
      <div data-ajuste="horario" className="aj-ancla" style={{ borderBottom: 0 }}>
        <Section
          title={ayuda?.etiqueta ?? 'Horario'}
          desc={ayuda?.ayuda}
          action={
            <SSelect
              width={200}
              value=""
              placeholder="Usar una plantilla"
              onChange={(v) => cambiar(PLANTILLAS[v])}
              options={[
                { value: 'l-v', label: 'L-V, cierra a mediodía' },
                { value: 'l-s', label: 'L-V seguido, sábado corto' },
              ]}
            />
          }
        >
          <div>
            {SEMANA.map((i) => {
              const d = dias[i];
              const verPausa = conPausa[i] || Boolean(d.pausa_inicio || d.pausa_fin);
              return (
                <div key={i} className="aj-dia">
                  <div className="aj-dia-nombre">
                    <Toggle on={d.abierto} onChange={(v) => ponerDia(i, { abierto: v })} label={undefined} />
                    <span style={{ color: d.abierto ? 'var(--m-tinta)' : 'var(--m-tinta-2)' }}>{DIAS[i]}</span>
                  </div>
                  {d.abierto ? (
                    <div className="aj-dia-horas">
                      <span className="aj-dia-tramo">
                        <TimeInput value={d.apertura} onChange={(v) => ponerDia(i, { apertura: v })} />
                        <span>a</span>
                        <TimeInput value={d.cierre} onChange={(v) => ponerDia(i, { cierre: v })} />
                      </span>
                      {verPausa ? (
                        <span className="aj-dia-tramo">
                          <span>Cierra de</span>
                          <TimeInput value={d.pausa_inicio} onChange={(v) => ponerDia(i, { pausa_inicio: v })} />
                          <span>a</span>
                          <TimeInput value={d.pausa_fin} onChange={(v) => ponerDia(i, { pausa_fin: v })} />
                          <IconBtn icon="x" size={30} title="Quitar el cierre de mediodía" onClick={() => quitarPausa(i)} />
                        </span>
                      ) : (
                        <button type="button" className="aj-enlace" onClick={() => setConPausa((p) => ({ ...p, [i]: true }))}>
                          Cierre de mediodía
                        </button>
                      )}
                      <span style={{ marginLeft: 'auto' }}>
                        <IconBtn icon="copy" size={30} title="Copiar al resto de la semana" onClick={() => copiarATodos(i)} />
                      </span>
                    </div>
                  ) : (
                    <span style={{ fontSize: 15, color: 'var(--m-tinta-2)' }}>Cerrado</span>
                  )}
                  {problemas[i] ? <span style={{ flexBasis: '100%', fontSize: 13, color: 'var(--m-error)' }}>{problemas[i]}</span> : null}
                </div>
              );
            })}
          </div>
          {cargado ? <p className="aj-nota" style={{ margin: 0, padding: '12px 0 0' }}>{resumenHorario(dias)}.</p> : null}
        </Section>
      </div>
      <Cierres />
    </>
  );
}

function Cierres() {
  const { negocioId, avisar, confirmar } = useAjustes();
  const [cierres, setCierres] = useState<Cierre[]>([]);
  const [cargando, setCargando] = useState(true);
  const [fecha, setFecha] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const hoy = new Date().toISOString().slice(0, 10);

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.from('cierres_negocio').select('id, fecha, motivo')
      .eq('negocio_id', negocioId).gte('fecha', new Date().toISOString().slice(0, 10)).order('fecha');
    if (e) reportarError(e, { origen: 'app', tipo: 'operativo' });
    setCierres((data as Cierre[]) ?? []);
    setCargando(false);
  }, [negocioId]);

  useEffect(() => { void cargar(); }, [cargar]);

  const anadir = async () => {
    setError('');
    if (!fecha) return;
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    setGuardando(true);
    const { error: e } = await supabase.from('cierres_negocio').insert({ negocio_id: negocioId, fecha, motivo: motivo.trim() || null });
    setGuardando(false);
    if (e) { setError(e.code === '23505' ? 'Ese día ya está cerrado.' : mensajeDeError(e, 'No se ha podido guardar.')); return; }
    setFecha(''); setMotivo('');
    void cargar();
  };

  const quitar = async (c: Cierre) => {
    const ok = await confirmar({ titulo: 'Abrir ese día', texto: 'El portal volverá a ofrecer huecos ese día.', accion: 'Quitar el cierre' });
    if (!ok) return;
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    const { error: e } = await supabase.from('cierres_negocio').delete().eq('id', c.id);
    if (e) { setError(mensajeDeError(e, 'No se ha podido quitar.')); return; }
    setCierres((lista) => lista.filter((x) => x.id !== c.id));
  };

  const legible = (f: string) => {
    const d = new Date(`${f}T00:00:00`);
    if (Number.isNaN(d.getTime())) return f;
    const texto = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  };
  const ayuda = ajusteDe('cierres');

  return (
    <div data-ajuste="cierres" className="aj-ancla" style={{ borderBottom: 0 }}>
      <Section title={ayuda?.etiqueta ?? 'Cierres'} desc={ayuda?.ayuda}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 0 12px' }}>
          <div className="sa-caja sa-campo" style={{ width: 170 }}>
            <input type="date" aria-label="Fecha del cierre" value={fecha} min={hoy} onChange={(e) => setFecha(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 180px', minWidth: 0 }}>
            <STextInput value={motivo} onChange={setMotivo} placeholder="Motivo, si quieres" />
          </div>
          <Btn variant="soft" onClick={anadir} disabled={!fecha || guardando}>{guardando ? 'Guardando…' : 'Cerrar ese día'}</Btn>
        </div>
        {error ? <Mensaje tono="error">{error}</Mensaje> : null}
        {cargando ? null : cierres.length === 0 ? (
          <Mensaje>No tienes cierres próximos.</Mensaje>
        ) : cierres.map((c) => (
          <div key={c.id} className="sa-fila">
            <div style={{ minWidth: 0 }}>
              <span className="sa-fila-etiqueta">{legible(c.fecha)}</span>
              {c.motivo ? <p className="sa-fila-ayuda">{c.motivo}</p> : null}
            </div>
            <div className="sa-fila-control"><IconBtn icon="trash" size={34} title="Quitar el cierre" onClick={() => { quitar(c).catch((e) => setError(mensajeDeError(e, 'No se ha podido quitar.'))); }} /></div>
          </div>
        ))}
      </Section>
    </div>
  );
}
