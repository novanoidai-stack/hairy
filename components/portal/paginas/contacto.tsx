// /app/contacto/<slug>: llamar, WhatsApp o dejar un mensaje, que cae en la Bandeja del salon.

import { useEffect, useMemo, useState } from 'react';
import { ajustes, aplicarMarca, arrancar, Contexto, parametroDeRuta } from '../base';
import { Area, Boton, BotonEnlace, Campo, Cargando, MarcoSimple, MensajeError, Pantalla } from '../ui';
import { enviarMensajeContacto, getNegocioContacto, notificarBandeja, type NegocioContacto } from '@/lib/reservaPublica';

function Pagina() {
  const slug = useMemo(parametroDeRuta, []);
  const [negocio, setNegocio] = useState<NegocioContacto | null>(null);
  const aj = useMemo(() => ajustes(null, null, negocio?.marca?.tipo), [negocio?.marca?.tipo]);
  const { t } = aj;
  const [cargando, setCargando] = useState(true);
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [email, setEmail] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [fallo, setFallo] = useState('');

  useEffect(() => {
    getNegocioContacto(slug).then(
      (n) => {
        setNegocio(n);
        setCargando(false);
        if (n.ok) aplicarMarca({ nombre: n.nombre, logo: n.logo_url, color: n.color, idioma: n.marca?.idioma, marca: n.marca });
      },
      () => {
        setNegocio({ ok: false });
        setCargando(false);
      },
    );
  }, [slug]);

  async function enviar(e: { preventDefault(): void }) {
    e.preventDefault();
    setFallo('');
    if (nombre.trim().length < 2) return setFallo(t('ct_err_nombre'));
    if (!telefono.trim() && !email.trim()) return setFallo(t('ct_err_contacto'));
    if (!mensaje.trim()) return setFallo(t('ct_err_mensaje'));
    setEnviando(true);
    try {
      const r = await enviarMensajeContacto({ slug, nombre, telefono, email, cuerpo: mensaje });
      if (!r.ok) {
        setFallo(r.motivo === 'limite_ip' || r.motivo === 'limite_negocio' ? t('ct_err_limite') : t('ct_err'));
        return;
      }
      if (r.mensaje_id) void notificarBandeja(r.mensaje_id);
      setEnviado(true);
    } catch {
      setFallo(t('ct_err'));
    } finally {
      setEnviando(false);
    }
  }

  const numero = (negocio?.telefono ?? '').replace(/[^\d+]/g, '');

  return (
    <Contexto.Provider value={aj}>
      <MarcoSimple nombre={negocio?.nombre} logo={negocio?.logo_url} marca={negocio?.marca}>
        {cargando ? <Cargando /> : !negocio?.ok ? <Pantalla titulo={t('ct_no_titulo')} texto={t('ct_no_texto')} /> : enviado ? (
          <Pantalla titulo={t('ct_ok')} texto={t('ct_ok_texto')} bien />
        ) : (
          <>
            <h1 className="titular" tabIndex={-1}>{t('ct_titulo')}</h1>
            <p className="entradilla">{t('ct_texto')}</p>
            {numero ? (
              <div className="fila-botones">
                <BotonEnlace variante="principal" href={`tel:${numero}`}>{t('llamar')}</BotonEnlace>
                <BotonEnlace href={`https://wa.me/${numero.replace('+', '')}`} target="_blank" rel="noopener noreferrer">{t('whatsapp')}</BotonEnlace>
              </div>
            ) : null}
            <form className="formulario" onSubmit={enviar} noValidate>
              <Campo etiqueta={t('ct_nombre')} value={nombre} autoComplete="name" onInput={(e) => setNombre(e.currentTarget.value)} />
              <Campo etiqueta={t('ct_tel')} type="tel" inputMode="tel" autoComplete="tel" value={telefono} onInput={(e) => setTelefono(e.currentTarget.value)} />
              <Campo etiqueta={t('ct_email')} type="email" inputMode="email" autoComplete="email" value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
              <Area etiqueta={t('ct_mensaje')} value={mensaje} maxLength={1000} onInput={(e) => setMensaje(e.currentTarget.value)} />
              {fallo ? <MensajeError>{fallo}</MensajeError> : null}
              <Boton type="submit" cargando={enviando}>{enviando ? t('ct_enviando') : t('ct_enviar')}</Boton>
            </form>
          </>
        )}
      </MarcoSimple>
    </Contexto.Provider>
  );
}

arrancar(Pagina);
