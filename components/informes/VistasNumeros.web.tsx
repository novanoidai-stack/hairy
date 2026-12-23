// Las cuatro lecturas de Numeros. Pocas cifras, comparadas con el periodo anterior, y debajo el
// detalle para quien quiera bajar. Todo lo que se pinta aqui llega ya calculado: las cuentas viven
// en lib/informes/lecturaNegocio.ts, con tests.
import { useMemo, type ReactNode } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { BarrasLista, GraficaColumnas, GraficaLinea, MapaCalor, useTintaSobreGris, type PuntoLinea } from '@/components/charts/Graficas.web';
import { Barra, Boton, Cifra, Cifras, Delta, Enlace, Fila, Lista, Pliegue, Seccion, Vacio } from '@/components/numeros/kit.web';
import { contar, formatEUR, formatNumero, formatPct } from '@/lib/dinero';
import { etiquetaCategoria } from '@/lib/gastos';
import { alfa, DESIGN_TOKENS } from '@/lib/designTokens';
import { METODO_LABEL } from '@/lib/caja/resumenDia';
import {
  descomponerIngresos, etiquetaCanal, mayoresCambios, variacion,
  type Accion, type ClientaEnRiesgo, type Medidas, type Periodos, type PuntoAcumulado,
} from '@/lib/informes/lecturaNegocio';
import type { Cohortes, EmbudoFidelizacion, FrecuenciaRetorno } from '@/lib/informes/retencionClientes';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

const eur0 = (c: number) => formatEUR(c, { decimales: 'nunca' });

export type Reparto = Map<string, number>;

export type DatosNumeros = {
  periodos: Periodos;
  etiquetaAnterior: string;
  m: Medidas;
  mAnt: Medidas;
  serie: PuntoAcumulado[];
  ocupacionPct: number | null;
  ocupacionAntPct: number | null;
  ocupacionPorProf: Array<{ id: string; nombre: string; pct: number | null; eurosHoraCents: number | null }>;
  /** Citas que faltan del periodo, a precio de catalogo. Es previsto, no ingreso. */
  reservadoCents: number;
  objetivoCents: number | null;
  gastosCents: number;
  gastosAntCents: number;
  gastosPorCategoria: Map<string, number>;
  nuevas: number;
  nuevasAnt: number;
  porServicio: Reparto;
  porServicioAnt: Reparto;
  porProfesional: Reparto;
  porProfesionalAnt: Reparto;
  porClienta: Reparto;
  porMetodo: Reparto;
  serviciosCents: number;
  productosCents: number;
  porDiaSemana: number[];
  mapa: number[][];
  ausenciasPorServicio: Reparto;
  motivosCancelacion: Array<{ motivo: string; veces: number }>;
  canceladasCliente: number;
  reposoPct: number | null;
  reposoMin: number;
  huecoMin: number | null;
  reservas: { total: number; solas: number; porCanal: Map<string, number> };
  combos: Array<{ combo: string; veces: number }>;
  acciones: Accion[];
  nombreServicio: (id: string) => string;
  nombreProfesional: (id: string) => string;
  nombreClienta: (id: string) => string;
  baseFidelizada: Array<{ fecha: Date; valor: number }>;
  embudo: EmbudoFidelizacion;
  frecuencia: FrecuenciaRetorno;
  cohortes: Cohortes;
  fraseCohortes: string;
  enRiesgo: ClientaEnRiesgo[];
  valoracion: { media: number; total: number } | null;
  historicoRecortado: boolean;
  isMobile: boolean;
  ir: (destino: string) => void;
};

const tituloEje = (p: Periodos, d: Date) => {
  if (p.tipo === 'anio') return format(d, 'MMMM', { locale: es });
  if (p.tipo === 'trimestre') return `semana del ${format(d, 'd MMM', { locale: es })}`;
  return format(d, "EEEE d 'de' MMMM", { locale: es });
};

