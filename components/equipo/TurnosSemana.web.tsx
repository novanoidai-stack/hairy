// La semana del equipo de un vistazo: quien trabaja cada dia, en que horario y quien falta. Antes habia
// que abrir las fichas una a una. El estado se ve por la forma (equipo.css) y el texto dice el resto.
import { useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Aviso, Boton, Cargando, Enlace, Fila, Lista, Vacio } from '@/components/numeros/kit.web';
import { formatNumero } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import { aFecha, diaProfesional, lunesDe, NOMBRES_DIA, numeroDia, semanaDe, sumarDias, textoLargo, textoRango, type Fecha } from '@/lib/equipo/fechas';
import { etiquetaAusencia, type FilaBloqueo } from '@/lib/equipo/ausencias';
import { horaCorta, semanaDelEquipo, textoEstado, textoParciales, tramoCorto, type ColumnaSemana, type EstadoDia } from '@/lib/equipo/turnos';
import { leerBloqueos, type DatosEquipo } from './datosEquipo';
import type { SeccionFicha } from './FichaPersona.web';
import { local } from '@/lib/negocio/local';

const DIA_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function textoSalon(c: ColumnaSemana): string {
  if (c.esFestivo) return c.festivo || 'Cerrado';
  if (!c.abierto) return 'Cerrado';
  if (!c.apertura || !c.cierre) return '';
  const min = (h: string) => { const [a, b] = h.split(':').map(Number); return a * 60 + (b || 0); };
  return `${horaCorta(min(c.apertura))}–${horaCorta(min(c.cierre))}`;
}

function Celda({ estado, nombre, fecha, onPress }: { estado: EstadoDia; nombre: string; fecha: Fecha; onPress: () => void }) {
  const etiqueta = `${nombre}, ${textoLargo(fecha)}: ${textoEstado(estado, fecha)}`;
  if (estado.clase === 'cerrado' || estado.clase === 'inactiva') return <span aria-label={etiqueta} />;
  if (estado.clase === 'ausente') {
    return <button type="button" className="eq-turno ausente" aria-label={etiqueta} onClick={onPress}>{etiquetaAusencia(estado.tipo)}</button>;
  }
  if (estado.clase === 'trabaja') {
    const pendiente = estado.parciales.some((p) => p.pendiente);
    const clase = `eq-turno ${pendiente ? 'pendiente' : 'trabaja'}${estado.choque ? ' aviso' : ''}`;
    const nota = textoParciales(estado.parciales);
    return (
      <button type="button" className={clase} aria-label={etiqueta} title={nota ?? undefined} onClick={onPress}>
        {estado.tramos.map((t) => <span key={t.ini}>{tramoCorto(t)}</span>)}
        {nota ? <small>{nota}</small> : null}
      </button>
    );
  }
  const pendiente = estado.clase === 'libra' && estado.parciales.some((p) => p.pendiente);
  return (
    <button type="button" className={`eq-turno ${pendiente ? 'pendiente' : 'libra'}`} aria-label={etiqueta} onClick={onPress}>
      {estado.clase === 'sin_horario' ? 'Sin horario' : 'Libra'}
    </button>
  );
}

