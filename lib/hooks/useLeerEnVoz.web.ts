// Leer una respuesta en voz alta. Solo cuando se pide: el asistente no habla solo.
// El servidor usa la voz del salon; si responde 501 (sin proveedor configurado) o falla, se usa la del
// navegador, que siempre esta y no cuesta nada.
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/supabase';

function hablarNavegador(texto: string, alAcabar: () => void) {
  if (typeof speechSynthesis === 'undefined') { alAcabar(); return; }
  const u = new SpeechSynthesisUtterance(texto);
  u.lang = 'es-ES';
  u.onend = alAcabar;
  u.onerror = alAcabar;
  speechSynthesis.speak(u);
}

export function useLeerEnVoz(vozId?: string) {
  const [leyendo, setLeyendo] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  const parar = useCallback(() => {
    audio.current?.pause();
    audio.current = null;
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    setLeyendo(null);
  }, []);

  useEffect(() => parar, [parar]);

  const leer = useCallback(async (id: string, texto: string) => {
    parar();
    setLeyendo(id);
    const acabar = () => setLeyendo((v) => (v === id ? null : v));
    try {
      const { data: sesion } = await supabase.auth.getSession();
      const token = sesion.session?.access_token;
      if (!token) throw new Error('sin sesion');
      const r = await fetch(`${SUPABASE_URL}/functions/v1/chispa-tts`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto, voice_id: vozId }),
      });
      if (!r.ok) throw new Error(String(r.status));
      const url = URL.createObjectURL(await r.blob());
      const a = new Audio(url);
      audio.current = a;
      a.onended = () => { URL.revokeObjectURL(url); acabar(); };
      await a.play();
    } catch {
      hablarNavegador(texto, acabar);
    }
  }, [parar, vozId]);

  return { leyendo, leer, parar };
}
