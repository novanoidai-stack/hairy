// Bloqueos y ausencias de una persona: el mes, la lista, crear, editar y borrar.
// Los que se crean desde la agenda salen aqui porque usan la misma tabla. Las peticiones de Mi jornada
// se aprueban en Bandeja.
import { useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Aviso, Boton, Cargando, Dialogo, Enlace, Fila, Lista, Marca, Vacio } from '@/components/numeros/kit.web';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { agruparAusencias, etiquetaAusencia, motivoLimpio, pareceDiaCompleto, planBorrarUna, type FilaBloqueo, type GrupoAusencia } from '@/lib/equipo/ausencias';
import {
  aFecha, celdasDeMes, DIAS_LUNES_PRIMERO, finDeMes, INICIALES_DIA, inicioDeMes, mayuscula, numeroDia, sumarMeses, textoLargo, textoMes, textoRango, type Fecha,
} from '@/lib/equipo/fechas';
import { estadoDelDia, tramoCorto, tramoDelBloqueo, type DatosDia } from '@/lib/equipo/turnos';
import { leerBloqueos, type Persona } from './datosEquipo';
import { local } from '@/lib/negocio/local';

export const horaDeIso = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function textoGrupo(g: GrupoAusencia): string {
  const fechas = textoRango(g.desde, g.hasta);
  if (g.serie) return g.repeticion ? `${g.repeticion} · ${fechas.toLowerCase()}` : fechas;
  if (g.diaCompleto) return fechas;
  const b = g.filas[0];
  return `${fechas} · de ${horaDeIso(b.inicio)} a ${horaDeIso(b.fin)}`;
}

export function Mes({ mes, onMes, celda, onDia, seleccion }: {
  mes: Fecha;
  onMes: (f: Fecha) => void;
  celda: (f: Fecha) => string;
  onDia: (f: Fecha) => void;
  seleccion: (f: Fecha) => boolean;
}) {
  const hoy = aFecha(new Date());
  return (
    <div className="eq-bloque">
      <div className="eq-cal-cabeza">
        <button type="button" className="eq-flecha" aria-label="Mes anterior" onClick={() => onMes(sumarMeses(mes, -1))}><Ionicons color="currentColor" name="chevron-back" size={18} /></button>
        <span className="eq-cal-titulo">{mayuscula(textoMes(mes))}</span>
        <button type="button" className="eq-flecha" aria-label="Mes siguiente" onClick={() => onMes(sumarMeses(mes, 1))}><Ionicons color="currentColor" name="chevron-forward" size={18} /></button>
      </div>
      <div className="eq-cal">
        {DIAS_LUNES_PRIMERO.map((d) => <span key={d} className="eq-cal-dia">{INICIALES_DIA[d]}</span>)}
        {celdasDeMes(mes).map((f, i) => (f ? (
          <button
            key={f} type="button" className={`eq-cal-celda ${celda(f)} ${f === hoy ? 'hoy' : ''}`} aria-pressed={seleccion(f)}
            aria-label={textoLargo(f)} onClick={() => onDia(f)}
          >
            {numeroDia(f)}
          </button>
        ) : <span key={`h${i}`} />))}
      </div>
    </div>
  );
}

