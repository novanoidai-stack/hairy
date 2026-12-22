// La ayuda: un buscador y respuestas de dos frases. Antes eran 15 manuales con capturas,
// 30 preguntas largas y pestanas por categoria: mucho que leer para contestar una duda.
// El contenido vive en lib/ayuda/respuestas.ts.
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { HubIA } from '@/components/config/HubIA';
import { ListaRespuestas, Chevron } from '@/components/ayuda/Respuestas.web';
import { getUserProfile } from '@/lib/auth';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { MAS_PREGUNTADAS, RESPUESTAS } from '@/lib/ayuda/respuestas';
import { buscarAyuda } from '@/lib/ayuda/buscar';
import { abrirListaInicio } from '@/lib/inicio/claves';
import { local } from '@/lib/negocio/local';

const TELEFONO = '+34690792975';
const ASUNTOS = ['Ayuda con el uso', 'Reporte de problema', 'Sugerencia', 'Facturación y plan', 'Otro'];

function Escribenos({ correo, salon, onCerrar }: { correo: string; salon: string; onCerrar: () => void }) {
  const [asunto, setAsunto] = useState(ASUNTOS[0]);
  const [mensaje, setMensaje] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onCerrar]);

  const enviar = async () => {
    const texto = mensaje.trim();
    if (!texto) { setError('Escribe el mensaje antes de enviarlo.'); return; }
    setEnviando(true);
    setError('');
    const { error: e } = await supabase.rpc('crear_mensaje_soporte', { p_asunto: asunto, p_mensaje: texto, p_origen: 'ayuda' });
    setEnviando(false);
    if (e) {
      reportarError(e, { origen: 'app', tipo: 'operativo' });
      setError(mensajeDeError(e, 'No se ha podido enviar. Prueba por WhatsApp.'));
      return;
    }
    setEnviado(true);
    void supabase.functions.invoke('notificar-soporte', {
      body: { asunto, mensaje: texto, negocio: salon, autor_email: correo },
    }).then(() => {}, (err) => reportarError(err, { origen: 'app', tipo: 'operativo' }));
  };

  return (
    <>
      <div className="a-fondo" onClick={onCerrar} />
      <div className="a-hoja" role="dialog" aria-modal="true" aria-label="Escríbenos">
        <div className="a-hoja-cabeza">
          <h2>Escríbenos</h2>
          <button type="button" className="a-cerrar" aria-label="Cerrar" onClick={onCerrar}>
            <svg width="14" height="14" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m1.5 1.5 9 9m0-9-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </div>
        {enviado ? (
          <p className="a-bien">Recibido. Te contestamos en menos de 24 horas{correo ? ` en ${correo}` : ''}.</p>
        ) : (
          <>
            <label className="a-campo">
              Sobre qué
              <select value={asunto} onChange={(e) => setAsunto(e.target.value)}>
                {ASUNTOS.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <label className="a-campo">
              Tu mensaje
              <textarea rows={6} value={mensaje} onChange={(e) => setMensaje(e.target.value)} />
            </label>
            {error ? <p className="a-error" role="alert">{error}</p> : null}
            <button type="button" className="a-enviar" disabled={enviando} onClick={enviar}>{enviando ? 'Enviando…' : 'Enviar mensaje'}</button>
          </>
        )}
      </div>
    </>
  );
}

export default function AyudaScreen() {
  const router = useRouter();
  const [consulta, setConsulta] = useState('');
  const [perfil, setPerfil] = useState({ negocioId: '', rol: '', correo: '', salon: '' });
  const [escribir, setEscribir] = useState(false);
  const [verIA, setVerIA] = useState(false);

  useEffect(() => {
    getUserProfile().then((u) => {
      if (u) setPerfil({ negocioId: u.negocio_id || u.id, rol: u.role || '', correo: u.email || '', salon: u.nombre_negocio || '' });
    }).catch(() => {});
  }, []);

  const hallazgos = useMemo(() => buscarAyuda(consulta, RESPUESTAS), [consulta]);
  const buscando = consulta.trim().length > 1;
  const destacadas = useMemo(
    () => MAS_PREGUNTADAS.map((id) => RESPUESTAS.find((r) => r.id === id)).filter((r): r is (typeof RESPUESTAS)[number] => !!r),
    [],
  );
  const gestor = !IS_DEMO_MODE && (perfil.rol === 'owner' || perfil.rol === 'admin');

  return (
    <main className="a-raiz">
      <div className="a-dentro">
        <h1>Ayuda</h1>
        <div className="a-busca" data-demo="ayuda-manuales">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="6" stroke="currentColor" strokeWidth="1.6" />
            <path d="m13.5 13.5 4.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            aria-label="Buscar en la ayuda"
            placeholder="Cobrar una señal, cambiar el horario…"
            value={consulta}
            onChange={(e) => setConsulta(e.target.value)}
          />
        </div>

        {buscando ? (
          hallazgos.length > 0 ? (
            <>
              <p className="a-rotulo" role="status">{hallazgos.length === 1 ? 'Una respuesta' : `${hallazgos.length} respuestas`}</p>
              <ListaRespuestas key={consulta} respuestas={hallazgos} abiertaInicial={hallazgos[0].id} />
            </>
          ) : (
            <div className="a-vacio" role="status">
              <p>No encuentro nada sobre eso. Prueba con otras palabras o escríbenos.</p>
            </div>
          )
        ) : (
          <>
            <p className="a-rotulo">Lo que más se pregunta</p>
            <ListaRespuestas respuestas={destacadas} />
          </>
        )}

        <p className="a-rotulo">También</p>
        <div className="a-lista">
          {gestor ? (
            <button type="button" className="a-fila" onClick={() => { router.push('/(tabs)' as never); setTimeout(abrirListaInicio, 300); }}>
              <span>{local('Lo que le falta a mi salón')}</span>
              <Chevron />
            </button>
          ) : null}
          <button type="button" className="a-fila" data-demo-abrir="ia-hub" aria-expanded={verIA} onClick={() => setVerIA((v) => !v)}>
            <span>Qué hace la IA</span>
            <Chevron />
          </button>
        </div>
        {verIA ? <div className="a-hub"><HubIA negocioId={perfil.negocioId} rolStr={perfil.rol} /></div> : null}

        <p className="a-rotulo">Hablar con una persona</p>
        <div className="a-lista">
          <a className="a-fila" href={`https://wa.me/${TELEFONO.slice(1)}`} target="_blank" rel="noopener">
            <span>WhatsApp</span>
            <small>690 792 975</small>
          </a>
          <a className="a-fila" href={`tel:${TELEFONO}`}>
            <span>Llamar</span>
            <small>690 792 975</small>
          </a>
          <button type="button" className="a-fila" onClick={() => setEscribir(true)}>
            <span>Escribir un mensaje</span>
            <small>Contestamos en menos de 24 horas</small>
          </button>
        </div>
      </div>
      {escribir ? <Escribenos correo={perfil.correo} salon={perfil.salon} onCerrar={() => setEscribir(false)} /> : null}
    </main>
  );
}
