/**
 * Registro de jornada: panel reutilizable.
 *
 * Se usa en tres sitios con el mismo codigo:
 *   · "Mi jornada" (alcance="propio"): la persona trabajadora consulta y
 *     descarga SU registro. El art. 34.9 ET obliga a que pueda hacerlo de forma
 *     inmediata, sin pedirselo a nadie.
 *   · Equipo > Control horario e Informes (alcance="centro"): la empresa saca el
 *     registro de todo el equipo para la nomina o para la Inspeccion.
 *
 * El alcance real lo impone el servidor (jornada_totales / jornada_registro):
 * si un empleado pide "centro", la RPC le devuelve igualmente solo lo suyo. Aqui
 * no se edita ni se borra nada: los asientos se corrigen con una solicitud que
 * necesita a las dos partes.
 */
import './registro.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area, Aviso, Avatar, Boton, Campo, Cargando, Cifra, Cifras, Dialogo, Enlace, Fila, Hoja, Lista, Marca, Pliegue,
  Seccion, Selector, Vacio, useBreve,
} from '@/components/numeros/kit.web';
import { HojaCorreccion } from '@/components/jornada/HojaCorreccion.web';
import { getUserProfile } from '@/lib/auth';
import { contar } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import { descargarCSV } from '@/lib/exportadorUniversal';
import {
  cargarTotales, cargarRegistro, listarCorrecciones, resolverCorreccion, verificarIntegridad,
  asientosACSV, diasACSV, fmtMinutos, minutosADecimal, fmtHoraCorta, rangoMes, nombreMes, MARCA_LABEL, ORIGEN_LABEL,
  type JornadaTotales, type AsientoJornada, type CorreccionJornada, type TipoMarca,
} from '@/lib/jornada';
import {
  diasSinFichar, fechaEnZona, filasDelRegistro,
  type AusenciaPersona, type DiaNegocio, type FilaRegistro, type HorarioPersona,
} from '@/lib/jornadaDias';
import { reportarError } from '@/lib/reportarError';
import { supabase } from '@/lib/supabase';

export interface RegistroJornadaProps {
  alcance: 'propio' | 'centro';
  salon?: { nombre?: string | null; cif?: string | null; direccion?: string | null };
  /** Solo para alcance="centro": permite filtrar por persona. */
  profesionales?: Array<{ id: string; nombre: string }>;
  /** Persona preseleccionada en el filtro (p. ej. al venir de su ficha). */
  profesionalInicial?: string | null;
  /** Ficha del profesional que mira (para saber si puede pedir correcciones).
   *  Con alcance="propio" ademas ACOTA lo que se pide al servidor: en modo de
   *  acceso compartido la cuenta es la del jefe, asi que sin esto "Mi jornada"
   *  enseñaria el registro de todo el salon en vez del de quien esta delante. */
  miProfesionalId?: string | null;
  /** Cambia este valor desde fuera para que el panel se recargue (p. ej. al
   *  fichar en la misma pantalla: si no, la tabla se queda con lo de antes). */
  recargarToken?: string | number;
  isMobile?: boolean;
  /** Rango de fechas personalizado (ignora el selector de mes interno si se proveen). */
  customDesde?: string;
  customHasta?: string;
}

/** Lo que hace falta para saber que dias tocaba trabajar. Es una capa: sin ella, el registro sigue. */
type Previstos = {
  horarios: HorarioPersona[];
  ausencias: AusenciaPersona[];
  cierres: string[];
  negocioHorarios: DiaNegocio[];
};

const DIA_CORTO = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const DIA_LARGO = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const FECHA = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

const conMayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
// A mediodia en UTC y formateado en UTC: el dia del registro no se mueve con el navegador.
const diaDe = (dia: string) => new Date(`${dia}T12:00:00Z`);
const diaCorto = (dia: string) => conMayuscula(DIA_CORTO.format(diaDe(dia)).replace(',', ''));
const diaLargo = (dia: string) => conMayuscula(DIA_LARGO.format(diaDe(dia)));
const fechaCorta = (iso: string) => FECHA.format(new Date(iso));

