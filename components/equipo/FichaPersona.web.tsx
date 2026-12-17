// La ficha de una persona. Un solo inspector en el que se entra y se sale: editar o crear una ausencia
// no abre otra ventana encima, sustituye el contenido. Asi Esc siempre hace lo esperado (un paso atras)
// y en movil no se apilan hojas.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Aviso, Avatar, Boton, Cabecera, Dialogo, Enlace, Fila, Hoja, Lista, Pliegue } from '@/components/numeros/kit.web';
import { supabase } from '@/lib/supabase';
import { CITA_STATUS_ACTIVOS } from '@/lib/constants';
import { mensajeDeError } from '@/lib/errores';
import { can, roleOf } from '@/lib/auth';
import { aFecha, soloMes, textoRango, type Fecha } from '@/lib/equipo/fechas';
import { agruparAusencias, etiquetaAusencia, type FilaBloqueo, type GrupoAusencia } from '@/lib/equipo/ausencias';
import { estadoDelDia, textoEstado, textoParciales } from '@/lib/equipo/turnos';
import { AccesoPersona, notaDeAcceso } from './AccesoPersona.web';
import { AusenciasPersona, DetalleAusencia } from './AusenciasPersona.web';
import { EditarAusencia, NuevaAusencia } from './FormAusencia.web';
import { HorarioPersona } from './HorarioPersona.web';
import { ComisionPersona, NumerosPersona } from './NumerosPersona.web';
import { EditarPersona, etiquetaCategoria, RELACIONES } from './PersonaForm.web';
import { mensajeDeFicha, type DatosEquipo, type Persona } from './datosEquipo';

export type SeccionFicha = 'horario' | 'ausencias';

type Pantalla =
  | { p: 'ficha' }
  | { p: 'editar' }
  | { p: 'nueva'; fecha?: Fecha }
  | { p: 'ausencia'; grupo: GrupoAusencia }
  | { p: 'editar-ausencia'; bloqueo: FilaBloqueo; vuelta: GrupoAusencia };

