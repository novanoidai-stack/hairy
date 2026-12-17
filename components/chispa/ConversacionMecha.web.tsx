// La conversacion dentro de la ventana. Sin burbujas ni avatares: la pregunta en gris, la respuesta
// en tinta y una linea fina entre turnos.
import type { Turno } from '@/lib/hooks/useAsistenteMecha.web';
import { BloqueRenderer } from '@/components/chispa/BloqueRenderer.web';
import type { Bloque } from '@/lib/chispaBloques';

export interface ConversacionProps {
  turnos: Turno[];
  respuestas: Record<string, unknown>;
  // Leer en voz alta cuesta dinero: solo con el asistente contratado.
  puedeEscuchar: boolean;
  leyendo: string | null;
  idTurno: (t: Turno) => string;
  onConfirmar: (id: string) => void;
  onCancelar: (id: string) => void;
  onDeshacer: (id: string) => void;
  onResponder: (bloque: Bloque, payload: unknown) => void;
  onEscuchar: (id: string, texto: string) => void;
  onParar: () => void;
  onNavegar: () => void;
}

function textoDeTurno(t: Turno): string {
  return t.bloques
    .map((b) => (b.tipo === 'texto' ? b.texto.replace(/\*\*/g, '') : ''))
    .filter(Boolean)
    .join('. ');
}

export function ConversacionMecha(p: ConversacionProps) {
  return (
    <div className="m-bp-charla" aria-live="polite">
      {p.turnos.map((t, i) => {
        const hablable = t.accionEstado === null && !t.pensando && p.puedeEscuchar ? textoDeTurno(t) : '';
        return (
          <div key={t.id} id={p.idTurno(t)} className="m-bp-turno">
            {t.pregunta ? (
              <div className="m-bp-pregunta">
                {t.pregunta}
                {t.imagen ? <img src={t.imagen} alt="" /> : null}
              </div>
            ) : null}
            {t.pensando ? <div className="m-bp-pensando" role="status">Un momento…</div> : (
              <div className="m-bp-respuesta">
                {t.bloques.map((b, j) => (
                  <BloqueRenderer
                    key={j}
                    bloque={b}
                    accionEstado={t.accionEstado ?? 'pendiente'}
                    onConfirmar={() => p.onConfirmar(t.id)}
                    onCancelar={() => p.onCancelar(t.id)}
                    anchoAmplio
                    enfocar={i === p.turnos.length - 1}
                    respuestasInteractivas={p.respuestas}
                    onRespuestaInteractiva={p.onResponder}
                    onNavegar={p.onNavegar}
                  />
                ))}
              </div>
            )}
            {t.resultado || t.deshacer || hablable ? (
              <div className="m-bp-tras">
                {t.resultado ? <span>{t.resultado}</span> : null}
                {t.deshacer ? (
                  <button type="button" disabled={t.deshaciendo} onClick={() => p.onDeshacer(t.id)}>
                    {t.deshaciendo ? 'Deshaciendo…' : 'Deshacer'}
                  </button>
                ) : null}
                {hablable ? (
                  <button type="button" className="quieto" onClick={() => (p.leyendo === t.id ? p.onParar() : p.onEscuchar(t.id, hablable))}>
                    {p.leyendo === t.id ? 'Parar' : 'Escuchar'}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