function puntosDe(p: Periodos, serie: PuntoAcumulado[]): PuntoLinea[] {
  const paso = serie.length > 16 ? Math.ceil(serie.length / 6) : serie.length > 8 ? 2 : 1;
  return serie.map((s, i) => ({
    // Si la ultima marca cae pegada a la penultima se pisan: mejor una menos.
    eje: (i % paso === 0 && serie.length - 1 - i >= paso / 2) || i === serie.length - 1
      ? (p.tipo === 'anio' ? format(s.desde, 'MMM', { locale: es }) : p.tipo === 'semana' ? format(s.desde, 'EEE', { locale: es }) : format(s.desde, 'd MMM', { locale: es }))
      : '',
    titulo: tituloEje(p, s.desde),
    valor: s.valor != null ? s.valor : null,
    referencia: s.referencia,
  }));
}

export function frasesPorQue(d: DatosNumeros): string[] {
  const { m, mAnt } = d;
  const frases: string[] = [];
  const motivos = descomponerIngresos(m, mAnt);
  if (motivos) {
    const dif = m.cobros - mAnt.cobros;
    if (dif !== 0) {
      frases.push(`${contar(Math.abs(dif), 'cobro')} ${dif > 0 ? 'más' : 'menos'}: ${dif > 0 ? 'suma' : 'resta'} ${eur0(Math.abs(motivos.porVolumenCents))}.`);
    }
    const difTicket = (m.ticketMedioCents ?? 0) - (mAnt.ticketMedioCents ?? 0);
    if (Math.abs(difTicket) >= 50) {
      frases.push(voz(`Cada clienta gasta ${formatEUR(Math.abs(difTicket), { decimales: 'auto' })} ${difTicket > 0 ? 'más' : 'menos'} de media: ${motivos.porTicketCents >= 0 ? 'suma' : 'resta'} ${eur0(Math.abs(motivos.porTicketCents))}.`, `Cada cliente gasta ${formatEUR(Math.abs(difTicket), { decimales: 'auto' })} ${difTicket > 0 ? 'más' : 'menos'} de media: ${motivos.porTicketCents >= 0 ? 'suma' : 'resta'} ${eur0(Math.abs(motivos.porTicketCents))}.`));
    }
  }
  const srv = mayoresCambios(d.porServicio, d.porServicioAnt);
  if (srv.sube && srv.sube.diferencia >= 2000) frases.push(`${d.nombreServicio(srv.sube.id)} es lo que más sube: ${eur0(srv.sube.diferencia)} más.`);
  if (srv.baja && srv.baja.diferencia <= -2000) frases.push(`${d.nombreServicio(srv.baja.id)} es lo que más baja: ${eur0(Math.abs(srv.baja.diferencia))} menos.`);
  const prof = mayoresCambios(d.porProfesional, d.porProfesionalAnt);
  if (prof.baja && prof.baja.diferencia <= -5000) frases.push(`${d.nombreProfesional(prof.baja.id)} factura ${eur0(Math.abs(prof.baja.diferencia))} menos que entonces.`);
  if (m.ausencias > 0) frases.push(`${contar(m.ausencias, 'ausencia')}: se han dejado de ingresar ${eur0(m.perdidoAusenciasCents)}.`);
  return frases.slice(0, 5);
}

/** Una frase con su cifra en negrita: al bajar por la lista el ojo se queda con los numeros. */
function conCifras(frase: string): ReactNode[] {
  return frase.split(/(\d[\d.,]*(?:\s?(?:€|%))?)/).map((trozo, i) => (i % 2 ? <b key={i} className="n-fuerte">{trozo}</b> : trozo));
}

