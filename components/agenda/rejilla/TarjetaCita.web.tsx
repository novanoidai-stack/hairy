// La cita en la rejilla. El estado se ve por la forma (agenda.css, data-forma) y el
// contenido se adapta a la altura: en 15 minutos, solo el nombre.
//
// Una tarjeta de color es un objeto de tres partes: trabajo, reposo y trabajo. El reposo
// son rayas finas y dentro cabe otra cita, que es una tarjeta hermana colocada encima.
import { useTono } from './tono.web';
import { memo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { huecosLibresDeReposo, minutosRestantesReposo, reposoEnMarcha } from '@/lib/agenda/reposos';
import { nivelDeContenido, senalPendiente, type VistaForma } from '@/lib/agenda/formaCita';
import { cssMedida, type BloqueCita, type TramoDibujo } from '@/lib/agenda/disenoColumna';
import { minutoDePx, pxDeMinuto, type EscalaDia } from '@/lib/agenda/escala';
import { duracionTexto, enDia, horaDe, minutosAHora, minutosEnDia } from '@/lib/agenda/tiempo';
import { finMinimoMs, PASO_ESTIRAR_MIN } from '@/lib/agenda/estirar';
import type { Llegada } from '@/lib/agenda/llegada';

export interface AccionesTarjeta {
  iniciarRaton: (cita: any, e: React.MouseEvent<HTMLElement>, titulo: string) => void;
  iniciarToque: (cita: any, e: React.TouchEvent<HTMLElement>, titulo: string) => void;
  ignorarClick: () => boolean;
  onAbrir: (cita: any) => void;
  onMenu: (cita: any, punto: { x: number; y: number }) => void;
  onHueco: (d: { hora: string; profId: string; dia?: Date; reposoContext?: any }) => void;
  onPreguntaNoVino: (cita: any) => void;
  onEstirar: (cita: any, finMs: number) => void;
  previsualizarEstirado: (cita: any, finMs: number) => { tipo: string };
  onEnlazar: (grupoId: string | null) => void;
}

interface Props {
  bloque: BloqueCita<any>;
  forma: VistaForma;
  llegada: Llegada;
  nombre: string;
  servicio: string;
  alergias: boolean;
  grupoTexto: string | null;
  enCadena: boolean;
  /** A donde sigue la clienta: «sigue con Laura». */
  cadenaTexto: string | null;
  /** Con quien coincide una cita puesta encima a proposito. */
  solapeCon: string | null;
  /** Cae en horas cerradas o fuera del turno. */
  fueraHorario: boolean;
  propuestaHora: string | null;
  huecosOcupados: string;
  seleccionada: boolean;
  apagada: boolean;
  permiteReposo: boolean;
  ahoraMin: number;
  dia: Date;
  escala: EscalaDia;
  acciones: AccionesTarjeta;
}

// Tirador entre dos fases: reparte minutos entre ellas. Las dos escrituras van juntas en
// `mover_frontera_fase`, porque a medias dejarian un hueco real en la ocupacion del salon.
function Frontera({ topPx, inicioMs, finMs, frontera, faseId, siguienteId, escala, dia, cerrada }: {
  topPx: number;
  inicioMs: number;
  finMs: number;
  frontera: number;
  faseId: string;
  siguienteId: string;
  escala: EscalaDia;
  dia: Date;
  cerrada: boolean;
}) {
  const [activa, setActiva] = useState(false);
  const [delta, setDelta] = useState(0);
  const base = useRef(0);
  const minMs = inicioMs + 5 * 60000;
  const maxMs = finMs - 5 * 60000;
  const nuevoMs = (px: number) => {
    const minuto = minutoDePx(escala, pxDeMinuto(escala, minutosEnDia(frontera, dia)) + px);
    const ms = enDia(dia, Math.round(minuto / 5) * 5).getTime();
    return Math.min(maxMs, Math.max(minMs, ms));
  };
  if (cerrada || maxMs <= minMs) return null;
  const movido = activa ? Math.round((nuevoMs(delta) - frontera) / 60000) : 0;
  return (
    <div
      className="ag-frontera"
      data-ag-sin-arrastre=""
      data-activa={activa ? 'si' : 'no'}
      title="Arrastra para repartir minutos entre las dos fases"
      style={{ top: topPx, transform: activa ? `translateY(${delta}px)` : undefined }}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        base.current = e.clientY;
        setActiva(true);
      }}
      onPointerMove={(e) => {
        if (activa) setDelta(e.clientY - base.current);
      }}
      onPointerUp={async () => {
        const destino = nuevoMs(delta);
        setActiva(false);
        setDelta(0);
        if (destino === frontera) return;
        const { data, error } = await supabase.rpc('mover_frontera_fase', {
          p_fase_id: faseId,
          p_siguiente_fase_id: siguienteId,
          p_nuevo: new Date(destino).toISOString(),
        });
        const res = data as { ok?: boolean; error?: string } | null;
        if (error || !res?.ok) {
          window.dispatchEvent(
            new CustomEvent('mecha-toast', {
              detail: { text: res?.error || mensajeDeError(error, 'No se ha podido mover la frontera.'), error: true },
            }),
          );
        }
      }}
    >
      {activa ? <span className="ag-frontera-etiqueta">{movido > 0 ? '+' : ''}{movido} min</span> : null}
    </div>
  );
}

