// Acceso al software de una ficha. Ficha y cuenta son cosas distintas (lib/equipoAccesos.ts): una ficha
// sin cuenta es normal. Lo que hay que decir es cuando la invitacion sigue sin aceptar, porque parece
// que tiene acceso y no lo tiene.
//
// Antes habia dos formas de invitar, en la ficha y en el modal de editar, y la de la ficha no pasaba
// el id: dejaba una cuenta suelta sin ficha. Ahora es una sola y siempre vincula en el servidor.
import { useEffect, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Entrada, Fila, Lista, Marca, Selector } from '@/components/numeros/kit.web';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { avisoDeAcceso, consultarAltaDeAcceso, estadoLegible, invitarAcceso, reenviarInvitacion, revocarAcceso, type AltaDeAcceso, type CuentaEquipo } from '@/lib/equipoAccesos';
import type { Persona } from './datosEquipo';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

// Que ve cada ficha al identificarse en los salones de un solo correo. Propietario y Direccion piden
// PIN (lib/identidadActiva.ts).
const ROLES_FICHA = [
  { valor: 'employee', etiqueta: 'Profesional', texto: voz('Su agenda y sus clientas.', 'Su agenda y sus clientes.') },
  { valor: 'recepcion', etiqueta: 'Recepción', texto: voz(local('La agenda de todo el salón y las clientas.'), local('La agenda de todo el salón y los clientes.')) },
  { valor: 'admin', etiqueta: 'Dirección', texto: 'Además: equipo, informes y configuración. Al elegirse en la tablet le pedirá el PIN.' },
  { valor: 'owner', etiqueta: 'Propietario', texto: 'Todo, incluida la caja. Al elegirse en la tablet le pedirá el PIN.' },
];

type CuentaLibre = { id: string; nombre: string | null; apellido: string | null; email: string | null };

export function notaDeAcceso(cuenta: CuentaEquipo | undefined): string {
  if (!cuenta) return 'Sin cuenta';
  return estadoLegible(cuenta).etiqueta;
}