export function VistaResumen({ d, analisis, onObjetivo }: { d: DatosNumeros; analisis: ReactNode; onObjetivo: () => void }) {
  const { m, mAnt, periodos: p } = d;
  const v = variacion(m.ingresosCents, mAnt.ingresosCents);
  const puntos = useMemo(() => puntosDe(p, d.serie), [p, d.serie]);
  const frases = frasesPorQue(d);
  const resultado = m.ingresosCents - d.gastosCents;
  const hayDatos = m.cobros > 0 || m.citasHechas > 0;

  if (!hayDatos) {
    return <Vacio titulo="Sin movimiento en este periodo">{local('Cuando cobres y atiendas citas, aquí verás cómo va el salón.')}</Vacio>;
  }

  return (
    <>
      <div data-demo="informes-evolucion">
        <div className="n-dia" style={{ marginBottom: 0 }}>
          <Cifra
            grande
            etiqueta={p.enCurso ? 'Llevas' : 'Ingresos'}
            valor={eur0(m.ingresosCents)}
            nota={v != null
              ? <><Delta pct={v} /> frente a {eur0(mAnt.ingresosCents)} {d.etiquetaAnterior}</>
              : 'Sin periodo anterior con el que comparar.'}
          />
          {p.enCurso && d.reservadoCents > 0 ? (
            <Cifra grande derecha etiqueta="Ya reservado" valor={eur0(d.reservadoCents)} nota="Citas que faltan, a precio de catálogo" />
          ) : null}
        </div>
        {p.tipo === 'mes' ? (
          d.objetivoCents ? (
            <div style={{ marginTop: 14, maxWidth: 420 }}>
              <div className="n-t13 n-suave" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 5 }}>
                <span>{formatPct(Math.min(999, (m.ingresosCents / d.objetivoCents) * 100))} del objetivo de {eur0(d.objetivoCents)}</span>
                <Enlace neutro onClick={onObjetivo}>Cambiar</Enlace>
              </div>
              <Barra pct={(m.ingresosCents / d.objetivoCents) * 100} acento />
            </div>
          ) : <div style={{ marginTop: 8 }}><Enlace onClick={onObjetivo}>Ponerte un objetivo</Enlace></div>
        ) : null}
        <div style={{ marginTop: 18 }}>
          <GraficaLinea
            puntos={puntos}
            formato={eur0}
            etiquetaValor="Este periodo"
            etiquetaReferencia="El anterior"
            resumen={`Ingresos acumulados: ${eur0(m.ingresosCents)}.`}
          />
        </div>
      </div>

      <div style={{ marginTop: 32 }} data-demo="informes-kpis">
        <Cifras>
          <Cifra etiqueta="Citas hechas" valor={formatNumero(m.citasHechas)} nota={<Delta pct={variacion(m.citasHechas, mAnt.citasHechas)} />} />
          <Cifra etiqueta="Ticket medio" valor={m.ticketMedioCents != null ? formatEUR(m.ticketMedioCents, { decimales: 'auto' }) : '—'} nota={<Delta pct={variacion(m.ticketMedioCents, mAnt.ticketMedioCents)} />} />
          {d.ocupacionPct != null ? (
            <Cifra
              etiqueta="Ocupación"
              valor={formatPct(d.ocupacionPct)}
              nota={d.ocupacionAntPct != null ? <Delta puntos={d.ocupacionPct - d.ocupacionAntPct} /> : undefined}
            />
          ) : null}
          <Cifra etiqueta={voz('Clientas nuevas', 'Clientes nuevos')} valor={formatNumero(d.nuevas)} nota={<Delta pct={variacion(d.nuevas, d.nuevasAnt)} />} />
          {d.gastosCents > 0 ? (
            <Cifra etiqueta="Tras gastos" valor={eur0(resultado)} nota="Sin nóminas ni comisiones si no están apuntadas" />
          ) : null}
        </Cifras>
      </div>

      <Seccion titulo="Por qué">
        <div data-demo="informes-ocupacion">
          {frases.length === 0 ? <Vacio>Nada que destaque frente al periodo anterior.</Vacio> : (
            <Lista>{frases.map((f) => <div key={f} className="n-fila"><span>{conCifras(f)}</span></div>)}</Lista>
          )}
        </div>
      </Seccion>

      {d.acciones.length > 0 ? (
        <Seccion titulo="Qué hacer">
          <Lista>
            {d.acciones.map((a) => (
              <Fila key={a.id} titulo={a.titulo} detalle={a.detalle} accion={<Boton compacto onClick={() => d.ir(a.destino)}>{a.etiqueta}</Boton>} />
            ))}
          </Lista>
        </Seccion>
      ) : null}

      <Seccion>{analisis}</Seccion>
    </>
  );
}

