// El mes. Si de un dia solo se quiere saber si esta lleno, lo dice una barra; los puntos
// de colores por profesional no se podian leer.
import { useMemo } from "react";
import { DESIGN_TOKENS as TOKENS } from "@/lib/designTokens";
import { metaEstadoCita } from "@/lib/citasEstadoUi";
import { pasaFiltros, type FiltrosAgenda } from "@/lib/agenda/filtros";
import { celdasDeMes, letrasDeSemana, mismoDia } from "@/lib/agenda/tiempo";
import { cierreDe, horarioSalonDe, salonCerradoElDia } from "@/lib/agenda/franjas";
import type { PrimerDia } from "@/lib/agenda/ajustes";

export function MonthView({
  citas,
  bloqueos = [],
  cierres = [],
  horarios = [],
  clientes = [],
  numProfesionales,
  fecha,
  primerDia,
  filtros,
  foco,
  onElegirDia,
}: {
  citas: any[];
  bloqueos?: any[];
  cierres?: any[];
  horarios?: any[];
  clientes?: any[];
  numProfesionales: number;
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

  const porDia = useMemo(() => {
    const m = new Map<number, number>();
    for (const c of citas) {
      const d = new Date(c.inicio);
      if (d.getMonth() !== mes || d.getFullYear() !== anio) continue;
      if (foco !== "todos" && c.profesional_id !== foco) continue;
      if (!pasaFiltros(c, filtros)) continue;
      m.set(d.getDate(), (m.get(d.getDate()) ?? 0) + 1);
    }
    return m;
  }, [citas, mes, anio, foco, filtros]);

  // Cumpleaños reales de la clientela, por dia.
  const cumples = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const cl of clientes) {
      if (!cl?.fecha_nacimiento) continue;
      const fn = new Date(cl.fecha_nacimiento);
      if (isNaN(fn.getTime()) || fn.getMonth() !== mes) continue;
      const l = m.get(fn.getDate()) ?? [];
      l.push(cl.nombre || "Clienta");
      m.set(fn.getDate(), l);
    }
    return m;
  }, [clientes, mes]);

  // Lleno depende de cuanta gente trabaja: 12 citas son una barbaridad para una persona
  // y poca cosa para un equipo de cuatro.
  const tope = 8 * (foco === "todos" ? Math.max(1, numProfesionales) : 1);

  return (
    <div className="ag-lienzo">
      <div className="ag-mes-vista">
        {letrasDeSemana(primerDia).map((l) => (
          <div key={l} className="ag-mes-sem-cabeza">{l}</div>
        ))}
        {celdas.map((d, i) => {
          if (!d) return <div key={i} className="ag-mes-celda" data-vacia="si" />;
          const dia = new Date(anio, mes, d);
          const cierre = cierreDe(cierres, dia);
          const vacaciones = bloqueos.some((b) => {
            if (b.tipo !== "vacaciones" || (foco !== "todos" && b.profesional_id !== foco)) return false;
            return foco !== "todos" && +new Date(b.inicio) <= +dia && +new Date(b.fin) >= +dia;
          });
          const cerrado = salonCerradoElDia(horarioSalonDe(horarios, dia), cierre) || vacaciones;
          const total = porDia.get(d) ?? 0;
          const nombres = cumples.get(d) ?? [];
          return (
            <button
              key={i}
              type="button"
              className="ag-mes-celda"
              data-hoy={mismoDia(dia, hoy) ? "si" : "no"}
              data-cerrado={cerrado ? "si" : "no"}
              onClick={() => onElegirDia(dia)}
            >
              <span className="ag-mes-num">{d}</span>
              {cerrado ? <span className="ag-mes-dato ag-mes-largo">{cierre?.motivo || "Cerrado"}</span> : null}
              {total > 0 ? <span className="ag-mes-dato">{total}<span className="ag-mes-largo"> {total === 1 ? "cita" : "citas"}</span></span> : null}
              {nombres.length > 0 ? (
                <span className="ag-mes-dato ag-mes-largo" title={nombres.join(", ")}>
                  {nombres.length === 1 ? `Cumple ${nombres[0].split(" ")[0]}` : `${nombres.length} cumpleaños`}
                </span>
              ) : null}
              {total > 0 ? (
                <span className="ag-mes-carga" aria-hidden>
                  <i style={{ width: `${Math.min(100, (total / tope) * 100)}%` }} />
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
        background: "rgba(0,0,0,0.6)",
        backdropFilter: "blur(4px)",
      }}
      onClick={onClose}
    >
      <div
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
              background: "rgba(216,58,0,0.08)",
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
              background: "rgba(215,0,21,0.08)",
              borderRadius: 8,
              fontSize: 11,
              color: "#D70015",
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
                background: "rgba(245,158,11,0.08)",
                borderRadius: 8,
                fontSize: 11,
                color: "#f59e0b",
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
                  borderBottom: `1px solid ${TOKENS.border}22`,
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

