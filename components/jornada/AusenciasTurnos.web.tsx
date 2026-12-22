// Ausencias y cambios de turno de quien mira Mi jornada. Solo lo suyo: la gestion de todo el
// salon vive en Equipo. Carga sus datos: no hace falta verlos para fichar.
import { useCallback, useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  Area, Boton, Campo, Dialogo, Entrada, Hoja, Lista, Fila, Marca, Pliegue, Seccion, Selector, Vacio,
} from '@/components/numeros/kit.web';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { local } from '@/lib/negocio/local';

type Ausencia = { id: string; inicio: string; fin: string; tipo: string; motivo: string | null };
type Intercambio = {
  id: string; estado: string; motivo: string | null;
  solicitante_nombre: string; companero_nombre: string;
  fecha_solicitante: string; fecha_companero: string;
  es_companero?: boolean; es_gestor?: boolean; es_solicitante?: boolean;
};
type Persona = { id: string; nombre: string };

const TIPO_AUSENCIA: Record<string, string> = {
  vacaciones: 'Vacaciones', baja: 'Baja médica', formacion: 'Formación', descanso: 'Descanso', reunion: 'Reunión', otro: 'Otro bloqueo',
};
const ESTADO_TURNO: Record<string, { texto: string; tono?: 'aviso' | 'bien' | 'error' }> = {
  pendiente_companero: { texto: 'Esperando a tu compañero', tono: 'aviso' },
  pendiente_gestor: { texto: 'Esperando aprobación', tono: 'aviso' },
  aprobado: { texto: 'Aprobado', tono: 'bien' },
  rechazado: { texto: 'Rechazado', tono: 'error' },
  cancelado: { texto: 'Cancelado' },
};

const PENDIENTE = '[PENDIENTE]';
const fechaCorta = (iso: string) => format(parseISO(iso), 'd MMM', { locale: es });
const fechaLarga = (iso: string) => format(parseISO(iso), 'd MMM yyyy', { locale: es });