const filasReparto = (r: Reparto, nombre: (id: string) => string, tope = 8) =>
  Array.from(r.entries()).sort((a, b) => b[1] - a[1]).slice(0, tope).map(([id, valor]) => ({ id, etiqueta: nombre(id), valor }));

export function VistaIngresos({ d }: { d: DatosNumeros }) {
  const { m } = d;
  const resultado = m.ingresosCents - d.gastosCents;
  const dias = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const mejorDia = d.porDiaSemana.indexOf(Math.max(...d.porDiaSemana));
  return (
    <>
      <Cifras>
        <Cifra grande etiqueta="Ingresos" valor={eur0(m.ingresosCents)} nota={<Delta pct={variacion(m.ingresosCents, d.mAnt.ingresosCents)} />} />
        <Cifra grande etiqueta="Gastos apuntados" valor={eur0(d.gastosCents)} nota={<Delta bueno="baja" pct={variacion(d.gastosCents, d.gastosAntCents)} />} />
        <Cifra grande etiqueta={resultado >= 0 ? 'Has ganado' : 'Has perdido'} valor={eur0(Math.abs(resultado))} nota={d.gastosCents === 0 ? 'Sin gastos apuntados no es real' : undefined} />
      </Cifras>
      <p className="n-parrafo" style={{ marginTop: 14 }}>
        La propina no cuenta: es de quien la recibe. Solo resta lo que esté apuntado en Gastos.{' '}
        <Enlace onClick={() => d.ir('/(tabs)/caja?seccion=gastos')}>Abrir gastos</Enlace>
      </p>

      <Seccion titulo="Qué se vende" nota={`Servicios ${eur0(d.serviciosCents)} · Productos ${eur0(d.productosCents)}`}>
        {d.porServicio.size === 0 ? <Vacio>Sin líneas de cobro en este periodo.</Vacio> : <BarrasLista filas={filasReparto(d.porServicio, d.nombreServicio)} formato={eur0} />}
      </Seccion>

      <Seccion titulo="Quién factura" accion={<Enlace neutro onClick={() => d.ir('/(tabs)/equipo')}>Comisiones en Equipo</Enlace>}>
        {d.porProfesional.size === 0 ? <Vacio>Sin cobros asignados a nadie.</Vacio> : <BarrasLista filas={filasReparto(d.porProfesional, d.nombreProfesional)} formato={eur0} />}
      </Seccion>

      <Seccion titulo="Qué día se cobra" nota={m.cobros > 0 ? `El mejor, ${dias[mejorDia].toLowerCase()}` : undefined}>
        <GraficaColumnas
          barras={d.porDiaSemana.map((valor, i) => ({ eje: dias[i], valor, destacada: m.cobros > 0 && i === mejorDia }))}
          formato={eur0}
          resumen="Ingresos por día de la semana"
        />
      </Seccion>

      <Seccion titulo="Cómo pagan">
        <Lista>
          {Array.from(d.porMetodo.entries()).sort((a, b) => b[1] - a[1]).map(([metodo, cents]) => (
            <Fila key={metodo} titulo={METODO_LABEL[metodo] ?? metodo} valor={eur0(cents)} />
          ))}
          {m.descuentosCents > 0 ? <Fila titulo="Descuentos dados" valor={eur0(m.descuentosCents)} /> : null}
          {m.propinasCents > 0 ? <Fila titulo="Propinas" detalle="Aparte de los ingresos" valor={eur0(m.propinasCents)} /> : null}
        </Lista>
      </Seccion>

      {d.gastosPorCategoria.size > 0 ? (
        <Seccion titulo="En qué se gasta">
          <BarrasLista filas={filasReparto(d.gastosPorCategoria, (id) => etiquetaCategoria(id))} formato={eur0} />
        </Seccion>
      ) : null}

      <Seccion titulo={voz('Mejores clientas', 'Mejores clientes')}>
        {d.porClienta.size === 0 ? <Vacio>{voz('Sin cobros con clienta.', 'Sin cobros con cliente.')}</Vacio> : <BarrasLista filas={filasReparto(d.porClienta, d.nombreClienta)} formato={eur0} />}
      </Seccion>

      {d.combos.length > 0 ? (
        <Seccion titulo="Lo que se pide junto">
          <Lista>{d.combos.map((c) => <Fila key={c.combo} titulo={c.combo} valor={`${c.veces} veces`} />)}</Lista>
        </Seccion>
      ) : null}
    </>
  );
}