function TramoReposo({ tramo, bloque, huecosOcupados, permiteReposo, ahoraMs, nombre, servicio, escala, dia, onHueco }: {
  tramo: TramoDibujo;
  bloque: BloqueCita<any>;
  huecosOcupados: string;
  permiteReposo: boolean;
  ahoraMs: number;
  nombre: string;
  servicio: string;
  escala: EscalaDia;
  dia: Date;
  onHueco: AccionesTarjeta['onHueco'];
}) {
  const ocupados: [number, number][] = huecosOcupados
    ? huecosOcupados.split(',').map((p) => p.split('-').map(Number) as [number, number])
    : [];
  const libres = permiteReposo ? huecosLibresDeReposo({ iniMs: tramo.iniMs, finMs: tramo.finMs }, ocupados) : [];
  const enMarcha = !!tramo.iniciadaAt && !tramo.cerradaAt;
  const restantes = enMarcha ? minutosRestantesReposo(tramo, ahoraMs) : 0;
  const minutos = Math.round((tramo.finMs - tramo.iniMs) / 60000);
  const pxDe = (ms: number) => pxDeMinuto(escala, minutosEnDia(ms, dia));
  const pxIni = pxDe(tramo.iniMs);

  return (
    <div className="ag-tramo" data-tipo="reposo" style={{ top: tramo.topPx, height: tramo.altoPx }}>
      {enMarcha ? (
        <span className="ag-reloj" data-pasado={restantes < 0 ? 'si' : 'no'}>
          {restantes < 0 ? `Pasado ${Math.abs(restantes)} min` : `Quedan ${restantes} min`}
        </span>
      ) : null}
      {libres.map((h) => {
        const top = pxDe(h.iniMs) - pxIni;
        const alto = pxDe(h.finMs) - pxDe(h.iniMs);
        const entero = h.iniMs === tramo.iniMs && h.finMs === tramo.finMs;
        return (
          <div
            key={h.iniMs}
            className="ag-hueco"
            data-ag-sin-arrastre=""
            style={{ top, height: alto }}
            title={`Reposo de ${nombre}: ${horaDe(h.iniMs)} a ${horaDe(h.finMs)}. Pulsa para meter otra cita aquí.`}
            onClick={(e) => {
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              const ratio = r.height > 0 ? Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) : 0;
              const minuto = Math.floor((minutosEnDia(h.iniMs, dia) + (ratio * (h.finMs - h.iniMs)) / 60000) / 5) * 5;
              onHueco({
                hora: minutosAHora(Math.max(minuto, minutosEnDia(h.iniMs, dia))),
                profId: bloque.cita.profesional_id,
                dia,
                reposoContext: {
                  hostCitaId: bloque.id,
                  hostClienteNombre: nombre,
                  hostServicioNombre: servicio,
                  reposoInicio: new Date(h.iniMs),
                  reposoFin: new Date(h.finMs),
                  duracionReposoMin: h.minutos,
                },
              });
            }}
          >
            {alto >= 20 && !enMarcha ? (
              <>
                <span className="ag-hueco-reposo">{entero ? `Reposo · ${minutos} min` : `${h.minutos} min libres`}</span>
                <span className="ag-hueco-accion">Meter una cita</span>
              </>
            ) : null}
          </div>
        );
      })}
      {libres.length === 0 && tramo.altoPx >= 20 && !enMarcha && !permiteReposo ? (
        <div className="ag-hueco" style={{ inset: 0, pointerEvents: 'none' }}>
          <span>Reposo · {minutos} min</span>
        </div>
      ) : null}
    </div>
  );
}

