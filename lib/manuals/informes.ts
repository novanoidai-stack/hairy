import type { ManualContent } from './types';
import { voz } from '../negocio/voz';
import { local } from '../negocio/local';

export const manualInformes: ManualContent = {
  pageKey: 'informes',
  tituloPagina: 'Números',
  avisoTexto: local('Aquí ves cómo va el salón: qué ha pasado, por qué y qué hacer. Los registros legales están aparte, en Registros.'),
  secciones: [
    {
      titulo: 'Elegir el periodo',
      texto: 'Arriba eliges semana, mes, trimestre, año o unas fechas a medida. Las flechas van a periodos anteriores. Si el periodo no ha terminado, se compara con el mismo tramo del anterior: el día 6 de este mes contra el día 6 del mes pasado, no contra el mes entero.',
    },
    {
      titulo: 'Resumen',
      texto: 'La cifra grande es lo cobrado de verdad, sin propinas. La línea es ese dinero acumulado, y la de puntos, el periodo anterior: si la negra va por encima, vas por delante. Debajo, lo que explica la diferencia y lo que puedes hacer hoy, con un botón que te lleva al sitio.',
    },
    {
      titulo: 'Ingresos',
      texto: 'Cuánto has ganado (cobros menos gastos apuntados), qué se vende, quién factura, qué día se cobra, cómo pagan y en qué se gasta. Todo sale de los cobros de Caja: nada se estima con precios de catálogo.',
    },
    {
      titulo: 'Agenda',
      texto: voz('La ocupación son los minutos con clienta sobre los minutos de horario de cada persona, descontando ausencias y cierres. "Cuándo se llena" enseña de un vistazo los días y franjas fuertes. Las ausencias se valoran a precio de catálogo, y "por dónde entran las citas" dice cuántas no ha tenido que apuntar nadie.', 'La ocupación son los minutos con cliente sobre los minutos de horario de cada persona, descontando ausencias y cierres. "Cuándo se llena" enseña de un vistazo los días y franjas fuertes. Las ausencias se valoran a precio de catálogo, y "por dónde entran las citas" dice cuántas no ha tenido que apuntar nadie.'),
    },
    {
      titulo: voz('Clientas', 'Clientes'),
      texto: voz(local('La línea de clientas fieles cuenta, al cierre de cada mes, a las que han venido dos veces o más y siguen viniendo: si sube, el salón va bien. "Se te pueden ir" son las fieles que llevan más de su ciclo sin venir y no tienen cita. Se usa el ciclo de cada una, porque quien viene cada seis semanas no es lo mismo que quien viene cada tres. Plegado abajo está el análisis por cohortes.'), local('La línea de clientes fieles cuenta, al cierre de cada mes, a los que han venido dos veces o más y siguen viniendo: si sube, el salón va bien. "Se te pueden ir" son los fieles que llevan más de su ciclo sin venir y no tienen cita. Se usa el ciclo de cada uno, porque quien viene cada seis semanas no es lo mismo que quien viene cada tres. Plegado abajo está el análisis por cohortes.')),
    },
    {
      titulo: 'Comisiones y liquidaciones',
      texto: 'Viven en Equipo, en la pestaña Comisiones: lo que se debe a cada persona, la simulación de otros porcentajes y las liquidaciones.',
    },
    {
      titulo: 'Registros',
      texto: 'Lo que tienes que poder enseñar: los tickets, la caja día a día, los productos vendidos, el control horario y quién tocó qué. El registro de jornada lleva la hora del servidor, no se puede editar ni borrar y se conserva cuatro años; si hay que arreglar algo se hace con una corrección, que deja escrito quién, cuándo y por qué.',
    },
    {
      titulo: 'Descargar',
      texto: '"CSV" baja las citas del periodo y "PDF" abre un informe listo para imprimir o guardar: necesitas permitir las ventanas emergentes.',
    },
  ],
};
