// El gesto de fichar: un boton grande que dice lo que va a pasar, con la hora y lo trabajado hoy
// al lado. La hora del asiento la pone el servidor; aqui solo se enseña el reloj.
import './mi-jornada.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Aviso, Boton, Dialogo, Enlace, Segmento } from '@/components/numeros/kit.web';
import { HojaCorreccion } from '@/components/jornada/HojaCorreccion.web';
import { mensajeDeError } from '@/lib/errores';
import {
  fichar, fmtHoraCorta, fmtMinutos,
  type AsientoJornada, type JornadaEstado, type Modalidad,
} from '@/lib/jornada';
import { gestoDe, minutosAhora, nombreMarca, type AccionFichaje } from '@/lib/jornadaGesto';

const HORA_SALIDA_SUGERIDA = '20:00';

export function GestoFichaje({ estado, zona, profesionalId, profesionalNombre, onCambio, onAviso }: {
  estado: JornadaEstado;
  zona: string;
  profesionalId: string | null;
  profesionalNombre: string;
  onCambio: () => void | Promise<void>;
  onAviso: (texto: string, error?: boolean) => void;
}) {
  const [ahora, setAhora] = useState(() => Date.now());
  const [modalidad, setModalidad] = useState<Modalidad>('presencial');
  const [ocupado, setOcupado] = useState(false);
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const [correccion, setCorreccion] = useState<null | { asiento?: AsientoJornada }>(null);
  const cargadoEn = useRef(Date.now());

  useEffect(() => { cargadoEn.current = Date.now(); setAhora(Date.now()); }, [estado]);
  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), 15000);
    return () => clearInterval(reloj);
  }, []);

  const gesto = useMemo(() => gestoDe(estado, ahora, zona), [estado, ahora, zona]);
  if (!gesto) return null;

  const hora = new Date(ahora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: zona });
  const minutos = minutosAhora(estado.minutos_hoy, estado.estado, cargadoEn.current, ahora);
  const desdeHora = fmtHoraCorta(estado.desde, zona);
  const ultimaSalida = gesto.fase === 'terminada' ? fmtHoraCorta(estado.marcas[estado.marcas.length - 1]?.marcado_at, zona) : '';

  const diaOlvidado = estado.desde ? new Date(estado.desde).toLocaleDateString('sv-SE', { timeZone: zona }) : '';
  const nombreDia = estado.desde
    ? new Date(estado.desde).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: zona })
    : '';

  const frase = gesto.fase === 'fuera' ? 'Aún no has fichado hoy.'
    : gesto.fase === 'terminada' ? `Has terminado a las ${ultimaSalida}.`
      : gesto.fase === 'en_pausa' ? `En pausa desde las ${desdeHora}.`
        : gesto.fase === 'olvidada' ? 'Tienes una jornada sin cerrar.'
          : `Trabajando desde las ${desdeHora}.`;

  const ejecutar = async (accion: AccionFichaje) => {
    setOcupado(true);
    try {
      // Fuera manda lo que se elige; dentro, la modalidad con la que se entro.
      const modo = estado.estado === 'fuera' ? modalidad : estado.modalidad;
      const hechas: Array<{ id?: string; marcado_at?: string }> = [];
      for (const tipo of accion.marcas) {
        const r = await fichar(tipo, { modalidad: modo, profesionalId });
        if (!r?.ok) {
          onAviso(r?.error || 'No se ha podido registrar el fichaje.', true);
          await onCambio();
          return null;
        }
        hechas.push(r);
      }
      const ultima = hechas[hechas.length - 1]?.marcado_at;
      onAviso(`${accion.hecho} a las ${fmtHoraCorta(ultima, zona)}.`);
      await onCambio();
      return hechas;
    } catch (err) {
      onAviso(mensajeDeError(err), true);
      return null;
    } finally {
      setOcupado(false);
    }
  };

  const pulsar = (accion: AccionFichaje) => {
    if (accion.clave === 'cerrar_y_empezar') { setConfirmarCierre(true); return; }
    void ejecutar(accion);
  };

  const cerrarYEmpezar = async () => {
    setConfirmarCierre(false);
    const hechas = await ejecutar(gesto.principal);
    const salida = hechas?.[0];
    if (!salida?.id) return;
    // Esa salida lleva la hora de ahora, que no es la real: se abre la correccion ya rellena.
    setCorreccion({
      asiento: {
        id: salida.id, secuencia: 0, profesional_id: profesionalId, profesional: profesionalNombre, tipo: 'salida',
        marcado_at: salida.marcado_at ?? '', dia: diaOlvidado, hora: `${HORA_SALIDA_SUGERIDA}:00`, modalidad: estado.modalidad,
        origen: 'app', estado: 'valido', nota: null, anulado_at: null, corrige_a: null, hash: '',
      },
    });
  };

  return (
    <section className="j-gesto" data-demo="jornada-fichaje" aria-label="Fichaje de hoy">
      {gesto.fase === 'olvidada' ? (
        <div className="j-aviso">
          <Aviso
            tono="aviso"
            titulo={`La jornada del ${nombreDia} sigue abierta`}
            texto={`Entraste a las ${desdeHora} y no fichaste la salida.`}
            acciones={<Enlace onClick={() => setCorreccion({})}>Poner la hora de salida</Enlace>}
          />
        </div>
      ) : null}

      <div>
        <div className="j-datos">
          <div>
            <div className="j-dato-etiqueta">Ahora</div>
            <div className="j-dato-valor">{hora}</div>
          </div>
          <div>
            <div className="j-dato-etiqueta">Trabajado hoy</div>
            <div className="j-dato-valor">{fmtMinutos(minutos)}</div>
          </div>
        </div>
        <div className="j-estado" role="status">{frase}</div>
        {estado.marcas.length > 0 ? (
          <div className="j-marcas">
            {estado.marcas.map((m) => `${nombreMarca(m.tipo)} ${fmtHoraCorta(m.marcado_at, zona)}`).join(' · ')}
          </div>
        ) : null}
      </div>

      <div className="j-acciones">
        <button
          type="button" className={`j-boton${gesto.fase === 'terminada' ? ' calmo' : ''}`} disabled={ocupado}
          onClick={() => pulsar(gesto.principal)}
        >
          {ocupado ? 'Registrando…' : gesto.principal.etiqueta}
        </button>
        {gesto.secundaria ? (
          <Boton grande ancho tipo="secundario" disabled={ocupado} onClick={() => pulsar(gesto.secundaria as AccionFichaje)}>
            {gesto.secundaria.etiqueta}
          </Boton>
        ) : null}
        {estado.estado === 'fuera' ? (
          <div className="j-modalidad">
            <Segmento
              etiqueta="Dónde trabajas hoy" valor={modalidad} onCambio={setModalidad}
              opciones={[{ valor: 'presencial', etiqueta: 'Presencial' }, { valor: 'remoto', etiqueta: 'Remoto' }]}
            />
          </div>
        ) : null}
      </div>

      {confirmarCierre ? (
        <Dialogo
          titulo="Hay que cerrar esa jornada"
          texto={`Para empezar hoy se ficha la salida del ${nombreDia} con la hora de ahora. Ese día saldrá con demasiadas horas hasta que corrijas la hora real: te abrimos la corrección ahora mismo.`}
          confirmar="Cerrarla y empezar"
          ocupado={ocupado}
          onConfirmar={() => { void cerrarYEmpezar(); }}
          onCancelar={() => setConfirmarCierre(false)}
        />
      ) : null}

      {correccion ? (
        <HojaCorreccion
          asiento={correccion.asiento}
          profesionalPorDefecto={profesionalId}
          zona={zona}
          inicial={{ tipo: 'salida', fecha: diaOlvidado, hora: HORA_SALIDA_SUGERIDA, motivo: 'Olvidé fichar la salida.' }}
          onCerrar={() => setCorreccion(null)}
          onHecho={async (mensaje) => { setCorreccion(null); onAviso(mensaje); await onCambio(); }}
        />
      ) : null}
    </section>
  );
}