// La primera y la ultima no tienen tope: hay quien abre a las 8 y quien cierra a las 21.
const FRANJAS = ['Hasta 11', '11–13', '13–15', '15–17', 'Desde 17'];
const FRANJAS_LARGAS = ['antes de las 11', 'de 11 a 13', 'de 13 a 15', 'de 15 a 17', 'desde las 17'];
const DIAS_MAPA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const DIAS_LARGOS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export function VistaAgenda({ d }: { d: DatosNumeros }) {
  const { m, mAnt } = d;
  const maxMapa = Math.max(...d.mapa.flat(), 1);
  const reservasFuera = Array.from(d.reservas.porCanal.entries()).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <Cifras>
        <Cifra grande etiqueta="Ocupación" valor={d.ocupacionPct != null ? formatPct(d.ocupacionPct) : '—'} nota={d.ocupacionPct != null ? voz('Minutos con clienta sobre minutos de horario', 'Minutos con cliente sobre minutos de horario') : 'Falta el horario del equipo'} />
        <Cifra grande etiqueta="Ausencias" valor={formatNumero(m.ausencias)} nota={m.tasaAusenciaPct != null ? `${formatPct(m.tasaAusenciaPct, 1)} de las citas` : undefined} />
        <Cifra grande etiqueta="Canceladas" valor={formatNumero(m.canceladas)} nota={<Delta bueno="baja" pct={variacion(m.canceladas, mAnt.canceladas)} />} />
      </Cifras>

      {d.ocupacionPorProf.some((p) => p.pct != null) ? (
        <Seccion titulo="Ocupación por persona">
          <Lista>
            {d.ocupacionPorProf.filter((p) => p.pct != null).map((p) => (
              <div key={p.id} style={{ padding: '9px 2px', borderBottom: '1px solid var(--m-linea)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
                  <span>{p.nombre}</span>
                  <span className="n-num">
                    {p.eurosHoraCents != null ? <span className="n-suave n-t13" style={{ marginRight: 10 }}>{eur0(p.eurosHoraCents)} por hora</span> : null}
                    {formatPct(p.pct)}
                  </span>
                </div>
                <Barra pct={p.pct ?? 0} />
              </div>
            ))}
          </Lista>
        </Seccion>
      ) : null}

      <Seccion titulo="Cuándo se llena">
        <MapaCalor
          columnas={DIAS_MAPA}
          filas={FRANJAS}
          valor={(f, c) => (d.mapa[f][c] / maxMapa) * 100}
          texto={(f, c) => (d.mapa[f][c] > 0 ? String(d.mapa[f][c]) : '')}
          titulo={(f, c) => `${DIAS_LARGOS[c]}, ${FRANJAS_LARGAS[f]}: ${contar(d.mapa[f][c], 'cita')}`}
        />
      </Seccion>

      <Seccion titulo="Citas que no se hicieron" nota={m.perdidoAusenciasCents > 0 ? `${eur0(m.perdidoAusenciasCents)} sin ingresar por ausencias` : undefined}>
        {d.ausenciasPorServicio.size === 0 && d.motivosCancelacion.length === 0 ? <Vacio>Ninguna ausencia en este periodo.</Vacio> : (
          <Lista>
            {filasReparto(d.ausenciasPorServicio, d.nombreServicio, 5).map((f) => (
              <Fila key={f.id} titulo={f.etiqueta} detalle="Ausencias" valor={f.valor} />
            ))}
            {d.motivosCancelacion.slice(0, 5).map((c) => (
              <Fila key={c.motivo} titulo={c.motivo} detalle="Motivo de cancelación" valor={c.veces} />
            ))}
          </Lista>
        )}
      </Seccion>

      <Seccion titulo="Tiempo que se aprovecha">
        <Lista>
          <Fila
            titulo="Reposo aprovechado"
            detalle={d.reposoMin > 0 ? `De ${formatNumero(d.reposoMin)} minutos de tintes actuando` : 'Sin servicios con reposo en este periodo'}
            valor={d.reposoPct != null ? formatPct(d.reposoPct) : '—'}
          />
          <Fila titulo="Hueco medio entre citas" detalle="De una persona, el mismo día" valor={d.huecoMin != null ? `${formatNumero(d.huecoMin)} min` : '—'} />
        </Lista>
      </Seccion>

      <Seccion titulo="Por dónde entran las citas" nota={d.reservas.total > 0 ? `${d.reservas.solas} de ${d.reservas.total} sin que nadie las apunte` : undefined}>
        <Lista>
          {reservasFuera.map(([canal, n]) => <Fila key={canal} titulo={etiquetaCanal(canal)} valor={n} />)}
        </Lista>
      </Seccion>
    </>
  );
}

export function VistaClientas({ d }: { d: DatosNumeros }) {
  const { embudo, frecuencia } = d;
  const tintaEncima = useTintaSobreGris();
  const hoyBase = d.baseFidelizada.length ? d.baseFidelizada[d.baseFidelizada.length - 1].valor : 0;
  const puntos: PuntoLinea[] = d.baseFidelizada.map((p, i) => ({
    eje: i % 2 === 0 || i === d.baseFidelizada.length - 1 ? format(p.fecha, 'MMM', { locale: es }) : '',
    titulo: format(p.fecha, 'MMMM yyyy', { locale: es }),
    valor: p.valor,
  }));
  return (
    <>
      <Cifras>
        <Cifra grande etiqueta={voz('Clientas fieles', 'Clientes fieles')} valor={formatNumero(hoyBase)} nota="Dos visitas o más y vivas" />
        <Cifra grande etiqueta="Vuelven cada" valor={frecuencia.global.intervalos > 0 ? `${formatNumero(frecuencia.global.medianaDias)} días` : '—'} nota="Mediana de 13 meses" />
        {d.valoracion ? <Cifra grande etiqueta="Valoración" valor={formatNumero(d.valoracion.media, 1)} nota={contar(d.valoracion.total, 'reseña')} /> : null}
      </Cifras>
      {d.historicoRecortado ? <p className="n-t13 n-suave" style={{ marginTop: 10 }}>Hay tantas citas en 13 meses que esta lectura va recortada.</p> : null}

      <Seccion titulo={voz('Tu base de clientas', 'Tu base de clientes')} texto="Al cerrar cada mes, cuántas habían venido al menos dos veces y seguían viniendo. Si esta línea sube, vas bien.">
        <GraficaLinea puntos={puntos} formato={(v) => formatNumero(v)} etiquetaValor="Fieles" alto={180} resumen={voz(`${hoyBase} clientas fieles.`, `${hoyBase} clientes fieles.`)} />
      </Seccion>

      {d.enRiesgo.length > 0 ? (
        <Seccion
          titulo="Se te pueden ir"
          nota={contar(d.enRiesgo.length, voz('clienta', 'cliente'))}
          accion={<Enlace onClick={() => d.ir('/(tabs)/campanas')}>Escribirles</Enlace>}
        >
          <Lista>
            {d.enRiesgo.slice(0, 8).map((c) => (
              <Fila key={c.clienteId} titulo={d.nombreClienta(c.clienteId)} detalle={`Suele venir cada ${c.cicloDias} días · ${c.visitas} visitas`} valor={`${c.diasSinVenir} días`} />
            ))}
          </Lista>
        </Seccion>
      ) : null}

      <Seccion titulo={voz('Las nuevas, ¿vuelven?', 'Los nuevos, ¿vuelven?')}>
        {embudo.nuevos === 0 ? <Vacio>{voz(local('Ninguna clienta ha estrenado el salón en este periodo.'), local('Ningún cliente ha estrenado el salón en este periodo.'))}</Vacio> : (
          <Lista>
            <Fila titulo={local('Estrenaron el salón')} valor={embudo.nuevos} />
            <Fila titulo="Volvieron una segunda vez" detalle="Quien no vuelve una segunda vez casi nunca vuelve" valor={<>{embudo.volvieron}<small>{formatPct(embudo.pctVuelven)}</small></>} />
            <Fila titulo={local('Ya son del salón')} detalle="Tres visitas o más" valor={<>{embudo.fieles}<small>{formatPct(embudo.pctFieles)}</small></>} />
          </Lista>
        )}
      </Seccion>

      {frecuencia.global.intervalos > 0 ? (
        <Seccion titulo="Cada cuánto vuelven" texto={`Con ese ciclo, quien lleva más de ${formatNumero(frecuencia.global.medianaDias * 1.4)} días sin aparecer ya se está yendo.`}>
          <Lista>
            {frecuencia.fieles.intervalos > 0 ? <Fila titulo={voz(local('Las que ya son del salón'), local('Los que ya son del salón'))} valor={`${formatNumero(frecuencia.fieles.medianaDias)} días`} /> : null}
            {frecuencia.ocasionales.intervalos > 0 ? <Fila titulo={voz('Las que han venido dos veces', 'Los que han venido dos veces')} valor={`${formatNumero(frecuencia.ocasionales.medianaDias)} días`} /> : null}
            {frecuencia.porServicio.slice(0, 4).map((f) => (
              <Fila key={f.servicioId} titulo={d.nombreServicio(f.servicioId)} valor={`${formatNumero(f.medianaDias)} días`} />
            ))}
          </Lista>
        </Seccion>
      ) : null}

      <div style={{ marginTop: 24 }}>
        <Pliegue titulo="Análisis por cohortes">
          <p className="n-parrafo" style={{ marginBottom: 12 }}>{voz(local('Cada fila son las clientas que estrenaron el salón ese mes. Cada columna, qué parte volvió pasado ese tiempo.'), local('Cada fila son los clientes que estrenaron el salón ese mes. Cada columna, qué parte volvió pasado ese tiempo.'))}</p>
          <div className="n-tabla-marco">
            <table className="n-tabla" style={{ minWidth: 420 }}>
              <thead>
                <tr>
                  <th>Entraron en</th>
                  <th className="n-derecha">Nº</th>
                  {Array.from({ length: d.cohortes.offsets }, (_, i) => <th key={i} className="n-derecha">{i + 1} {i === 0 ? 'mes' : 'meses'}</th>)}
                </tr>
              </thead>
              <tbody>
                {[...d.cohortes.cohortes].reverse().map((c) => (
                  <tr key={c.mes.toISOString()}>
                    <td style={{ whiteSpace: 'nowrap' }}>{format(c.mes, 'MMM yyyy', { locale: es })}</td>
                    <td className="n-derecha">{c.tamano || '—'}</td>
                    {c.retencion.map((r, i) => (
                      <td key={i} className="n-derecha" style={r != null ? { background: alfa(DESIGN_TOKENS.text, (r / 100) * 0.7), color: tintaEncima((r / 100) * 0.7) } : undefined}>
                        {r == null ? '·' : formatPct(r)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="n-parrafo" style={{ marginTop: 12 }}>{d.fraseCohortes}</p>
        </Pliegue>
      </div>
    </>
  );
}
