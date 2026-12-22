// La ficha: se lee de un vistazo lo que importa en el mostrador y lo demas sigue en la misma pagina.
// Sustituye a cinco pestanas, un modo expandido y otro compacto que ensenaban cosas distintas.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { can, roleOf, type UserProfile } from '@/lib/auth';
import { mensajeDeError } from '@/lib/errores';
import { CITA_STATUS_ACTIVOS } from '@/lib/constants';
import { useAyudaIA } from '@/lib/hooks/useAyudaIA';
import { ejecutarAccion } from '@/lib/chispaOps';
import { BloqueRenderer, type AccionEstado } from '@/components/chispa/BloqueRenderer.web';
import { diasEntre, euros, fiabilidadTexto, haceTexto, ritmoFiable, ritmoTexto, type ClienteCartera } from '@/lib/clientes/cartera';
import { construirHistorial, esSimulacion, estadoPrueba, formulaAntiguaEnUnaLinea, formulaEnUnaLinea, formulasAntiguas, TIPOS_COLOR, type NombreId } from '@/lib/clientes/ficha';
import { abrirFichaPdf } from '@/lib/clientes/fichaPdf';
import { telefonoParaWhatsapp } from '@/lib/clientes/telefono';
import { guardarCliente } from '@/lib/datos/cartera';
import { useCitasCliente, useCliente, useCobrosCliente, useConfigFicha, useConsentimientos, useFichasColor, usePruebasAlergia } from '@/lib/datos/fichaCliente';
import type { Contacto } from '@/lib/datos/contactos';
import { AlergiasHoja } from '../hojas/AlergiasHoja.web';
import { ClienteHoja } from '../hojas/ClienteHoja.web';
import type { PropuestaEscribir } from '../hojas/EscribirHoja.web';
import { FusionarHoja } from '../hojas/FusionarHoja.web';
import { SupresionHoja } from '../hojas/SupresionHoja.web';
import { Avatar, Banda, Boton, Campo, Fila, Hoja, Icono, Menu, useTostada } from '../kit.web';
import { SeccionBonos } from './SeccionBonos.web';
import { SeccionClub } from './SeccionClub.web';
import { SeccionColor } from './SeccionColor.web';
import { SeccionDatos } from './SeccionDatos.web';
import { SeccionFotos } from './SeccionFotos.web';
import { SeccionMensajes } from './SeccionMensajes.web';
import { SeccionNotas } from './SeccionNotas.web';
import { exportarDatosCliente, SeccionPrivacidad } from './SeccionPrivacidad.web';
import { SeccionVisitas } from './SeccionVisitas.web';
import { voz } from '@/lib/negocio/voz';
import { useModulo } from '@/lib/negocio/usePerfil';

function cuandoCita(iso: string) {
  const d = new Date(iso);
  const dias = diasEntre(new Date(), d);
  const hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  if (dias === 0) return `Hoy, ${hora}`;
  if (dias === 1) return `Mañana, ${hora}`;
  return `${d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })}, ${hora}`;
}