export function AusenciasTurnos({ negocioId, profesionalId, onAviso }: {
  negocioId: string;
  /** null: la cuenta no tiene ficha. Puede ver los cambios de turno pero no pedir nada. */
  profesionalId: string | null;
  onAviso: (texto: string, error?: boolean) => void;
}) {
  const [ausencias, setAusencias] = useState<Ausencia[]>([]);
  const [turnos, setTurnos] = useState<Intercambio[]>([]);
  const [equipo, setEquipo] = useState<Persona[]>([]);
  const [pidiendoAusencia, setPidiendoAusencia] = useState(false);
  const [pidiendoTurno, setPidiendoTurno] = useState(false);
  const [retirar, setRetirar] = useState<Intercambio | null>(null);

  const cargar = useCallback(async () => {
    if (!negocioId) return;
    try {
      const [turnosRes, equipoRes, ausenciasRes] = await Promise.all([
        supabase.rpc('listar_intercambios_turno'),
        supabase.from('profesionales').select('id, nombre').eq('negocio_id', negocioId).eq('activo', true).order('nombre'),
        profesionalId
          ? supabase.from('bloqueos_profesional').select('id, inicio, fin, tipo, motivo')
            .eq('negocio_id', negocioId).eq('profesional_id', profesionalId).neq('tipo', 'reserva_temporal')
            .gte('fin', new Date(Date.now() - 30 * 86400000).toISOString())
            .order('inicio', { ascending: true }).limit(20)
          : Promise.resolve({ data: [] as Ausencia[], error: null }),
      ]);
      if (turnosRes.error) throw turnosRes.error;
      if (equipoRes.error) throw equipoRes.error;
      if (ausenciasRes.error) throw ausenciasRes.error;
      setTurnos(((turnosRes.data as { intercambios?: Intercambio[] } | null)?.intercambios) ?? []);
      setEquipo((equipoRes.data as Persona[]) ?? []);
      setAusencias((ausenciasRes.data as Ausencia[]) ?? []);
    } catch (err) {
      onAviso(mensajeDeError(err), true);
    }
  }, [negocioId, profesionalId, onAviso]);

  useEffect(() => { void cargar(); }, [cargar]);

  const llamar = async (rpc: string, args: Record<string, unknown>, hecho: string) => {
    try {
      const { error } = await supabase.rpc(rpc, args);
      if (error) throw error;
      onAviso(hecho);
      await cargar();
    } catch (err) {
      onAviso(mensajeDeError(err), true);
    }
  };

  const retirarAusencia = async (a: Ausencia) => {
    try {
      // Solo lo pendiente: lo aprobado ya mueve la agenda y eso lo decide quien gestiona.
      const { data, error } = await supabase.from('bloqueos_profesional').delete()
        .eq('negocio_id', negocioId).eq('profesional_id', profesionalId as string).eq('id', a.id)
        .ilike('motivo', `${PENDIENTE}%`).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Esta solicitud ya no está pendiente. Actualiza la pantalla.');
      setAusencias((prev) => prev.filter((x) => x.id !== a.id));
      onAviso('Solicitud retirada.');
    } catch (err) {
      onAviso(mensajeDeError(err), true);
    }
  };

  const abiertos = turnos.filter((t) => t.estado === 'pendiente_companero' || t.estado === 'pendiente_gestor').length;

  return (
    <Seccion
      titulo="Ausencias y turnos"
      accion={profesionalId ? (
        <span style={{ display: 'inline-flex', gap: 8 }}>
          <Boton compacto onClick={() => setPidiendoAusencia(true)}>Pedir ausencia</Boton>
          <Boton compacto disabled={equipo.length < 2} onClick={() => setPidiendoTurno(true)}>Pedir cambio</Boton>
        </span>
      ) : undefined}
    >
      <Pliegue
        titulo="Mis ausencias y bloqueos"
        nota={ausencias.length ? String(ausencias.length) : undefined}
        abierto={ausencias.some((a) => a.motivo?.startsWith(PENDIENTE))}
      >
        {ausencias.length === 0 ? <Vacio>No tienes ausencias ni bloqueos.</Vacio> : (
          <Lista sinLinea>
            {ausencias.map((a) => {
              const pendiente = a.motivo?.startsWith(PENDIENTE) ?? false;
              const pasada = new Date(a.fin) < new Date();
              return (
                <Fila
                  key={a.id}
                  titulo={TIPO_AUSENCIA[a.tipo] ?? a.tipo}
                  detalle={`${fechaCorta(a.inicio)} – ${fechaLarga(a.fin)}${a.motivo ? ` · ${a.motivo.replace(/^\[PENDIENTE\]\s*/, '')}` : ''}`}
                  valor={pendiente ? <Marca tono="aviso">Pendiente</Marca> : undefined}
                  accion={pendiente && !pasada ? <Boton compacto tipo="quieto" onClick={() => { void retirarAusencia(a); }}>Retirar</Boton> : undefined}
                />
              );
            })}
          </Lista>
        )}
      </Pliegue>

      <Pliegue titulo="Cambios de turno" nota={abiertos ? `${abiertos} abierto${abiertos === 1 ? '' : 's'}` : undefined} abierto={abiertos > 0}>
        {turnos.length === 0 ? <Vacio>No hay cambios de turno.</Vacio> : (
          <Lista sinLinea>
            {turnos.map((t) => {
              const estado = ESTADO_TURNO[t.estado] ?? { texto: t.estado };
              const dia = (d: string) => format(parseISO(d), 'EEE d MMM', { locale: es });
              return (
                <div key={t.id}>
                  <Fila
                    titulo={`${t.solicitante_nombre} (${dia(t.fecha_solicitante)}) por ${t.companero_nombre} (${dia(t.fecha_companero)})`}
                    detalle={t.motivo ?? undefined}
                    valor={<Marca tono={estado.tono}>{estado.texto}</Marca>}
                  />
                  {t.es_companero && t.estado === 'pendiente_companero' ? (
                    <div className="j-acciones-fila">
                      <Boton compacto tipo="tinta" onClick={() => { void llamar('responder_intercambio_companero', { p_id: t.id, p_aceptar: true, p_nota: null }, 'Cambio aceptado.'); }}>Acepto el cambio</Boton>
                      <Boton compacto onClick={() => { void llamar('responder_intercambio_companero', { p_id: t.id, p_aceptar: false, p_nota: null }, 'Cambio rechazado.'); }}>Rechazar</Boton>
                    </div>
                  ) : null}
                  {t.es_gestor && t.estado === 'pendiente_gestor' ? (
                    <div className="j-acciones-fila">
                      <Boton compacto tipo="tinta" onClick={() => { void llamar('responder_intercambio_gestor', { p_id: t.id, p_aprobar: true, p_nota: null }, 'Cambio aprobado.'); }}>Aprobar</Boton>
                      <Boton compacto onClick={() => { void llamar('responder_intercambio_gestor', { p_id: t.id, p_aprobar: false, p_nota: null }, 'Cambio rechazado.'); }}>Rechazar</Boton>
                    </div>
                  ) : null}
                  {t.es_solicitante && (t.estado === 'pendiente_companero' || t.estado === 'pendiente_gestor') ? (
                    <div className="j-acciones-fila">
                      <Boton compacto onClick={() => setRetirar(t)}>Retirar solicitud</Boton>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </Lista>
        )}
      </Pliegue>

      {pidiendoAusencia && profesionalId ? (
        <HojaAusencia
          negocioId={negocioId} profesionalId={profesionalId}
          onCerrar={() => setPidiendoAusencia(false)}
          onHecho={() => { setPidiendoAusencia(false); onAviso('Solicitud enviada.'); void cargar(); }}
        />
      ) : null}

      {pidiendoTurno && profesionalId ? (
        <HojaTurno
          companeros={equipo.filter((p) => p.id !== profesionalId)}
          onCerrar={() => setPidiendoTurno(false)}
          onHecho={() => { setPidiendoTurno(false); onAviso('Solicitud enviada.'); void cargar(); }}
        />
      ) : null}

      {retirar ? (
        <Dialogo
          titulo="Retirar esta solicitud"
          texto={local('Tu compañero y quien gestiona el salón dejarán de verla.')}
          confirmar="Retirar solicitud" peligro
          onCancelar={() => setRetirar(null)}
          onConfirmar={() => {
            const id = retirar.id;
            setRetirar(null);
            void llamar('cancelar_intercambio_turno', { p_id: id }, 'Solicitud retirada.');
          }}
        />
      ) : null}
    </Seccion>
  );
}

const MOTIVOS = ['Vacaciones', 'Baja médica', 'Asuntos propios'];

function HojaAusencia({ negocioId, profesionalId, onCerrar, onHecho }: {
  negocioId: string; profesionalId: string; onCerrar: () => void; onHecho: () => void | Promise<void>;
}) {
  const hoy = format(new Date(), 'yyyy-MM-dd');
  const [inicio, setInicio] = useState(hoy);
  const [fin, setFin] = useState(hoy);
  const [motivo, setMotivo] = useState(MOTIVOS[0]);
  const [notas, setNotas] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enviar = async () => {
    if (!inicio || !fin) { setError('Indica las dos fechas.'); return; }
    if (fin < inicio) { setError('La fecha final no puede ser anterior a la inicial.'); return; }
    setEnviando(true);
    setError(null);
    try {
      // El CHECK de bloqueos_profesional solo admite: vacaciones, formacion, descanso, baja, otro
      // y reserva_temporal. Queda pendiente hasta que alguien la apruebe en Bandeja.
      const tipo = motivo === 'Vacaciones' ? 'vacaciones' : motivo === 'Baja médica' ? 'baja' : 'otro';
      const { error: err } = await supabase.from('bloqueos_profesional').insert({
        negocio_id: negocioId, profesional_id: profesionalId,
        inicio: `${inicio}T00:00:00`, fin: `${fin}T23:59:59`, tipo,
        motivo: `${PENDIENTE} ${motivo}${notas.trim() ? ` - ${notas.trim()}` : ''}`,
      });
      if (err) throw err;
      await onHecho();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Hoja
      titulo="Pedir ausencia" detalle="Queda pendiente de aprobación y bloquea esas fechas en la agenda."
      onCerrar={onCerrar}
      pie={<Boton ancho tipo="principal" disabled={enviando} onClick={() => { void enviar(); }}>{enviando ? 'Enviando…' : 'Enviar solicitud'}</Boton>}
    >
      <div className="n-rejilla-2">
        <Campo etiqueta="Desde"><Entrada type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} /></Campo>
        <Campo etiqueta="Hasta"><Entrada type="date" value={fin} min={inicio} onChange={(e) => setFin(e.target.value)} /></Campo>
      </div>
      <Campo etiqueta="Motivo">
        <Selector value={motivo} onChange={(e) => setMotivo(e.target.value)}>
          {MOTIVOS.map((m) => <option key={m} value={m}>{m}</option>)}
        </Selector>
      </Campo>
      <Campo etiqueta="Notas (opcional)" error={error}>
        <Area value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Viaje familiar" />
      </Campo>
    </Hoja>
  );
}

function HojaTurno({ companeros, onCerrar, onHecho }: {
  companeros: Persona[]; onCerrar: () => void; onHecho: () => void | Promise<void>;
}) {
  const hoy = format(new Date(), 'yyyy-MM-dd');
  const [companero, setCompanero] = useState(companeros[0]?.id ?? '');
  const [miDia, setMiDia] = useState('');
  const [suDia, setSuDia] = useState('');
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enviar = async () => {
    if (!companero || !miDia || !suDia) { setError('Elige a tu compañero y los dos días.'); return; }
    setEnviando(true);
    setError(null);
    try {
      const { error: err } = await supabase.rpc('solicitar_intercambio_turno', {
        p_companero_id: companero, p_fecha_solicitante: miDia, p_fecha_companero: suDia, p_motivo: motivo.trim() || null,
      });
      if (err) throw err;
      await onHecho();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Hoja
      titulo="Pedir cambio de turno" detalle={local('Primero lo acepta tu compañero y después quien gestiona el salón.')}
      onCerrar={onCerrar}
      pie={<Boton ancho tipo="principal" disabled={enviando} onClick={() => { void enviar(); }}>{enviando ? 'Enviando…' : 'Enviar solicitud'}</Boton>}
    >
      <Campo etiqueta="Compañero">
        <Selector value={companero} onChange={(e) => setCompanero(e.target.value)}>
          {companeros.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </Selector>
      </Campo>
      <div className="n-rejilla-2">
        <Campo etiqueta="Tu día"><Entrada type="date" min={hoy} value={miDia} onChange={(e) => setMiDia(e.target.value)} /></Campo>
        <Campo etiqueta="Su día"><Entrada type="date" min={hoy} value={suDia} onChange={(e) => setSuDia(e.target.value)} /></Campo>
      </div>
      <Campo etiqueta="Motivo (opcional)" error={error}>
        <Entrada maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </Campo>
    </Hoja>
  );
}