/** Lo que mide la zona de estirar con el dedo, contada desde el pie de la tarjeta. */
const ZONA_ESTIRAR_TOQUE_PX = 14;
/** En una tarjeta mas baja el pie se come la tarjeta entera: ahi solo se mueve. */
const ALTO_MIN_ESTIRAR_TOQUE_PX = 36;
const PULSACION_LARGA_MS = 320;

// Estirar. La misma cuenta para raton y dedo; lo que cambia es como empieza.
function useEstirado(bloque: BloqueCita<any>, escala: EscalaDia, dia: Date, acciones: AccionesTarjeta) {
  const estado = useRef<{ y0: number; finMs: number; tarjeta: HTMLElement; etiqueta: HTMLElement | null } | null>(null);
  const cita = bloque.cita;

  const empezar = (tarjeta: HTMLElement, y: number) => {
    estado.current = {
      y0: y,
      finMs: new Date(cita.fin).getTime(),
      tarjeta,
      etiqueta: tarjeta.querySelector('.ag-estira-etiqueta'),
    };
    tarjeta.dataset.estirando = 'si';
  };
  const mover = (y: number) => {
    const s = estado.current;
    if (!s) return;
    const k = s.tarjeta.offsetWidth > 0 ? s.tarjeta.getBoundingClientRect().width / s.tarjeta.offsetWidth : 1;
    const finPx = pxDeMinuto(escala, minutosEnDia(cita.fin, dia)) + (y - s.y0) / k;
    const minuto = Math.round(minutoDePx(escala, finPx) / PASO_ESTIRAR_MIN) * PASO_ESTIRAR_MIN;
    const finMs = Math.max(enDia(dia, minuto).getTime(), finMinimoMs(cita));
    s.finMs = finMs;
    s.tarjeta.style.height = `${pxDeMinuto(escala, minutosEnDia(finMs, dia)) - bloque.topPx}px`;
    const d = acciones.previsualizarEstirado(cita, finMs);
    s.tarjeta.dataset.estirando = d.tipo === 'rechazo' ? 'rechazo' : 'si';
    if (s.etiqueta) {
      const dur = Math.round((finMs - new Date(cita.inicio).getTime()) / 60000);
      s.etiqueta.textContent = d.tipo === 'rechazo' ? 'No cabe' : `${horaDe(finMs)} · ${duracionTexto(dur)}`;
    }
  };
  const terminar = () => {
    const s = estado.current;
    if (!s) return;
    estado.current = null;
    delete s.tarjeta.dataset.estirando;
    s.tarjeta.style.height = `${bloque.altoPx}px`;
    acciones.onEstirar(cita, s.finMs);
  };

  // Con el dedo, igual que para mover, hace falta pulsacion larga. Un tirador que actuara
  // al tocarlo cambiaria la duracion de una cita al hacer scroll: el navegador lleva el
  // toque hacia lo interactivo que tenga cerca, asi que basta con empezar junto al pie.
  const iniciarToque = (e: React.TouchEvent<HTMLElement>) => {
    const el = e.currentTarget;
    const t = e.touches[0];
    if (!t) return;
    const { clientX: x0, clientY: y0 } = t;
    let activo = false;
    const limpiar = () => {
      clearTimeout(reloj);
      el.removeEventListener('touchmove', alMover);
      el.removeEventListener('touchend', alSoltar);
      el.removeEventListener('touchcancel', alSoltar);
    };
    const alMover = (ev: TouchEvent) => {
      const p = ev.touches[0];
      if (!p) return;
      if (!activo) {
        if (Math.abs(p.clientX - x0) > 8 || Math.abs(p.clientY - y0) > 8) limpiar();
        return;
      }
      ev.preventDefault();
      mover(p.clientY);
    };
    const alSoltar = () => {
      limpiar();
      if (activo) terminar();
    };
    const reloj = setTimeout(() => {
      activo = true;
      navigator.vibrate?.(10);
      empezar(el, y0);
    }, PULSACION_LARGA_MS);
    el.addEventListener('touchmove', alMover, { passive: false });
    el.addEventListener('touchend', alSoltar);
    el.addEventListener('touchcancel', alSoltar);
  };

  return { empezar, mover, terminar, iniciarToque };
}

