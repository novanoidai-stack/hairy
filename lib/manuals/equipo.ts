import type { ManualContent } from './types';
import { voz } from '../negocio/voz';
import { local } from '../negocio/local';

export const manualEquipo: ManualContent = {
  pageKey: 'equipo',
  tituloPagina: 'Equipo',
  avisoTexto: 'Aquí ves quién hay hoy, la semana del equipo y la ficha de cada persona: horario, ausencias, comisión y acceso.',
  secciones: [
    {
      titulo: 'Quién hay hoy',
      texto: 'La pestaña "Personas" separa a quien trabaja hoy de quien no está, con su horario, sus citas del día o el motivo: libra, vacaciones hasta tal día, baja. Quien tiene una invitación sin aceptar o no tiene horario sale marcado.',
    },
    {
      titulo: 'La semana del equipo',
      texto: local('La pestaña "Turnos" enseña quién trabaja cada día y en qué horario. Lo que está relleno es trabajo, lo rayado es ausencia y lo de contorno es una petición sin aprobar. Pulsa una casilla para abrir a esa persona. Si alguien tiene turno fuera de lo que abre el salón, se avisa: el portal ofrece esas horas igualmente.'),
    },
    {
      titulo: 'Añadir un profesional',
      texto: 'El botón "Añadir profesional" pide el nombre y la categoría; especialidades, comisión y color van plegados. El teléfono y el correo se rellenan después en su ficha. Cada profesional activo aparece en la Agenda con su columna.',
    },
    {
      titulo: 'Dos horarios que no son lo mismo',
      texto: local('El horario de APERTURA del salón se cambia en Ajustes. El horario de TRABAJO de cada persona se cambia en su ficha: pulsa un día y edita entrada, salida y pausa, para ese día o para varios a la vez. "Libra este día" le quita el turno. Un día sin turno es un día que el portal no ofrece.'),
    },
    {
      titulo: 'Ausencias',
      texto: voz('En la ficha, "Ausencias" enseña el mes y la lista. "Añadir ausencia" sirve para vacaciones, baja, descanso, formación, reunión u otra ausencia: de un día a otro, en días sueltos o repetida. Si hay citas en esas horas te las enseña para que elijas cuáles cancelar; a la clienta no se le avisa desde aquí. Las creadas desde la Agenda salen también aquí. Las peticiones de "Mi jornada" se aprueban en Bandeja.', 'En la ficha, "Ausencias" enseña el mes y la lista. "Añadir ausencia" sirve para vacaciones, baja, descanso, formación, reunión u otra ausencia: de un día a otro, en días sueltos o repetida. Si hay citas en esas horas te las enseña para que elijas cuáles cancelar; al cliente no se le avisa desde aquí. Las creadas desde la Agenda salen también aquí. Las peticiones de "Mi jornada" se aprueban en Bandeja.'),
    },
    {
      titulo: 'Sus números del mes',
      texto: voz(local('En la ficha, "Números" enseña lo cobrado sin propinas, lo previsto en citas por venir, las citas, el ticket medio por cobro, las clientas y las reseñas. La ocupación es el tiempo con clientas sobre sus horas de trabajo de lo que va de mes: no cuenta reposos, ausencias ni cierres. Solo lo ve quien gestiona el equipo y cada persona lo suyo, si el salón lo permite en Ajustes.'), local('En la ficha, "Números" enseña lo cobrado sin propinas, lo previsto en citas por venir, las citas, el ticket medio por cobro, los clientes y las reseñas. La ocupación es el tiempo con clientes sobre sus horas de trabajo de lo que va de mes: no cuenta reposos, ausencias ni cierres. Solo lo ve quien gestiona el equipo y cada persona lo suyo, si el salón lo permite en Ajustes.')),
    },
    {
      titulo: 'Rendimiento, comisiones y control horario',
      texto: local('Estas tres pestañas solo las ve quien gestiona el equipo. "Rendimiento" es el ranking del periodo y los objetivos. "Comisiones" reúne lo que se debe a cada persona y las liquidaciones. "Control horario" es el registro de jornada de todo el salón: entradas, salidas y pausas con la hora del servidor, con descarga en PDF y CSV. Los fichajes no se editan ni se borran. Desde la ficha, "Ver su control horario" abre esa vista filtrada por esa persona.'),
    },
    {
      titulo: 'Dar acceso a la app',
      texto: local('Una ficha sin cuenta es normal: esa persona recibe citas pero no entra al programa. Desde "Acceso al programa", en su ficha, puedes invitarla por correo, reenviar la invitación o vincularla a una cuenta que ya existe. El propietario puede retirar el acceso: la ficha y su historial se quedan. En los salones que entran con un solo correo, ahí se elige qué ve cada persona al identificarse.'),
    },
    {
      titulo: 'Editar o desactivar',
      texto: local('Desde la ficha puedes editar sus datos o desactivar a quien deja el salón: deja de salir en la Agenda y en el portal, y se conserva su histórico. Al desactivar te avisa si tiene citas por venir. "Eliminar ficha" es solo para fichas creadas por error: con citas en su historial no se puede borrar.'),
    },
  ],
};
