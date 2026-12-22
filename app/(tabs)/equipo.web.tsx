// Equipo: quien hay hoy, quien trabaja cuando y quien falta. Las personas son una lista y su ficha un
// inspector que se abre al lado. Esta pantalla solo reparte: los datos estan en
// components/equipo/datosEquipo.ts y el calculo en lib/equipo.
import '@/components/equipo/equipo.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Aviso, Avatar, Boton, Cabecera, Cargando, Fila, Hoja, Lista, Marca, Pagina, Pestanas, Pliegue, Seccion, useBreve, Vacio } from '@/components/numeros/kit.web';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { RendimientoEquipo } from '@/components/equipo/RendimientoEquipo.web';
import { ComisionesEquipo } from '@/components/equipo/ComisionesEquipo.web';
import { RegistroJornada } from '@/components/jornada/RegistroJornada.web';
import { useEquipo, type Persona } from '@/components/equipo/datosEquipo';
import { FichaPersona, type SeccionFicha } from '@/components/equipo/FichaPersona.web';
import { AltaPersona, etiquetaCategoria } from '@/components/equipo/PersonaForm.web';
import { SinFicha } from '@/components/equipo/AusenciasPersona.web';
import { TurnosSemana } from '@/components/equipo/TurnosSemana.web';
import { can } from '@/lib/auth';
import { aFecha, mayuscula, textoLargo } from '@/lib/equipo/fechas';
import { estadoDelDia, textoEstado, textoParciales, type EstadoDia } from '@/lib/equipo/turnos';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { manualEquipo } from '@/lib/manuals/equipo';
import { local } from '@/lib/negocio/local';

type Vista = 'personas' | 'turnos' | 'rendimiento' | 'comisiones' | 'horario';
type Abierta = { id: string; seccion?: SeccionFicha; dia?: number | null };

const queHace = (p: Persona) => {
  const lista = (p.especialidades ?? []).slice(0, 2).join(', ');
  return lista ? `${etiquetaCategoria(p.categoria)} · ${lista}` : etiquetaCategoria(p.categoria);
};

