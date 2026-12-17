// Reserva de grupo: bodas y eventos. Se dice a que hora tienen que estar listas todas
// y se cuenta hacia atras. Mismo marco que el inspector: la agenda sigue a la vista
// para ver quien esta libre mientras se monta el grupo.
import { useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useCalendarRefresh } from '@/lib/calendarContext';
import { mensajeDeError } from '@/lib/errores';
import { errorDeGrupo, horarioIntegrante } from '@/lib/agenda/grupo';
import { comprobarColocacion } from '@/lib/agenda/operacionesCita';
import { fechaConHora, hhmm, marcasDesde } from '@/lib/agenda/reglasCita';
import { leerNegocioConfig } from '@/lib/datos/configuracionSalon';
import { modoSolapamiento } from '@/lib/agenda/solapamiento';
import { AvisosAgendaPanel } from '../AvisosAgendaPanel.web';
import { Aviso, Boton, IconoCerrar, PanelLateral } from '../cita/controles.web';
import { voz } from '@/lib/negocio/voz';

interface Integrante {
  id: number;
  nombre: string;
  cliente_id: string;
  clienteTexto: string;
  servicio_id: string;
  servicioTexto: string;
  profesional_id: string;
  duracion_min: number;
  desfase_antes_fin_min: number;
}

interface Props {
  negocioId: string;
  profesionales: Array<{ id: string; nombre: string }>;
  servicios: Array<{
    id: string;
    nombre: string;
    precio: number;
    duracion_activa_min?: number | null;
    duracion_espera_min?: number | null;
    duracion_activa_extra_min?: number | null;
  }>;
  clientes: Array<{ id: string; nombre: string; telefono?: string }>;
  selectedDate: Date;
  onClose: () => void;
  onSaved: (grupoId: string) => void;
}

const duracionDe = (s?: Props['servicios'][number]) =>
  (s?.duracion_activa_min || 0) + (s?.duracion_espera_min || 0) + (s?.duracion_activa_extra_min || 0) || 45;

let siguiente = 1;
const nuevo = (nombre: string, profesionalId: string, desfase: number): Integrante => ({
  id: siguiente++,
  nombre,
  cliente_id: '',
  clienteTexto: '',
  servicio_id: '',
  servicioTexto: '',
  profesional_id: profesionalId,
  duracion_min: 45,
  desfase_antes_fin_min: desfase,
});

