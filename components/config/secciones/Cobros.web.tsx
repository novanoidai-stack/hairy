// Cobros online: a que cuenta va el dinero y si se ofrece propina.
//
// Sin pasarela no se cobra online. Antes esta pantalla decia que se usaba «la cuenta de Mecha»: fue
// verdad hasta H-11.2, cuando el dinero de las clientas de un salon sin pasarela acababa en nuestra
// cuenta sin que nadie lo supiera. Ver supabase/functions/_shared/stripeNegocio.ts.
import { useEffect, useState } from 'react';
import { Badge, Btn, FieldRow, NumberInput, Section, STextInput, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste, Mensaje, Plegable } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { efectoPropinas } from '@/lib/ajustes/efectos';
import { voz } from '@/lib/negocio/voz';

const BASE_FUNCIONES = 'https://vtrggiogjrhqtwbhbgia.supabase.co/functions/v1';

const VUELTA_STRIPE: Record<string, { tono: 'bien' | 'error' | 'neutro'; texto: string }> = {
  conectado: { tono: 'bien', texto: 'Tu cuenta de Stripe ha quedado conectada. Los cobros irán a tu banco.' },
  error: { tono: 'error', texto: 'No se pudo completar la conexión con Stripe. Inténtalo de nuevo.' },
  denegado: { tono: 'neutro', texto: 'Cancelaste la conexión con Stripe.' },
  expirado: { tono: 'error', texto: 'El enlace ha caducado. Vuelve a pulsar «Conectar con Stripe».' },
};

const estiloUrl = { fontSize: 13, lineHeight: 1.4, color: 'var(--m-tinta-2)', overflowWrap: 'anywhere' as const };