// Solo raton: en tactil esta oculto y lo decide la posicion real del dedo.
function Estirador({ estirado }: { estirado: ReturnType<typeof useEstirado> }) {
  return (
    <div
      className="ag-estirador"
      data-ag-sin-arrastre=""
      title="Arrastra para cambiar la duración"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        estirado.empezar(e.currentTarget.closest('.ag-cita') as HTMLElement, e.clientY);
      }}
      onPointerMove={(e) => estirado.mover(e.clientY)}
      onPointerUp={estirado.terminar}
    />
  );
}

export const TarjetaCita = memo(function TarjetaCita({
  bloque,
  forma,
  llegada,
  nombre,
  servicio,
  alergias,
  grupoTexto,
  enCadena,
  cadenaTexto,
  solapeCon,
  fueraHorario,
  propuestaHora,
  huecosOcupados,
  seleccionada,
  apagada,
  permiteReposo,
  ahoraMin,
  dia,
  escala,
  acciones,
}: Props) {
  const cita = bloque.cita;
  const { style: estiloTono, ...tono } = useTono(cita);
  const estirado = useEstirado(bloque, escala, dia, acciones);
  const fija = forma.forma === 'cancelada';
  const nivel = nivelDeContenido(bloque.altoTextoPx);
  const hora = horaDe(cita.inicio);
  const horaFin = horaDe(cita.fin);
  const senal = senalPendiente(cita);
  const tramosConId = bloque.tramos.filter((t) => t.faseId);
  const relojEnMarcha = !!reposoEnMarcha(bloque.tramos);
  const ahoraMs = enDia(dia, ahoraMin).getTime();
  const titulo = `${hora} ${nombre}`;

  const etiquetaAria = [hora, nombre, servicio, cita.domicilio ? 'A domicilio' : '', forma.etiqueta, llegada.texto, fueraHorario ? 'Fuera de horario' : ''].filter(Boolean).join(', ');

  const marcas = (
    <span className="ag-marcas">
      {alergias ? <span className="ag-marca" data-tipo="alergia" title="Tiene alergias anotadas">!</span> : null}
      {senal ? <span className="ag-marca" data-tipo="senal" title="Señal sin pagar">€</span> : null}
      {cita.domicilio ? (
        <span className="ag-marca" data-tipo="domicilio" title={cita.domicilio_direccion ? `A domicilio: ${cita.domicilio_direccion}` : 'A domicilio'}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 4.6 5 1.6l3.5 3V8.6H6.2V6.2H3.8v2.4H1.5z" fill="currentColor" /></svg>
        </span>
      ) : null}
      {forma.forma === 'cobrada' ? <span className="ag-marca" data-tipo="cobrada" title="Cobrada">✓</span> : null}
      {forma.pendienteCobro ? <span className="ag-por-cobrar">Sin cobrar</span> : null}
    </span>
  );
  const pregunta =
    llegada.estado !== 'a_tiempo' ? (
      <button
        type="button"
        className="ag-pregunta"
        data-ag-sin-arrastre=""
        data-suave={llegada.estado === 'tarde' ? 'si' : 'no'}
        onClick={(e) => {
          e.stopPropagation();
          acciones.onPreguntaNoVino(cita);
        }}
      >
        {llegada.texto}
      </button>
    ) : null;

  return (
    <div
      className="ag-cita"
      role="button"
      tabIndex={0}
      aria-label={etiquetaAria}
      title={bloque.arrinconada ? `${hora} ${nombre} · ${forma.etiqueta}` : cita.solape_forzado ? `Puesta a propósito a la vez que ${solapeCon ?? 'otra'}, aceptando el aviso.` : fueraHorario ? 'Fuera de horario' : undefined}
      // Ganchos de tests/agenda-demo.spec.ts: no entran en ninguna decision de render.
      data-mecha-cita={cita.id}
      data-mecha-estado={cita.estado}
      data-mecha-fase={bloque.hayReposo ? 'con-reposo' : 'solo-activa'}
      data-mecha-encadenada={enCadena ? 'si' : 'no'}
      data-mecha-solape-forzado={cita.solape_forzado ? 'si' : 'no'}
      data-forma={forma.forma}
      {...tono}
      data-cobro={forma.pendienteCobro ? 'pendiente' : 'no'}
      data-fuera={fueraHorario ? 'si' : 'no'}
      data-llegada={llegada.estado}
      data-anidada={bloque.anidada ? 'si' : 'no'}
      data-arrinconada={bloque.arrinconada ? 'si' : 'no'}
      data-forzada={cita.solape_forzado ? 'si' : 'no'}
      data-grande={bloque.altoPx >= 44 ? 'si' : 'no'}
      data-apagada={apagada ? 'si' : 'no'}
      data-seleccionada={seleccionada ? 'si' : 'no'}
      data-cadena={enCadena ? cita.grupo_id : undefined}
      style={{ ...estiloTono, top: bloque.topPx, height: bloque.altoPx, left: cssMedida(bloque.izq), width: cssMedida(bloque.ancho) }}
      onMouseDown={(e) => {
        // Lo que nace en el hueco de reposo o en un tirador no es un arrastre.
        if ((e.target as HTMLElement)?.closest?.('[data-ag-sin-arrastre]')) return;
        if (!fija) acciones.iniciarRaton(cita, e, titulo);
      }}
      onTouchStart={(e) => {
        if ((e.target as HTMLElement)?.closest?.('[data-ag-sin-arrastre]') || fija) return;
        const t = e.touches[0];
        const alPie = !!t && e.currentTarget.getBoundingClientRect().bottom - t.clientY <= ZONA_ESTIRAR_TOQUE_PX;
        if (alPie && !bloque.arrinconada && bloque.altoPx >= ALTO_MIN_ESTIRAR_TOQUE_PX) estirado.iniciarToque(e);
        else acciones.iniciarToque(cita, e, titulo);
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (!acciones.ignorarClick()) acciones.onAbrir(cita);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          acciones.onAbrir(cita);
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        // En Android la pulsacion larga que levanta la cita dispara tambien este evento.
        if (e.currentTarget.closest('.ag-arrastrando') || e.currentTarget.dataset.estirando) return;
        acciones.onMenu(cita, { x: e.clientX, y: e.clientY });
      }}
      onMouseEnter={() => {
        if (enCadena) acciones.onEnlazar(cita.grupo_id);
      }}
      onMouseLeave={() => {
        if (enCadena) acciones.onEnlazar(null);
      }}
    >
      {bloque.tramos.length === 0 ? <div className="ag-tramo" data-tipo="activa" style={{ top: 0, height: bloque.altoPx }} /> : null}
      {bloque.tramos.map((t, i) =>
        t.tipo === 'reposo' && bloque.hayReposo ? (
          <TramoReposo
            key={t.faseId ?? `r${i}`}
            tramo={t}
            bloque={bloque}
            huecosOcupados={huecosOcupados}
            permiteReposo={permiteReposo}
            ahoraMs={ahoraMs}
            nombre={nombre}
            servicio={servicio}
            escala={escala}
            dia={dia}
            onHueco={acciones.onHueco}
          />
        ) : (
          <div
            key={t.faseId ?? `a${i}`}
            className="ag-tramo"
            data-tipo={bloque.muerta ? 'activa' : t.tipo}
            style={{ top: t.topPx, height: t.altoPx }}
          >
            {i > 0 && t.tipo === 'activa' && t.etiqueta && t.altoPx >= 22 ? (
              <span className="ag-tramo-etiqueta">{t.etiqueta}</span>
            ) : null}
          </div>
        ),
      )}

      {tono['data-tono'] === 'si' ? <i className="ag-tono" aria-hidden /> : null}
      {bloque.arrinconada ? <span className="ag-arrinconada" aria-hidden>×</span> : null}
      {!bloque.arrinconada ? (
        <div className="ag-texto" data-nivel={nivel} style={{ height: bloque.altoTextoPx }}>
          {nivel === 'nombre' || nivel === 'nombre_hora' ? (
            <>
              <span className="ag-nombre">{nombre}</span>
              {pregunta}
              {nivel === 'nombre_hora' && llegada.estado === 'a_tiempo' ? <span className="ag-hora-cita">{hora}</span> : null}
              {marcas}
            </>
          ) : (
            <>
              <span className="ag-linea">
                <span className="ag-nombre">{nombre}</span>
                {marcas}
              </span>
              {servicio ? <span className="ag-servicio">{servicio}</span> : null}
              {nivel === 'completo' && (llegada.estado === 'a_tiempo' || bloque.altoTextoPx >= 84) ? (
                <span className="ag-meta">
                  {hora} – {horaFin}
                  {cita.domicilio ? ' · A domicilio' : ''}
                  {grupoTexto ? ` · ${grupoTexto}` : ''}
                  {cadenaTexto ? ` · ${cadenaTexto}` : ''}
                  {propuestaHora ? ` · Cambio a las ${propuestaHora}` : ''}
                  {bloque.desbordaMin > 0 ? ` · +${bloque.desbordaMin} min` : ''}
                </span>
              ) : null}
              {pregunta ?? (nivel === 'completo' && bloque.altoTextoPx >= 80 && (solapeCon || forma.etiqueta) ? (
                <span className="ag-meta">{solapeCon ? `A la vez que ${solapeCon}` : forma.etiqueta}</span>
              ) : null)}
            </>
          )}
        </div>
      ) : null}

      {tramosConId.slice(0, -1).map((t, i) => {
        const siguiente = tramosConId[i + 1];
        return (
          <Frontera
            key={`f${t.faseId}`}
            topPx={t.topPx + t.altoPx}
            inicioMs={t.iniMs}
            finMs={siguiente.finMs}
            frontera={t.finMs}
            faseId={t.faseId as string}
            siguienteId={siguiente.faseId as string}
            escala={escala}
            dia={dia}
            cerrada={relojEnMarcha || fija}
          />
        );
      })}

      {!fija && !bloque.arrinconada && bloque.altoPx >= 20 ? <Estirador estirado={estirado} /> : null}
      <span className="ag-estira-etiqueta" />
    </div>
  );
});