export function AusenciasPersona({ persona, negocioId, dia, version, onNueva, onAbrir }: {
  persona: Persona;
  negocioId: string;
  dia: Omit<DatosDia, 'bloqueos'>;
  version: number;
  onNueva: (fecha?: Fecha) => void;
  onAbrir: (g: GrupoAusencia) => void;
}) {
  const [mes, setMes] = useState(() => inicioDeMes(aFecha(new Date())));
  const [bloqueos, setBloqueos] = useState<FilaBloqueo[] | null>(null);
  const [error, setError] = useState('');
  const [sel, setSel] = useState<Fecha | null>(null);

  useEffect(() => {
    let vivo = true;
    setBloqueos(null);
    leerBloqueos(negocioId, inicioDeMes(mes), finDeMes(mes), persona.id)
      .then((b) => { if (vivo) { setBloqueos(b); setError(''); } })
      .catch((e) => { if (vivo) { setBloqueos([]); setError(mensajeDeError(e, 'No se pudieron cargar las ausencias.')); } });
    return () => { vivo = false; };
  }, [negocioId, persona.id, mes, version]);

  const datosDia = useMemo(() => ({ ...dia, bloqueos: bloqueos ?? [] }), [dia, bloqueos]);
  const clase = (f: Fecha) => {
    const e = estadoDelDia(persona, f, datosDia);
    if (e.clase === 'ausente') return 'ausente';
    if ((e.clase === 'trabaja' || e.clase === 'libra') && e.parciales.some((p) => p.pendiente)) return 'pendiente';
    return e.clase === 'trabaja' ? 'trabaja' : '';
  };
  const grupos = useMemo(() => agruparAusencias(bloqueos ?? []), [bloqueos]);

  const detalleDia = (f: Fecha) => {
    const e = estadoDelDia(persona, f, datosDia);
    const turnos = e.clase === 'trabaja' ? e.turnos.map(tramoCorto).join(' · ') : '';
    const suyos = (bloqueos ?? []).filter((b) => tramoDelBloqueo(b, f));
    return (
      <div className="eq-bloque">
        <div className="n-t15 n-fuerte">{mayuscula(textoLargo(f))}</div>
        <div className="n-t13 n-suave">
          {turnos ? `Turno ${turnos}` : suyos.length ? '' : 'Sin turno ni ausencias ese día.'}
          {suyos.map((b) => ` ${etiquetaAusencia(b.tipo)}${motivoLimpio(b) ? `: ${motivoLimpio(b)}` : ''}.`).join('')}
        </div>
        <div style={{ marginTop: 6 }}><Enlace onClick={() => onNueva(f)}>Añadir una ausencia este día</Enlace></div>
      </div>
    );
  };

  return (
    <>
      {error ? <div className="eq-bloque"><Aviso tono="error" texto={error} /></div> : null}
      <Mes mes={mes} onMes={(m) => { setMes(m); setSel(null); }} celda={clase} seleccion={(f) => f === sel} onDia={(f) => setSel((v) => (v === f ? null : f))} />
      {sel ? detalleDia(sel) : null}
      {bloqueos === null ? <Cargando lineas={2} /> : grupos.length === 0 ? (
        <p className="n-t13 n-suave">Sin ausencias este mes.</p>
      ) : (
        <Lista>
          {grupos.map((g) => (
            <Fila
              key={g.clave} titulo={etiquetaAusencia(g.tipo)} detalle={g.motivo ? `${textoGrupo(g)} · ${g.motivo}` : textoGrupo(g)}
              valor={g.pendiente ? <Marca tono="aviso">Sin aprobar</Marca> : undefined} onPress={() => onAbrir(g)} flecha
            />
          ))}
        </Lista>
      )}
      <div className="eq-acciones"><Boton tipo="secundario" icono="add" onClick={() => onNueva()}>Añadir ausencia</Boton></div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Detalle: lo que se puede hacer con una ausencia
// ---------------------------------------------------------------------------
export function DetalleAusencia({ grupo, negocioId, onEditar, onHecho, onBandeja }: {
  grupo: GrupoAusencia;
  negocioId: string;
  onEditar: (b: FilaBloqueo) => void;
  onHecho: (texto: string) => void;
  onBandeja: () => void;
}) {
  const [pregunta, setPregunta] = useState<null | { titulo: string; texto: string; hacer: () => Promise<void> }>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const dias = grupo.filas.length;

  const borrarFila = async (b: FilaBloqueo) => {
    const { data: hijas, error: e0 } = await supabase.from('bloqueos_profesional')
      .select('id, profesional_id, tipo, inicio, fin').eq('negocio_id', negocioId).eq('recurrencia_padre_id', b.id);
    if (e0) throw e0;
    const plan = planBorrarUna(b, (hijas ?? []) as FilaBloqueo[]);
    if (plan.promover) {
      const { error: e1 } = await supabase.from('bloqueos_profesional')
        .update({ recurrencia: plan.promover.recurrencia, recurrencia_padre_id: null }).eq('negocio_id', negocioId).eq('id', plan.promover.id);
      if (e1) throw e1;
      if (plan.reapuntar.length) {
        const { error: e2 } = await supabase.from('bloqueos_profesional')
          .update({ recurrencia_padre_id: plan.promover.id }).eq('negocio_id', negocioId).in('id', plan.reapuntar);
        if (e2) throw e2;
      }
    }
    const { error: e3 } = await supabase.from('bloqueos_profesional').delete().eq('negocio_id', negocioId).in('id', plan.borrar);
    if (e3) throw e3;
  };

  const borrarGrupo = async () => {
    const b = grupo.filas[0];
    if (grupo.serie) {
      const cabeza = b.recurrencia_padre_id ?? b.id;
      const { error: e } = await supabase.from('bloqueos_profesional').delete()
        .eq('negocio_id', negocioId).or(`id.eq.${cabeza},recurrencia_padre_id.eq.${cabeza}`);
      if (e) throw e;
      return;
    }
    const { error: e } = await supabase.from('bloqueos_profesional').delete().eq('negocio_id', negocioId).in('id', grupo.filas.map((f) => f.id));
    if (e) throw e;
  };

  const confirmar = async () => {
    if (!pregunta) return;
    setOcupado(true);
    setError('');
    try {
      await pregunta.hacer();
      setPregunta(null);
      onHecho('Ausencia eliminada.');
    } catch (e) {
      setPregunta(null);
      setError(mensajeDeError(e, 'No se pudo eliminar la ausencia.'));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <>
      <p className="n-t15" style={{ margin: '0 0 4px' }}>{textoGrupo(grupo)}</p>
      {grupo.motivo ? <p className="n-t13 n-suave" style={{ margin: '0 0 12px' }}>{grupo.motivo}</p> : null}
      {grupo.pendiente ? (
        <div className="eq-bloque">
          <Aviso tono="aviso" titulo="Petición sin aprobar" texto="Se decide en Bandeja." acciones={<Boton compacto onClick={onBandeja}>Revisar</Boton>} />
        </div>
      ) : null}
      {error ? <div className="eq-bloque"><Aviso tono="error" texto={error} /></div> : null}
      {dias > 1 ? (
        <div className="eq-bloque">
          <Lista>
            {grupo.filas.map((b) => (
              <Fila
                key={b.id} titulo={textoRango(aFecha(new Date(b.inicio)), aFecha(new Date(b.fin)))}
                detalle={pareceDiaCompleto(b) ? undefined : `De ${horaDeIso(b.inicio)} a ${horaDeIso(b.fin)}`}
                accion={<span className="eq-chips"><Boton tipo="quieto" compacto onClick={() => onEditar(b)}>Editar</Boton>
                  <Boton tipo="peligro" compacto onClick={() => setPregunta({ titulo: 'Eliminar este día', texto: 'Solo se quita este día. El resto se queda como está.', hacer: () => borrarFila(b) })}>Quitar</Boton></span>}
              />
            ))}
          </Lista>
        </div>
      ) : null}
      <div className="eq-acciones">
        {dias === 1 ? <Boton tipo="secundario" onClick={() => onEditar(grupo.filas[0])}>Editar</Boton> : null}
        {grupo.serie && dias === 1 ? (
          <Boton tipo="peligro" onClick={() => setPregunta({ titulo: 'Eliminar este día', texto: 'Solo se quita este día. La repetición sigue.', hacer: () => borrarFila(grupo.filas[0]) })}>Eliminar este día</Boton>
        ) : null}
        <Boton
          tipo="peligro"
          onClick={() => setPregunta({
            titulo: grupo.serie ? 'Eliminar toda la serie' : 'Eliminar ausencia',
            texto: grupo.serie ? 'Se quitan todos los días de esta repetición, también los que ya han pasado.' : 'La agenda vuelve a dejar reservar en estas horas.',
            hacer: borrarGrupo,
          })}
        >
          {grupo.serie ? 'Eliminar toda la serie' : dias > 1 ? `Eliminar los ${dias} días` : 'Eliminar'}
        </Boton>
      </div>
      {pregunta ? (
        <Dialogo titulo={pregunta.titulo} texto={pregunta.texto} confirmar="Eliminar" peligro ocupado={ocupado} onConfirmar={confirmar} onCancelar={() => setPregunta(null)} />
      ) : null}
    </>
  );
}

export function SinFicha() {
  return <Vacio titulo={local('No tienes ficha en este salón')}>Pide a quien gestiona el equipo que te la vincule.</Vacio>;
}