function BloqueoHoja({ cliente, onCerrar }: { cliente: { id: string; nombre: string; bloqueo_motivo: string | null }; onCerrar: () => void }) {
  const [motivo, setMotivo] = useState(cliente.bloqueo_motivo ?? '');
  const [error, setError] = useState('');
  async function bloquear() {
    try {
      await guardarCliente(cliente.id, { bloqueado: true, bloqueo_motivo: motivo.trim() || null });
      onCerrar();
    } catch (e) { setError(mensajeDeError(e)); }
  }
  return (
    <Hoja titulo="Bloquear sus reservas online" subtitulo={cliente.nombre} onCerrar={onCerrar}
      pie={<><Boton tipo="texto" onClick={onCerrar}>Cancelar</Boton><Boton tipo="primario" onClick={() => void bloquear()}>Bloquear</Boton></>}>
      <p className="mc-segundo">No podrá reservar por el portal. Tú sí podrás darle cita desde la agenda.</p>
      <Campo etiqueta="Motivo, solo para el equipo"><input className="mc-entrada" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
      {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
    </Hoja>
  );
}

function Preguntar({ id, nombre }: { id: string; nombre: string }) {
  const ia = useAyudaIA();
  const [pregunta, setPregunta] = useState('');
  const [accion, setAccion] = useState<AccionEstado>('pendiente');
  const pila = nombre.split(' ')[0];

  const enviar = () => {
    const t = pregunta.trim();
    if (!t) return;
    setAccion('pendiente');
    // El id viaja en el texto para que ficha_cliente la resuelva sin ambiguedad de nombre.
    void ia.analizar(`Pregunta del equipo sobre una clienta concreta. Su id EXACTO es "${id}" (nombre: "${nombre}"). Usa la tool ficha_cliente con id="${id}" para consultarla (no busques por nombre, ya tienes el id exacto). Pregunta: ${t}`);
  };

  const confirmar = async () => {
    if (ia.estado.tipo !== 'listo') return;
    const b = ia.estado.bloques.find((x) => x.tipo === 'accion');
    if (!b || b.tipo !== 'accion') return;
    setAccion('aplicando');
    try {
      const { getUserProfile } = await import('@/lib/auth');
      const p = await getUserProfile();
      const r = await ejecutarAccion(b.accion, p?.id || '');
      setAccion(r.ok ? 'aplicada' : 'pendiente');
    } catch {
      setAccion('pendiente');
    }
  };

  return (
    <div style={{ marginTop: 12 }}>
      <div className="mc-busca" style={{ margin: 0 }}>
        <input value={pregunta} onChange={(e) => setPregunta(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') enviar(); }} placeholder={`Pregunta algo sobre ${pila}`} aria-label={`Pregunta algo sobre ${pila}`} />
        {pregunta.trim() ? <button type="button" className="mc-enlace" onClick={enviar}>Preguntar</button> : null}
      </div>
      {ia.estado.tipo === 'cargando' ? <p className="mc-segundo" style={{ marginTop: 8, fontSize: 13 }}>Mirando su ficha…</p> : null}
      {ia.estado.tipo === 'vacio' ? <p className="mc-segundo" style={{ marginTop: 8, fontSize: 13 }}>No hay nada que responder a eso.</p> : null}
      {ia.estado.tipo === 'error' ? <p className="mc-texto-error" style={{ marginTop: 8 }}>{ia.estado.mensaje} <button type="button" className="mc-enlace" onClick={ia.reintentar}>Reintentar</button></p> : null}
      {ia.estado.tipo === 'listo' ? (
        <div style={{ marginTop: 8, display: 'grid', gap: 8 }}>
          {ia.estado.bloques.map((b, i) => <BloqueRenderer key={i} bloque={b} accionEstado={b.tipo === 'accion' ? accion : undefined} onConfirmar={() => void confirmar()} onCancelar={() => setAccion('cancelada')} />)}
        </div>
      ) : null}
    </div>
  );
}

export function FichaCliente({ cliente: c, negocioId, perfil, servicios, profesionales, cartera, migrada, contactos, onVolver, onEscribir, onAbrir, onBorrada, seccionFoco }: {
  cliente: ClienteCartera;
  negocioId: string;
  perfil: UserProfile | null | undefined;
  servicios: NombreId[];
  profesionales: NombreId[];
  cartera: ClienteCartera[];
  migrada: boolean;
  contactos: Contacto[];
  onVolver?: () => void;
  onEscribir: (p: PropuestaEscribir) => void;
  onAbrir: (id: string) => void;
  onBorrada: () => void;
  seccionFoco?: string | null;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const avisar = useTostada();
  const completo = useCliente(negocioId, c.id);
  const citas = useCitasCliente(negocioId, c.id);
  const fichas = useFichasColor(negocioId, c.id);
  const pruebas = usePruebasAlergia(negocioId, c.id);
  const cobros = useCobrosCliente(negocioId, c.id);
  const config = useConfigFicha(negocioId);
  const consent = useConsentimientos(negocioId, c.id);

  const [hoja, setHoja] = useState<null | 'editar' | 'alergias' | 'fusionar' | 'bloquear' | 'suprimir' | 'borrar'>(null);
  const [reforzando, setReforzando] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  // La demo guiada salta a una seccion concreta.
  useEffect(() => {
    if (!seccionFoco) return;
    raiz.current?.querySelector(`#ficha-${seccionFoco}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [seccionFoco, c.id]);

  const nombreServicio = (id: string | null) => servicios.find((s) => s.id === id)?.nombre ?? null;
  const nombreProf = (id: string | null) => profesionales.find((p) => p.id === id)?.nombre ?? null;
  const puedeVerEnvios = can(perfil, 'informes.ver');
  const puedeExportar = can(perfil, 'datos.exportar');
  const puedeSuprimir = ['propietario', 'direccion'].includes(roleOf(perfil));

  const ultimaFormula = useMemo(() => (fichas.data ?? []).find((f) => !esSimulacion(f)) ?? null, [fichas.data]);
  // Quien solo tiene formulas apuntadas en sus citas antiguas tambien las ve en el vistazo.
  const formulaAntigua = useMemo(() => (ultimaFormula ? null : formulasAntiguas(citas.data ?? [])[0] ?? null), [ultimaFormula, citas.data]);
  const colorCargando = fichas.isLoading || citas.isLoading;
  // Sin color en el negocio la ficha no lo ofrece; quien ya tiene una formula apuntada la conserva a la vista.
  const moduloColor = useModulo('color');
  const conColor = moduloColor || Boolean(ultimaFormula || formulaAntigua);
  const prueba = estadoPrueba(pruebas.data ?? []);
  const alergias = (completo.data?.alergias ?? c.alergias ?? '').trim();
  const bloqueado = completo.data?.bloqueado ?? c.bloqueado;
  const citasCompletadas = (citas.data ?? []).filter((x) => x.estado === 'completada').length;
  const proximaHoy = c.proxima_inicio && diasEntre(new Date(), c.proxima_inicio) === 0;
  const ritmo = ritmoTexto(c);
  const f = ritmoFiable(c.frecuencia_dias);
  const servicioSuyo = nombreServicio(c.servicio_habitual_id ?? c.ultimo_servicio_id);
  const profSuya = nombreProf(c.profesional_habitual_id ?? c.ultimo_profesional_id);
  // El post manda sus fotos a un modelo y luego se publican: hacen falta los dos permisos.
  const fotoPermitida = (() => { const r = consent.data?.get('uso_promocional_imagen'); return !!r?.aceptado && !r?.revocado && completo.data?.consiente_ia !== false; })();

  const reservar = () => router.push({ pathname: '/screens/nueva-cita', params: { clienteId: c.id } } as never);
  const escribir = () => onEscribir({
    clienteId: c.id, nombre: c.nombre, telefono: c.telefono, email: c.email,
    tipo: c.cumpleEn === 0 ? 'cumple' : c.momento === 'se_va' || c.momento === 'dormida' ? 'se_va' : c.momento === 'le_toca' ? 'le_toca' : 'libre',
    servicio: servicioSuyo, profesional: profSuya,
    servicioId: c.servicio_habitual_id ?? c.ultimo_servicio_id, profesionalId: c.profesional_habitual_id ?? c.ultimo_profesional_id,
  });

  async function reforzarAviso() {
    setReforzando(true);
    // Reinicia las banderas de la proxima cita: el motor real de WhatsApp la vuelve a avisar.
    const { data, error } = await supabase.from('citas').select('id, inicio').eq('negocio_id', negocioId).eq('cliente_id', c.id)
      .in('estado', CITA_STATUS_ACTIVOS).gt('inicio', new Date().toISOString()).order('inicio', { ascending: true }).limit(1);
    const cita = data?.[0];
    if (error || !cita) { setReforzando(false); avisar({ texto: error ? mensajeDeError(error) : 'No tiene ninguna cita próxima.' }); return; }
    if (negocioId === 'demo_salon_001') { setReforzando(false); avisar({ texto: 'En la demo no se envía nada.' }); return; }
    const { error: e2 } = await supabase.from('citas').update({ confirmacion_enviada: false, recordatorio_enviado: false }).eq('id', cita.id);
    setReforzando(false);
    avisar({ texto: e2 ? mensajeDeError(e2) : `Se le volverá a avisar de su cita: ${cuandoCita(cita.inicio)}.` });
  }

  async function desbloquear() {
    try { await guardarCliente(c.id, { bloqueado: false, bloqueo_motivo: null }); } catch (e) { avisar({ texto: mensajeDeError(e) }); }
  }

  async function sacarPdf() {
    try {
      const historial = construirHistorial(citas.data ?? [], cobros.data ?? [], servicios, profesionales, new Date());
      const fallo = await abrirFichaPdf(c, { notas: completo.data?.notas ?? null, salon: perfil?.nombre_negocio ?? null, fichas: fichas.data ?? [], historial });
      if (fallo) avisar({ texto: fallo });
    } catch (e) {
      avisar({ texto: mensajeDeError(e, 'No se ha podido sacar la ficha.') });
    }
  }

  async function borrarFicha() {
    try {
      const { error } = await supabase.from('clientes').delete().eq('id', c.id);
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ['clientes', negocioId] });
      onBorrada();
    } catch (e) {
      avisar({ texto: mensajeDeError(e, 'No se ha podido borrar. Puede que tenga citas.') });
      setHoja(null);
    }
  }

  // Borrar solo es para una ficha creada por error. Con historia, lo que procede es suprimir datos.
  const sinHistoria = c.visitas === 0 && c.gasto_cents === 0 && !c.proxima_inicio && c.bono_sesiones === 0 && (citas.data?.length ?? 1) === 0;

  return (
    <div className="mc-contenido" ref={raiz}>
      {onVolver ? <button type="button" className="mc-volver" onClick={onVolver}><Icono nombre="atras" /> {voz('Clientas', 'Clientes')}</button> : null}

      <div id="ficha-cabecera">
        <div className="mc-ficha-cabeza">
          <Avatar nombre={c.nombre} tam={56} />
          <div className="mc-ficha-nombre">
            <h1>{c.nombre}</h1>
            <p>{[c.visitas > 0 ? `${c.visitas} ${c.visitas === 1 ? 'visita' : 'visitas'}` : 'Sin visitas', c.primera_visita ? `desde ${new Date(c.primera_visita).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })}` : '', c.tipo === 'mejor' ? 'de las mejores' : '', c.cumpleEn === null || c.cumpleEn > 7 ? '' : c.cumpleEn === 0 ? 'cumple hoy' : c.cumpleEn === 1 ? 'cumple mañana' : `cumple en ${c.cumpleEn} días`].filter(Boolean).join(' · ')}</p>
          </div>
        </div>

        <div className="mc-ficha-acciones">
          {proximaHoy
            ? <Boton tipo="primario" onClick={() => router.push(`/(tabs)?fecha=${(c.proxima_inicio ?? '').slice(0, 10)}&cita=${c.proxima_cita_id}` as never)}>Abrir su cita de hoy</Boton>
            : <Boton tipo="primario" onClick={reservar}>Reservar</Boton>}
          <Boton onClick={escribir} disabled={!telefonoParaWhatsapp(c.telefono) && !c.email}>Escribir</Boton>
          {c.telefono ? <a className="mc-btn mc-btn-secundario" href={`tel:${c.telefono}`}>Llamar</a> : null}
          <Menu etiqueta="Más acciones">
            {(cerrar) => (
              <>
                <button type="button" role="menuitem" onClick={() => { cerrar(); setHoja('editar'); }}>Editar datos</button>
                <button type="button" role="menuitem" onClick={() => { cerrar(); void sacarPdf(); }}>Ficha en PDF</button>
                <button type="button" role="menuitem" onClick={() => { cerrar(); setHoja('fusionar'); }}>Fusionar una duplicada</button>
                {bloqueado
                  ? <button type="button" role="menuitem" onClick={() => { cerrar(); void desbloquear(); }}>Desbloquear reservas online</button>
                  : <button type="button" role="menuitem" onClick={() => { cerrar(); setHoja('bloquear'); }}>Bloquear reservas online</button>}
                {sinHistoria ? <><hr /><button type="button" role="menuitem" className="peligro" onClick={() => { cerrar(); setHoja('borrar'); }}>Borrar esta ficha</button></> : null}
              </>
            )}
          </Menu>
        </div>
      </div>

      {alergias ? (
        <div style={{ marginTop: 16 }}>
          <button type="button" style={{ display: 'block', width: '100%', textAlign: 'left' }} onClick={() => setHoja('alergias')} aria-label="Editar alergias">
            <Banda tipo="error">Alergia: {alergias}</Banda>
          </button>
        </div>
      ) : null}
      {prueba.estado === 'pendiente' || prueba.estado === 'positiva' ? (
        <div style={{ marginTop: 8 }}><Banda tipo="aviso">{prueba.estado === 'positiva' ? 'Prueba de alergia positiva' : 'Prueba de alergia pendiente de resultado'}</Banda></div>
      ) : null}
      {bloqueado ? (
        <div style={{ marginTop: 8 }}><Banda tipo="aviso">No puede reservar online{completo.data?.bloqueo_motivo ? <small>{completo.data.bloqueo_motivo}</small> : null}</Banda></div>
      ) : null}

      <div className="mc-ficha-rejilla">
        <div className="mc-ficha-col">
          <div style={{ marginTop: 20 }}>
            <Fila etiqueta="Vino">
              {c.ultima_visita ? haceTexto(c.dias) : <span className="mc-apagado">Todavía no ha venido</span>}
              {c.ultimo_servicio_id ? <small>{[nombreServicio(c.ultimo_servicio_id), nombreProf(c.ultimo_profesional_id) ? `con ${nombreProf(c.ultimo_profesional_id)}` : ''].filter(Boolean).join(' ')}</small> : null}
            </Fila>
            <Fila etiqueta="Vuelve">
              {c.proxima_inicio ? cuandoCita(c.proxima_inicio) : <span className={ritmo ? undefined : 'mc-apagado'}>{ritmo || 'Sin cita'}</span>}
              {c.proxima_inicio
                ? <small>{[nombreServicio(c.proxima_servicio_id), nombreProf(c.proxima_profesional_id) ? `con ${nombreProf(c.proxima_profesional_id)}` : ''].filter(Boolean).join(' ')}</small>
                : f && ritmo && c.momento !== 'al_dia' ? <small>Sin cita</small> : null}
            </Fila>
            {conColor ? (
            <Fila etiqueta="Color" onClick={ultimaFormula || formulaAntigua ? () => raiz.current?.querySelector('#ficha-color')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : undefined}>
              {ultimaFormula
                ? formulaEnUnaLinea(ultimaFormula) || TIPOS_COLOR[ultimaFormula.tipo_servicio]
                : formulaAntigua
                  ? formulaAntiguaEnUnaLinea(formulaAntigua) || 'Fórmula apuntada en su cita'
                  : <span className="mc-apagado">{colorCargando ? ' ' : 'Sin fórmula'}</span>}
              {ultimaFormula ? <small>{TIPOS_COLOR[ultimaFormula.tipo_servicio]} · {haceTexto(diasEntre(ultimaFormula.created_at, new Date())).toLowerCase()}</small> : null}
              {formulaAntigua ? <small>{haceTexto(diasEntre(formulaAntigua.fecha, new Date()))}</small> : null}
            </Fila>
            ) : null}
            <Fila etiqueta="Gasta">
              {c.ticket_medio_cents ? `${euros(c.ticket_medio_cents)} por visita` : <span className="mc-apagado">Sin cobros todavía</span>}
              {c.gasto_cents > 0 ? <small>{euros(c.gasto_cents)} en total</small> : null}
            </Fila>
            {servicioSuyo ? <Fila etiqueta="Se hace">{servicioSuyo}{profSuya ? <small>con {profSuya}{f ? `, cada ${f} días` : ''}</small> : null}</Fila> : null}
            <Fila
              etiqueta="Falla"
              accion={c.riesgo !== 'bajo' && c.proxima_inicio ? <button type="button" className="mc-enlace" onClick={() => void reforzarAviso()} disabled={reforzando}>{reforzando ? 'Avisando…' : 'Reforzar aviso'}</button> : undefined}
            >
              {fiabilidadTexto(c.no_shows, c.cancelaciones_tardias)}
            </Fila>
            {!alergias ? (
              <Fila etiqueta="Alergias" onClick={() => setHoja('alergias')}><span className="mc-apagado">Sin apuntar</span></Fila>
            ) : null}
          </div>
          {completo.data?.consiente_ia === false
            ? <p className="mc-segundo" style={{ marginTop: 12, fontSize: 13 }}>No ha dado su consentimiento para usar sus datos en el asistente.</p>
            : <Preguntar id={c.id} nombre={c.nombre} />}

          {conColor ? <SeccionColor negocioId={negocioId} clienteId={c.id} alergias={alergias} consienteIa={completo.data?.consiente_ia !== false} nombreProf={nombreProf} servicios={servicios} profesionales={profesionales} /> : null}
          <SeccionVisitas negocioId={negocioId} clienteId={c.id} servicios={servicios} profesionales={profesionales} />
          <div className="mc-orden-3"><SeccionMensajes negocioId={negocioId} clienteId={c.id} telefono={c.telefono} puedeVerEnvios={puedeVerEnvios} contactos={contactos} /></div>
        </div>

        <div className="mc-ficha-col">
          <div className="mc-orden-1"><SeccionNotas negocioId={negocioId} clienteId={c.id} notas={completo.data?.notas ?? ''} plantillas={config.data?.plantillasNota ?? []} verInternas={can(perfil, 'clientes.notas_internas')} /></div>
          <div className="mc-orden-2"><SeccionClub negocioId={negocioId} cliente={c} gestiona={can(perfil, 'config.ver')} /></div>
          <div className="mc-orden-2"><SeccionBonos negocioId={negocioId} clienteId={c.id} citasCompletadas={citasCompletadas} /></div>
          <div className="mc-orden-2"><SeccionFotos negocioId={negocioId} clienteId={c.id} publicarPermitido={fotoPermitida} /></div>
          {completo.data ? (
            <>
              <div className="mc-orden-4"><SeccionDatos negocioId={negocioId} cliente={completo.data} etiquetasSalon={[...new Set(cartera.flatMap((x) => x.etiquetas))]} profHabitual={profSuya} migrada={migrada} onEditar={() => setHoja('editar')} /></div>
              <div className="mc-orden-5"><SeccionPrivacidad negocioId={negocioId} cliente={completo.data} puedeExportar={puedeExportar} puedeSuprimir={puedeSuprimir} onSuprimir={() => setHoja('suprimir')} /></div>
            </>
          ) : null}
        </div>
      </div>

      {hoja === 'editar' && completo.data ? (
        <ClienteHoja cliente={completo.data} negocioId={negocioId} cartera={cartera} migrada={migrada} onCerrar={() => setHoja(null)} onGuardada={() => { setHoja(null); avisar({ texto: 'Guardado' }); }} onAbrir={(id) => { setHoja(null); onAbrir(id); }} />
      ) : null}
      {hoja === 'alergias' ? <AlergiasHoja clienteId={c.id} nombre={c.nombre} alergias={alergias} catalogo={config.data?.catalogoAlergias ?? []} negocioId={negocioId} onCerrar={() => setHoja(null)} /> : null}
      {hoja === 'fusionar' ? <FusionarHoja maestra={c} cartera={cartera} onCerrar={() => setHoja(null)} onHecho={() => { setHoja(null); void qc.invalidateQueries({ queryKey: ['clientes', negocioId] }); }} /> : null}
      {hoja === 'bloquear' ? <BloqueoHoja cliente={{ id: c.id, nombre: c.nombre, bloqueo_motivo: completo.data?.bloqueo_motivo ?? null }} onCerrar={() => setHoja(null)} /> : null}
      {hoja === 'suprimir' ? (
        <SupresionHoja
          clienteId={c.id}
          nombre={c.nombre}
          puedeExportar={puedeExportar}
          onCerrar={() => setHoja(null)}
          onExportar={() => { void exportarDatosCliente(c.id, c.nombre).then((fallo) => avisar({ texto: fallo ?? 'Copia descargada' })); }}
          onHecho={() => { setHoja(null); void qc.invalidateQueries({ queryKey: ['clientes', negocioId] }); onBorrada(); }}
        />
      ) : null}
      {hoja === 'borrar' ? (
        <Hoja titulo="Borrar esta ficha" subtitulo={c.nombre} onCerrar={() => setHoja(null)}
          pie={<><Boton tipo="texto" onClick={() => setHoja(null)}>Cancelar</Boton><Boton tipo="peligro" onClick={() => void borrarFicha()}>Borrar ficha</Boton></>}>
          <p className="mc-segundo">No tiene citas ni cobros, así que se borra entera. Es para fichas creadas por error.</p>
        </Hoja>
      ) : null}
    </div>
  );
}
