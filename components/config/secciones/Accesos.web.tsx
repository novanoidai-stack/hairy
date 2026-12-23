// Quien puede entrar al software y con que permisos.
//
// El salon lo paga el Propietario y cada trabajador entra con SU correo dentro de ese mismo salon.
// Esta pantalla tiene que dejar claro lo que antes no decia: si una persona ya puede entrar o su
// invitacion sigue pendiente, si tiene ficha en la agenda o solo cuenta, y como arreglarlo sin
// salir de aqui.
import { useCallback, useEffect, useState } from 'react';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { Badge, Btn, FieldRow, Section, Segmented, SSelect, STextInput, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import {
  avisoDeAcceso, cargarCuentasEquipo, consultarAltaDeAcceso, estadoLegible, invitarAcceso, reenviarInvitacion, revocarAcceso,
  type AltaDeAcceso, type CuentaEquipo, type RolInvitable,
} from '@/lib/equipoAccesos';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

type Modo = 'individual' | 'compartido';

const ROLES = [
  { value: 'owner', label: 'Propietario' },
  { value: 'admin', label: 'Dirección' },
  { value: 'recepcion', label: 'Recepción' },
  { value: 'employee', label: 'Profesional' },
];

// Propietario no se invita: se asciende despues, sabiendo a quien.
const ROLES_INVITABLES = ROLES.filter((r) => r.value !== 'owner').reverse();

const QUE_HACE: Record<string, string> = {
  owner: 'Manda en todo: plan, datos y accesos.',
  admin: 'Todo menos el plan y el borrado de datos.',
  recepcion: voz('Agenda completa y clientas. No toca Ajustes.', 'Agenda completa y clientes. No toca Ajustes.'),
  employee: voz('Su agenda y sus fichas de clienta.', 'Su agenda y sus fichas de cliente.'),
};

const ERRORES_ROL: Record<string, string> = {
  not_authorized: 'No tienes permiso para cambiar roles.',
  owner_change_requires_owner: 'Solo un Propietario puede asignar o retirar el rol Propietario.',
  last_owner: local('Debe quedar al menos un Propietario en el salón.'),
  cross_tenant: local('Esa cuenta no pertenece a tu salón.'),
  invalid_role: 'Ese rol no existe.',
  target_not_found: 'No se ha encontrado la cuenta.',
};

const ERRORES_PIN: Record<string, string> = {
  pin_no_valido: 'El PIN tiene que ser de 4 a 8 dígitos.',
  solo_propietario: 'Solo el Propietario puede poner el PIN.',
  demo_no_permitido: 'En la demo no se puede poner PIN.',
  sin_negocio: local('Tu cuenta no tiene un salón asignado.'),
};

const claveDeError = (mensaje?: string) => (mensaje || '').match(/[a-z_]+/)?.[0] ?? '';

export function SeccionAccesos() {
  const { negocioId, userId, esPropietario, confirmar, avisar } = useAjustes();
  const [cuentas, setCuentas] = useState<CuentaEquipo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [ocupadoId, setOcupadoId] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<{ id: string; texto: string; ok: boolean } | null>(null);

  const [formAbierto, setFormAbierto] = useState(false);
  const [formNombre, setFormNombre] = useState('');
  const [formCorreo, setFormCorreo] = useState('');
  const [formRol, setFormRol] = useState('employee');
  const [formFicha, setFormFicha] = useState(true);
  const [invitando, setInvitando] = useState(false);
  const [errorForm, setErrorForm] = useState('');
  const [invitada, setInvitada] = useState<{ correo: string; aviso?: string | null } | null>(null);

  const [modo, setModo] = useState<Modo>('individual');
  const [modoMsg, setModoMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [tienePin, setTienePin] = useState(false);
  const [pin, setPin] = useState('');
  const [guardandoPin, setGuardandoPin] = useState(false);
  const [pinMsg, setPinMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  // ¿Puede este salon dar de alta otra cuenta? Lo contesta el servidor con la misma regla que la
  // edge al invitar: ofrecer un boton que luego se rechaza es la peor forma de explicar una regla.
  const [alta, setAlta] = useState<AltaDeAcceso | null>(null);
  const recargarAlta = useCallback(async () => { setAlta(await consultarAltaDeAcceso()); }, []);

  useEffect(() => {
    let vivo = true;
    supabase.rpc('acceso_salon_estado').then(({ data }) => {
      if (!vivo || !data) return;
      const d = data as { modo?: string; tiene_pin?: boolean };
      setModo(d.modo === 'compartido' ? 'compartido' : 'individual');
      setTienePin(d.tiene_pin === true);
    });
    void recargarAlta();
    return () => { vivo = false; };
  }, [recargarAlta]);

  const cargar = useCallback(async () => {
    setCargando(true);
    setErrorCarga('');
    const { cuentas: filas, error } = await cargarCuentasEquipo();
    if (error) setErrorCarga(error);
    setCuentas(filas);
    setCargando(false);
  }, []);

  useEffect(() => { if (negocioId) void cargar(); }, [negocioId, cargar]);

  const propietarios = cuentas.filter((c) => c.role === 'owner').length;

  // Direccion no puede dar el rol Propietario. La opcion se deja solo para pintar bien a quien ya lo es.
  const opcionesDe = (rol: string) => (esPropietario || rol === 'owner' ? ROLES : ROLES.filter((o) => o.value !== 'owner'));

  async function cambiarModo(nuevo: Modo) {
    if (nuevo === modo) return;
    const seguir = await confirmar(nuevo === 'compartido'
      ? {
        titulo: local('Un solo correo para todo el salón'),
        texto: 'Al abrir Mecha se preguntará quién eres y se elegirá de la lista del equipo. Pon el PIN antes de dejar la tablet en el mostrador.',
        accion: 'Pasar a correo único',
      }
      : {
        titulo: 'Cada persona con su correo',
        texto: 'Cada persona entrará con su correo y su contraseña. Tendrás que invitarlas una a una.',
        accion: 'Pasar a correos individuales',
      });
    if (!seguir) return;
    setModoMsg(null);
    const { error } = await supabase.rpc('set_acceso_salon_modo', { p_modo: nuevo });
    if (error) {
      // El servidor dice CUANTAS cuentas lo impiden: es lo que hace falta para poder arreglarlo.
      const cuantas = (error.message || '').match(/hay_cuentas_individuales:(\d+)/)?.[1];
      setModoMsg({
        ok: false,
        texto: cuantas
          ? local`No se puede pasar a correo único: este salón tiene ${cuantas} cuentas de acceso. Con las dos formas de entrar a la vez, `
            + 'lo que puede hacer cada persona depende de por dónde entre. Retira abajo los accesos que sobren (su ficha y su historial '
            + 'de citas se quedan) y vuelve a intentarlo.'
          : 'No se ha podido cambiar. Inténtalo de nuevo.',
      });
      return;
    }
    setModo(nuevo);
    setModoMsg({
      ok: true,
      texto: nuevo === 'compartido'
        ? 'Listo. Pon el PIN aquí abajo antes de dejar la tablet en el mostrador.'
        : 'Listo. Ahora cada persona entra con su propio correo.',
    });
    void recargarAlta();
  }

  async function guardarPin() {
    setGuardandoPin(true);
    setPinMsg(null);
    const { error } = await supabase.rpc('set_pin_propietario', { p_pin: pin });
    setGuardandoPin(false);
    if (error) {
      setPinMsg({ ok: false, texto: ERRORES_PIN[claveDeError(error.message)] ?? 'No se ha podido guardar el PIN.' });
      return;
    }
    setTienePin(true);
    setPin('');
    setPinMsg({ ok: true, texto: 'PIN guardado.' });
  }

  async function cambiarRol(c: CuentaEquipo, nuevoRol: string) {
    if (c.role === 'owner' && nuevoRol !== 'owner' && propietarios <= 1) {
      setMensaje({ id: c.id, texto: local('Tu salón debe tener al menos un Propietario.'), ok: false });
      return;
    }
    if (nuevoRol === 'owner') {
      const quien = `${c.nombre ?? ''} ${c.apellido ?? ''}`.trim() || c.email;
      const seguir = await confirmar({
        titulo: `Hacer Propietario a ${quien}`,
        texto: 'Podrá cambiar el plan, borrar datos y quitarte el acceso.',
        accion: 'Hacer Propietario',
        peligro: true,
      });
      if (!seguir) return;
    }
    setOcupadoId(c.id);
    setMensaje(null);
    const { error } = await supabase.rpc('set_member_role', { target_user_id: c.id, new_role: nuevoRol });
    setOcupadoId(null);
    if (error) {
      setMensaje({ id: c.id, texto: ERRORES_ROL[claveDeError(error.message)] ?? 'No se ha podido cambiar el rol.', ok: false });
      return;
    }
    setCuentas((prev) => prev.map((x) => (x.id === c.id ? { ...x, role: nuevoRol } : x)));
    avisar('Rol cambiado');
  }

  async function reenviar(id: string) {
    setOcupadoId(id);
    setMensaje(null);
    const { ok, error } = await reenviarInvitacion(id);
    setOcupadoId(null);
    setMensaje({ id, texto: ok ? 'Correo enviado. Que revise su bandeja y el spam.' : (error ?? ''), ok });
  }

  async function retirar(c: CuentaEquipo) {
    const quien = `${c.nombre ?? ''} ${c.apellido ?? ''}`.trim() || c.email;
    const seguir = await confirmar({
      titulo: `Retirar el acceso de ${quien}`,
      texto: c.profesional_id
        ? 'Dejará de poder entrar. Su ficha en la agenda y su historial de citas se quedan como están.'
        : 'Dejará de poder entrar.',
      accion: 'Retirar acceso',
      peligro: true,
    });
    if (!seguir) return;
    setOcupadoId(c.id);
    setMensaje(null);
    const { ok, error } = await revocarAcceso(c.id);
    setOcupadoId(null);
    if (!ok) { setMensaje({ id: c.id, texto: error ?? '', ok: false }); return; }
    setCuentas((prev) => prev.filter((x) => x.id !== c.id));
    // Retirar accesos es como un salon deja de tener cuentas sueltas y puede pasar a correo unico.
    void recargarAlta();
  }

  async function invitar() {
    setErrorForm('');
    setInvitada(null);
    const correo = formCorreo.trim().toLowerCase();
    const nombre = formNombre.trim();
    if (!nombre) { setErrorForm('Escribe el nombre de la persona.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) { setErrorForm('Ese correo no es válido.'); return; }
    setInvitando(true);
    const { ok, error, data } = await invitarAcceso({
      email: correo,
      nombre,
      rol: formRol as RolInvitable,
      crearFicha: formRol === 'employee' && formFicha,
    });
    setInvitando(false);
    if (!ok) { setErrorForm(error ?? ''); return; }
    setInvitada({ correo, aviso: avisoDeAcceso(data) });
    setFormCorreo(''); setFormNombre(''); setFormRol('employee'); setFormFicha(true);
    void cargar();
    // Una cuenta mas: puede que con esta se haya llegado al tope.
    void recargarAlta();
  }

  // Cada accion comprueba lo que devuelve el servidor. Esto recoge lo que no llega a contestar.
  const alFallar = (e: unknown) => {
    reportarError(e, { origen: 'app', tipo: 'operativo' });
    setErrorCarga(mensajeDeError(e, 'No se ha podido completar. Inténtalo de nuevo.'));
  };

  const pendientes = cuentas.filter((c) => c.estado === 'pendiente' && !IS_DEMO_MODE).length;
  const sinFicha = cuentas.filter((c) => c.role === 'employee' && !c.profesional_id).length;
  const puedeInvitar = !alta || alta.ok;

  return (
    <>
      {esPropietario ? (
        <Section title="Entrar en Mecha">
          <Ajuste
            id="modo_acceso"
            full
            efecto={modo === 'individual'
              ? 'Cada profesional entra con su correo y su contraseña, en su móvil.'
              : 'Se entra con el correo del propietario y cada persona elige su ficha al empezar.'}
          >
            <Segmented
              value={modo}
              onChange={(v: Modo) => { cambiarModo(v).catch(alFallar); }}
              options={[
                { value: 'individual', label: 'Cada uno con su correo' },
                { value: 'compartido', label: 'Correo único y PIN' },
              ]}
            />
          </Ajuste>
          {modoMsg ? <Mensaje tono={modoMsg.ok ? 'bien' : 'error'}>{modoMsg.texto}</Mensaje> : null}

          {modo === 'compartido' ? (
            <Ajuste
              id="pin"
              efecto={tienePin ? null : 'Todavía no lo has puesto: ahora mismo cualquiera puede entrar como propietario.'}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <STextInput
                  value={pin}
                  width={170}
                  type="password"
                  onChange={(v) => setPin(v.replace(/\D/g, '').slice(0, 8))}
                  placeholder={tienePin ? 'Nuevo PIN' : '4 a 8 dígitos'}
                />
                <Btn variant="primary" size="sm" onClick={() => { guardarPin().catch(alFallar); }} disabled={pin.length < 4 || guardandoPin}>
                  {guardandoPin ? 'Guardando…' : tienePin ? 'Cambiar PIN' : 'Poner PIN'}
                </Btn>
              </div>
            </Ajuste>
          ) : null}
          {pinMsg ? <Mensaje tono={pinMsg.ok ? 'bien' : 'error'}>{pinMsg.texto}</Mensaje> : null}
        </Section>
      ) : null}

      {!esPropietario && modo === 'compartido' ? (
        <Mensaje>{local('Este salón entra con un solo correo. Solo el Propietario puede cambiar el PIN.')}</Mensaje>
      ) : null}

      <Section
        title="Personas con acceso"
        action={puedeInvitar ? (
          <Btn
            variant={formAbierto ? 'soft' : 'primary'}
            size="sm"
            onClick={() => { setFormAbierto((v) => !v); setInvitada(null); setErrorForm(''); }}
          >
            {formAbierto ? 'Cancelar' : 'Invitar a alguien'}
          </Btn>
        ) : null}
      >
        {/* El texto lo escribe el servidor (evaluar_alta_de_acceso) para que diga lo mismo aqui, en
            Equipo y en la edge, y para que explique como se arregla. */}
        {alta && !alta.ok ? (
          <Mensaje tono="aviso">
            {alta.motivo === 'modo_compartido' ? local('Este salón no invita cuentas. ') : 'Ahora mismo no se pueden crear cuentas. '}
            {alta.detalle ?? 'Escribe al equipo de Mecha.'}
            {alta.motivo === 'limite_cuentas' ? ` (${alta.cuentas} de ${alta.maxCuentas}). Si necesitas más, escríbenos.` : ''}
          </Mensaje>
        ) : null}

        {formAbierto ? (
          <div data-ajuste="invitar" style={{ paddingBottom: 16 }}>
            <Mensaje>{local('Le llega un correo, elige su contraseña y entra como una persona más de tu salón.')}</Mensaje>
            <FieldRow label="Nombre y apellidos">
              <STextInput value={formNombre} onChange={setFormNombre} width={280} />
            </FieldRow>
            <FieldRow label="Correo">
              <STextInput value={formCorreo} onChange={setFormCorreo} type="email" width={280} placeholder="correo@ejemplo.com" />
            </FieldRow>
            <FieldRow label="Rol" hint={QUE_HACE[formRol]}>
              <SSelect width={200} value={formRol} onChange={setFormRol} options={ROLES_INVITABLES} />
            </FieldRow>
            {formRol === 'employee' ? (
              <FieldRow label="Crearle su columna en la agenda" hint="Sin ella entra al programa, pero nadie puede darle citas.">
                <Toggle on={formFicha} onChange={setFormFicha} />
              </FieldRow>
            ) : null}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
              <Btn variant="primary" onClick={() => { invitar().catch(alFallar); }} disabled={invitando}>
                {invitando ? 'Enviando…' : 'Enviar invitación'}
              </Btn>
              {errorForm ? <span role="alert" style={{ fontSize: 13, color: 'var(--m-error)' }}>{errorForm}</span> : null}
            </div>
          </div>
        ) : null}

        {invitada ? (
          <Mensaje tono="bien">
            Invitación enviada a {invitada.correo}. Saldrá como pendiente hasta que abra el correo y elija su contraseña.
          </Mensaje>
        ) : null}
        {/* La cuenta se creo pero su ficha no: sin ficha no hay columna donde darle citas. */}
        {invitada?.aviso ? <Mensaje tono="aviso">{invitada.aviso}</Mensaje> : null}

        {!cargando && pendientes > 0 ? (
          <Mensaje tono="aviso">
            {pendientes === 1 ? 'Hay 1 invitación sin aceptar' : `Hay ${pendientes} invitaciones sin aceptar`}: esa persona todavía no puede entrar. Puedes reenviarle el correo desde su fila.
          </Mensaje>
        ) : null}
        {!cargando && sinFicha > 0 ? (
          <Mensaje tono="aviso">
            {sinFicha === 1 ? 'Hay 1 profesional con cuenta y sin columna en la agenda' : `Hay ${sinFicha} profesionales con cuenta y sin columna en la agenda`}: entran al programa, pero nadie puede darles citas. Se arregla en Equipo, creando su ficha.
          </Mensaje>
        ) : null}
        {errorCarga ? <Mensaje tono="error">{errorCarga}</Mensaje> : null}

        <div data-ajuste="roles">
          {cargando ? (
            <Mensaje>Cargando cuentas…</Mensaje>
          ) : cuentas.length === 0 ? (
            <Mensaje>Todavía no hay nadie más con acceso.</Mensaje>
          ) : cuentas.map((c) => {
            const esYo = c.id === userId;
            const esDueno = c.role === 'owner';
            const unicoDueno = esDueno && propietarios <= 1;
            const bloqueado = esYo || (!esPropietario && esDueno) || unicoDueno;
            // En la demo compartida las cuentas son atrezzo: no se avisa de nada.
            const estado = IS_DEMO_MODE
              ? { etiqueta: 'Activa', tono: 'success' as const, detalle: 'Puede entrar con su correo y contraseña.' }
              : estadoLegible(c);
            const puedeRetirar = esPropietario && !esYo && !esDueno && !IS_DEMO_MODE;
            const puedeReenviar = !esYo && !IS_DEMO_MODE;
            const nombre = `${c.nombre ?? ''} ${c.apellido ?? ''}`.trim() || 'Sin nombre';
            const detalle = [
              estado.detalle,
              unicoDueno ? local('Único Propietario del salón.') : '',
              c.profesional_nombre
                ? `Ficha en la agenda: ${c.profesional_nombre}.`
                : c.role === 'employee' ? 'Sin columna en la agenda: no se le pueden dar citas.' : '',
            ].filter(Boolean).join(' ');

            return (
              <div key={c.id} style={{ padding: '14px 0', borderBottom: '1px solid var(--m-linea)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 15 }}>
                      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{nombre}</span>
                      {esYo ? <Badge>Tú</Badge> : null}
                      <Badge tone={estado.tono}>{estado.etiqueta}</Badge>
                    </div>
                    <div style={{ marginTop: 2, fontSize: 13, color: 'var(--m-tinta-2)', overflowWrap: 'anywhere' }}>{c.email}</div>
                  </div>
                  <SSelect
                    width={160}
                    value={c.role}
                    disabled={bloqueado || ocupadoId === c.id}
                    onChange={(v) => { cambiarRol(c, v).catch(alFallar); }}
                    options={opcionesDe(c.role)}
                  />
                </div>
                <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.4, color: 'var(--m-tinta-2)' }}>{detalle}</p>
                {mensaje?.id === c.id ? (
                  <p role={mensaje.ok ? undefined : 'alert'} style={{ margin: '6px 0 0', fontSize: 13, color: mensaje.ok ? 'var(--m-bien)' : 'var(--m-error)' }}>{mensaje.texto}</p>
                ) : null}
                {puedeReenviar || puedeRetirar ? (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                    {puedeReenviar ? (
                      <Btn size="sm" variant="soft" onClick={() => { reenviar(c.id).catch(alFallar); }} disabled={ocupadoId === c.id}>
                        {c.estado === 'pendiente' ? 'Reenviar invitación' : 'Enviar enlace de contraseña'}
                      </Btn>
                    ) : null}
                    {puedeRetirar ? (
                      <Btn size="sm" variant="danger" onClick={() => { retirar(c).catch(alFallar); }} disabled={ocupadoId === c.id}>Retirar acceso</Btn>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </Section>
    </>
  );
}
