// La ayuda de cada pantalla ("Analizar mi día", "Predicción de pedido"...). Un boton sobrio que, al
// pulsarlo, despliega la respuesta entre dos lineas finas. Se llama asi para no tocar las pantallas
// que la usan; en la interfaz no dice IA por ningun lado: se nota porque resuelve.
import { type ReactNode, useEffect, useState } from 'react';
import { BloqueRenderer, TextoRico, type BloqueRendererProps } from '@/components/chispa/BloqueRenderer.web';
import type { EstadoAyudaIA } from '@/lib/hooks/useAyudaIA';
import { sinMarca } from '@/lib/buscador/etiquetas';
import './busca.css';

export interface TarjetaAyudaIAProps {
  titulo: string;
  subtitulo?: string;
  estado: EstadoAyudaIA;
  onAnalizar: () => void;
  botonLabel?: string;
  onReintentar?: () => void;
  mensajeVacio?: string;
  resumenDeterminista?: ReactNode;
  accionEstado?: BloqueRendererProps['accionEstado'];
  onConfirmarAccion?: BloqueRendererProps['onConfirmar'];
  onCancelarAccion?: BloqueRendererProps['onCancelar'];
  isMobile?: boolean;
  onOcultar?: () => void;
}

export function TarjetaAyudaIA({
  titulo,
  subtitulo,
  estado,
  onAnalizar,
  botonLabel = 'Analizar',
  onReintentar,
  mensajeVacio = 'No hay nada que destacar ahora mismo.',
  resumenDeterminista,
  accionEstado,
  onConfirmarAccion,
  onCancelarAccion,
  isMobile,
  onOcultar,
}: TarjetaAyudaIAProps) {
  const cargando = estado.tipo === 'cargando';
  const [desplegado, setDesplegado] = useState(false);
  const boton = sinMarca(botonLabel);
  const tituloLimpio = sinMarca(titulo);

  useEffect(() => {
    if (estado.tipo === 'cargando' || estado.tipo === 'listo') setDesplegado(true);
  }, [estado.tipo]);

  if (!desplegado && estado.tipo === 'idle') {
    return (
      <button
        type="button"
        className="m-ayuda-lanzar"
        aria-label={`${tituloLimpio}: ${boton}`}
        onClick={() => { setDesplegado(true); onAnalizar(); }}
      >
        {boton}
      </button>
    );
  }

  const mostrar = desplegado && estado.tipo !== 'idle';
  return (
    <section className="m-ayuda m-bloques" aria-label={tituloLimpio}>
      <div className="m-ayuda-cabeza">
        <div style={{ minWidth: 0 }}>
          <div className="m-ayuda-titulo">{tituloLimpio}</div>
          {subtitulo ? <div className="m-ayuda-sub">{sinMarca(subtitulo)}</div> : null}
        </div>
        <div className="m-ayuda-botones">
          <button
            type="button"
            className="m-ayuda-boton"
            disabled={cargando}
            onClick={() => {
              if (desplegado && estado.tipo === 'listo') setDesplegado(false);
              else { setDesplegado(true); onAnalizar(); }
            }}
          >
            {cargando ? 'Un momento…' : desplegado && estado.tipo === 'listo' ? 'Plegar' : boton}
          </button>
          {onOcultar ? <button type="button" className="m-ayuda-boton quieto" onClick={onOcultar}>Ocultar</button> : null}
        </div>
      </div>

      {resumenDeterminista ? <div className="m-ayuda-cuerpo">{resumenDeterminista}</div> : null}

      {mostrar ? (
        <div className="m-ayuda-cuerpo" aria-live="polite">
          {estado.tipo === 'cargando' ? <div className="m-ayuda-sub">Un momento…</div> : null}
          {estado.tipo === 'vacio' ? <div className="m-ayuda-sub">{sinMarca(mensajeVacio)}</div> : null}
          {estado.tipo === 'error' ? (
            <div className="m-ayuda-cabeza">
              <div className="m-bloque-accion-aviso">{sinMarca(estado.mensaje)}</div>
              <button type="button" className="m-ayuda-boton" onClick={onReintentar ?? onAnalizar}>Reintentar</button>
            </div>
          ) : null}
          {estado.tipo === 'listo' ? estado.bloques.map((b, i) => (
            // El primer texto es el titular: ya viene en negrita de la respuesta.
            b.tipo === 'texto' ? <TextoRico key={i} texto={b.texto} /> : (
              <BloqueRenderer
                key={i}
                bloque={b}
                accionEstado={b.tipo === 'accion' ? accionEstado : undefined}
                onConfirmar={onConfirmarAccion}
                onCancelar={onCancelarAccion}
                isMobile={isMobile}
              />
            )
          )) : null}
        </div>
      ) : null}
    </section>
  );
}

export default TarjetaAyudaIA;