export default function EquipoWeb() {
  const router = useRouter();
  const { isMobile, width } = useResponsive();
  const { datos, error, recargar } = useEquipo();
  const breve = useBreve();
  const [vista, setVista] = useState<Vista>('personas');
  const [abierta, setAbierta] = useState<Abierta | null>(null);
  const [alta, setAlta] = useState(false);
  const [manual, setManual] = useState(false);
  // Persona con la que se abre Control horario al venir desde su ficha.
  const [horarioInicial, setHorarioInicial] = useState<string | null>(null);

  // expo-router deja montadas las pantallas y la hoja vive en document.body: sin esto se quedaria
  // encima de la siguiente pantalla. Al volver se refresca, porque la agenda y Mi jornada escriben aqui.
  const yaEnfocada = useRef(false);
  useFocusEffect(useCallback(() => {
    if (yaEnfocada.current) recargar();
    yaEnfocada.current = true;
    return () => { setAbierta(null); setAlta(false); };
  }, [recargar]));

  // Deep-link desde el onboarding (?focus=horarios): abre la ficha del primer profesional activo para
  // que el dueno configure su horario sin tener que buscarlo.
  const params = useLocalSearchParams<{ focus?: string; alta?: string }>();
  const focoAtendido = useRef(false);
  useEffect(() => {
    if (focoAtendido.current || !datos) return;
    const foco = Array.isArray(params.focus) ? params.focus[0] : params.focus;
    if (foco !== 'horarios' || datos.personas.length === 0) return;
    focoAtendido.current = true;
    const primera = datos.personas.find((p) => p.activo) ?? datos.personas[0];
    setAbierta({ id: primera.id, seccion: 'horario' });
  }, [params.focus, datos]);

  // Desde la agenda vacia de un salon nuevo: directo al formulario (solo lo pinta quien gestiona).
  useEffect(() => { if (params.alta === '1') setAlta(true); }, [params.alta]);

  const hoy = aFecha(new Date());
  const estados = useMemo(() => (datos ? datos.personas.map((p) => ({
    p, e: estadoDelDia(p, hoy, { horarios: datos.horarios, bloqueos: datos.bloqueos, cierres: datos.cierres, salon: datos.salon }),
  })) : []), [datos, hoy]);

  const atras = { etiqueta: local('Salón'), onPress: () => router.replace('/(tabs)/salon' as never) };
  const ayuda = <Boton tipo="quieto" icono="help-circle-outline" aria-label="Manual de esta página" title="Manual de esta página" onClick={() => setManual(true)} />;
  const panelManual = manual ? <ManualPanel content={manualEquipo} isMobile={isMobile} onClose={() => setManual(false)} /> : null;
  const ir = (ruta: string) => { setAbierta(null); router.push(ruta as never); };

  if (!datos) {
    return (
      <Pagina>
        <Cabecera titulo="Equipo" atras={atras} />
        {error ? <Aviso tono="error" titulo="No se pudo cargar el equipo" texto={error} acciones={<Boton compacto onClick={recargar}>Reintentar</Boton>} /> : <Cargando lineas={5} />}
      </Pagina>
    );
  }

  if (datos.denegado) {
    return (
      <Pagina ancho="estrecho">
        <Cabecera titulo="Equipo" atras={atras} />
        <Vacio titulo="Acceso restringido">Solo recepción y dirección pueden ver la gestión del equipo.</Vacio>
      </Pagina>
    );
  }

  const comunes = {
    datos,
    onCambio: recargar,
    onIr: ir,
    mostrar: breve.mostrar,
    onControlHorario: (id: string) => { setHorarioInicial(id); setVista('horario'); setAbierta(null); },
    onVerComisiones: () => { setVista('comisiones'); setAbierta(null); },
  };

  // Un profesional solo se ve a si mismo: su ficha es la pagina.
  if (datos.esProfesional) {
    const yo = datos.personas[0];
    return (
      <Pagina ancho="estrecho">
        {yo ? <FichaPersona {...comunes} persona={yo} enLinea atras={atras} onCerrar={atras.onPress} /> : (<><Cabecera titulo="Equipo" atras={atras} /><SinFicha /></>)}
        {panelManual}
        {breve.nodo}
      </Pagina>
    );
  }

  const { gestiona, perfil } = datos;
  const puedeAjustes = !!perfil && can(perfil, 'config.ver');
  const seleccionada = abierta ? datos.personas.find((p) => p.id === abierta.id) ?? null : null;
  const conPanel = !!seleccionada && width >= 1100;

  const trabajan = estados.filter((x) => x.e.clase === 'trabaja');
  const fuera = estados.filter((x) => x.p.activo && x.e.clase !== 'trabaja');
  const inactivas = estados.filter((x) => !x.p.activo);

  const fila = ({ p, e }: { p: Persona; e: EstadoDia }, i: number, primera: boolean) => {
    const parciales = e.clase === 'trabaja' || e.clase === 'libra' ? textoParciales(e.parciales) : null;
    const citas = datos.citasHoy[p.id] ?? 0;
    const invitada = datos.cuentas[p.id]?.estado === 'pendiente';
    const texto = textoEstado(e, hoy);
    // Quien trabaja hoy se lee por sus citas: bajando por la columna se ve quien va cargado y quien
    // tiene hueco. El horario pasa a la linea de debajo, que es donde se consulta.
    const trabaja = e.clase === 'trabaja';
    const detalle = trabaja
      ? [texto, parciales, isMobile ? null : queHace(p)].filter(Boolean).join(' · ')
      : (isMobile ? [texto, parciales].filter(Boolean).join(' · ') : queHace(p));
    const marca = invitada ? <Marca tono="aviso">{isMobile ? 'Invitación' : 'Invitación pendiente'}</Marca> : undefined;
    return (
      <Fila
        key={p.id}
        inicio={<Avatar nombre={p.nombre} foto={p.foto_perfil} tamano={40} />}
        titulo={p.nombre}
        detalle={detalle}
        cifra={trabaja ? citas : undefined}
        nota={trabaja ? (citas === 1 ? 'cita hoy' : 'citas hoy') : undefined}
        valor={trabaja || isMobile
          ? marca
          : <>{e.clase === 'sin_horario' ? <Marca tono="aviso">{texto}</Marca> : texto}<small>{invitada ? 'Invitación pendiente' : parciales}</small></>}
        onPress={() => setAbierta({ id: p.id })}
        marcada={abierta?.id === p.id}
        flecha
        // La demo abre la ficha de la primera persona para ensenar lo que hay dentro.
        data-demo-abrir={primera && i === 0 ? 'equipo-ficha' : undefined}
      />
    );
  };

  const opciones: Array<{ valor: Vista; etiqueta: string; [dato: `data-${string}`]: string | undefined }> = [
    { valor: 'personas', etiqueta: 'Personas', 'data-demo-abrir': 'equipo-fichas' },
    { valor: 'turnos', etiqueta: 'Turnos' },
    // Solo quien gestiona: son datos de todo el centro.
    ...(gestiona ? [
      { valor: 'rendimiento' as const, etiqueta: 'Rendimiento', 'data-demo-abrir': 'equipo-comisiones' },
      { valor: 'comisiones' as const, etiqueta: 'Comisiones' },
      { valor: 'horario' as const, etiqueta: 'Control horario' },
    ] : []),
  ];

  const detalle = estados.length === 0
    ? 'Todavía no hay nadie'
    : `${mayuscula(textoLargo(hoy))} · ${trabajan.length === 1 ? 'trabaja una persona' : `trabajan ${trabajan.length} de ${trabajan.length + fuera.length}`}`;

  return (
    <div className={`eq-raiz${conPanel ? ' con-ficha' : ''}`}>
      <Pagina ancho={vista === 'personas' ? undefined : 'ancho'}>
        <Cabecera
          titulo="Equipo" detalle={detalle} atras={atras}
          acciones={<>{ayuda}{gestiona ? <Boton tipo="principal" icono="add" onClick={() => { setAbierta(null); setAlta(true); }}>Añadir profesional</Boton> : null}</>}
        />
        <div data-demo="equipo-vistas">
          <Pestanas etiqueta="Secciones de Equipo" opciones={opciones} valor={vista} onCambio={(v) => { setVista(v); setAbierta(null); if (v !== 'horario') setHorarioInicial(null); }} />
        </div>

        {vista === 'personas' ? (
          <div data-demo="equipo-fichas">
            {estados.length === 0 ? <Vacio titulo="Todavía no hay nadie en el equipo">Añade a la primera persona: tendrá su columna en la agenda.</Vacio> : null}
            {trabajan.length > 0 ? (
              <section className="eq-grupo">
                <h2 className="eq-grupo-titulo">Hoy trabajan</h2>
                <Lista>{trabajan.map((x, i) => fila(x, i, true))}</Lista>
              </section>
            ) : null}
            {fuera.length > 0 ? (
              <section className="eq-grupo">
                <h2 className="eq-grupo-titulo">Hoy no están</h2>
                <Lista>{fuera.map((x, i) => fila(x, i, trabajan.length === 0))}</Lista>
              </section>
            ) : null}
            {inactivas.length > 0 ? (
              <div className="eq-grupo">
                <Pliegue titulo="Inactivas" nota={String(inactivas.length)}>
                  <Lista>{inactivas.map((x, i) => fila(x, i, false))}</Lista>
                </Pliegue>
              </div>
            ) : null}
          </div>
        ) : null}

        {vista === 'turnos' ? (
          <TurnosSemana
            datos={datos} isMobile={isMobile} puedeAjustes={puedeAjustes} onAjustes={() => ir('/(tabs)/configuracion?tab=horarios')}
            onAbrir={(id, seccion, dia) => setAbierta({ id, seccion, dia })}
          />
        ) : null}

        {vista === 'rendimiento' ? <div data-demo="equipo-comisiones"><RendimientoEquipo isMobile={isMobile} /></div> : null}

        {vista === 'comisiones' ? <ComisionesEquipo isMobile={isMobile} negocioId={datos.negocioId} /> : null}

        {vista === 'horario' ? (
          <Seccion texto="Registro de jornada del equipo: entradas, salidas y pausas con la hora del servidor. Los asientos no se pueden editar ni borrar y se conservan cuatro años, como exige el art. 34.9 del Estatuto de los Trabajadores. Cada profesional ve y descarga el suyo desde Mi jornada.">
            <RegistroJornada
              key={horarioInicial ?? 'todos'} alcance="centro" salon={{ nombre: datos.salonNombre }}
              profesionales={datos.personas.filter((p) => p.activo).map((p) => ({ id: p.id, nombre: p.nombre }))}
              profesionalInicial={horarioInicial} isMobile={isMobile}
            />
          </Seccion>
        ) : null}
      </Pagina>

      {seleccionada ? (
        <FichaPersona
          {...comunes} persona={seleccionada} seccion={abierta?.seccion} diaHorario={abierta?.dia} velo={width < 1100}
          onCerrar={() => setAbierta(null)}
        />
      ) : null}

      {alta && gestiona ? (
        <Hoja titulo="Nuevo profesional" onCerrar={() => setAlta(false)} alta>
          <AltaPersona negocioId={datos.negocioId} onCreada={(t) => { setAlta(false); breve.mostrar(t); recargar(); }} />
        </Hoja>
      ) : null}
      {panelManual}
      {breve.nodo}
    </div>
  );
}