export function ReservaGrupoModal({ negocioId, profesionales, servicios, clientes, selectedDate, onClose, onSaved }: Props) {
  const { triggerRefresh } = useCalendarRefresh();
  const [nombre, setNombre] = useState('');
  const [hora, setHora] = useState('13:00');
  const [senal, setSenal] = useState('');
  const [contacto, setContacto] = useState('');
  const [telefono, setTelefono] = useState('');
  const [personas, setPersonas] = useState<Integrante[]>(() => [
    nuevo('', profesionales[0]?.id ?? '', 0),
    nuevo('', profesionales[1]?.id ?? profesionales[0]?.id ?? '', 15),
  ]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [puerta, setPuerta] = useState<{ rechazos: string[]; avisos: string[] } | null>(null);

  const finObjetivo = useMemo(() => fechaConHora(selectedDate, hora || '13:00'), [selectedDate, hora]);
  const cambiar = (id: number, c: Partial<Integrante>) =>
    setPersonas((l) => l.map((p) => (p.id === id ? { ...p, ...c } : p)));

  const elegirServicio = (p: Integrante, texto: string) => {
    const s = servicios.find((x) => x.nombre === texto);
    cambiar(p.id, { servicioTexto: texto, servicio_id: s?.id ?? '', ...(s ? { duracion_min: duracionDe(s) } : {}) });
  };

  const elegirClienta = (p: Integrante, texto: string) => {
    const c = clientes.find((x) => x.nombre === texto);
    cambiar(p.id, { clienteTexto: texto, cliente_id: c?.id ?? '', ...(c && !p.nombre.trim() ? { nombre: c.nombre } : {}) });
  };

  const guardar = async (forzar: boolean) => {
    const problema = errorDeGrupo(nombre, personas);
    if (problema) {
      setError(problema);
      return;
    }
    setGuardando(true);
    setError('');
    setPuerta(null);
    try {
      const modo = modoSolapamiento(await leerNegocioConfig(negocioId));
      const comprobaciones = await Promise.all(
        personas.map((p, i) => {
          const { inicio } = horarioIntegrante(p, finObjetivo);
          return comprobarColocacion({
            negocioId,
            marcas: marcasDesde(inicio, { activo: p.duracion_min, espera: 0, activo2: 0 }),
            profesionalId: p.profesional_id,
            nombreProf: profesionales.find((x) => x.id === p.profesional_id)?.nombre ?? 'El profesional',
            modo,
            horario: true,
            sufijo: ` (${p.nombre.trim() || `persona ${i + 1}`})`,
          });
        }),
      );
      const rechazos = comprobaciones.flatMap((r) => r.rechazos);
      const avisos = [...new Set(comprobaciones.flatMap((r) => r.avisos))];
      if (rechazos.length > 0 || (avisos.length > 0 && !forzar)) {
        setPuerta({ rechazos, avisos });
        return;
      }
      const { data, error: e } = await supabase.rpc('crear_reserva_grupo_hacia_atras', {
        p_nombre: nombre.trim(),
        p_hora_fin_objetivo: finObjetivo.toISOString(),
        p_senal_cents: Math.round(parseFloat((senal || '0').replace(',', '.')) * 100) || 0,
        p_contacto_nombre: contacto.trim() || null,
        p_contacto_telefono: telefono.trim() || null,
        p_lineas: personas.map((p) => ({
          nombre: p.nombre,
          cliente_id: p.cliente_id || null,
          servicio_id: p.servicio_id,
          profesional_id: p.profesional_id,
          duracion_min: p.duracion_min,
          desfase_antes_fin_min: p.desfase_antes_fin_min,
        })) as never,
      });
      if (e) throw e;
      const r = data as { ok?: boolean; error?: string; grupo_id?: string } | null;
      if (!r?.ok || !r.grupo_id) throw new Error(r?.error || 'No se pudo crear la reserva de grupo.');
      triggerRefresh();
      onSaved(r.grupo_id);
      onClose();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo crear la reserva de grupo.'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <PanelLateral etiqueta="Reserva de grupo" ancho={480} onCerrar={onClose}>
      <div className="ci-barra-sup">
        <span className="ci-barra-sup-titulo">Reserva de grupo</span>
        <button type="button" className="ci-icono" aria-label="Cerrar" onClick={onClose}><IconoCerrar /></button>
      </div>
      <div className="ci-cuerpo">
        <p className="ci-pagina-texto">Di a qué hora tienen que estar listas. Mecha cuenta hacia atrás.</p>
        <datalist id="grupo-servicios">{servicios.map((s) => <option key={s.id} value={s.nombre} />)}</datalist>
        <datalist id="grupo-clientas">{clientes.map((c) => <option key={c.id} value={c.nombre} />)}</datalist>
        <label>
          <span className="ci-et">Nombre del grupo</span>
          <input className="ci-campo" autoFocus value={nombre} placeholder="Boda de Marta" onChange={(e) => setNombre(e.target.value)} />
        </label>
        <div className="ci-rejilla-2">
          <label>
            <span className="ci-et">Listas a las</span>
            <input className="ci-campo" type="time" step={300} value={hora} onChange={(e) => setHora(e.target.value)} />
          </label>
          <label>
            <span className="ci-et">Señal acordada (€)</span>
            <input className="ci-campo" inputMode="decimal" value={senal} placeholder="Opcional" onChange={(e) => setSenal(e.target.value)} />
          </label>
          <label>
            <span className="ci-et">Contacto</span>
            <input className="ci-campo" value={contacto} placeholder="Opcional" onChange={(e) => setContacto(e.target.value)} />
          </label>
          <label>
            <span className="ci-et">Teléfono</span>
            <input className="ci-campo" type="tel" value={telefono} placeholder="Opcional" onChange={(e) => setTelefono(e.target.value)} />
          </label>
        </div>

        {personas.map((p, i) => {
          const h = horarioIntegrante(p, finObjetivo);
          return (
            <div className="ci-seccion" key={p.id} style={{ marginTop: 16, paddingTop: 4 }}>
              <div className="ci-fase-cab" style={{ alignItems: 'center' }}>
                <span className="ci-fase-hora">{hhmm(h.inicio)}–{hhmm(h.fin)}</span>
                {personas.length > 1 && (
                  <button type="button" className="ci-quitar" aria-label={`Quitar a ${p.nombre || `la persona ${i + 1}`}`} onClick={() => setPersonas((l) => l.filter((x) => x.id !== p.id))}>
                    <IconoCerrar />
                  </button>
                )}
              </div>
              <div className="ci-rejilla-2">
                <label>
                  <span className="ci-et">Quién</span>
                  <input className="ci-campo" value={p.nombre} placeholder={i === 0 ? 'Novia' : 'Madrina'} onChange={(e) => cambiar(p.id, { nombre: e.target.value })} />
                </label>
                <label>
                  <span className="ci-et">Ficha (opcional)</span>
                  <input className="ci-campo" list="grupo-clientas" value={p.clienteTexto} placeholder={voz('Buscar clienta', 'Buscar cliente')} onChange={(e) => elegirClienta(p, e.target.value)} />
                </label>
                <label>
                  <span className="ci-et">Servicio</span>
                  <input className="ci-campo" list="grupo-servicios" value={p.servicioTexto} placeholder="Buscar servicio" onChange={(e) => elegirServicio(p, e.target.value)} />
                </label>
                <label>
                  <span className="ci-et">Con</span>
                  <select className="ci-campo" value={p.profesional_id} onChange={(e) => cambiar(p.id, { profesional_id: e.target.value })}>
                    {profesionales.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
                  </select>
                </label>
                <label>
                  <span className="ci-et">Minutos</span>
                  <input className="ci-campo" inputMode="numeric" value={p.duracion_min || ''} onChange={(e) => cambiar(p.id, { duracion_min: parseInt(e.target.value.replace(/\D/g, ''), 10) || 0 })} />
                </label>
                <label>
                  <span className="ci-et">Lista antes (min)</span>
                  <input className="ci-campo" inputMode="numeric" value={p.desfase_antes_fin_min || ''} placeholder="0" onChange={(e) => cambiar(p.id, { desfase_antes_fin_min: parseInt(e.target.value.replace(/\D/g, ''), 10) || 0 })} />
                </label>
              </div>
            </div>
          );
        })}
        <div style={{ marginTop: 12 }}>
          <button type="button" className="ci-chip" onClick={() => setPersonas((l) => [...l, nuevo('', profesionales[0]?.id ?? '', 20)])}>Añadir persona</button>
        </div>
        {puerta && (
          <AvisosAgendaPanel rechazos={puerta.rechazos} avisos={puerta.avisos} etiquetaForzar="Crear igualmente" onCancelar={() => setPuerta(null)} onForzar={() => guardar(true)} />
        )}
        {error && <Aviso tono="error">{error}</Aviso>}
      </div>
      <div className="ci-pie">
        <Boton variante="principal" cargando={guardando} onClick={() => guardar(false)}>
          {guardando ? 'Planificando…' : `Crear ${personas.length} citas`}
        </Boton>
      </div>
    </PanelLateral>
  );
}
