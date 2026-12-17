// Lo tuyo: tu nombre, tu contrasena y como ves la aplicacion. No toca nada del salon.
import { useEffect, useState } from 'react';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { Btn, FieldRow, Section, Segmented, STextInput } from '@/components/ui/SettingsAtoms';
import { Ajuste, Mensaje } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { useAppLang } from '@/lib/hooks/useAppLang';
import { APP_LANGS, type AppLang } from '@/lib/appI18n';
import { guardarYAplicarTamanoTexto, normalizarTamanoTexto, type TamanoTexto } from '@/lib/tamanoTexto';
import { useThemeMode } from '@/lib/themeContext';
import { OPCIONES_TEMA } from '@/lib/tema';

const ROL_LEGIBLE: Record<string, string> = {
  owner: 'Propietario',
  admin: 'Dirección',
  recepcion: 'Recepción',
  employee: 'Profesional',
};

const estiloDato = { fontSize: 15, color: 'var(--m-tinta-2)', overflowWrap: 'anywhere' as const };

export function SeccionCuenta() {
  const { perfil, userId, cfg, poner } = useAjustes();
  const demo = IS_DEMO_MODE;
  const { lang, setLang } = useAppLang();
  const { mode, setMode } = useThemeMode();

  const [guardado, setGuardado] = useState({ nombre: perfil.nombre || '', apellido: perfil.apellido || '', telefono: perfil.phone || '' });
  const [nombre, setNombre] = useState(guardado.nombre);
  const [apellido, setApellido] = useState(guardado.apellido);
  const [telefono, setTelefono] = useState(guardado.telefono);
  const [guardando, setGuardando] = useState(false);
  const [perfilMsg, setPerfilMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  const [pass1, setPass1] = useState('');
  const [pass2, setPass2] = useState('');
  const [guardandoPass, setGuardandoPass] = useState(false);
  const [passMsg, setPassMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    if (!perfilMsg?.ok) return undefined;
    const t = setTimeout(() => setPerfilMsg(null), 2200);
    return () => clearTimeout(t);
  }, [perfilMsg]);

  const hayCambios = nombre !== guardado.nombre || apellido !== guardado.apellido || telefono !== guardado.telefono;

  const guardarPerfil = async () => {
    if (!userId || demo) return;
    setGuardando(true);
    setPerfilMsg(null);
    const cambios = { nombre: nombre.trim(), apellido: apellido.trim(), telefono: telefono.trim() };
    const { error } = await supabase.from('profiles')
      .update({ nombre: cambios.nombre, apellido: cambios.apellido, phone: cambios.telefono })
      .eq('id', userId);
    setGuardando(false);
    if (error) { setPerfilMsg({ ok: false, texto: 'No se ha podido guardar. Inténtalo de nuevo.' }); return; }
    setGuardado(cambios);
    setPerfilMsg({ ok: true, texto: 'Guardado.' });
  };

  const cambiarContrasena = async () => {
    if (demo) return;
    setPassMsg(null);
    if (pass1.length < 8) { setPassMsg({ ok: false, texto: 'La contraseña necesita al menos 8 caracteres.' }); return; }
    if (pass1 !== pass2) { setPassMsg({ ok: false, texto: 'Las dos contraseñas no coinciden.' }); return; }
    setGuardandoPass(true);
    const { error } = await supabase.auth.updateUser({ password: pass1 });
    setGuardandoPass(false);
    if (error) { setPassMsg({ ok: false, texto: 'No se ha podido cambiar. Cierra sesión, vuelve a entrar e inténtalo de nuevo.' }); return; }
    setPass1(''); setPass2('');
    setPassMsg({ ok: true, texto: 'Contraseña cambiada.' });
  };

  // Se aplica antes de guardar: el cambio tiene que verse en el mismo toque.
  const cambiarTamano = (v: TamanoTexto) => {
    guardarYAplicarTamanoTexto(v);
    poner('tamanoTexto', v);
  };

  return (
    <>
      {demo ? <Mensaje>Estás en la demo compartida: aquí tus datos no se pueden cambiar.</Mensaje> : null}

      <Section title="Quién eres">
        <div className="aj-ancla" data-ajuste="perfil">
          <FieldRow label="Nombre" hint="Como apareces en el equipo y en el historial.">
            <STextInput value={nombre} onChange={setNombre} width={260} disabled={demo} />
          </FieldRow>
        </div>
        <div className="aj-ancla">
          <FieldRow label="Apellidos">
            <STextInput value={apellido} onChange={setApellido} width={260} disabled={demo} />
          </FieldRow>
        </div>
        <div className="aj-ancla">
          <FieldRow label="Teléfono">
            <div style={{ width: 260, maxWidth: '100%' }}>
              <PhoneInput compact value={telefono} onChange={setTelefono} disabled={demo} placeholder="600 000 000" />
            </div>
          </FieldRow>
        </div>
        <div className="aj-ancla">
          <FieldRow label="Correo de acceso" hint="Para cambiarlo, escríbenos desde Ayuda.">
            <span style={estiloDato}>{perfil.email || '--'}</span>
          </FieldRow>
        </div>
        <div className="aj-ancla">
          <FieldRow label="Rol" hint="Decide qué puedes ver y cambiar en Mecha.">
            <span style={estiloDato}>{ROL_LEGIBLE[perfil.role] ?? perfil.role}</span>
          </FieldRow>
        </div>
        {hayCambios || perfilMsg ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
            {perfilMsg ? <span role={perfilMsg.ok ? undefined : 'alert'} style={{ fontSize: 13, color: perfilMsg.ok ? 'var(--m-bien)' : 'var(--m-error)' }}>{perfilMsg.texto}</span> : null}
            {hayCambios ? (
              <Btn variant="primary" onClick={() => { void guardarPerfil(); }} disabled={demo || guardando}>
                {guardando ? 'Guardando…' : 'Guardar cambios'}
              </Btn>
            ) : null}
          </div>
        ) : null}
      </Section>

      <Section title="Contraseña">
        <Ajuste id="contrasena">
          <STextInput value={pass1} onChange={setPass1} width={260} disabled={demo} type="password" placeholder="Nueva contraseña" />
        </Ajuste>
        <div className="aj-ancla">
          <FieldRow label="Repítela">
            <STextInput value={pass2} onChange={setPass2} width={260} disabled={demo} type="password" placeholder="Repite la contraseña" />
          </FieldRow>
        </div>
        {pass1 || pass2 || passMsg ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
            {passMsg ? <span role={passMsg.ok ? undefined : 'alert'} style={{ fontSize: 13, color: passMsg.ok ? 'var(--m-bien)' : 'var(--m-error)' }}>{passMsg.texto}</span> : null}
            {pass1 || pass2 ? (
              <Btn variant="primary" onClick={() => { void cambiarContrasena(); }} disabled={demo || guardandoPass || !pass1 || !pass2}>
                {guardandoPass ? 'Guardando…' : 'Cambiar contraseña'}
              </Btn>
            ) : null}
          </div>
        ) : null}
      </Section>

      <Section title="Cómo lo ves">
        <Ajuste id="tema">
          <Segmented value={mode} onChange={setMode} options={OPCIONES_TEMA} />
        </Ajuste>
        <Ajuste id="idioma_app">
          <Segmented
            value={lang}
            onChange={(v: AppLang) => setLang(v)}
            options={APP_LANGS.map((l) => ({ value: l.code, label: l.label }))}
          />
        </Ajuste>
        <Ajuste id="tamanoTexto" full>
          <Segmented
            value={normalizarTamanoTexto(cfg.tamanoTexto)}
            onChange={cambiarTamano}
            options={[
              { value: 'pequeno', label: 'Pequeño' },
              { value: 'mediano', label: 'Mediano' },
              { value: 'grande', label: 'Grande' },
              { value: 'gigante', label: 'Gigante' },
            ]}
          />
        </Ajuste>
      </Section>
    </>
  );
}