const QUE_PIDE = { anadir: 'Añadir marca', anular: 'Anular marca', corregir: 'Corregir marca' } as const;
const ESTADO_CORRECCION = {
  aprobada: { texto: 'Aprobada', tono: 'bien' },
  rechazada: { texto: 'Rechazada', tono: 'error' },
  pendiente: { texto: 'Pendiente', tono: 'aviso' },
} as const;

const quePide = (c: CorreccionJornada, zona: string) => {
  const marca = c.propuesta?.tipo ? ` · ${MARCA_LABEL[c.propuesta.tipo]} ${fmtHoraCorta(c.propuesta.marcado_at, zona)}` : '';
  return `${QUE_PIDE[c.tipo_solicitud]}${marca}`;
};
const quienPide = (c: CorreccionJornada) =>
  c.solicitada_por_nombre || (c.solicitada_por_rol === 'empresa' ? 'la empresa' : 'la persona trabajadora');

function MarcasDelDia({ fila }: { fila: FilaRegistro }) {
  const j = fila.jornada;
  if (!j) return <Marca tono="aviso">Sin fichar</Marca>;
  if (!j.incidencia && !j.en_curso && !fila.sospechosa) return null;
  return (
    <span className="r-incidencias">
      {j.incidencia ? <Marca tono="error">Falta la salida</Marca> : null}
      {j.en_curso ? <Marca tono="acento">En curso</Marca> : null}
      {fila.sospechosa ? <Marca tono="aviso">Revisa la salida</Marca> : null}
    </span>
  );
}

