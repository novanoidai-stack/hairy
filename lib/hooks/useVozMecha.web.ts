// La voz de "Busca o pide algo": dictar, manos libres y "Hola Mecha". Encima de useChispaVoz, que
// sabe escuchar; aqui se decide que hacer con lo oido y cuando volver a abrir el microfono.
import { useCallback, useEffect, useRef, useState } from 'react';
import { IS_DEMO_MODE } from '@/lib/supabase';
import { useChispaVoz } from '@/lib/hooks/useChispaVoz.web';
import { useChispaWakeWord } from '@/lib/hooks/useChispaWakeWord.web';
import { clasificarEntrada } from '@/lib/buscador/clasificar';

const MANOS_LIBRES_CLAVE = 'mecha-chispa-modo-conversacion';
const PAUSA_REABRIR_MS = 500;
const PAUSA_DESPERTAR_MS = 400;

export interface OpcionesVoz {
  // Sin asistente no hay dictado: la voz sirve para pedir, no para buscar a ciegas.
  activa: boolean;
  abierto: boolean;
  ocupado: boolean;
  onFrase: (texto: string) => void;
  onTexto: (texto: string) => void;
}

export function useVozMecha({ activa, abierto, ocupado, onFrase, onTexto }: OpcionesVoz) {
  const voz = useChispaVoz();
  const [manosLibres, setManosLibres] = useState(false);
  // Sesion abierta con "Hola Mecha": encadena turnos aunque manos libres este apagado.
  const sesionVoz = useRef(false);
  // El microfono solo se reabre solo tras un turno HABLADO: escribir no puede abrirlo de sopeton.
  const ultimoPorVoz = useRef(false);
  const ultimo = useRef({ voz, manosLibres, onFrase, onTexto });
  ultimo.current = { voz, manosLibres, onFrase, onTexto };

  useChispaWakeWord(activa && !IS_DEMO_MODE);

  useEffect(() => {
    try { setManosLibres(localStorage.getItem(MANOS_LIBRES_CLAVE) === '1'); } catch { /* no critico */ }
  }, []);

  const alternarManosLibres = useCallback(() => {
    setManosLibres((v) => {
      try { localStorage.setItem(MANOS_LIBRES_CLAVE, v ? '0' : '1'); } catch { /* no critico */ }
      return !v;
    });
  }, []);

  const escuchar = useCallback(() => {
    const { voz: v } = ultimo.current;
    if (v.estado !== 'inactivo') return;
    void v.iniciarEscucha((oido: string) => {
      const t = oido.trim();
      if (!t) return;
      ultimoPorVoz.current = true;
      const u = ultimo.current;
      // Dictar un nombre es buscar; dictar una frase, o estar en manos libres, es pedir.
      if (sesionVoz.current || u.manosLibres || clasificarEntrada(t).tipo === 'frase') u.onFrase(t);
      else u.onTexto(t);
    });
  }, []);

  const pulsarMicro = useCallback(() => {
    const { voz: v } = ultimo.current;
    if (v.estado === 'escuchando') { v.finalizarEscucha(); return; }
    if (v.estado === 'inactivo') escuchar();
  }, [escuchar]);

  // Manos libres: al llegar la respuesta a un turno hablado, el microfono se reabre.
  const ocupadoAntes = useRef(false);
  useEffect(() => {
    const antes = ocupadoAntes.current;
    ocupadoAntes.current = ocupado;
    if (!antes || ocupado || !abierto || !ultimoPorVoz.current) return;
    if (!ultimo.current.manosLibres && !sesionVoz.current) return;
    const t = setTimeout(escuchar, PAUSA_REABRIR_MS);
    return () => clearTimeout(t);
  }, [abierto, escuchar, ocupado]);

  // "Hola Mecha", con o sin orden en la misma frase.
  const despertar = useCallback((comando?: string | null) => {
    sesionVoz.current = true;
    ultimoPorVoz.current = true;
    if (comando) ultimo.current.onFrase(comando);
    else setTimeout(escuchar, PAUSA_DESPERTAR_MS);
  }, [escuchar]);

  const terminar = useCallback(() => {
    sesionVoz.current = false;
    ultimo.current.voz.detenerEscucha();
  }, []);

  const alEscribir = useCallback(() => { ultimoPorVoz.current = false; }, []);

  return {
    estado: voz.estado,
    error: voz.errorVoz,
    parcial: voz.transcripcionParcial,
    nivel: voz.nivelAudio,
    manosLibres,
    alternarManosLibres,
    pulsarMicro,
    despertar,
    terminar,
    alEscribir,
  };
}
