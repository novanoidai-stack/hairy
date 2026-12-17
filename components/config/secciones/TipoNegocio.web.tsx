// Que negocio es y que usa. De aqui sale el vocabulario (clientas o clientes) y lo que se ensena:
// una barberia no ve color, reposos ni presupuestos. La regla esta en lib/negocio/perfil.ts.
//
// Cambiar el vocabulario recarga la pagina: cientos de textos se leyeron al abrirla. Los modulos
// no: se esconden o vuelven al momento.
import { Section, Segmented, SSelect, Toggle } from '@/components/ui/SettingsAtoms';
import { Ajuste } from '@/components/config/piezas.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';
import { IS_DEMO_MODE } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import type { ClaveAjuste } from '@/lib/ajustes/config';
import { TIPOS_SALON } from '@/lib/inicio/plantillas';
import { usePerfilNegocio } from '@/lib/negocio/usePerfil';
import {
  MODULOS, forzarPerfil, guardarPerfil, mismaVoz, perfilPorDefecto,
  type Modulo, type PerfilNegocio, type TipoNegocio, type Tratamiento,
} from '@/lib/negocio/perfil';

const TIPOS = TIPOS_SALON.map((t) => ({ value: t.id, label: t.nombre }));
const TRATAMIENTOS: Tratamiento[] = ['clientas', 'clientes'];
const NOMBRE_MODULO: Record<Modulo, string> = { color: 'el color', fases: 'los reposos', presupuestos: 'los presupuestos', domicilio: 'las citas a domicilio' };

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function enumerar(modulos: Modulo[]): string {
  const n = modulos.map((m) => NOMBRE_MODULO[m]);
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}` : n[0] ?? '';
}

export function BloqueTipoNegocio() {
  const { ponerVarias, guardarYa, confirmar, avisar, incluye } = useAjustes();
  const perfil = usePerfilNegocio();

  const aplicar = async (siguiente: PerfilNegocio, cambios: Partial<Record<ClaveAjuste, unknown>>) => {
    try {
      await aplicarCambio(siguiente, cambios);
    } catch (e) {
      avisar(mensajeDeError(e, 'No se ha podido cambiar. Vuelve a intentarlo.'));
    }
  };

  const aplicarCambio = async (siguiente: PerfilNegocio, cambios: Partial<Record<ClaveAjuste, unknown>>) => {
    const cambiaVoz = !mismaVoz(perfil, siguiente);
    if (IS_DEMO_MODE) {
      // La demo no guarda: el cambio vale para esta pestana y deja probarlo sin tocar nada.
      if (forzarPerfil(siguiente) && cambiaVoz) window.location.reload();
      return;
    }
    ponerVarias(cambios);
    if (!cambiaVoz) { guardarPerfil(siguiente); return; }
    // Antes de recargar tiene que estar escrito: si no, la pagina volveria con lo de antes.
    if (!(await guardarYa())) { avisar('No se ha podido guardar. Vuelve a intentarlo.'); return; }
    if (guardarPerfil(siguiente)) window.location.reload();
  };

  const cambiarTipo = async (tipo: TipoNegocio) => {
    if (tipo === perfil.tipo) return;
    const siguiente = perfilPorDefecto(tipo);
    const nombre = TIPOS_SALON.find((t) => t.id === tipo)?.nombre ?? '';
    const seEsconde = MODULOS.filter((m) => perfil.modulos[m] && !siguiente.modulos[m]);
    const vuelve = MODULOS.filter((m) => !perfil.modulos[m] && siguiente.modulos[m]);
    const texto = [
      mismaVoz(perfil, siguiente) ? null : `La aplicación pasa a hablar de ${siguiente.tratamiento}.`,
      seEsconde.length ? `Se esconden ${enumerar(seEsconde)}: no se borra nada y puedes volver a activarlos aquí.` : null,
      vuelve.length ? `Vuelven ${enumerar(vuelve)}.` : null,
    ].filter(Boolean).join(' ');
    const ok = await confirmar({
      titulo: `Cambiar a ${nombre.toLowerCase()}`,
      texto: texto || 'Solo cambia el tipo de negocio que consta en tu cuenta.',
      accion: 'Cambiar',
    });
    if (ok) await aplicar(siguiente, { tipoSalon: tipo, tratamiento: 'auto', modulos: {} });
  };
  const alCambiarTipo = (v: string) => { cambiarTipo(v as TipoNegocio).catch((e) => avisar(mensajeDeError(e, 'No se ha podido cambiar.'))); };

  const cambiarTratamiento = async (t: Tratamiento) => {
    if (t === perfil.tratamiento) return;
    const ok = await confirmar({
      titulo: `Hablar de ${t}`,
      texto: 'Cambian los textos de toda la aplicación. La página se recarga un momento.',
      accion: 'Cambiar',
    });
    if (ok) await aplicar({ ...perfil, tratamiento: t }, { tratamiento: t });
  };
  const alCambiarTratamiento = (v: string) => { cambiarTratamiento(v as Tratamiento).catch((e) => avisar(mensajeDeError(e, 'No se ha podido cambiar.'))); };

  const cambiarModulo = (m: Modulo, v: boolean) => {
    const modulos = { ...perfil.modulos, [m]: v };
    void aplicar({ ...perfil, modulos }, { modulos });
  };

  return (
    <Section title="Tu negocio">
      <Ajuste id="tipoSalon">
        <SSelect width={240} value={perfil.tipo} onChange={alCambiarTipo} options={TIPOS} />
      </Ajuste>
      <Ajuste id="tratamiento">
        <Segmented
          value={perfil.tratamiento}
          onChange={alCambiarTratamiento}
          options={TRATAMIENTOS.map((t) => ({ value: t, label: mayuscula(t) }))}
        />
      </Ajuste>
      <Ajuste id="modulo_color"><Toggle on={perfil.modulos.color} onChange={(v) => cambiarModulo('color', v)} /></Ajuste>
      <Ajuste id="modulo_fases"><Toggle on={perfil.modulos.fases} onChange={(v) => cambiarModulo('fases', v)} /></Ajuste>
      {incluye('presupuestos') ? (
        <Ajuste id="modulo_presupuestos"><Toggle on={perfil.modulos.presupuestos} onChange={(v) => cambiarModulo('presupuestos', v)} /></Ajuste>
      ) : null}
      <Ajuste id="modulo_domicilio"><Toggle on={perfil.modulos.domicilio} onChange={(v) => cambiarModulo('domicilio', v)} /></Ajuste>
    </Section>
  );
}
