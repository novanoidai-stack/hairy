/* Solo para ?ejemplo=1: tres barberos inventados, para ensenar la pagina antes de que haya nadie.
   Reservar lleva a la pagina de reservas de la demo, que no manda mensajes a nadie. */
window.RedEjemplo = (function () {
  'use strict';
  function hora(dias, h) { var d = new Date(); d.setDate(d.getDate() + dias); d.setHours(h, 0, 0, 0); return d.toISOString(); }
  var barberos = [
    { slug: 'demo', nombre: 'Dani a domicilio', foto: null, sello: 'Barbería de ejemplo', propia: false, viaje: 5, hueco: hora(1, 18), valoracion: 4.9, resenas: 11,
      servicios: [{ nombre: 'Corte', precio: 16, min: 40 }, { nombre: 'Corte y barba', precio: 22, min: 60 }] },
    { slug: 'demo', nombre: 'Nico Barber', foto: null, sello: 'Barbería de ejemplo', propia: false, viaje: 0, hueco: hora(2, 11), valoracion: 4.7, resenas: 6,
      servicios: [{ nombre: 'Corte degradado', precio: 18, min: 45 }] },
    { slug: 'demo', nombre: 'Yassin', foto: null, sello: 'Barbería de ejemplo', propia: false, viaje: 4, hueco: hora(4, 19), valoracion: 5, resenas: 2,
      servicios: [{ nombre: 'Corte', precio: 14, min: 40 }, { nombre: 'Barba', precio: 9, min: 20 }] }
  ];
  return {
    red_buscar: function (a) {
      if (!a.p_cp) return { redes: [{ nombre: 'Barbería de ejemplo', logo: null, admite: true, cuota_cents: 2900, cuota_desde_cliente: 3, prueba_cents: 4900, normas: null }], codigos: ['28001', '28002'] };
      // Cualquier otro codigo ensena lo que pasa cuando no va nadie.
      return { cp: a.p_cp, barberos: a.p_cp === '28001' || a.p_cp === '28002' ? barberos : [] };
    },
    red_avisame: function () { return { ok: true }; }
  };
})();