export function RegistroJornada({
  alcance, salon, profesionales, profesionalInicial, miProfesionalId, recargarToken, isMobile = false, customDesde, customHasta,
}: RegistroJornadaProps) {
  const [mesRef, setMesRef] = useState(() => new Date());
  const [profFiltro, setProfFiltro] = useState<string>(profesionalInicial ?? '');
  const [totales, setTotales] = useState<JornadaTotales | null>(null);
  const [asientos, setAsientos] = useState<AsientoJornada[]>([]);
  const [correcciones, setCorrecciones] = useState<CorreccionJornada[]>([]);
  const [previstos, setPrevistos] = useState<Previstos | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [descargando, setDescargando] = useState(false);
  const [resolviendo, setResolviendo] = useState(false);
  const [integridad, setIntegridad] = useState<{ integra: boolean; texto: string } | null>(null);
  const [diaAbierto, setDiaAbierto] = useState<FilaRegistro | null>(null);
  const [rechazando, setRechazando] = useState<CorreccionJornada | null>(null);
  const [notaRechazo, setNotaRechazo] = useState('');
  const [correccion, setCorreccion] = useState<null | {
    asiento?: AsientoJornada;
    profesionalId?: string | null;
    inicial?: { tipo?: TipoMarca; fecha?: string };
  }>(null);
  const breve = useBreve();

  const conRango = !!(customDesde && customHasta);
  const { desde, hasta } = useMemo(
    () => (customDesde && customHasta ? { desde: customDesde, hasta: customHasta } : rangoMes(mesRef)),
    [mesRef, customDesde, customHasta],
  );
  const esCentro = alcance === 'centro';
  const profArg = esCentro ? (profFiltro || null) : (miProfesionalId ?? null);
  // Sin ficha, alcance propio no pide nada: el servidor le devolveria todo el salon a un gestor.
  const sinFicha = !esCentro && !miProfesionalId;

  // Cambiar de mes dos veces seguidas lanza dos cargas: solo vale la ultima que se pidio.
  const secuencia = useRef(0);

  const cargar = useCallback(async () => {
    if (sinFicha) { setLoading(false); return; }
    const mia = ++secuencia.current;
    setLoading(true);
    setError(null);
    try {
      const [tot, asi, corr] = await Promise.all([
        cargarTotales(desde, hasta, profArg),
        cargarRegistro(desde, hasta, profArg),
        listarCorrecciones(undefined, profArg),
      ]);
      if (mia !== secuencia.current) return;
      setTotales(tot);
      setAsientos(asi);
      setCorrecciones(corr);
    } catch (err) {
      if (mia !== secuencia.current) return;
      reportarError(err, { origen: 'app', tipo: 'operativo' });
      setError(mensajeDeError(err));
    } finally {
      if (mia === secuencia.current) setLoading(false);
    }
  }, [desde, hasta, profArg, recargarToken, sinFicha]);

  useEffect(() => { cargar(); }, [cargar]);

  const idsPersonas = useMemo(
    () => (esCentro ? (profFiltro ? [profFiltro] : (profesionales ?? []).map((p) => p.id)) : (miProfesionalId ? [miProfesionalId] : [])),
    [esCentro, profFiltro, profesionales, miProfesionalId],
  );
  const claveIds = idsPersonas.join(',');

  useEffect(() => {
    if (idsPersonas.length === 0) { setPrevistos(null); return; }
    let vigente = true;
    (async () => {
      try {
        const perfil = await getUserProfile();
        const negocio = perfil?.negocio_id;
        if (!negocio) return;
        const [horarios, ausencias, cierres, negocioHorarios] = await Promise.all([
          supabase.from('horarios_profesional').select('profesional_id, dia_semana, hora_inicio').in('profesional_id', idsPersonas),
          supabase.from('bloqueos_profesional').select('profesional_id, inicio, fin, tipo')
            .eq('negocio_id', negocio).in('profesional_id', idsPersonas).neq('tipo', 'reserva_temporal')
            .lte('inicio', `${hasta}T23:59:59`).gte('fin', `${desde}T00:00:00`),
          supabase.from('cierres_negocio').select('fecha').eq('negocio_id', negocio).gte('fecha', desde).lte('fecha', hasta),
          supabase.from('negocio_horarios').select('dia_semana, abierto').eq('negocio_id', negocio),
        ]);
        const fallo = horarios.error ?? ausencias.error ?? cierres.error ?? negocioHorarios.error;
        if (fallo) throw fallo;
        if (!vigente) return;
        setPrevistos({
          horarios: (horarios.data ?? []) as HorarioPersona[],
          ausencias: (ausencias.data ?? []) as AusenciaPersona[],
          cierres: (cierres.data ?? []).map((c: { fecha: string }) => c.fecha),
          negocioHorarios: (negocioHorarios.data ?? []) as DiaNegocio[],
        });
      } catch (err) {
        // Sin esta capa el registro sigue siendo el registro: solo deja de marcar los dias sin fichar.
        reportarError(err, { origen: 'app', tipo: 'operativo' });
        if (vigente) setPrevistos(null);
      }
    })();
    return () => { vigente = false; };
    // claveIds resume idsPersonas: el array se rehace en cada render de quien lo pasa.
  }, [claveIds, desde, hasta]);

  const zona = totales?.zona ?? 'Europe/Madrid';
  const dias = totales?.dias ?? [];
  const personas = totales?.personas ?? [];
  const meTocan = correcciones.filter((c) => c.estado === 'pendiente' && c.me_toca);

  const sinFichar = useMemo(() => {
    if (!previstos) return new Map<string, string[]>();
    return diasSinFichar({ ...previstos, dias, desde, hasta, hoy: fechaEnZona(new Date(), zona), zona, personas: idsPersonas });
    // dias sale de totales, y idsPersonas de claveIds.
  }, [previstos, totales, desde, hasta, zona, claveIds]);

  const nombres = useMemo(() => {
    const m = new Map<string, string>((profesionales ?? []).map((p) => [p.id, p.nombre]));
    for (const p of personas) if (p.profesional_id) m.set(p.profesional_id, p.profesional);
    return m;
  }, [profesionales, totales]);

  const filas = useMemo(() => filasDelRegistro(dias, sinFichar, nombres), [totales, sinFichar, nombres]);
  const totalSinFichar = useMemo(() => [...sinFichar.values()].reduce((s, l) => s + l.length, 0), [sinFichar]);

  const nombrePeriodo = conRango ? `${fechaCorta(`${desde}T12:00:00`)} – ${fechaCorta(`${hasta}T12:00:00`)}` : nombreMes(mesRef);
  const nombreProf = esCentro
    ? (profFiltro ? (profesionales?.find((p) => p.id === profFiltro)?.nombre ?? 'Profesional') : 'Todo el equipo')
    : (personas[0]?.profesional ?? 'Mi registro');
  const conPersona = esCentro && !profFiltro;

  const descargarPdf = async () => {
    setDescargando(true);
    try {
      const { generarJornadaPdf, descargarBlob } = await import('@/lib/jornadaPdf.web');
      const blob = await generarJornadaPdf({
        salonNombre: salon?.nombre || 'Centro de trabajo',
        salonCif: salon?.cif ?? null,
        salonDireccion: salon?.direccion ?? null,
        profesional: nombreProf,
        desde, hasta, zona,
        dias,
        totalMinutos: totales?.total_minutos ?? 0,
        totalPausaMinutos: totales?.total_pausa_minutos ?? 0,
        incidencias: totales?.incidencias ?? 0,
        asientos,
      });
      descargarBlob(blob, `registro-jornada-${desde}-${hasta}.pdf`);
    } catch (err) {
      breve.mostrar(mensajeDeError(err), { error: true });
    } finally {
      setDescargando(false);
    }
  };

  const comprobarIntegridad = async () => {
    setIntegridad(null);
    try {
      const r = await verificarIntegridad();
      if (r.ok === false) { breve.mostrar(r.error || 'No se ha podido verificar.', { error: true }); return; }
      setIntegridad(r.integra
        ? { integra: true, texto: `Cadena íntegra: ${contar(r.asientos ?? 0, 'asiento')} verificados, ninguno alterado.` }
        : { integra: false, texto: `La cadena se rompe en el asiento nº ${r.primer_asiento_alterado}: alguien ha modificado el registro por fuera de la aplicación.` });
    } catch (err) {
      breve.mostrar(mensajeDeError(err), { error: true });
    }
  };

  const resolver = async (id: string, aprobar: boolean, nota?: string) => {
    setResolviendo(true);
    try {
      const r = await resolverCorreccion(id, aprobar, nota, miProfesionalId ?? null);
      if (r.ok === false) { breve.mostrar(r.error || 'No se ha podido resolver.', { error: true }); return; }
      breve.mostrar(aprobar ? 'Corrección autorizada y aplicada al registro.' : 'Corrección rechazada. La discrepancia queda registrada.');
      setRechazando(null);
      await cargar();
    } catch (err) {
      breve.mostrar(mensajeDeError(err), { error: true });
    } finally {
      setResolviendo(false);
    }
  };

  const mesAnterior = () => setMesRef((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1));
  const mesSiguiente = () => setMesRef((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1));
  const esMesActual = useMemo(() => {
    const hoy = new Date();
    return mesRef.getFullYear() === hoy.getFullYear() && mesRef.getMonth() === hoy.getMonth();
  }, [mesRef]);

  // Sin ficha de profesional no hay jornada propia que enseñar. Sin este corte,
  // una cuenta de gestor sin ficha veria aqui el registro de TODO el salon, que
  // no es lo que promete "Mi jornada".
  if (sinFicha) {
    return (
      <Vacio titulo="Aún no tienes registro de jornada">
        Tu cuenta no está vinculada a ninguna ficha de profesional. Pídele al responsable que te vincule desde Equipo.
      </Vacio>
    );
  }

  const puedoPedir = (a: AsientoJornada) => esCentro || !miProfesionalId || a.profesional_id === miProfesionalId;
  // Una jornada que cruza la medianoche acaba al dia siguiente, y esa salida es la que hay que poder
  // corregir: en los turnos falsos de 23 horas es justo la marca equivocada.
  const asientosDe = (f: FilaRegistro) => {
    const salida = f.jornada?.salida ? new Date(f.jornada.salida).getTime() : null;
    return asientos.filter((a) => a.profesional_id === f.profesionalId
      && (a.dia === f.dia || (a.dia > f.dia && salida !== null && new Date(a.marcado_at).getTime() <= salida)));
  };

  const abrirCorreccion = (c: NonNullable<typeof correccion>) => { setDiaAbierto(null); setCorreccion(c); };

  const horasDe = (f: FilaRegistro) => {
    const j = f.jornada;
    if (!j) return { entrada: '—', salida: '—', pausas: '—', total: '—' };
    return {
      entrada: fmtHoraCorta(j.entrada, zona),
      salida: j.en_curso ? '—' : fmtHoraCorta(j.salida, zona),
      pausas: j.minutos_pausa > 0 ? fmtMinutos(j.minutos_pausa) : '—',
      total: fmtMinutos(j.minutos),
    };
  };

  const listaDias = isMobile ? (
    <Lista>
      {filas.map((f) => {
        const h = horasDe(f);
        return (
          <Fila
            key={f.clave}
            titulo={conPersona ? `${diaCorto(f.dia)} · ${f.profesional}` : diaCorto(f.dia)}
            detalle={f.jornada ? `${h.entrada} a ${h.salida}${f.jornada.minutos_pausa > 0 ? ` · Pausas ${h.pausas}` : ''}` : 'Tocaba trabajar y no hay ninguna marca'}
            valor={<>{h.total}<small><MarcasDelDia fila={f} /></small></>}
            onPress={() => setDiaAbierto(f)}
            flecha
          />
        );
      })}
    </Lista>
  ) : (
    <div className="n-tabla-marco">
      <table className="n-tabla r-tabla">
        <thead>
          <tr>
            <th>Día</th>
            {conPersona ? <th>Persona</th> : null}
            <th>Entrada</th>
            <th>Salida</th>
            <th className="n-derecha">Pausas</th>
            <th className="n-derecha">Total</th>
            <th style={{ paddingLeft: 20 }}>Incidencias</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => {
            const h = horasDe(f);
            return (
              <tr key={f.clave} className={f.jornada ? undefined : 'r-falta'} onClick={() => setDiaAbierto(f)}>
                <td><Enlace onClick={(e) => { e.stopPropagation(); setDiaAbierto(f); }}>{diaCorto(f.dia)}</Enlace></td>
                {conPersona ? <td>{f.profesional}</td> : null}
                <td>{h.entrada}</td>
                <td>{h.salida}</td>
                <td className="n-derecha n-suave">{h.pausas}</td>
                <td className="n-derecha n-fuerte">{h.total}</td>
                <td style={{ paddingLeft: 20 }}><MarcasDelDia fila={f} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const detalleAsiento = (a: AsientoJornada) => (
    `Nº ${a.secuencia} · ${a.modalidad === 'remoto' ? 'Remoto' : 'Presencial'} · ${ORIGEN_LABEL[a.origen] ?? a.origen}`
  );
  const marcaAsiento = (a: AsientoJornada) => (
    a.estado === 'anulado' ? <Marca tono="error">Anulado</Marca> : a.corrige_a ? <Marca tono="aviso">Corrección</Marca> : null
  );

  const listaAsientos = isMobile ? (
    <Lista>
      {asientos.map((a) => (
        <Fila
          key={a.id}
          titulo={`${diaCorto(a.dia)} · ${a.hora.slice(0, 5)} · ${MARCA_LABEL[a.tipo] ?? a.tipo}`}
          detalle={conPersona ? `${a.profesional} · ${detalleAsiento(a)}` : detalleAsiento(a)}
          // Aqui no cabe una marca y Corregir a la vez, y una correccion ya lo dice en su origen.
          valor={a.estado === 'anulado' ? marcaAsiento(a) : undefined}
          accion={a.estado !== 'anulado' && puedoPedir(a)
            ? <Boton tipo="quieto" compacto onClick={() => abrirCorreccion({ asiento: a })}>Corregir</Boton>
            : undefined}
        />
      ))}
    </Lista>
  ) : (
    <div className="n-tabla-marco">
      <table className="n-tabla">
        <thead>
          <tr>
            <th>Nº</th>
            {conPersona ? <th>Persona</th> : null}
            <th>Fecha</th>
            <th>Hora</th>
            <th>Marca</th>
            <th>Modalidad</th>
            <th>Origen</th>
            <th aria-label="Acciones" />
          </tr>
        </thead>
        <tbody>
          {asientos.map((a) => {
            const anulado = a.estado === 'anulado';
            return (
              <tr key={a.id} className={anulado ? 'n-suave' : undefined}>
                <td className="n-suave">{a.secuencia}</td>
                {conPersona ? <td>{a.profesional}</td> : null}
                <td>{diaCorto(a.dia)}</td>
                <td>{a.hora.slice(0, 5)}</td>
                <td>
                  <span className={anulado ? 'r-tachado' : undefined}>{MARCA_LABEL[a.tipo] ?? a.tipo}</span>
                  {' '}{marcaAsiento(a)}
                </td>
                <td className="n-suave">{a.modalidad === 'remoto' ? 'Remoto' : 'Presencial'}</td>
                <td className="n-suave">{ORIGEN_LABEL[a.origen] ?? a.origen}</td>
                <td className="n-derecha">
                  {!anulado && puedoPedir(a) ? <Enlace onClick={() => abrirCorreccion({ asiento: a })}>Corregir</Enlace> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="r-registro">
      <div className="r-barra">
        {conRango ? (
          <div className="r-periodo"><span className="r-periodo-texto">{nombrePeriodo}</span></div>
        ) : (
          <div className="r-periodo">
            <Boton tipo="quieto" icono="chevron-back" className="r-flecha" aria-label="Mes anterior" onClick={mesAnterior} />
            <span className="r-periodo-texto">{nombrePeriodo}</span>
            <Boton tipo="quieto" icono="chevron-forward" className="r-flecha" aria-label="Mes siguiente" disabled={esMesActual} onClick={mesSiguiente} />
          </div>
        )}
        <div className="r-barra-acciones">
          {esCentro && profesionales && profesionales.length > 0 ? (
            <Selector aria-label="Persona" value={profFiltro} onChange={(e) => setProfFiltro(e.target.value)}>
              <option value="">Todo el equipo</option>
              {profesionales.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </Selector>
          ) : null}
          <Boton tipo={esCentro ? 'principal' : 'secundario'} icono="download-outline" disabled={descargando || loading} onClick={descargarPdf}>
            {descargando ? 'Generando…' : esCentro ? 'Descargar para la inspección' : 'Descargar mi registro'}
          </Boton>
        </div>
      </div>

      {error ? <Aviso tono="error" titulo="No se ha podido cargar el registro" texto={error} acciones={<Boton tipo="quieto" compacto onClick={cargar}>Reintentar</Boton>} /> : null}

      {meTocan.length > 0 ? (
        <div>
          <Aviso
            tono="aviso"
            titulo={meTocan.length === 1 ? 'Hay 1 corrección esperando tu autorización' : `Hay ${meTocan.length} correcciones esperando tu autorización`}
            texto="Un asiento solo puede cambiarse con la conformidad de la empresa y de la persona trabajadora. Tu decisión queda registrada y no se puede borrar."
          />
          {meTocan.map((c) => (
            <div key={c.id} className="r-caso">
              <div className="r-caso-titulo">{c.profesional} · {quePide(c, zona)}</div>
              <div className="r-caso-texto">«{c.motivo}», pedida por {quienPide(c)}</div>
              <div className="r-caso-acciones">
                <Boton tipo="tinta" compacto disabled={resolviendo} onClick={() => resolver(c.id, true)}>Autorizar</Boton>
                <Boton tipo="quieto" compacto disabled={resolviendo} onClick={() => { setNotaRechazo(''); setRechazando(c); }}>Rechazar</Boton>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {loading && !totales ? <Cargando lineas={6} /> : (
        <>
          <Cifras>
            <Cifra grande etiqueta="Tiempo efectivo" valor={fmtMinutos(totales?.total_minutos ?? 0)} nota={`${minutosADecimal(totales?.total_minutos ?? 0)} h en decimal`} />
            <Cifra
              etiqueta="Días con registro"
              valor={new Set(dias.map((d) => d.dia)).size}
              nota={totalSinFichar > 0 ? contar(totalSinFichar, 'día sin fichar', 'días sin fichar') : undefined}
            />
            <Cifra etiqueta="Pausas" valor={fmtMinutos(totales?.total_pausa_minutos ?? 0)} nota="No cuentan como trabajo" />
            <Cifra
              etiqueta="Incidencias"
              valor={totales?.incidencias ?? 0}
              nota={(totales?.incidencias ?? 0) > 0 ? 'Falta fichar la salida' : 'Todo cuadrado'}
            />
          </Cifras>

          <Seccion titulo="Día a día" nota={`Hora del centro (${zona})`}>
            {filas.length === 0
              ? <Vacio titulo="Sin fichajes">No hay fichajes registrados en {nombrePeriodo}.</Vacio>
              : listaDias}
          </Seccion>

          {/* Es lo que se adjunta al recibo de salarios. */}
          {personas.length > 1 ? (
            <Seccion titulo="Por persona">
              <Lista>
                {personas.map((p) => {
                  const faltan = p.profesional_id ? (sinFichar.get(p.profesional_id)?.length ?? 0) : 0;
                  const detalle = [
                    contar(p.dias_trabajados, 'día'),
                    p.incidencias > 0 ? contar(p.incidencias, 'incidencia') : null,
                    faltan > 0 ? contar(faltan, 'día sin fichar', 'días sin fichar') : null,
                  ].filter(Boolean).join(' · ');
                  const filtrable = esCentro && !!p.profesional_id && !!profesionales?.some((x) => x.id === p.profesional_id);
                  return (
                    <Fila
                      key={p.profesional_id ?? p.profesional}
                      inicio={<Avatar nombre={p.profesional} />}
                      titulo={p.profesional}
                      detalle={detalle}
                      valor={fmtMinutos(p.minutos)}
                      onPress={filtrable ? () => setProfFiltro(p.profesional_id ?? '') : undefined}
                      flecha={filtrable}
                    />
                  );
                })}
              </Lista>
            </Seccion>
          ) : null}

          <div>
            <Pliegue titulo="Asientos y descargas" nota={contar(asientos.length, 'asiento')}>
              <p className="n-parrafo" style={{ marginBottom: 14 }}>
                Los asientos no se pueden cambiar. Para arreglar algo se pide una corrección, que necesita el visto bueno de las dos partes.
              </p>
              <div className="r-pliegue-acciones">
                <Boton compacto onClick={() => abrirCorreccion({ profesionalId: profArg })}>Falta un fichaje</Boton>
                <Boton compacto icono="download-outline" disabled={dias.length === 0} onClick={() => descargarCSV(`jornada-totales-${desde}-${hasta}`, diasACSV(dias))}>
                  Totales en CSV
                </Boton>
                <Boton compacto icono="download-outline" disabled={asientos.length === 0} onClick={() => descargarCSV(`jornada-asientos-${desde}-${hasta}`, asientosACSV(asientos))}>
                  Asientos en CSV
                </Boton>
                {esCentro ? <Boton compacto onClick={comprobarIntegridad}>Verificar integridad</Boton> : null}
              </div>
              {integridad ? (
                <div style={{ marginBottom: 14 }}><Aviso tono={integridad.integra ? 'bien' : 'error'} texto={integridad.texto} /></div>
              ) : null}
              {asientos.length > 0 ? listaAsientos : <Vacio>Sin asientos en el periodo.</Vacio>}
            </Pliegue>

            {correcciones.length > 0 ? (
              <Pliegue titulo="Correcciones" nota={contar(correcciones.length, 'solicitud', 'solicitudes')}>
                <p className="n-parrafo" style={{ marginBottom: 6 }}>
                  Constancia de quién pidió cada cambio, cuándo, por qué y quién lo autorizó o lo rechazó. No se puede borrar.
                </p>
                {correcciones.map((c) => {
                  const estado = ESTADO_CORRECCION[c.estado];
                  return (
                    <div key={c.id} className="r-caso">
                      <div className="r-caso-cabeza">
                        <span className="r-caso-titulo">{c.profesional} · {quePide(c, zona)}</span>
                        <Marca tono={estado.tono}>{estado.texto}</Marca>
                      </div>
                      <div className="r-caso-texto">
                        «{c.motivo}», pedida por {quienPide(c)} el {fechaCorta(c.created_at)}
                        {c.resuelta_at ? `. Resuelta por ${c.resuelta_por_nombre || 'quien corresponde'} el ${fechaCorta(c.resuelta_at)}` : ''}
                      </div>
                      {c.discrepancia ? <div className="r-caso-texto n-error-texto">Discrepancia: {c.discrepancia}</div> : null}
                    </div>
                  );
                })}
              </Pliegue>
            ) : null}
          </div>
        </>
      )}

      {diaAbierto ? (
        <Hoja
          titulo={diaLargo(diaAbierto.dia)}
          detalle={esCentro ? diaAbierto.profesional : undefined}
          onCerrar={() => setDiaAbierto(null)}
          pie={(
            <Boton
              tipo="secundario" ancho
              onClick={() => abrirCorreccion({
                profesionalId: diaAbierto.profesionalId,
                // Lo que suele faltar ese dia: la salida si la jornada se quedo abierta, y si no hay
                // nada, la entrada.
                inicial: { tipo: diaAbierto.jornada?.incidencia ? 'salida' : 'entrada', fecha: diaAbierto.dia },
              })}
            >
              Falta un fichaje
            </Boton>
          )}
        >
          {diaAbierto.jornada ? (
            <div style={{ marginBottom: 18 }}>
              <Cifras>
                <Cifra etiqueta="Trabajado" valor={fmtMinutos(diaAbierto.jornada.minutos)} />
                <Cifra etiqueta="Pausas" valor={diaAbierto.jornada.minutos_pausa > 0 ? fmtMinutos(diaAbierto.jornada.minutos_pausa) : '—'} />
              </Cifras>
            </div>
          ) : null}
          {diaAbierto.sospechosa ? (
            <div style={{ marginBottom: 14 }}>
              <Aviso tono="aviso" titulo="Esta jornada no parece real" texto="Suele ser una salida que se olvidó y se fichó al día siguiente. Corrige la salida con la hora de verdad." />
            </div>
          ) : null}
          {diaAbierto.jornada?.incidencia ? (
            <div style={{ marginBottom: 14 }}>
              <Aviso tono="error" titulo="Falta la salida" texto="Mientras no se corrija, este tramo no suma horas." />
            </div>
          ) : null}
          {asientosDe(diaAbierto).length === 0 ? (
            <Vacio titulo="Sin marcas este día">Si trabajaste y no fichaste, pide una corrección.</Vacio>
          ) : (
            <Lista>
              {asientosDe(diaAbierto).map((a) => (
                <Fila
                  key={a.id}
                  titulo={`${a.dia === diaAbierto.dia ? '' : `${diaCorto(a.dia)} · `}${a.hora.slice(0, 5)} · ${MARCA_LABEL[a.tipo] ?? a.tipo}`}
                  detalle={detalleAsiento(a)}
                  valor={marcaAsiento(a)}
                  accion={a.estado !== 'anulado' && puedoPedir(a)
                    ? <Boton tipo="quieto" compacto onClick={() => abrirCorreccion({ asiento: a })}>Corregir</Boton>
                    : undefined}
                />
              ))}
            </Lista>
          )}
        </Hoja>
      ) : null}

      {rechazando ? (
        <Dialogo
          titulo="Rechazar la corrección"
          texto="El motivo queda registrado como discrepancia."
          confirmar="Rechazar"
          peligro
          ocupado={resolviendo}
          onConfirmar={() => resolver(rechazando.id, false, notaRechazo.trim() || undefined)}
          onCancelar={() => setRechazando(null)}
        >
          <Campo etiqueta="Motivo del rechazo">
            <Area value={notaRechazo} rows={3} onChange={(e) => setNotaRechazo(e.target.value)} />
          </Campo>
        </Dialogo>
      ) : null}

      {correccion ? (
        <HojaCorreccion
          asiento={correccion.asiento}
          profesionales={esCentro ? profesionales : undefined}
          profesionalPorDefecto={correccion.asiento?.profesional_id ?? correccion.profesionalId ?? miProfesionalId ?? (esCentro ? (profFiltro || null) : null)}
          zona={zona}
          inicial={correccion.inicial}
          onCerrar={() => setCorreccion(null)}
          onHecho={async (mensaje) => { setCorreccion(null); breve.mostrar(mensaje); await cargar(); }}
        />
      ) : null}

      {breve.nodo}
    </div>
  );
}
