// El mes. Si de un dia solo se quiere saber si esta lleno, lo dice una barra, y la barra
// mide lo que de verdad se ha ocupado de lo que el equipo puede trabajar ese dia.
import { useMemo } from "react";
import { alfa, DESIGN_TOKENS as TOKENS } from "@/lib/designTokens";
import { metaEstadoCita } from "@/lib/citasEstadoUi";
import { pasaFiltros, type FiltrosAgenda } from "@/lib/agenda/filtros";
import { celdasDeMes, letrasDeSemana, mismoDia } from "@/lib/agenda/tiempo";
import { columnasDelDia } from "@/lib/agenda/columnas";
import { contextoDelDia, type EntradaContexto } from "@/lib/agenda/contextoDia";
import { ocupacionDelDia, textoFaltan, textoLibre, type OcupacionDia } from "@/lib/agenda/ocupacion";
import type { PrimerDia } from "@/lib/agenda/ajustes";
import { voz } from '@/lib/negocio/voz';

export function MonthView({
  entrada,
  bloqueos = [],
  clientes = [],
  profesionales,
  fecha,
  primerDia,
  filtros,
  foco,
  onElegirDia,
}: {
  entrada: EntradaContexto<any>;
  bloqueos?: any[];
  clientes?: any[];
  profesionales: any[];
  fecha: Date;
  primerDia: PrimerDia;
  filtros: FiltrosAgenda;
  foco: string;
  onElegirDia: (d: Date) => void;
}) {
  const anio = fecha.getFullYear();
  const mes = fecha.getMonth();
  const celdas = useMemo(() => celdasDeMes(anio, mes, primerDia), [anio, mes, primerDia]);
  const hoy = new Date();
  const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime();

  // Cada dia con su ocupacion real: lo trabajado sobre lo que el equipo puede trabajar.
  const dias = useMemo(() => {
    const m = new Map<number, { cerrado: boolean; motivo: string | null; ausentes: string[]; deVacaciones: boolean; o: OcupacionDia }>();
    const ultimo = new Date(anio, mes + 1, 0).getDate();
    for (let d = 1; d <= ultimo; d++) {
      const x = contextoDelDia(new Date(anio, mes, d), entrada);
      const r = columnasDelDia({ dia: x.dia, rango: x.rango, profesionales, foco, citasDelDia: x.citasDia, bloqueos });
      m.set(d, {
        cerrado: x.cerrado,
        motivo: x.cierre?.motivo ?? null,
        ausentes: r.ausentes.map((p: any) => p.nombre),
        deVacaciones: foco !== "todos" && r.columnas.length === 0,
        o: ocupacionDelDia(x, r.columnas, (c: any) => pasaFiltros(c, filtros)),
      });
    }
    return m;
  }, [anio, bloqueos, entrada, filtros, foco, mes, profesionales]);

  // Cumpleaños reales de la clientela, por dia.
  const cumples = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const cl of clientes) {
      if (!cl?.fecha_nacimiento) continue;
      const fn = new Date(cl.fecha_nacimiento);
      if (isNaN(fn.getTime()) || fn.getMonth() !== mes) continue;
      const l = m.get(fn.getDate()) ?? [];
      l.push(cl.nombre || voz("Clienta", "Cliente"));
      m.set(fn.getDate(), l);
    }
    return m;
  }, [clientes, mes]);

  return (
    <div className="ag-lienzo">
      <div className="ag-mes-vista">
        {letrasDeSemana(primerDia).map((l, i) => (
          <div key={i} className="ag-mes-sem-cabeza">{l}</div>
        ))}
        {celdas.map((d, i) => {
          if (!d) return <div key={i} className="ag-mes-celda" data-vacia="si" />;
          const dia = new Date(anio, mes, d);
          const info = dias.get(d);
          if (!info) return null;
          const { o } = info;
          const cerrado = info.cerrado || info.deVacaciones;
          const pasado = dia.getTime() < inicioHoy;
          const nombres = cumples.get(d) ?? [];
          // De un dia que ya paso no se puede vender nada: solo interesa lo que aun se puede.
          const libre = pasado || cerrado ? "" : textoLibre(o);
          const lleno = !pasado && !cerrado && libre === "Lleno";
          return (
            <button
              key={i}
              type="button"
              className="ag-mes-celda"
              data-hoy={mismoDia(dia, hoy) ? "si" : "no"}
              data-cerrado={cerrado ? "si" : "no"}
              data-pasado={pasado ? "si" : "no"}
              data-lleno={lleno ? "si" : "no"}
              title={o.capacidadMin > 0 ? `${Math.round(o.fraccion * 100)} % de las horas de trabajo ocupadas` : undefined}
              onClick={() => onElegirDia(dia)}
            >
              <span className="ag-mes-num">{d}</span>
              {cerrado ? <span className="ag-mes-dato ag-mes-largo">{info.deVacaciones ? "Vacaciones" : info.motivo || "Cerrado"}</span> : null}
              {o.citas > 0 ? (
                <span className="ag-mes-dato">
                  {o.citas}<span className="ag-mes-largo"> {o.citas === 1 ? "cita" : "citas"}</span>
                  {libre ? <span className="ag-mes-libre ag-mes-largo">{libre}</span> : null}
                </span>
              ) : libre ? (
                <span className="ag-mes-dato ag-mes-largo">{libre}</span>
              ) : null}
              {!cerrado && info.ausentes.length > 0 ? (
                <span className="ag-mes-dato ag-mes-largo" title={info.ausentes.join(", ")}>{textoFaltan(info.ausentes)}</span>
              ) : null}
              {nombres.length > 0 ? (
                <span className="ag-mes-dato ag-mes-largo" title={nombres.join(", ")}>
                  {nombres.length === 1 ? `Cumple ${nombres[0].split(" ")[0]}` : `${nombres.length} cumpleaños`}
                </span>
              ) : null}
              {o.capacidadMin > 0 ? (
                <span className="ag-mes-carga" aria-hidden>
                  <i style={{ width: `${Math.round(o.fraccion * 100)}%` }} />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// =============================================
// 8.2: ClienteHistorialModal
// =============================================
export function ClienteHistorialModal({
  cliente,
  onClose,
  citas,
  servicioMap,
  profesionalMap,
}: any) {
  const clienteCitas = useMemo(() => {
    return citas
      .filter((c: any) => c.cliente_id === cliente.id)
      .sort(
        (a: any, b: any) =>
          new Date(b.inicio).getTime() - new Date(a.inicio).getTime(),
      );
  }, [citas, cliente.id]);

  // Mismo lenguaje de color que el badge y el detalle (lib/citasEstadoUi).

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: TOKENS.overlayHi,
        backdropFilter: "blur(4px)",
      }}
      onClick={onClose}
    >
      <div className="m-flotante"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: TOKENS.bgCard,
          border: `1px solid ${TOKENS.border}`,
          borderRadius: 16,
          width: 500,
          maxHeight: "80vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 24px 80px rgba(0,0,0,0.5)",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "20px 24px",
            borderBottom: `1px solid ${TOKENS.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <h3
              style={{
                margin: 0,
                fontSize: 18,
                fontWeight: 700,
                color: TOKENS.text,
              }}
            >
              {cliente.nombre}
            </h3>
            <p
              style={{ margin: "4px 0 0", fontSize: 12, color: TOKENS.textSec }}
            >
              {cliente.telefono || "Sin telefono"} · {clienteCitas.length} citas
              totales
            </p>
          </div>
          <button
            className="m-btn-icon m-btn-icon-close"
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              color: TOKENS.textTer,
              cursor: "pointer",
              padding: 4,
            }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        {/* Stats */}
        <div
          style={{
            padding: "12px 24px",
            display: "flex",
            gap: 12,
            borderBottom: `1px solid ${TOKENS.border}`,
          }}
        >
          <div
            style={{
              padding: "6px 12px",
              background: alfa(TOKENS.primary, 0.08),
              borderRadius: 8,
              fontSize: 11,
              color: TOKENS.primaryHi,
              fontWeight: 600,
            }}
          >
            {clienteCitas.filter((c: any) => c.estado === "completada").length}{" "}
            completadas
          </div>
          <div
            style={{
              padding: "6px 12px",
              background: alfa(TOKENS.danger, 0.08),
              borderRadius: 8,
              fontSize: 11,
              color: TOKENS.danger,
              fontWeight: 600,
            }}
          >
            {
              clienteCitas.filter(
                (c: any) =>
                  c.estado === "cancelada" || c.estado === "no_presentada",
              ).length
            }{" "}
            canceladas/no-show
          </div>
          {cliente.alergias && (
            <div
              style={{
                padding: "6px 12px",
                background: alfa(TOKENS.warning, 0.08),
                borderRadius: 8,
                fontSize: 11,
                color: TOKENS.warning,
                fontWeight: 600,
              }}
            >
              Alergias: {cliente.alergias}
            </div>
          )}
        </div>
        {/* List */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "12px 24px",
            paddingBottom: 60,
          }}
        >
          {clienteCitas.length === 0 && (
            <div
              style={{
                fontSize: 13,
                color: TOKENS.textTer,
                textAlign: "center",
                padding: 32,
              }}
            >
              Sin citas registradas
            </div>
          )}
          {clienteCitas.map((c: any) => {
            const srv = servicioMap.get(c.servicio_id);
            const prof = profesionalMap.get(c.profesional_id);
            const fecha = new Date(c.inicio);
            // Antes el fallback era el color de "confirmada", asi que un estado
            // sin color propio (p.ej. pendiente) se pintaba como confirmado.
            const est = metaEstadoCita(c.estado);
            return (
              <div
                key={c.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 0",
                  borderBottom: `1px solid ${TOKENS.border}`,
                }}
              >
                <div
                  style={{
                    width: 4,
                    height: 36,
                    borderRadius: 2,
                    background: prof?.color || TOKENS.primary,
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: TOKENS.text,
                    }}
                  >
                    {srv?.nombre || "Servicio"}
                  </div>
                  <div style={{ fontSize: 10, color: TOKENS.textTer }}>
                    {prof?.nombre || "Profesional"}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: TOKENS.textSec,
                    }}
                  >
                    {fecha.toLocaleDateString("es-ES", {
                      day: "numeric",
                      month: "short",
                      year:
                        fecha.getFullYear() !== new Date().getFullYear()
                          ? "numeric"
                          : undefined,
                    })}
                  </div>
                  <div style={{ fontSize: 10, color: TOKENS.textTer }}>
                    {fecha.toLocaleTimeString("es-ES", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    padding: "3px 7px",
                    borderRadius: 4,
                    background: est.soft,
                    color: est.color,
                    textTransform: "uppercase",
                  }}
                >
                  {c.estado.replace("_", " ")}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

