// /app/pagar/<token>: pagar el total de una cita. Destino del QR de mostrador. Si es una clienta
// sin ficha, pide un par de datos; si el salon acepta propina, la ofrece.

import { useEffect, useMemo, useState } from 'react';
import { ajustes, aplicarMarca, arrancar, Contexto, parametroDeRuta, useAjustes } from '../base';
import { Boton, Campo, CampoTelefono, Cargando, Casilla, Dato, Enlace, Icono, MarcoSimple, MensajeError, Pantalla } from '../ui';
import { completarDatosPago, crearCheckoutCobro, getPagoInfo, type PagoInfo } from '@/lib/reservaPublica';
import { fmtCentimos } from '@/lib/portal/cesta';
import { normalizarTelefonoE164 } from '@/lib/portal/telefono';
import { guardarSesion } from '@/lib/portal/almacen';
import { irARedsys } from '@/lib/redsysRedirect';
import type { MarcaNegocio } from '@/lib/negocio/enlaces';

type MarcaPago = { nombre?: string; logo?: string | null; color?: string | null; marca?: MarcaNegocio | null };

function Pagar({ token, alMarca }: { token: string; alMarca: (m: MarcaPago) => void }) {
  const { t, loc } = useAjustes();
  const [info, setInfo] = useState<PagoInfo | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState('');
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [email, setEmail] = useState('');
  const [acepto, setAcepto] = useState(false);
  const [propina, setPropina] = useState<number | 'otra' | null>(null);
  const [otra, setOtra] = useState('');

  useEffect(() => {
    getPagoInfo(token).then(
      (i) => {
        setInfo(i);
        setCargando(false);
        if (i.ok) {
          alMarca({ nombre: i.salon, logo: i.logo_url, color: i.marca?.color, marca: i.marca });
          guardarSesion('pago:marca', { nombre: i.salon, logo: i.logo_url, color: i.marca?.color, marca: i.marca });
        }
      },
      () => setCargando(false),
    );
  }, [token]);

  if (cargando) return <Cargando />;
  if (!token || !info?.ok) return <Pantalla titulo={t('pt_no_valido')} texto={t('pt_no_valido_texto')} />;
  if (info.cobrada || info.estado === 'pagado') return <Pantalla titulo={t('pt_ya')} texto={t('pt_ya_texto')} bien />;

  const conPropina = !!info.propinas_activo && info.tipo === 'total';
  const base = info.importe_cents ?? 0;
  const propinaCents = !conPropina ? 0
    : propina === 'otra' ? Math.max(0, Math.round((parseFloat(otra.replace(',', '.')) || 0) * 100))
    : typeof propina === 'number' ? Math.round((base * propina) / 100)
    : 0;
  const total = base + propinaCents;

  async function pagar() {
    setFallo('');
    setOcupado(true);
    try {
      if (info?.requiere_datos) {
        if (!acepto) {
          setFallo(t('pt_err_consent'));
          setOcupado(false);
          return;
        }
        const tel = normalizarTelefonoE164(telefono);
        const r = await completarDatosPago({ token, nombre, telefono: tel.esValido ? tel.e164 : telefono, email, acepto });
        if (!r.ok) {
          setFallo(r.motivo === 'telefono_invalido' ? t('pt_err_tel')
            : r.motivo === 'nombre_invalido' ? t('pt_err_nombre')
            : r.motivo === 'demasiados_intentos' ? t('pt_err_intentos')
            : r.motivo === 'ya_cobrada' ? t('pt_err_cobrada')
            : t('pt_err_datos'));
          setOcupado(false);
          return;
        }
      }
      const origen = window.location.origin;
      const { ok, datos } = await crearCheckoutCobro({
        token, success_url: `${origen}/app/pago/ok`, cancel_url: window.location.href, propina_cents: conPropina ? propinaCents : undefined,
      });
      if (!ok) {
        setFallo(datos?.error === 'pasarela_no_configurada' ? t('pg_sin_pasarela') : t('pt_err_pago'));
        setOcupado(false);
        return;
      }
      if (datos?.redsys) {
        irARedsys(datos.redsys.url, datos.redsys.params);
        return;
      }
      if (datos?.ya_pagado) {
        setInfo({ ...(info as PagoInfo), estado: 'pagado' });
        setOcupado(false);
        return;
      }
      if (datos?.checkout_url) {
        window.location.href = datos.checkout_url;
        return;
      }
      setFallo(t('pt_err_pago'));
      setOcupado(false);
    } catch {
      setFallo(t('pt_err_pago'));
      setOcupado(false);
    }
  }

  return (
    <>
      <h1 className="titular" tabIndex={-1}>{t('pt_titulo')}</h1>
      <div className="cita">
        {info.servicio ? <Dato etiqueta={t('pg_servicio')}>{info.servicio}</Dato> : null}
        {propinaCents > 0 ? <Dato etiqueta={t('pt_subtotal')}>{fmtCentimos(base, loc)}</Dato> : null}
        {propinaCents > 0 ? <Dato etiqueta={t('pt_propina')}>{fmtCentimos(propinaCents, loc)}</Dato> : null}
        <Dato etiqueta={t('pt_total')} fuerte>{fmtCentimos(total, loc)}</Dato>
      </div>

      {conPropina ? (
        <>
          <p className="subtitulo">{t('pt_propina_q')}</p>
          <div className="propinas">
            <button type="button" className="propina" aria-pressed={propina === null || propina === 0} onClick={() => setPropina(0)}>{t('pt_sin_propina')}</button>
            {(info.propinas_sugeridas ?? [5, 10, 15]).map((p) => (
              <button key={p} type="button" className="propina" aria-pressed={propina === p} onClick={() => setPropina(p)}>{p}%<small>{fmtCentimos(Math.round((base * p) / 100), loc)}</small></button>
            ))}
            <button type="button" className="propina" aria-pressed={propina === 'otra'} onClick={() => setPropina('otra')}>{t('pt_otra')}</button>
          </div>
          {propina === 'otra' ? <Campo etiqueta={t('pt_propina_importe')} inputMode="decimal" value={otra} onInput={(e) => setOtra(e.currentTarget.value.replace(/[^0-9.,]/g, ''))} /> : null}
        </>
      ) : null}

      {info.requiere_datos ? (
        <>
          <p className="subtitulo">{t('pt_datos')}</p>
          <Campo etiqueta={t('f_nombre')} value={nombre} autoComplete="name" onInput={(e) => setNombre(e.currentTarget.value)} />
          <CampoTelefono etiqueta={t('f_tel')} valor={telefono} alCambiar={setTelefono} />
          <Campo etiqueta={t('f_email')} type="email" inputMode="email" autoComplete="email" value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
          <Casilla marcada={acepto} alCambiar={setAcepto}>{t('pt_acepto_a')}<Enlace href="/privacidad.html">{t('pt_acepto_link')}</Enlace>{t('pt_acepto_b')}</Casilla>
        </>
      ) : null}

      {fallo ? <MensajeError>{fallo}</MensajeError> : null}
      <div className="acciones"><Boton cargando={ocupado} onClick={pagar}>{ocupado ? t('pg_redirigiendo') : t('pg_pagar', { imp: fmtCentimos(total, loc) })}</Boton></div>
      <p className="pago-seguro"><Icono nombre="candado" tam={14} />{t('pg_seguro')}</p>
    </>
  );
}

function Pagina() {
  const token = useMemo(parametroDeRuta, []);
  const [marca, setMarca] = useState<MarcaPago | null>(null);
  const aj = useMemo(() => ajustes(null, null, marca?.marca?.tipo), [marca?.marca?.tipo]);
  useEffect(() => {
    if (marca) aplicarMarca(marca);
  }, [marca]);
  return (
    <Contexto.Provider value={aj}>
      <MarcoSimple nombre={marca?.nombre} logo={marca?.logo} marca={marca?.marca}><Pagar token={token} alMarca={setMarca} /></MarcoSimple>
    </Contexto.Provider>
  );
}

arrancar(Pagina);