export function SeccionCobros() {
  const { negocioId, cfg, poner, confirmar, avisar, foco } = useAjustes();
  const [cuenta, setCuenta] = useState('');
  const [configurado, setConfigurado] = useState(false);
  const [proveedor, setProveedor] = useState('');
  const [cargado, setCargado] = useState(false);
  const [vuelta, setVuelta] = useState<keyof typeof VUELTA_STRIPE | ''>('');
  const [error, setError] = useState('');
  const [conectando, setConectando] = useState(false);
  const [desconectando, setDesconectando] = useState(false);

  const [sk, setSk] = useState('');
  const [whsec, setWhsec] = useState('');
  const [pk, setPk] = useState('');
  const [guardandoClave, setGuardandoClave] = useState(false);
  const [errorClave, setErrorClave] = useState('');

  const [fuc, setFuc] = useState('');
  const [terminal, setTerminal] = useState('1');
  const [claveRedsys, setClaveRedsys] = useState('');
  const [pruebas, setPruebas] = useState(true);
  const [guardandoRedsys, setGuardandoRedsys] = useState(false);
  const [errorRedsys, setErrorRedsys] = useState('');

  useEffect(() => {
    if (!negocioId) return;
    let vivo = true;
    supabase
      .from('negocio_pasarela')
      .select('configurado, proveedor, publishable_key, stripe_account_id, redsys_fuc, redsys_terminal, redsys_test')
      .eq('negocio_id', negocioId)
      .maybeSingle()
      .then(({ data, error: errorLeer }) => {
        if (!vivo) return;
        if (errorLeer) reportarError(errorLeer, { origen: 'app', tipo: 'operativo' });
        if (data) {
          setConfigurado(!!data.configurado);
          setProveedor(data.proveedor || '');
          setCuenta(data.stripe_account_id || '');
          setPk(data.publishable_key || '');
          setFuc(data.redsys_fuc || '');
          setTerminal(data.redsys_terminal || '1');
          setPruebas(data.redsys_test !== false);
        }
        setCargado(true);
      });
    return () => { vivo = false; };
  }, [negocioId]);

  // Vuelta del OAuth de Stripe: ?stripe=conectado|error|denegado|expirado.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const valor = url.searchParams.get('stripe');
    if (!valor) return;
    if (valor in VUELTA_STRIPE) setVuelta(valor);
    url.searchParams.delete('stripe');
    window.history.replaceState(window.history.state, '', url.toString());
  }, []);

  const redsysActivo = proveedor === 'redsys';
  const conConnect = !!cuenta;
  // `configurado` tambien se enciende con Redsys: solo cuenta como clave propia si no es Redsys.
  const conClavePropia = configurado && !cuenta && !redsysActivo;
  const sinPasarela = cargado && !conConnect && !conClavePropia && !redsysActivo;

  const conectar = async () => {
    setError('');
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    setConectando(true);
    try {
      const { data, error: errorInvocar } = await supabase.functions.invoke('stripe-connect-oauth', { body: { action: 'start' } });
      const res = (data ?? {}) as { url?: string; error?: string };
      if (errorInvocar || !res.url) {
        setError(res.error === 'connect_no_configurado'
          ? 'La conexión con Stripe aún no está habilitada en Mecha. Escríbenos desde Ayuda.'
          : 'No se pudo abrir Stripe. Inténtalo de nuevo.');
        setConectando(false);
        return;
      }
      window.location.href = res.url;
    } catch (e) {
      reportarError(e, { origen: 'app', tipo: 'operativo' });
      setError('No se pudo abrir Stripe. Inténtalo de nuevo.');
      setConectando(false);
    }
  };

  const desconectar = async () => {
    const ok = await confirmar({
      titulo: 'Desconectar Stripe',
      texto: voz('Tus clientas dejarán de poder pagar online, señales incluidas, hasta que conectes otra pasarela. Lo ya cobrado no cambia.', 'Tus clientes dejarán de poder pagar online, señales incluidas, hasta que conectes otra pasarela. Lo ya cobrado no cambia.'),
      accion: 'Desconectar',
      peligro: true,
    });
    if (!ok) return;
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    setError('');
    setDesconectando(true);
    const { data, error: errorRpc } = await supabase.rpc('desconectar_stripe', { p_negocio_id: negocioId });
    setDesconectando(false);
    if (errorRpc || !(data as { ok?: boolean } | null)?.ok) {
      setError(mensajeDeError(errorRpc, 'No se pudo desconectar.'));
      return;
    }
    setCuenta('');
    setConfigurado(false);
    setVuelta('');
    avisar('Stripe desconectado');
  };

  const guardarClave = async () => {
    setErrorClave('');
    if (sk.trim().length < 10) { setErrorClave('Pega tu clave secreta, la que empieza por sk_.'); return; }
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    setGuardandoClave(true);
    const { data, error: errorRpc } = await supabase.rpc('guardar_pasarela_stripe', {
      p_secret_key: sk.trim(),
      p_webhook_secret: whsec.trim() || null,
      p_publishable_key: pk.trim() || null,
    });
    setGuardandoClave(false);
    if (errorRpc || !(data as { ok?: boolean } | null)?.ok) {
      setErrorClave('No se pudo guardar. Revisa las claves.');
      return;
    }
    setConfigurado(true);
    setProveedor('stripe');
    setSk('');
    setWhsec('');
    avisar('Clave guardada');
  };

  const guardarRedsys = async () => {
    setErrorRedsys('');
    if (fuc.trim().length < 6 || claveRedsys.trim().length < 10) {
      setErrorRedsys('Rellena el código de comercio y la clave secreta.');
      return;
    }
    if (!pruebas) {
      const ok = await confirmar({
        titulo: 'Activar cobros reales',
        texto: voz('Con el modo prueba apagado, Redsys cobrará de verdad a tus clientas. Tus cobros online pasarán a ir por tu banco en vez de por Stripe.', 'Con el modo prueba apagado, Redsys cobrará de verdad a tus clientes. Tus cobros online pasarán a ir por tu banco en vez de por Stripe.'),
        accion: 'Activar cobros reales',
        peligro: true,
      });
      if (!ok) return;
    }
    if (IS_DEMO_MODE) { avisar('En la demo no se guarda'); return; }
    setGuardandoRedsys(true);
    const { data, error: errorRpc } = await supabase.rpc('guardar_pasarela_redsys', {
      p_fuc: fuc.trim(),
      p_terminal: terminal.trim() || '1',
      p_secret_key: claveRedsys.trim(),
      p_test: pruebas,
    });
    setGuardandoRedsys(false);
    if (errorRpc || !(data as { ok?: boolean } | null)?.ok) {
      setErrorRedsys('No se pudo guardar. Revisa los datos.');
      return;
    }
    setProveedor('redsys');
    setConfigurado(true);
    setClaveRedsys('');
    avisar('Redsys guardado');
  };

  const propinas = cfg.propinasSugeridas ?? [];
  const aviso = vuelta ? VUELTA_STRIPE[vuelta] : null;

  return (
    <>
      <Section title="A dónde va el dinero">
        {aviso ? <Mensaje tono={aviso.tono}>{aviso.texto}</Mensaje> : null}
        {sinPasarela ? <Mensaje tono="aviso">Sin pasarela no se puede cobrar online: ni señales, ni enlaces de pago, ni QR.</Mensaje> : null}
        <Ajuste
          id="stripe"
          action={conConnect ? <Btn variant="danger" size="sm" onClick={desconectar} disabled={desconectando}>{desconectando ? 'Desconectando…' : 'Desconectar'}</Btn> : undefined}
        >
          {conConnect ? <Badge tone="success">Conectada</Badge>
            : conClavePropia ? <Badge tone="success">Con clave propia</Badge>
              : <Btn variant="primary" onClick={conectar} disabled={conectando}>{conectando ? 'Abriendo Stripe…' : 'Conectar con Stripe'}</Btn>}
        </Ajuste>
        {conConnect ? <p className="aj-nota" style={{ margin: '8px 0 0', color: 'var(--m-tinta-2)', overflowWrap: 'anywhere' }}>{cuenta}</p> : null}
        {conClavePropia ? <Mensaje tono="aviso">Conectar con tu clave se va a retirar. Pulsa Conectar con Stripe cuando puedas: no tendrás que tocar ninguna clave.</Mensaje> : null}
        {conClavePropia ? <Btn variant="soft" size="sm" onClick={conectar} disabled={conectando}>Conectar con Stripe</Btn> : null}
        {error ? <Mensaje tono="error">{error}</Mensaje> : null}
      </Section>

      <Section title="Propinas">
        <Ajuste id="propinasActivo">
          <Toggle on={cfg.propinasActivo} onChange={(v) => poner('propinasActivo', v)} />
        </Ajuste>
        {cfg.propinasActivo || foco === 'propinasSugeridas' ? (
          <Ajuste id="propinasSugeridas" disabled={!cfg.propinasActivo} efecto={cfg.propinasActivo ? efectoPropinas(propinas) : null}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {[0, 1, 2].map((i) => (
                <NumberInput
                  key={i}
                  disabled={!cfg.propinasActivo}
                  value={propinas[i] ?? 0}
                  onChange={(v) => { const lista = [...propinas]; lista[i] = Number(v) || 0; poner('propinasSugeridas', lista); }}
                  unit="%" max={100} width={120}
                />
              ))}
            </div>
          </Ajuste>
        ) : null}
      </Section>

      <Plegable titulo="TPV de tu banco" abierto={redsysActivo} foco={foco} ids={['redsys']}>
        <Ajuste id="redsys">
          {redsysActivo ? <Badge tone={pruebas ? 'warning' : 'success'}>{pruebas ? 'En pruebas' : 'Activo'}</Badge> : <Badge>Sin activar</Badge>}
        </Ajuste>
        <FieldRow label="Código de comercio" hint="El FUC. Te lo da tu banco.">
          <STextInput width={200} value={fuc} onChange={setFuc} placeholder="999008881" />
        </FieldRow>
        <FieldRow label="Terminal" hint="Normalmente 1.">
          <STextInput width={90} value={terminal} onChange={setTerminal} placeholder="1" />
        </FieldRow>
        <FieldRow label="Clave secreta" hint="La clave SHA-256 de tu comercio. Se guarda cifrada.">
          <STextInput width={240} type="password" value={claveRedsys} onChange={setClaveRedsys} placeholder="Clave del banco" />
        </FieldRow>
        <FieldRow label="Modo prueba" hint="Encendido no se cobra de verdad.">
          <Toggle on={pruebas} onChange={setPruebas} />
        </FieldRow>
        <FieldRow label="URL de notificación" hint="Pégala como URL de notificación online en tu panel de Redsys." full>
          <span style={estiloUrl}>{`${BASE_FUNCIONES}/redsys-notificacion?negocio=${negocioId}`}</span>
        </FieldRow>
        {errorRedsys ? <Mensaje tono="error">{errorRedsys}</Mensaje> : null}
        <div style={{ marginTop: 12 }}>
          <Btn variant="primary" onClick={guardarRedsys} disabled={guardandoRedsys}>{guardandoRedsys ? 'Guardando…' : 'Guardar y activar Redsys'}</Btn>
        </div>
      </Plegable>

      {!conConnect ? (
        <Plegable titulo="Conectar Stripe con tus claves">
          <Mensaje>Solo si no puedes usar el botón de arriba. Esta vía se va a retirar.</Mensaje>
          <FieldRow label="Clave secreta" hint="En Stripe: Desarrolladores, Claves de API.">
            <STextInput width={240} type="password" value={sk} onChange={setSk} placeholder="sk_live_..." />
          </FieldRow>
          <FieldRow label="Secreto del webhook" hint="Stripe te lo da al crear el webhook con la URL de abajo.">
            <STextInput width={240} type="password" value={whsec} onChange={setWhsec} placeholder="whsec_..." />
          </FieldRow>
          <FieldRow label="Clave publicable" hint="Opcional. No es secreta.">
            <STextInput width={240} value={pk} onChange={setPk} placeholder="pk_live_..." />
          </FieldRow>
          <FieldRow label="URL del webhook" hint="Suscríbela a checkout, payment_intent y charge.refunded." full>
            <span style={estiloUrl}>{`${BASE_FUNCIONES}/stripe-webhook?negocio=${negocioId}`}</span>
          </FieldRow>
          {errorClave ? <Mensaje tono="error">{errorClave}</Mensaje> : null}
          <div style={{ marginTop: 12 }}>
            <Btn variant="soft" onClick={guardarClave} disabled={guardandoClave}>{guardandoClave ? 'Guardando…' : 'Guardar clave'}</Btn>
          </div>
        </Plegable>
      ) : null}
    </>
  );
}