export function AccesoPersona({ persona, cuenta, negocioId, puedeRetirar, onCambio }: {
  persona: Persona;
  cuenta?: CuentaEquipo;
  negocioId: string;
  puedeRetirar: boolean;
  onCambio: (texto: string, error?: boolean) => void;
}) {
  const [alta, setAlta] = useState<AltaDeAcceso | null>(null);
  const [compartido, setCompartido] = useState(false);
  const [correo, setCorreo] = useState(persona.email ?? '');
  const [libres, setLibres] = useState<CuentaLibre[]>([]);
  const [vincular, setVincular] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [retirar, setRetirar] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    consultarAltaDeAcceso().then((a) => { if (vivo) setAlta(a); });
    supabase.rpc('acceso_salon_estado').then(({ data }) => { if (vivo && (data as { modo?: string } | null)?.modo === 'compartido') setCompartido(true); });
    if (!cuenta) {
      Promise.all([
        supabase.from('profiles').select('id, nombre, apellido, email').eq('negocio_id', negocioId),
        supabase.from('profesionales').select('profile_id').eq('negocio_id', negocioId).not('profile_id', 'is', null),
      ]).then(([cuentas, fichas]) => {
        if (!vivo) return;
        const ocupadas = new Set((fichas.data ?? []).map((f: { profile_id: string }) => f.profile_id));
        setLibres(((cuentas.data ?? []) as CuentaLibre[]).filter((c) => !ocupadas.has(c.id)));
      });
    }
    return () => { vivo = false; };
  }, [cuenta, negocioId]);

  const invitar = async () => {
    setError('');
    const mail = correo.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { setError('Escribe un correo válido.'); return; }
    setOcupado(true);
    const res = await invitarAcceso({ email: mail, nombre: persona.nombre, rol: 'employee', profesionalId: persona.id });
    setOcupado(false);
    if (!res.ok) { setError(res.error ?? 'No se pudo enviar la invitación.'); return; }
    onCambio(avisoDeAcceso(res.data) ?? 'Invitación enviada. El enlace le vale una semana.');
  };

  const reenviar = async () => {
    if (!cuenta) return;
    setError('');
    setOcupado(true);
    const { ok, error: e } = await reenviarInvitacion(cuenta.id);
    setOcupado(false);
    if (!ok) { setError(e ?? 'No se pudo enviar el correo.'); return; }
    onCambio('Correo enviado. Que revise su bandeja y el spam.');
  };

  const confirmarRetirar = async () => {
    if (!cuenta) return;
    setOcupado(true);
    const { ok, error: e } = await revocarAcceso(cuenta.id);
    setOcupado(false);
    setRetirar(false);
    if (!ok) { setError(e ?? 'No se pudo retirar el acceso.'); return; }
    onCambio('Acceso retirado. Su ficha y su historial se quedan.');
  };

  const guardarVinculo = async () => {
    if (!vincular) return;
    setOcupado(true);
    const { data, error: e } = await supabase.from('profesionales').update({ profile_id: vincular }).eq('id', persona.id).select('id');
    setOcupado(false);
    if (e || !data?.length) { setError(mensajeDeError(e, 'No se pudo vincular la cuenta.')); return; }
    onCambio('Cuenta vinculada.');
  };

  const guardarRol = async (valor: string) => {
    const { data, error: e } = await supabase.from('profesionales').update({ rol_acceso: valor }).eq('id', persona.id).select('id');
    if (e || !data?.length) { setError(mensajeDeError(e, 'No se pudo guardar qué ve al entrar.')); return; }
    onCambio('Guardado.');
  };

  const rol = ROLES_FICHA.find((r) => r.valor === (persona.rol_acceso ?? 'employee'));

  return (
    <>
      {compartido ? (
        <Campo etiqueta="Qué ve al entrar" ayuda={local`Este salón entra con un solo correo. ${rol?.texto ?? ''}`}>
          <Selector value={persona.rol_acceso ?? 'employee'} onChange={(e) => guardarRol(e.target.value)}>
            {ROLES_FICHA.map((r) => <option key={r.valor} value={r.valor}>{r.etiqueta}</option>)}
          </Selector>
        </Campo>
      ) : null}
      {cuenta ? (
        <>
          <Lista>
            <Fila titulo={cuenta.email} detalle={estadoLegible(cuenta).detalle} valor={<Marca tono={cuenta.estado === 'activa' ? 'bien' : 'aviso'}>{estadoLegible(cuenta).etiqueta}</Marca>} />
          </Lista>
          <div className="eq-acciones">
            <Boton tipo="secundario" disabled={ocupado} onClick={reenviar}>
              {ocupado ? 'Enviando…' : cuenta.estado === 'pendiente' ? 'Reenviar invitación' : 'Enviar enlace de contraseña'}
            </Boton>
            {puedeRetirar ? <Boton tipo="peligro" disabled={ocupado} onClick={() => setRetirar(true)}>Retirar acceso</Boton> : null}
          </div>
        </>
      ) : alta && !alta.ok ? (
        <p className="n-t13 n-suave" style={{ margin: 0 }}>{alta.detalle}</p>
      ) : (
        <>
          <p className="n-t13 n-suave" style={{ margin: '0 0 10px' }}>Ahora no entra al programa, aunque le puedas dar citas. Si quieres que vea su agenda y sus cobros, dale acceso con su correo.</p>
          <Campo etiqueta="Correo"><Entrada type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder="correo@ejemplo.com" /></Campo>
          <Boton tipo="secundario" disabled={ocupado} onClick={invitar}>{ocupado ? 'Enviando…' : 'Invitar por correo'}</Boton>
        </>
      )}
      {!cuenta && libres.length > 0 ? (
        <div className="eq-separado">
          <Campo etiqueta={local('O usa una cuenta que ya existe en tu salón')}>
            <Selector value={vincular} onChange={(e) => setVincular(e.target.value)}>
              <option value="">Sin vincular</option>
              {libres.map((c) => {
                const nombre = `${c.nombre ?? ''} ${c.apellido ?? ''}`.trim() || c.email || 'Cuenta';
                return <option key={c.id} value={c.id}>{nombre}{c.email ? ` · ${c.email}` : ''}</option>;
              })}
            </Selector>
          </Campo>
          {vincular ? <Boton tipo="secundario" disabled={ocupado} onClick={guardarVinculo}>Vincular</Boton> : null}
        </div>
      ) : null}
      {error ? <div className="eq-separado"><Aviso tono="error" texto={error} /></div> : null}
      {retirar ? (
        <Dialogo
          titulo="Retirar el acceso" texto="No podrá entrar al programa. Su ficha y su historial de citas se quedan."
          confirmar="Retirar acceso" peligro ocupado={ocupado} onConfirmar={confirmarRetirar} onCancelar={() => setRetirar(false)}
        />
      ) : null}
    </>
  );
}
