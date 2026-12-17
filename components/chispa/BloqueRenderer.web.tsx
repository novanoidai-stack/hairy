// Pinta un bloque de respuesta. Un solo sitio decide que componente va con cada tipo; anadir uno es
// anadir un caso aqui y en lib/chispaBloques.ts. Lo usan la ventana "Busca o pide algo" y la ayuda de
// cada pantalla. Lo que se ve en cada tipo esta en BloquesDatos y BloquesInteractivos.
import { useRouter } from 'expo-router';
import type { Bloque } from '@/lib/chispaBloques';
import { sinMarca } from '@/lib/buscador/etiquetas';
import { BloqueBarras, BloqueCifras, BloqueComparativa, BloqueCronologia, BloqueGrafica, BloqueTabla, TextoRico } from '@/components/chispa/BloquesDatos.web';
import { BloqueAccion, BloqueFormulario, BloqueOpciones, type AccionEstado } from '@/components/chispa/BloquesInteractivos.web';
import './busca.css';

export type { AccionEstado };
export { TextoRico };

export interface BloqueRendererProps {
  bloque: Bloque;
  accionEstado?: AccionEstado;
  onConfirmar?: (accion?: any) => void | Promise<void>;
  onCancelar?: () => void;
  isMobile?: boolean;
  respuestasInteractivas?: Record<string, unknown>;
  onRespuestaInteractiva?: (bloque: Bloque, payload: unknown) => void;
  anchoAmplio?: boolean;
  // Avisa de que se ha salido a otra pantalla: la ventana que lo contiene tiene que cerrarse.
  onNavegar?: () => void;
  // Los formularios cogen el foco al aparecer: solo en la ventana, donde se acaban de pedir.
  enfocar?: boolean;
}

function BloqueEnlace({ bloque, onNavegar }: { bloque: Extract<Bloque, { tipo: 'enlace' }>; onNavegar?: () => void }) {
  const router = useRouter();
  return (
    <button type="button" className="m-bloque-enlace" onClick={() => { router.push(bloque.ruta as never); onNavegar?.(); }}>
      {sinMarca(bloque.descripcion ? `${bloque.descripcion}: ${bloque.label}` : bloque.label)}
      <span aria-hidden="true">→</span>
    </button>
  );
}

export function BloqueRenderer({ bloque, accionEstado = 'pendiente', onConfirmar, onCancelar, anchoAmplio, respuestasInteractivas, onRespuestaInteractiva, onNavegar, enfocar }: BloqueRendererProps) {
  switch (bloque.tipo) {
    case 'texto': return <div className="m-bloques"><TextoRico texto={bloque.texto} /></div>;
    case 'enlace': return <BloqueEnlace bloque={bloque} onNavegar={onNavegar} />;
    case 'grafica': return <BloqueGrafica bloque={bloque} />;
    case 'comparativa': return <BloqueComparativa bloque={bloque} />;
    case 'kpi': return <BloqueCifras bloque={bloque} />;
    case 'barras': return <BloqueBarras bloque={bloque} />;
    case 'tabla': return <BloqueTabla bloque={bloque} />;
    case 'timeline': return <BloqueCronologia bloque={bloque} />;
    case 'progreso': return <div className="m-bloques m-bloque-progreso">{bloque.etiqueta ?? `Paso ${bloque.paso} de ${bloque.total}`}</div>;
    case 'accion':
      return (
        <div className="m-bloques">
          <BloqueAccion accion={bloque.accion} estado={accionEstado} onConfirmar={onConfirmar} onCancelar={onCancelar} />
        </div>
      );
    case 'formulario':
      return (
        <div className="m-bloques">
          <BloqueFormulario
            bloque={bloque}
            respondido={respuestasInteractivas?.[bloque.id] as Record<string, string | number> | undefined}
            anchoAmplio={anchoAmplio}
            enfocar={enfocar}
            onEnviar={(v) => onRespuestaInteractiva?.(bloque, v)}
          />
        </div>
      );
    case 'opciones':
      return (
        <div className="m-bloques">
          <BloqueOpciones
            bloque={bloque}
            respondido={respuestasInteractivas?.[bloque.id] as string[] | undefined}
            onEnviar={(s) => onRespuestaInteractiva?.(bloque, s)}
          />
        </div>
      );
    // Tipo desconocido (una version futura del edge): no romper.
    default: return null;
  }
}

export default BloqueRenderer;
