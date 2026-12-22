// No va nadie a ese codigo postal: se deja el movil, con el permiso dado a proposito y para una sola cosa.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { avisame } from '@/lib/portal/buscarDomicilio';
import { normalizarTelefonoE164 } from '@/lib/portal/telefono';
import { ErrorPortal } from '@/lib/portal/red';
import { textosDomicilio } from '@/lib/portal/textos/domicilio';
import { Boton, CampoTelefono, Casilla, Enlace, MensajeError } from '../ui';

export function Avisame({ slug, negocio, cp, idioma }: { slug: string; negocio: string; cp: string; idioma: string | null }) {
  const { t } = textosDomicilio(idioma);
  const [telefono, setTelefono] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [mal, setMal] = useState<{ donde: 'telefono' | 'permiso' | 'todo'; texto: string } | null>(null);
  const [paso, setPaso] = useState<'nada' | 'enviando' | 'hecho'>('nada');
  const campo = useRef<HTMLInputElement>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const titular = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (paso === 'hecho') titular.current?.focus();
  }, [paso]);

  function faltaTelefono() {
    setMal({ donde: 'telefono', texto: t('a_telefono') });
    campo.current?.focus();
  }

  function faltaPermiso() {
    setMal({ donde: 'permiso', texto: t('a_permiso') });
    formulario.current?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus();
  }

  async function apuntar(e: FormEvent) {
    e.preventDefault();
    if (paso === 'enviando') return;
    const movil = normalizarTelefonoE164(telefono);
    if (!movil.esValido) return faltaTelefono();
    if (!acepta) return faltaPermiso();
    setMal(null);
    setPaso('enviando');
    try {
      const r = await avisame(slug, cp, movil.e164);
      if (r.ok) {
        setPaso('hecho');
        return;
      }
      setPaso('nada');
      if (r.error === 'telefono') faltaTelefono();
      else if (r.error === 'permiso') faltaPermiso();
      else setMal({ donde: 'todo', texto: t(r.error === 'cerrada' ? 'a_cerrada' : r.error === 'limite' ? 'a_limite' : 'a_generico') });
    } catch (error) {
      setPaso('nada');
      setMal({ donde: 'todo', texto: t(error instanceof ErrorPortal && error.deRed ? 'a_red' : 'a_generico') });
    }
  }

  const hecho = paso === 'hecho';
  return (
    <>
      <h2 className="do-titulo" ref={titular} tabIndex={-1}>{t(hecho ? 'apuntado' : 'nadie', { cp })}</h2>
      <p className="do-texto">{t(hecho ? 'apuntado_texto' : 'nadie_texto', { cp })}</p>
      {hecho ? null : (
        <form className="do-aviso" ref={formulario} onSubmit={apuntar} noValidate>
          <CampoTelefono etiqueta={t('movil')} valor={telefono} inputRef={campo} error={mal?.donde === 'telefono' ? mal.texto : null} alCambiar={setTelefono} />
          <Casilla marcada={acepta} error={mal?.donde === 'permiso' ? mal.texto : null} alCambiar={setAcepta}>
            {t('permiso', { negocio })} <Enlace href="/privacidad.html">{t('privacidad')}</Enlace>
          </Casilla>
          {mal?.donde === 'todo' ? <MensajeError>{mal.texto}</MensajeError> : null}
          <Boton type="submit" cargando={paso === 'enviando'}>{t(paso === 'enviando' ? 'apuntando' : 'avisadme')}</Boton>
        </form>
      )}
    </>
  );
}
