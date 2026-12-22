// Guias: copiar plantillas y la calculadora de precio. Sin dependencias.
(function () {
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copiar]');
    if (!b) return;
    var texto = b.closest('.g-plantilla').querySelector('pre').textContent;
    var listo = function (t) { b.textContent = t; setTimeout(function () { b.textContent = 'Copiar'; }, 1800); };
    if (!navigator.clipboard) { listo('Selecciona el texto'); return; }
    navigator.clipboard.writeText(texto).then(function () { listo('Copiado'); }, function () { listo('Selecciona el texto'); });
  });

  var f = document.getElementById('calc-precio');
  if (!f) return;
  var num = function (n) { return Math.max(0, parseFloat(String(f.elements[n].value).replace(',', '.')) || 0); };
  var eur = function (x) { return isFinite(x) ? x.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }) : '–'; };
  function calcular() {
    var minutos = num('personas') * num('horas') * 4.33 * 60 * Math.min(100, num('ocupacion')) / 100;
    var porMinuto = num('gastos') / minutos;
    var coste = (num('minutos') + num('reposo')) * porMinuto + num('producto');
    var pon = function (k, v) { f.querySelector('[data-sale="' + k + '"]').textContent = eur(v); };
    pon('minuto', porMinuto);
    pon('suelo', coste * 1.21);
    pon('pvp', coste / (1 - Math.min(90, num('margen')) / 100) * 1.21);
  }
  f.addEventListener('input', calcular);
  f.addEventListener('submit', function (e) { e.preventDefault(); });
  calcular();
})();