export function FichaPersona({ persona, datos, seccion, diaHorario, enLinea, velo, atras, onCerrar, onCambio, onIr, onControlHorario, onVerComisiones, mostrar }: {
  persona: Persona;
  datos: DatosEquipo;
  seccion?: SeccionFicha;
  diaHorario?: number | null;
  /** Para quien solo se ve a si mismo: la ficha es la pagina, no un panel. */
  enLinea?: boolean;
  velo?: boolean;
  atras?: { etiqueta: string; onPress: () => void };
  onCerrar: () => void;
  onCambio: () => void;
  onIr: (ruta: string) => void;
  onControlHorario: (id: string) => void;
  onVerComisiones: () => void;
  mostrar: (texto: string, opciones?: { error?: boolean }) => void;
}) {
  const [pantalla, setPantalla] = useState<Pantalla>({ p: 'ficha' });
  // Al volver de crear o editar una ausencia hay que seguir viendo las ausencias, no el horario.
  const [abierto, setAbierto] = useState<SeccionFicha>(seccion ?? 'horario');
  const [version, setVersion] = useState(0);
  const [baja, setBaja] = useState<null | { citas: number }>(null);
  const [ocupado, setOcupado] = useState(false);
  const { perfil, gestiona, negocioId, config, horarios, cierres, salon, bloqueos, cuentas } = datos;
  const hoy = aFecha(new Date());

  useEffect(() => { setPantalla({ p: 'ficha' }); }, [persona.id]);
  useEffect(() => { setAbierto(seccion ?? 'horario'); }, [persona.id, seccion]);

  const dia = useMemo(() => ({ horarios, cierres, salon }), [horarios, cierres, salon]);
  const estado = estadoDelDia(persona, hoy, { ...dia, bloqueos });
  const propia = datos.esProfesional;
  // Lo suyo lo ve siempre; el dinero, si el salon lo deja en Mi jornada. Recepcion no ve dinero: los
  // cobros ya se lo niega RLS, y lo que veia aqui era el precio de catalogo presentado como ingresos.
  const verNumeros = gestiona || (propia && config.mi_jornada_mostrar_importes !== false);
  const verComision = gestiona || (propia && config.mi_jornada_mostrar_comision === true);
  const puedeAjustes = !!perfil && can(perfil, 'config.ver');
  const pctSalon = Number.isFinite(Number(config.comisionBase)) && config.comisionBase != null ? Number(config.comisionBase) : null;
  const proxima = useMemo(() => agruparAusencias(bloqueos.filter((b) => b.profesional_id === persona.id && new Date(b.fin).getTime() >= Date.now()))[0] ?? null, [bloqueos, persona.id]);

  const hecho = (texto: string, error?: boolean) => {
    mostrar(texto, error ? { error: true } : undefined);
    onCambio();
    setVersion((v) => v + 1);
  };
  const aFicha = (texto: string) => { setPantalla({ p: 'ficha' }); hecho(texto); };

  const volver = () => {
    if (document.querySelector('.n-dialogo')) return;
    if (pantalla.p === 'ficha') { onCerrar(); return; }
    if (pantalla.p === 'editar-ausencia') { setPantalla({ p: 'ausencia', grupo: pantalla.vuelta }); return; }
    setPantalla({ p: 'ficha' });
  };

  const pedirDesactivar = async () => {
    if (!persona.activo) { cambiarActivo(); return; }
    const { count, error } = await supabase.from('citas').select('id', { count: 'exact', head: true })
      .eq('negocio_id', negocioId).eq('profesional_id', persona.id).in('estado', CITA_STATUS_ACTIVOS).gt('inicio', new Date().toISOString());
    if (error) { mostrar(mensajeDeError(error, 'No se pudieron comprobar sus citas.'), { error: true }); return; }
    setBaja({ citas: count ?? 0 });
  };

  const cambiarActivo = async () => {
    setOcupado(true);
    const { data, error } = await supabase.from('profesionales').update({ activo: !persona.activo }).eq('id', persona.id).select('id');
    setOcupado(false);
    setBaja(null);
    // Antes el error se ignoraba y la pantalla decia que estaba activa aunque el tope lo hubiera impedido.
    if (error) { mostrar(mensajeDeFicha(error, 'No se pudo cambiar el estado.'), { error: true }); return; }
    if (!data?.length) { mostrar('No se ha guardado: no tienes permiso para cambiar esta ficha.', { error: true }); return; }
    hecho(persona.activo ? `${persona.nombre} ya no sale en la agenda.` : `${persona.nombre} vuelve a la agenda.`);
  };

  let titulo: ReactNode = persona.nombre;
  let detalle: ReactNode = `${etiquetaCategoria(persona.categoria)}${persona.tipo_relacion && persona.tipo_relacion !== 'empleado' ? ` · ${RELACIONES.find((r) => r.valor === persona.tipo_relacion)?.etiqueta ?? ''}` : ''}`;
  let cuerpo: ReactNode;

  if (pantalla.p === 'editar') {
    titulo = 'Editar ficha';
    detalle = persona.nombre;
    cuerpo = <EditarPersona persona={persona} negocioId={negocioId} onHecho={aFicha} onEliminada={(t) => { mostrar(t); onCambio(); onCerrar(); }} />;
  } else if (pantalla.p === 'nueva') {
    titulo = 'Nueva ausencia';
    detalle = persona.nombre;
    cuerpo = <NuevaAusencia persona={persona} personas={datos.personas} negocioId={negocioId} multiple={!propia} fechaInicial={pantalla.fecha} onHecho={aFicha} />;
  } else if (pantalla.p === 'ausencia') {
    titulo = etiquetaAusencia(pantalla.grupo.tipo);
    detalle = persona.nombre;
    cuerpo = (
      <DetalleAusencia
        grupo={pantalla.grupo} negocioId={negocioId} onHecho={aFicha} onBandeja={() => onIr('/(tabs)/bandeja?seccion=solicitudes')}
        onEditar={(b) => setPantalla({ p: 'editar-ausencia', bloqueo: b, vuelta: (pantalla as { grupo: GrupoAusencia }).grupo })}
      />
    );
  } else if (pantalla.p === 'editar-ausencia') {
    titulo = 'Editar ausencia';
    detalle = persona.nombre;
    cuerpo = <EditarAusencia bloqueo={pantalla.bloqueo} negocioId={negocioId} onHecho={aFicha} />;
  } else {
    cuerpo = (
      <>
        <div className="eq-ficha-cabeza">
          <Avatar nombre={persona.nombre} foto={persona.foto_perfil} tamano={56} />
          <div>
            <div className="n-t15 n-fuerte">Hoy: {textoEstado(estado, hoy).toLowerCase()}</div>
            {estado.clase === 'trabaja' || estado.clase === 'libra' ? <div className="n-t13 n-suave">{textoParciales(estado.parciales)}</div> : null}
          </div>
          {gestiona ? <Boton compacto onClick={() => setPantalla({ p: 'editar' })}>Editar</Boton> : null}
        </div>
        {estado.clase === 'sin_horario' ? (
          <div className="eq-bloque"><Aviso tono="aviso" titulo="Sin horario" texto="Mientras no tenga horario, el portal no ofrece sus huecos." /></div>
        ) : null}
        <div data-demo="equipo-ficha">
          <Pliegue titulo="Horario" abierto={abierto !== 'ausencias'}>
            <HorarioPersona
              key={`${persona.id}-${version}-${diaHorario ?? ''}`} personaId={persona.id} horarios={horarios} salon={salon} diaInicial={diaHorario} puedeVerAjustes={puedeAjustes}
              onAjustes={() => onIr('/(tabs)/configuracion?tab=horarios')} onGuardado={hecho}
            />
          </Pliegue>
        </div>
        <Pliegue titulo="Ausencias" abierto={abierto === 'ausencias'} nota={proxima ? `${etiquetaAusencia(proxima.tipo)} · ${textoRango(proxima.desde, proxima.hasta).toLowerCase()}` : undefined}>
          <AusenciasPersona
            persona={persona} negocioId={negocioId} dia={dia} version={version}
            onNueva={(fecha) => { setAbierto('ausencias'); setPantalla({ p: 'nueva', fecha }); }}
            onAbrir={(grupo) => { setAbierto('ausencias'); setPantalla({ p: 'ausencia', grupo }); }}
          />
        </Pliegue>
        {verNumeros ? (
          <Pliegue titulo={`Números de ${soloMes(hoy)}`}>
            <NumerosPersona persona={persona} negocioId={negocioId} horarios={horarios} cierres={cierres} usuarioId={perfil?.id ?? ''} />
          </Pliegue>
        ) : null}
        {verComision ? (
          <Pliegue titulo="Comisión">
            <ComisionPersona persona={persona} pctSalon={pctSalon} gestiona={gestiona} onVerComisiones={onVerComisiones} onHecho={hecho} />
          </Pliegue>
        ) : null}
        {gestiona ? (
          <Pliegue titulo="Acceso al software" nota={notaDeAcceso(cuentas[persona.id])}>
            <AccesoPersona
              persona={persona} cuenta={cuentas[persona.id]} negocioId={negocioId} puedeRetirar={!!perfil && roleOf(perfil) === 'propietario'}
              onCambio={hecho}
            />
          </Pliegue>
        ) : null}
        <Pliegue titulo="Contacto y especialidades">
          <Lista sinLinea>
            <Fila titulo="Teléfono" valor={persona.telefono || <span className="n-pista">Sin teléfono</span>} />
            <Fila titulo="Correo" valor={persona.email || <span className="n-pista">Sin correo</span>} />
            <Fila titulo="Especialidades" valor={persona.especialidades?.length ? persona.especialidades.join(', ') : <span className="n-pista">Sin indicar</span>} />
          </Lista>
        </Pliegue>
        {gestiona ? (
          <div className="eq-acciones">
            <Boton tipo="quieto" onClick={() => onControlHorario(persona.id)}>Ver su control horario</Boton>
            <Boton tipo={persona.activo ? 'peligro' : 'secundario'} disabled={ocupado} onClick={pedirDesactivar}>{persona.activo ? 'Desactivar' : 'Activar'}</Boton>
          </div>
        ) : null}
        {baja ? (
          <Dialogo
            titulo={`Desactivar a ${persona.nombre}`}
            texto={`Deja de salir en la agenda y en el portal, y libera su sitio en el cupo. Su historial se queda.${baja.citas > 0 ? ` Tiene ${baja.citas === 1 ? 'una cita' : `${baja.citas} citas`} por venir: reasígnalas en la agenda.` : ''}`}
            confirmar="Desactivar" peligro ocupado={ocupado} onConfirmar={cambiarActivo} onCancelar={() => setBaja(null)}
          />
        ) : null}
      </>
    );
  }

  if (enLinea) {
    return (
      <>
        <Cabecera titulo={titulo} detalle={detalle} atras={pantalla.p === 'ficha' ? atras : { etiqueta: persona.nombre, onPress: volver }} />
        <div style={{ maxWidth: 640 }}>{cuerpo}</div>
      </>
    );
  }

  return (
    <Hoja titulo={titulo} detalle={detalle} onCerrar={volver} tamano="ancha" alta velo={velo}>
      {pantalla.p !== 'ficha' ? <div className="eq-volver"><Enlace neutro onClick={volver}>Volver</Enlace></div> : null}
      {cuerpo}
    </Hoja>
  );
}
