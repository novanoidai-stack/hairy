import type { ManualContent } from './types';

export const manualClientes: ManualContent = {
  pageKey: 'clientes',
  tituloPagina: 'Clientas',
  avisoTexto: 'Aquí está cada clienta: quién es, cuándo vino, qué se hace, qué gasta y si falla.',
  secciones: [
    {
      titulo: 'Buscar',
      texto: 'Escribe un nombre, un trozo del teléfono como te lo dicten o un correo. Da igual con espacios o sin ellos. La tecla / te lleva al buscador y las flechas recorren la lista.',
    },
    {
      titulo: 'Para hoy',
      texto: 'Sin ninguna ficha abierta ves a quién escribir hoy: a quien le toca volver, quien se está yendo, quien vino una vez y quien cumple años. Si hay un hueco que le encaje, se te propone. «Ahora no» la aparta un mes. Al escribirle queda apuntado y deja de salir unos días.',
    },
    {
      titulo: 'Escribir a una clienta',
      texto: 'Se abre WhatsApp con el mensaje preparado y lo envías tú. Puedes cambiar el texto antes. Nada sale sin que lo hayas visto.',
    },
    {
      titulo: 'La ficha',
      texto: 'Arriba, si tiene alergias, en rojo. Después cuándo vino, cuándo vuelve, su color, qué gasta y si falla. Más abajo, en la misma página: fórmulas, visitas, notas, bonos, fotos, mensajes y sus datos.',
    },
    {
      titulo: 'Fórmulas de color',
      texto: '«Repetir» copia la última para hoy. Puedes dictarla con el micrófono y guardar base, canas y resultado en los apartados plegados. La prueba de alergia se apunta en la misma sección.',
    },
    {
      titulo: 'Crear o traer clientas',
      texto: '«Nueva clienta» da de alta una a mano (tecla N). «Traer clientas» sube un Excel o CSV de otro programa como Booksy. Las que ya están en tu lista no se duplican.',
    },
    {
      titulo: 'Privacidad',
      texto: 'Al final de la ficha están sus consentimientos, y los botones para exportar sus datos y para suprimirlos. Suprimir borra sus datos personales y conserva citas y cobros sin su nombre, porque la ley obliga a guardar los registros fiscales.',
    },
  ],
};
