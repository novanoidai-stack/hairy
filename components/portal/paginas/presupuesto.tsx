// /app/presupuesto/<token>: ver, aceptar, pedir un cambio o escribir al salon. El generador de PDF
// pesa mucho y casi nadie lo pulsa: solo se descarga al pedirlo.

import { useEffect, useMemo, useState } from 'react';
import { ajustes, aplicarMarca, arrancar, Contexto, parametroDeRuta } from '../base';
import { Area, Boton, BotonEnlace, Cargando, Dato, MarcoSimple, MensajeError, Pantalla } from '../ui';
import {
  aceptarPresupuesto, enviarMensajePresupuesto, getPresupuesto, notificarBandeja,
  type PresupuestoMensaje, type PresupuestoPublico, type TipoMensaje,
} from '@/lib/reservaPublica';
import { fmtCentimos } from '@/lib/portal/cesta';
import { rutaReserva } from '@/lib/portal/sitio';

function Pagina() {
  const token = useMemo(parametroDeRuta, []);
  const [datos, setDatos] = useState<PresupuestoPublico | null>(null);
  const aj = useMemo(() => ajustes(null, null, datos?.salon?.marca?.tipo), [datos?.salon?.marca?.tipo]);
  const { t, loc } = aj;
  const [cargando, setCargando] = useState(true);
  const [aceptando, setAceptando] = useState(false);
  const [aceptado, setAceptado] = useState(false);
  const [rechazado, setRechazado] = useState(false);
  const [mensajes, setMensajes] = useState<PresupuestoMensaje[]>([]);
  const [modo, setModo] = useState<TipoMensaje | null>(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [fallo, setFallo] = useState('');

  useEffect(() => {
    getPresupuesto(token).then(
      (d) => {
        setDatos(d);
        setCargando(false);
        if (!d?.ok) return;
        setAceptado(d.aceptado);
        setRechazado(d.estado === 'rechazado');
        setMensajes(d.mensajes ?? []);
        aplicarMarca({ nombre: d.salon.nombre, logo: d.salon.logo_url, color: d.salon.color, idioma: d.salon.marca?.idioma, marca: d.salon.marca });
      },
      () => setCargando(false),
    );
  }, [token]);

  const fecha = (iso: string) => new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

  async function aceptar() {
    setAceptando(true);
    setFallo('');
    try {
      const r = await aceptarPresupuesto(token);
      if (r.ok) setAceptado(true);
      else setFallo(t('pr_aceptar_fallo'));
    } catch {
      setFallo(t('pr_aceptar_fallo'));
    } finally {
      setAceptando(false);
    }
  }

  async function enviar() {
    if (!modo) return;
    if (modo !== 'rechazo' && !texto.trim()) {
      setFallo(t('pr_escribe'));
      return;
    }
    setEnviando(true);
    setFallo('');
    try {
      const r = await enviarMensajePresupuesto(token, modo, texto);
      if (!r.ok) {
        setFallo(t('pr_envio_fallo'));
        return;
      }
      if (r.mensaje_id) void notificarBandeja(r.mensaje_id);
      setMensajes((l) => [...l, { autor: 'cliente', tipo: modo, cuerpo: texto.trim() || (modo === 'rechazo' ? t('pr_rechazo_texto') : ''), created_at: new Date().toISOString() }]);
      if (modo === 'rechazo') setRechazado(true);
      setTexto('');
      setModo(null);
    } catch {
      setFallo(t('pr_envio_fallo'));
    } finally {
      setEnviando(false);
    }
  }

  async function descargar() {
    if (!datos) return;
    setGenerando(true);
    setFallo('');
    try {
      const { generarPresupuestoPdf, descargarBlob } = await import('@/lib/presupuestoPdf.web');
      const blob = await generarPresupuestoPdf({
        salonNombre: datos.salon.nombre, color: datos.salon.color, salonDireccion: datos.salon.direccion, salonTelefono: datos.salon.telefono,
        numero: datos.numero, fecha: datos.created_at ? new Date(datos.created_at) : new Date(), contactoNombre: datos.contacto_nombre,
        titulo: datos.titulo, notas: datos.notas, lineas: datos.lineas, totalCents: datos.total_cents, validoHasta: datos.valido_hasta,
      });
      descargarBlob(blob, `presupuesto-P-${datos.numero}.pdf`);
    } catch {
      setFallo(t('pr_pdf_fallo'));
    } finally {
      setGenerando(false);
    }
  }

  let cuerpo;
  if (cargando) cuerpo = <Cargando />;
  else if (!datos?.ok) cuerpo = <Pantalla titulo={t('pr_no_titulo')} texto={t('pr_no_texto')} />;
  else {
    const placeholders: Record<TipoMensaje, string> = { rechazo: t('pr_ph_rechazo'), cambio: t('pr_ph_cambio'), mensaje: t('pr_ph_mensaje') };
    cuerpo = (
      <>
        <p className="nota">{t('pr_numero', { n: datos.numero ?? '' })}{datos.created_at ? ` · ${fecha(datos.created_at)}` : ''}</p>
        <h1 className="titular" tabIndex={-1}>{datos.titulo || (datos.contacto_nombre ? t('pr_para', { nombre: datos.contacto_nombre }) : t('pr_total'))}</h1>
        {datos.titulo && datos.contacto_nombre ? <p className="entradilla">{t('pr_para', { nombre: datos.contacto_nombre })}</p> : null}
        <div className="cita">
          {datos.lineas.map((l, i) => (
            <Dato key={i} etiqueta={l.cantidad > 1 ? `${l.nombre} ×${l.cantidad}` : l.nombre}>{fmtCentimos((l.precio_cents || 0) * Math.max(1, l.cantidad || 1), loc)}</Dato>
          ))}
          <Dato etiqueta={t('pr_total')} fuerte>{fmtCentimos(datos.total_cents, loc)}</Dato>
        </div>
        {datos.notas ? <p className="nota mensaje-libre">{datos.notas}</p> : null}
        {datos.valido_hasta ? <p className="nota">{t('pr_valido', { fecha: fecha(datos.valido_hasta) })}</p> : null}

        {fallo ? <MensajeError>{fallo}</MensajeError> : null}
        <div className="acciones">
          {datos.cobrado ? <p className="aviso">{t('pr_cobrado')}</p>
            : aceptado ? (
              <>
                <p className="aviso">{t('pr_aceptado')}</p>
                {datos.salon.slug ? <BotonEnlace variante="principal" href={rutaReserva(datos.salon.slug)}>{t('pr_pedir_cita')}</BotonEnlace> : null}
              </>
            ) : datos.caducado ? <p className="aviso">{t('pr_caducado')}</p>
            : rechazado ? <p className="aviso">{t('pr_rechazado')}</p>
            : datos.aceptable ? <Boton cargando={aceptando} onClick={aceptar}>{aceptando ? t('pr_aceptando') : t('pr_aceptar')}</Boton> : null}
          <Boton variante="secundario" cargando={generando} onClick={descargar}>{generando ? t('pr_pdf_generando') : t('pr_pdf')}</Boton>
        </div>

        {!datos.cobrado && !datos.caducado ? (
          <div className="conversacion">
            <h2>{t('pr_conversacion')}</h2>
            {mensajes.length === 0 ? <p className="nota">{t('pr_dudas')}</p> : (
              <div className="mensajes">
                {mensajes.map((m, i) => (
                  <>
                    {m.autor === 'cliente' && m.tipo !== 'mensaje' ? <span key={`t${i}`} className="mensaje-tipo">{m.tipo === 'rechazo' ? t('pr_tipo_rechazo') : t('pr_tipo_cambio')}</span> : null}
                    <div key={i} className={m.autor === 'cliente' ? 'mensaje mensaje-cliente' : 'mensaje mensaje-salon'}>{m.cuerpo}</div>
                  </>
                ))}
              </div>
            )}
            {modo ? (
              <>
                <Area etiqueta={placeholders[modo]} value={texto} onInput={(e) => setTexto(e.currentTarget.value)} />
                <div className="fila-botones">
                  <Boton cargando={enviando} onClick={enviar}>{enviando ? t('pr_enviando') : modo === 'rechazo' ? t('pr_confirmar_rechazo') : t('pr_enviar')}</Boton>
                  <Boton variante="secundario" disabled={enviando} onClick={() => { setModo(null); setTexto(''); setFallo(''); }}>{t('cancelar')}</Boton>
                </div>
              </>
            ) : (
              <div className="fila-botones">
                {datos.aceptable && !rechazado ? <Boton variante="secundario" onClick={() => setModo('rechazo')}>{t('pr_rechazar')}</Boton> : null}
                <Boton variante="secundario" onClick={() => setModo('cambio')}>{t('pr_pedir_cambio')}</Boton>
                <Boton variante="secundario" onClick={() => setModo('mensaje')}>{t('pr_mensaje')}</Boton>
              </div>
            )}
          </div>
        ) : null}
        <p className="nota">{t('pr_pie')}</p>
      </>
    );
  }

  return (
    <Contexto.Provider value={aj}>
      <MarcoSimple nombre={datos?.salon?.nombre} logo={datos?.salon?.logo_url} marca={datos?.salon?.marca}>{cuerpo}</MarcoSimple>
    </Contexto.Provider>
  );
}

arrancar(Pagina);
