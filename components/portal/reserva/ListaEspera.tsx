// Apuntarse a la lista de espera sin salir del flujo: una pantalla, no un modal encima de otro.

import { useState } from 'react';
import { useAjustes } from '../base';
import { Boton, Campo, CampoTelefono, Casilla, Enlace, MensajeError, Pantalla } from '../ui';
import { unirseListaEsperaPublica } from '@/lib/reservaPublica';
import { normalizarTelefonoE164 } from '@/lib/portal/telefono';
import { fmtDiaClave } from '@/lib/portal/tiempo';

type Franja = 'cualquiera' | 'manana' | 'tarde';

export function ListaEspera({ slug, servicioId, profesionalId, dia, nombre, telefono, refTitulo, alCambiar, alTerminar }: {
  slug: string;
  servicioId: string | null;
  profesionalId: string | null;
  dia: string | null;
  nombre: string;
  telefono: string;
  refTitulo: { current: HTMLHeadingElement | null };
  alCambiar: (c: { nombre?: string; telefono?: string }) => void;
  alTerminar: () => void;
}) {
  const { t, loc } = useAjustes();
  const [soloDia, setSoloDia] = useState(false);
  const [franja, setFranja] = useState<Franja>('cualquiera');
  const [acepta, setAcepta] = useState(false);
  const [errores, setErrores] = useState<{ nombre?: string; telefono?: string; acepta?: string }>({});
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState('');
  const [listo, setListo] = useState(false);

  async function enviar(e: { preventDefault(): void }) {
    e.preventDefault();
    const tel = normalizarTelefonoE164(telefono);
    const nuevos: typeof errores = {};
    if (nombre.trim().length < 2) nuevos.nombre = t('err_nombre');
    if (!tel.esValido) nuevos.telefono = t('err_tel');
    if (!acepta) nuevos.acepta = t('err_consent');
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) return;
    setEnviando(true);
    setFallo('');
    try {
      const r = await unirseListaEsperaPublica({
        slug, nombre: nombre.trim(), telefono: tel.e164, servicioId, profesionalId, franja,
        desde: soloDia ? dia : null, hasta: soloDia ? dia : null, consentimientoDatos: acepta,
      });
      if (r.ok) setListo(true);
      else setFallo(/varias solicitudes/i.test(r.error ?? '') ? t('espera_err_varias') : t('espera_err'));
    } catch {
      setFallo(t('espera_err'));
    } finally {
      setEnviando(false);
    }
  }

  if (listo) {
    return (
      <Pantalla titulo={t('espera_ok')} texto={t('espera_ok_texto')} bien>
        <Boton variante="secundario" onClick={alTerminar}>{t('volver_inicio')}</Boton>
      </Pantalla>
    );
  }

  const franjas: [Franja, string][] = [['cualquiera', t('espera_cualquier_hora')], ['manana', t('franja_manana')], ['tarde', t('franja_tarde')]];

  return (
    <>
      <h2 className="titular" ref={refTitulo} tabIndex={-1}>{t('p_espera')}</h2>
      <p className="entradilla">{t('espera_nota')}</p>
      <form className="formulario" onSubmit={enviar} noValidate>
        {dia ? (
          <>
            <p className="subtitulo">{t('espera_dia')}</p>
            <div className="pildoras">
              <button type="button" className="pildora" aria-pressed={!soloDia} onClick={() => setSoloDia(false)}>{t('espera_cualquier_dia')}</button>
              <button type="button" className="pildora" aria-pressed={soloDia} onClick={() => setSoloDia(true)}>{t('espera_solo_dia', { dia: fmtDiaClave(dia, loc, { weekday: 'long', day: 'numeric' }) })}</button>
            </div>
          </>
        ) : null}
        <p className="subtitulo">{t('espera_franja')}</p>
        <div className="pildoras">
          {franjas.map(([valor, texto]) => <button key={valor} type="button" className="pildora" aria-pressed={franja === valor} onClick={() => setFranja(valor)}>{texto}</button>)}
        </div>
        <Campo etiqueta={t('f_nombre')} value={nombre} autoComplete="name" error={errores.nombre} onInput={(e) => alCambiar({ nombre: e.currentTarget.value })} />
        <CampoTelefono etiqueta={t('f_tel')} valor={telefono} alCambiar={(v) => alCambiar({ telefono: v })} error={errores.telefono} />
        <Casilla marcada={acepta} alCambiar={setAcepta} error={errores.acepta}>
          {t('consent_a')}<Enlace href="/privacidad.html">{t('consent_link')}</Enlace>.
        </Casilla>
        {fallo ? <MensajeError>{fallo}</MensajeError> : null}
        <Boton type="submit" cargando={enviando}>{enviando ? t('espera_guardando') : t('espera_cta')}</Boton>
      </form>
    </>
  );
}
