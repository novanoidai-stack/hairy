// /app/pago/<token>: pagar la senal. Destino del boton de WhatsApp y de la pantalla final de la
// reserva. Una pantalla sin datos a la que se llega desde un mensaje parece un fraude: aqui se ve
// salon, servicio, fecha, importe y hasta cuando se puede cancelar (H-10.6) antes de pagar.
// Tambien pinta /app/pago/ok y /app/pago/cancelado, a donde vuelve la pasarela.

import { useEffect, useMemo, useState } from 'react';
import { ajustes, aplicarMarca, arrancar, Contexto, parametroDeRuta, useAjustes } from '../base';
import { Boton, Cargando, Dato, Icono, MarcoSimple, MensajeError, Pantalla } from '../ui';
import { crearCheckoutSenal, getPagoInfo, type PagoInfo } from '@/lib/reservaPublica';
import { fmtCentimos } from '@/lib/portal/cesta';
import { fmtFechaLarga, fmtHora, limiteCancelacion, mayusculaInicial } from '@/lib/portal/tiempo';
import { guardarSesion, leerSesion } from '@/lib/portal/almacen';
import { irARedsys } from '@/lib/redsysRedirect';
import type { MarcaNegocio } from '@/lib/negocio/enlaces';

const MARCA_PAGO = 'pago:marca';
type MarcaPago = { nombre?: string; logo?: string | null; color?: string | null; marca?: MarcaNegocio | null };

function Pago({ token, alMarca }: { token: string; alMarca: (m: MarcaPago) => void }) {
  const { t, loc, zona } = useAjustes();
  const [info, setInfo] = useState<PagoInfo | null>(null);
  const [cargando, setCargando] = useState(true);
  const [sinRed, setSinRed] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [pagada, setPagada] = useState(false);
  const [fallo, setFallo] = useState('');

  useEffect(() => {
    getPagoInfo(token).then(
      (i) => {
        setInfo(i);
        setCargando(false);
        if (i.ok) {
          const m = { nombre: i.salon, logo: i.logo_url, color: i.marca?.color, marca: i.marca };
          alMarca(m);
          guardarSesion(MARCA_PAGO, m);
        }
      },
      () => {
        setSinRed(true);
        setCargando(false);
      },
    );
  }, [token]);

  async function pagar() {
    setOcupado(true);
    setFallo('');
    try {
      const origen = window.location.origin;
      const { ok, datos } = await crearCheckoutSenal({ token, success_url: `${origen}/app/pago/ok`, cancel_url: window.location.href });
      if (!ok) {
        setFallo(datos?.error === 'pasarela_no_configurada' ? t('pg_sin_pasarela') : t('pg_err'));
        setOcupado(false);
        return;
      }
      if (datos?.redsys) {
        irARedsys(datos.redsys.url, datos.redsys.params);
        return;
      }
      if (datos?.ya_pagado) {
        setPagada(true);
        setOcupado(false);
        return;
      }
      if (datos?.checkout_url) {
        window.location.href = datos.checkout_url;
        return;
      }
      setFallo(t('pg_err'));
      setOcupado(false);
    } catch {
      setFallo(t('pg_err'));
      setOcupado(false);
    }
  }

  if (cargando) return <Cargando />;
  if (sinRed) return <Pantalla titulo={t('pg_fallo')} texto={t('pg_fallo_texto')} />;
  if (!token || !info?.ok) return <Pantalla titulo={t('pg_invalido')} texto={t('pg_invalido_texto')} />;
  if (pagada || info.senal_pagada) return <Pantalla titulo={t('pg_ya_pagada')} texto={t('pg_ya_pagada_texto')} bien />;
  if (info.estado === 'cancelada') return <Pantalla titulo={t('pg_cancelada')} texto={t('pg_nada')} />;
  const inicio = info.inicio ?? '';
  if (inicio && new Date(inicio).getTime() <= Date.now()) return <Pantalla titulo={t('pg_pasada')} texto={t('pg_nada')} />;
  const importe = info.importe_cents ?? 0;
  if (importe <= 0) return <Pantalla titulo={t('pg_sin_senal')} texto={t('pg_nada')} />;

  const horas = info.cancelacion_horas ?? 24;
  const limite = inicio ? limiteCancelacion(inicio, horas) : null;
  const aTiempo = !!limite && new Date(limite).getTime() > Date.now();

  return (
    <>
      <h1 className="titular" tabIndex={-1}>{t('pg_titulo')}</h1>
      <div className="cita">
        {info.servicio ? <Dato etiqueta={t('pg_servicio')}>{info.servicio}</Dato> : null}
        {inicio ? <Dato etiqueta={t('pg_cuando')}>{mayusculaInicial(fmtFechaLarga(inicio, loc, zona))}, {fmtHora(inicio, loc, zona)}</Dato> : null}
        <Dato etiqueta={info.fianza ? t('pg_fianza') : t('pg_senal')} fuerte>{fmtCentimos(importe, loc)}</Dato>
      </div>
      <p className="nota">{info.fianza ? t('pg_fianza_nota') : t('pg_senal_nota')}</p>
      <p className="nota">
        {aTiempo && limite ? t('pg_plazo', { fecha: fmtFechaLarga(limite, loc, zona), hora: fmtHora(limite, loc, zona) }) : t('pg_plazo_pasado', { h: horas })}
        {aTiempo && !info.fianza ? ` ${t('pg_plazo_devolucion')}` : ''}
      </p>
      {fallo ? <MensajeError>{fallo}</MensajeError> : null}
      <div className="acciones">
        <Boton cargando={ocupado} onClick={pagar}>{ocupado ? t('pg_redirigiendo') : t('pg_pagar', { imp: fmtCentimos(importe, loc) })}</Boton>
      </div>
      <p className="pago-seguro"><Icono nombre="candado" tam={14} />{t('pg_seguro')}</p>
    </>
  );
}

function Pagina() {
  const token = useMemo(parametroDeRuta, []);
  const [marca, setMarca] = useState<MarcaPago | null>(() => leerSesion(MARCA_PAGO));
  const aj = useMemo(() => ajustes(null, null, marca?.marca?.tipo), [marca?.marca?.tipo]);
  const { t } = aj;

  useEffect(() => {
    if (marca) aplicarMarca(marca);
  }, [marca]);

  return (
    <Contexto.Provider value={aj}>
      <MarcoSimple nombre={marca?.nombre} logo={marca?.logo} marca={marca?.marca}>
        {token === 'ok' ? <Pantalla titulo={t('pg_ok_titulo')} texto={t('pg_ok_texto')} bien />
          : token === 'cancelado' ? <Pantalla titulo={t('pg_cancelado_titulo')} texto={t('pg_cancelado_texto')} />
          : <Pago token={token} alMarca={setMarca} />}
      </MarcoSimple>
    </Contexto.Provider>
  );
}

arrancar(Pagina);
