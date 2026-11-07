// Una lista de preguntas que se abren en el sitio. La usan la pantalla de Ayuda y la hoja
// de ayuda de cada pantalla.
import { useState } from 'react';
import { useRouter } from 'expo-router';
import type { Respuesta } from '@/lib/ayuda/respuestas';
import './ayuda.css';

export function Chevron() {
  return (
    <svg width="9" height="15" viewBox="0 0 9 15" fill="none" aria-hidden="true">
      <path d="M1.5 1.5 7.5 7.5l-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ListaRespuestas({ respuestas, abiertaInicial, alNavegar }: {
  respuestas: Respuesta[];
  abiertaInicial?: string | null;
  alNavegar?: () => void;
}) {
  const router = useRouter();
  const [abierta, setAbierta] = useState<string | null>(abiertaInicial ?? null);

  return (
    <ul className="a-lista">
      {respuestas.map((r) => {
        const on = abierta === r.id;
        return (
          <li key={r.id} className="a-item">
            <button type="button" className="a-pregunta" aria-expanded={on} onClick={() => setAbierta(on ? null : r.id)}>
              <span>{r.pregunta}</span>
              <Chevron />
            </button>
            {on ? (
              <div className="a-respuesta">
                <p>{r.respuesta}</p>
                {r.accion ? (
                  <button
                    type="button"
                    className="a-accion"
                    onClick={() => {
                      alNavegar?.();
                      router.push({ pathname: r.accion?.pathname, params: r.accion?.params } as never);
                    }}
                  >
                    {r.accion.texto}
                  </button>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