export function TurnosSemana({ datos, isMobile, puedeAjustes, onAjustes, onAbrir }: {
  datos: DatosEquipo;
  isMobile: boolean;
  puedeAjustes: boolean;
  onAjustes: () => void;
  onAbrir: (id: string, seccion: SeccionFicha, dia: number | null) => void;
}) {
  const hoy = aFecha(new Date());
  const [lunes, setLunes] = useState(lunesDe(hoy));
  const [sel, setSel] = useState(hoy);
  const [bloqueos, setBloqueos] = useState<FilaBloqueo[] | null>(null);
  const [error, setError] = useState('');
  const dias = useMemo(() => semanaDe(lunes), [lunes]);

  useEffect(() => {
    let vivo = true;
    setBloqueos(null);
    leerBloqueos(datos.negocioId, lunes, sumarDias(lunes, 6))
      .then((b) => { if (vivo) { setBloqueos(b); setError(''); } })
      .catch((e) => { if (vivo) { setBloqueos([]); setError(mensajeDeError(e, 'No se pudieron cargar las ausencias.')); } });
    return () => { vivo = false; };
    // datos cambia al guardar en una ficha: asi la semana enseña lo recien guardado.
  }, [datos, lunes]);

  const semana = useMemo(() => semanaDelEquipo(
    datos.personas.filter((p) => p.activo), dias,
    { horarios: datos.horarios, cierres: datos.cierres, salon: datos.salon, bloqueos: bloqueos ?? [] },
  ), [datos, dias, bloqueos]);

  const irA = (n: number) => {
    const nuevo = sumarDias(lunes, n * 7);
    setLunes(nuevo);
    setSel(n === 0 ? hoy : nuevo);
  };
  const choques = semana.filas.flatMap((f) => f.dias.flatMap((d) => (
    d.estado.clase === 'trabaja' && d.estado.choque ? [`${f.persona.nombre}, ${NOMBRES_DIA[diaProfesional(d.fecha)]}`] : [])));
  const abrir = (id: string, estado: EstadoDia, fecha: Fecha) => onAbrir(id, estado.clase === 'ausente' ? 'ausencias' : 'horario', estado.clase === 'ausente' ? null : diaProfesional(fecha));

  const nav = (
    <div className="eq-semana-nav">
      <button type="button" className="eq-flecha" aria-label="Semana anterior" onClick={() => irA(-1)}><Ionicons color="currentColor" name="chevron-back" size={18} /></button>
      <button type="button" className="eq-flecha" aria-label="Semana siguiente" onClick={() => irA(1)}><Ionicons color="currentColor" name="chevron-forward" size={18} /></button>
      <strong>{textoRango(dias[0], dias[6])}</strong>
      {lunes !== lunesDe(hoy) ? <Boton tipo="quieto" compacto onClick={() => { setLunes(lunesDe(hoy)); setSel(hoy); }}>Hoy</Boton> : null}
      {puedeAjustes && !isMobile ? <span className="eq-empuja"><Enlace neutro onClick={onAjustes}>{local('Horario del salón')}</Enlace></span> : null}
    </div>
  );

  if (semana.filas.length === 0) {
    return <>{nav}<Vacio titulo="Todavía no hay nadie en el equipo">Añade a la primera persona y aquí verás su semana.</Vacio></>;
  }

  const avisos = (
    <>
      {error ? <div className="eq-bloque"><Aviso tono="error" texto={error} /></div> : null}
      {choques.length > 0 ? (
        <div className="eq-bloque">
          <Aviso tono="aviso" titulo={local('Turnos fuera del horario del salón')} texto={`${choques.join(' · ')}. El portal ofrece estas horas igualmente.`} />
        </div>
      ) : null}
    </>
  );

  if (isMobile) {
    const i = Math.max(0, dias.indexOf(sel));
    const columna = semana.columnas[i];
    const del = semana.filas.map((f) => ({ persona: f.persona, estado: f.dias[i].estado }));
    const trabajan = del.filter((x) => x.estado.clase === 'trabaja');
    const resto = del.filter((x) => x.estado.clase !== 'trabaja');
    const fila = (x: (typeof del)[number]) => (
      <Fila
        key={x.persona.id} inicio={<Avatar nombre={x.persona.nombre} foto={x.persona.foto_perfil} tamano={36} />} titulo={x.persona.nombre}
        detalle={textoEstado(x.estado, dias[i])} flecha onPress={() => abrir(x.persona.id, x.estado, dias[i])}
      />
    );
    return (
      <>
        {nav}
        {avisos}
        <div className="eq-dias" role="group" aria-label="Día de la semana">
          {semana.columnas.map((c) => (
            <button
              key={c.fecha} type="button" className={`eq-dia${c.abierto ? '' : ' cerrado'}${c.fecha === hoy ? ' hoy' : ''}`} aria-pressed={c.fecha === sel}
              aria-label={`${textoLargo(c.fecha)}: ${c.abierto ? `trabajan ${c.trabajan}` : 'cerrado'}`} onClick={() => setSel(c.fecha)}
            >
              {DIA_CORTO[diaProfesional(c.fecha)]}
              <strong>{numeroDia(c.fecha)}</strong>
              <small>{c.abierto ? formatNumero(c.trabajan) : '–'}</small>
            </button>
          ))}
        </div>
        {bloqueos === null ? <Cargando lineas={3} /> : (
          <>
            {!columna.abierto ? <div className="eq-bloque"><Aviso titulo={columna.esFestivo ? local`Salón cerrado${columna.festivo ? `: ${columna.festivo}` : ''}` : local('El salón no abre este día')} /></div> : null}
            {trabajan.length > 0 ? <div className="eq-grupo"><h2 className="eq-grupo-titulo">Trabajan</h2><Lista>{trabajan.map(fila)}</Lista></div> : null}
            {resto.length > 0 ? <div className="eq-grupo"><h2 className="eq-grupo-titulo">No trabajan</h2><Lista>{resto.map(fila)}</Lista></div> : null}
          </>
        )}
        {puedeAjustes ? <p className="n-t13" style={{ marginTop: 20 }}><Enlace neutro onClick={onAjustes}>{local('Horario del salón')}</Enlace></p> : null}
      </>
    );
  }

  return (
    <>
      {nav}
      {avisos}
      {bloqueos === null ? <Cargando lineas={5} /> : (
        <div className="n-tabla-marco">
          <table className="eq-turnos">
            <thead>
              <tr>
                <th className="eq-col-persona" scope="col" aria-label="Persona" />
                {semana.columnas.map((c) => (
                  <th key={c.fecha} scope="col" className={c.fecha === hoy ? 'hoy' : undefined}>
                    <strong>{DIA_CORTO[diaProfesional(c.fecha)]} {numeroDia(c.fecha)}</strong>
                    {textoSalon(c)}
                  </th>
                ))}
                <th className="eq-col-horas" scope="col">Horas</th>
              </tr>
            </thead>
            <tbody>
              {semana.filas.map((f) => (
                <tr key={f.persona.id}>
                  <th scope="row">
                    <span className="eq-turnos-persona">
                      <Avatar nombre={f.persona.nombre} foto={f.persona.foto_perfil} tamano={32} />
                      <span>{f.persona.nombre}</span>
                    </span>
                  </th>
                  {f.dias.map((d) => (
                    <td key={d.fecha}><Celda estado={d.estado} nombre={f.persona.nombre} fecha={d.fecha} onPress={() => abrir(f.persona.id, d.estado, d.fecha)} /></td>
                  ))}
                  <td className="eq-horas">{formatNumero(f.minutos / 60, 1)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Trabajan</th>
                {semana.columnas.map((c) => <td key={c.fecha}>{c.abierto ? formatNumero(c.trabajan) : ''}</td>)}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </>
  );
}
