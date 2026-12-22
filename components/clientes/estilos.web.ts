// Estilos del destino Clientes (clientas, mensajes, campanas y resenas). Siguen docs/fase-b/LENGUAJE.md.
// Viven aqui y no en globals.css para no pisarse con los otros frentes, y porque un <style> con
// clases da lo que los estilos en linea no dan: hover, foco, media queries y pseudo-elementos.
export const CSS_CLIENTES = `
.mc {
  --mc-bien: var(--m-bien); --mc-aviso: var(--m-aviso); --mc-error: var(--m-error); --mc-superficie-2: rgb(var(--m-contra-rgb) / .05);
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Helvetica Neue", Arial, sans-serif;
  font-size: 15px; line-height: 1.4; letter-spacing: -.012em; color: var(--m-tinta);
  -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;
}
/* Sobre negro un 5% no se ve: el circulo de las iniciales desaparecia. */
@media screen { :root[data-tema="oscuro"] .mc { --mc-superficie-2: rgb(var(--m-contra-rgb) / .1); } }
/* :where deja la especificidad a cero: el reseteo no puede pisar a las clases de abajo. */
:where(.mc) *, :where(.mc) *::before, :where(.mc) *::after { box-sizing: border-box; }
:where(.mc button) { font: inherit; letter-spacing: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
:where(.mc button:disabled) { cursor: default; }
:where(.mc input, .mc textarea, .mc select) { font: inherit; letter-spacing: inherit; color: var(--m-tinta); }
:where(.mc h1, .mc h2, .mc h3, .mc p) { margin: 0; }
:where(.mc a) { color: inherit; }

/* Pantalla */
.mc-pantalla { height: 100%; min-height: 0; display: flex; flex-direction: column; background: var(--m-fondo); overflow: hidden; }
.mc-cabeza { flex-shrink: 0; min-height: 60px; padding: 0 24px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.mc-nav { display: flex; align-items: baseline; gap: 22px; min-width: 0; }
.mc-nav button { font-size: 21px; font-weight: 600; letter-spacing: -.015em; color: var(--m-pista); white-space: nowrap; transition: color .15s var(--m-curva); }
@media (hover: hover) { .mc-nav button:hover { color: var(--m-tinta); } }
.mc-nav button[aria-current="page"] { color: var(--m-tinta); }
.mc-nav small { margin-left: 5px; font-size: 13px; font-weight: 500; letter-spacing: -.01em; color: var(--m-tinta-2); }
.mc-nav .mc-sinleer { color: var(--m-acento); }
.mc-cabeza-acciones { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }

/* Maestro y detalle */
.mc-dos { flex: 1; min-height: 0; display: grid; grid-template-columns: 372px minmax(0, 1fr); border-top: 1px solid var(--m-linea); }
.mc-maestro { min-height: 0; min-width: 0; display: flex; flex-direction: column; border-right: 1px solid var(--m-linea); }
.mc-detalle { min-height: 0; min-width: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; }
@media (max-width: 1100px) { .mc-dos { grid-template-columns: 320px minmax(0, 1fr); } }
@media (max-width: 767px) {
  .mc-cabeza { padding: 0 16px; min-height: 52px; }
  .mc-nav { gap: 16px; }
  /* El total ya sale debajo, en «Todas». Aqui solo robaria sitio al numero que pide atencion. */
  .mc-nav small:not(.mc-sinleer) { display: none; }
  .mc-dos { grid-template-columns: minmax(0, 1fr); }
  .mc-maestro { border-right: 0; }
}

/* Botones */
.mc-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 36px; padding: 0 16px; border-radius: 980px; font-size: 15px; font-weight: 500; white-space: nowrap; text-decoration: none; transition: background .15s var(--m-curva), color .15s var(--m-curva), transform .15s var(--m-curva), opacity .15s var(--m-curva); }
.mc-btn:active:not(:disabled) { transform: scale(.98); }
.mc-btn:disabled { opacity: .45; }
.mc button.mc-btn-primario, .mc a.mc-btn-primario { background: var(--m-acento); color: var(--m-sobre-acento); }
@media (hover: hover) { .mc button.mc-btn-primario:hover:not(:disabled), .mc a.mc-btn-primario:hover { background: var(--m-acento-encima); } }
.mc button.mc-btn-secundario, .mc a.mc-btn-secundario { background: var(--m-superficie); color: var(--m-tinta); }
@media (hover: hover) { .mc button.mc-btn-secundario:hover:not(:disabled), .mc a.mc-btn-secundario:hover { background: var(--m-superficie-2); } }
.mc button.mc-btn-texto, .mc a.mc-btn-texto { padding: 0 8px; color: var(--m-tinta-2); }
@media (hover: hover) { .mc button.mc-btn-texto:hover:not(:disabled), .mc a.mc-btn-texto:hover { color: var(--m-tinta); } }
.mc button.mc-btn-peligro { background: var(--mc-error); color: var(--m-sobre-estado); }
.mc button.mc-btn-peligro-texto { padding: 0 8px; color: var(--mc-error); }
.mc-btn-pequeno { min-height: 30px; padding: 0 12px; font-size: 13px; }
.mc-btn-icono { width: 36px; padding: 0; }
@media (pointer: coarse) {
  .mc-btn { min-height: 44px; }
  .mc-btn-pequeno { min-height: 36px; }
  .mc-btn-icono { width: 44px; }
  .mc-interruptor::before { content: ""; position: absolute; inset: -9px -1px; }
}
.mc-enlace { font-size: 13px; font-weight: 500; color: var(--m-tinta-2); text-decoration: none; white-space: nowrap; }
@media (hover: hover) { .mc button.mc-enlace:hover, .mc a.mc-enlace:hover { color: var(--m-acento); } }

/* Lista */
.mc-busca { flex-shrink: 0; margin: 12px 16px 2px; height: 40px; padding: 0 12px; display: flex; align-items: center; gap: 8px; border-radius: 12px; background: var(--m-superficie); color: var(--m-pista); }
.mc-busca:focus-within { box-shadow: 0 0 0 2px var(--m-acento); }
.mc-busca input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: none; }
.mc-busca input:focus-visible { outline: none; }
.mc-busca input::placeholder { color: var(--m-pista); }
.mc-busca kbd { font: inherit; font-size: 12px; color: var(--m-pista); }
.mc-filtros { flex-shrink: 0; display: flex; align-items: center; gap: 12px; padding: 6px 16px 8px; overflow-x: auto; scrollbar-width: none; }
.mc-filtros::-webkit-scrollbar { display: none; }
.mc-filtro { flex-shrink: 0; min-height: 32px; display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 500; color: var(--m-tinta-2); white-space: nowrap; }
@media (hover: hover) { .mc-filtro:hover { color: var(--m-tinta); } }
.mc-filtro span { color: var(--m-pista); font-weight: 400; }
.mc-filtro[aria-pressed="true"] { color: var(--m-acento); font-weight: 600; }
.mc-filtro[aria-pressed="true"] span { color: var(--m-acento); }
.mc-lista { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; position: relative; }
.mc-letra { position: absolute; left: 0; right: 0; height: 28px; padding: 8px 16px 0; font-size: 12px; font-weight: 600; color: var(--m-pista); }
.mc-clienta { position: absolute; left: 0; right: 0; height: 60px; padding: 0 16px; display: flex; align-items: center; gap: 12px; text-align: left; transition: background .15s var(--m-curva); }
@media (hover: hover) { .mc-clienta:hover { background: var(--m-superficie); } }
.mc-clienta[aria-current="true"] { background: var(--m-superficie); }
.mc-clienta[aria-current="true"]::before { content: ""; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 0 3px 3px 0; background: var(--m-acento); }
.mc-clienta-texto { flex: 1; min-width: 0; }
.mc-clienta-nombre { font-size: 15px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mc-clienta-sub { margin-top: 1px; font-size: 13px; color: var(--m-tinta-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mc-clienta-sub b { font-weight: 500; color: var(--mc-error); }
.mc-clienta-lado { flex-shrink: 0; max-width: 112px; text-align: right; font-size: 12px; color: var(--m-tinta-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* Al bajar por 300 nombres, lo que pide algo tiene que saltar sin leer la columna. */
.mc-clienta-lado[data-momento="le_toca"] { color: var(--m-tinta); font-weight: 500; }
.mc-clienta-lado[data-momento="se_va"] { color: var(--mc-aviso); font-weight: 500; }
.mc-avatar { flex-shrink: 0; border-radius: 50%; background: var(--mc-superficie-2); color: var(--m-tinta-2); display: grid; place-items: center; font-weight: 600; letter-spacing: 0; }
.mc-clienta[aria-current="true"] .mc-avatar { color: var(--m-tinta); }
@media (hover: hover) { .mc-clienta:hover .mc-avatar { color: var(--m-tinta); } }
.mc-pista { padding: 40px 24px; text-align: center; color: var(--m-tinta-2); font-size: 15px; }
.mc-pista-accion { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: -22px; padding: 0 24px 24px; }
.mc-esqueleto { height: 60px; padding: 0 16px; display: flex; align-items: center; gap: 12px; }
.mc-esqueleto i { display: block; border-radius: 6px; background: var(--m-superficie); }

/* Secciones de contenido */
.mc-contenido { padding: 28px 40px 80px; max-width: 1040px; margin: 0 auto; }
.mc-seccion { padding-top: 28px; scroll-margin-top: 8px; }
.mc-seccion-cabeza { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; min-height: 32px; padding-bottom: 8px; border-bottom: 1px solid var(--m-linea); }
.mc-seccion-cabeza h2 { font-size: 17px; font-weight: 600; letter-spacing: -.015em; }
.mc-seccion-cabeza small { margin-left: 6px; font-size: 13px; font-weight: 400; color: var(--m-tinta-2); letter-spacing: -.01em; }
.mc-seccion-acciones { display: flex; align-items: center; gap: 12px; flex-shrink: 0; }

/* Fila: etiqueta a la izquierda, valor o control a la derecha, linea fina debajo */
.mc-fila { width: 100%; min-height: 44px; padding: 10px 0; display: flex; align-items: flex-start; gap: 16px; border-bottom: 1px solid var(--m-linea); text-align: left; }
.mc-fila-etiqueta { flex: 0 0 104px; color: var(--m-tinta-2); font-size: 15px; }
.mc-fila-valor { flex: 1; min-width: 0; font-size: 15px; overflow-wrap: anywhere; }
.mc-fila-valor small { display: block; margin-top: 1px; font-size: 13px; color: var(--m-tinta-2); }
.mc-fila-accion { flex-shrink: 0; align-self: center; }
button.mc-fila { transition: opacity .15s var(--m-curva); }
@media (hover: hover) { button.mc-fila:hover .mc-fila-valor { color: var(--m-acento); } }
@media (hover: hover) { button.mc-fila:hover .mc-fila-valor small { color: var(--m-tinta-2); } }
.mc-sinlinea { border-bottom: 0; }
.mc-apagado { color: var(--m-pista); }
.mc-segundo { color: var(--m-tinta-2); }

/* Avisos */
.mc-banda { padding: 12px 16px; border-radius: 12px; font-size: 15px; font-weight: 500; }
.mc-banda small { display: block; font-size: 13px; font-weight: 400; margin-top: 1px; color: inherit; }
.mc-banda-error, .mc-banda-error small { background: var(--mc-error); color: var(--m-sobre-estado); }
.mc-banda-aviso { background: rgb(var(--m-aviso-rgb) / .1); color: var(--mc-aviso); }
.mc-banda-bien { background: rgb(var(--m-bien-rgb) / .1); color: var(--mc-bien); }
.mc-banda-neutra { background: var(--m-superficie); color: var(--m-tinta); }
.mc-banda button.mc-enlace { color: inherit; text-decoration: underline; }
.mc-texto-error { color: var(--mc-error); font-size: 13px; }
.mc-texto-bien { color: var(--mc-bien); font-size: 13px; }

/* Hoja: panel lateral en escritorio, desde abajo en movil */
.mc-velo { position: fixed; inset: 0; z-index: 1200; background: var(--m-velo-suave); animation: mcAparece .24s var(--m-curva); }
.mc-hoja { position: fixed; z-index: 1201; top: 0; right: 0; bottom: 0; width: 460px; max-width: 100vw; display: flex; flex-direction: column; background: var(--m-fondo); box-shadow: var(--m-flota); animation: mcEntraLado .24s var(--m-curva); }
.mc-hoja-ancha { width: 620px; }
.mc-hoja-cabeza { flex-shrink: 0; min-height: 60px; padding: 14px 16px 10px 24px; display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.mc-hoja-cabeza h2 { font-size: 21px; font-weight: 600; letter-spacing: -.015em; line-height: 1.25; }
.mc-hoja-cuerpo { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 24px 24px; -webkit-overflow-scrolling: touch; }
.mc-hoja-pie { flex-shrink: 0; padding: 12px 24px calc(14px + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; justify-content: flex-end; gap: 8px; border-top: 1px solid var(--m-linea); }
.mc-hoja-pie .mc-empuja { margin-right: auto; }
@media (max-width: 767px) {
  .mc-hoja, .mc-hoja-ancha { top: auto; left: 0; right: 0; width: 100%; max-height: calc(92vh / var(--mecha-zoom, 1)); border-radius: 18px 18px 0 0; animation: mcEntraAbajo .24s var(--m-curva); }
  .mc-hoja-cabeza { padding-left: 16px; }
  .mc-hoja-cuerpo { padding-left: 16px; padding-right: 16px; }
  .mc-hoja-pie { padding-left: 16px; padding-right: 16px; }
}
@keyframes mcAparece { from { opacity: 0; } to { opacity: 1; } }
@keyframes mcEntraLado { from { transform: translateX(24px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes mcEntraAbajo { from { transform: translateY(32px); opacity: 0; } to { transform: none; opacity: 1; } }

/* Campos */
.mc-campo { display: block; margin-top: 16px; }
.mc-campo > span, .mc-etiqueta { display: block; margin-bottom: 6px; font-size: 13px; font-weight: 500; color: var(--m-tinta-2); }
.mc-campo > small { display: block; margin-top: 5px; font-size: 13px; color: var(--m-tinta-2); }
.mc-entrada { width: 100%; min-height: 44px; padding: 10px 12px; border: 0; border-radius: 12px; background: var(--m-superficie); outline: 0; font-size: 15px; }
/* WebScrollbarStyles pone los input transparentes con !important. */
input.mc-entrada, textarea.mc-entrada { background: var(--m-superficie) !important; }
.mc-entrada:focus { box-shadow: 0 0 0 2px var(--m-acento); }
.mc-entrada:focus-visible { outline: none; }
.mc-entrada::placeholder { color: var(--m-pista); }
textarea.mc-entrada { display: block; resize: vertical; line-height: 1.45; }
@media (pointer: coarse) { textarea.mc-entrada { resize: none; } }
select.mc-entrada { appearance: none; -webkit-appearance: none; padding-right: 32px; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' fill='none' stroke='%236e6e73' stroke-width='1.6'%3E%3Cpath d='m1 1.5 5 5 5-5'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 12px center; }
.mc-dos-campos { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.mc-opciones { display: flex; flex-wrap: wrap; gap: 6px; }
.mc-opcion { min-height: 34px; padding: 0 12px; border-radius: 980px; background: var(--m-superficie); font-size: 13px; font-weight: 500; color: var(--m-tinta); }
@media (hover: hover) { .mc-opcion:hover { background: var(--m-superficie-2); } }
.mc-opcion[aria-pressed="true"] { background: var(--m-tinta); color: var(--m-sobre-tinta); }
.mc-pliegue { margin-top: 18px; }
.mc-pliegue > summary { list-style: none; cursor: pointer; font-size: 13px; font-weight: 500; color: var(--m-tinta-2); min-height: 32px; display: flex; align-items: center; gap: 6px; }
.mc-pliegue > summary::-webkit-details-marker { display: none; }
.mc-pliegue > summary::after { content: "+"; font-size: 15px; color: var(--m-pista); }
.mc-pliegue[open] > summary::after { content: "–"; }
@media (pointer: coarse) { .mc-pliegue > summary, .mc-hoja .mc-opcion { min-height: 44px; } }
@media (hover: hover) { .mc-pliegue > summary:hover { color: var(--m-tinta); } }

/* PhoneInput trae sus propios estilos en linea: aqui se igualan a los demas campos. */
.mc-telefono input, .mc-telefono button { background: var(--m-superficie) !important; border: 0 !important; border-radius: 12px !important; }

/* Interruptor */
.mc-interruptor { position: relative; flex-shrink: 0; width: 42px; height: 26px; border-radius: 13px; background: var(--m-linea-2); transition: background .15s var(--m-curva); }
.mc-interruptor::after { content: ""; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.2); transition: transform .15s var(--m-curva); }
.mc-interruptor[aria-checked="true"] { background: var(--m-tinta); }
.mc-interruptor[aria-checked="true"]::after { transform: translateX(16px); }

/* Menu */
.mc-menu-caja { position: relative; display: inline-flex; }
.mc-menu { position: absolute; z-index: 30; right: 0; top: calc(100% + 6px); min-width: 228px; padding: 6px; border-radius: 14px; background: var(--m-fondo); box-shadow: var(--m-flota), 0 0 0 1px var(--m-linea); display: flex; flex-direction: column; animation: mcAparece .15s var(--m-curva); }
.mc-menu button { min-height: 36px; padding: 0 10px; border-radius: 8px; font-size: 15px; text-align: left; white-space: nowrap; }
@media (hover: hover) { .mc-menu button:hover { background: var(--m-superficie); } }
.mc-menu button.peligro { color: var(--mc-error); }
.mc-menu hr { width: 100%; height: 1px; border: 0; background: var(--m-linea); margin: 6px 0; }

/* Aviso flotante */
.mc-tostada { position: fixed; z-index: 1300; left: 50%; bottom: 28px; transform: translateX(-50%); width: max-content; max-width: calc(100vw - 32px); padding: 10px 16px; display: flex; align-items: center; gap: 14px; border-radius: 12px; background: var(--m-tinta); color: var(--m-sobre-tinta); font-size: 15px; box-shadow: var(--m-flota); animation: mcAparece .15s var(--m-curva); }
.mc-tostada button { color: var(--m-sobre-tinta); font-weight: 600; }
/* La raiz pinta todo de tinta (app/_layout.tsx) y el aviso va del reves: sin esto, sus letras no se ven. */
.mc-tostada span { color: inherit; }
@media (max-width: 767px) { .mc-tostada { bottom: calc(84px + env(safe-area-inset-bottom, 0px)); } }

/* Para hoy */
.mc-hoy-titulo { font-size: 28px; font-weight: 600; letter-spacing: -.02em; }
.mc-hoy-sub { margin-top: 2px; color: var(--m-tinta-2); }
.mc-recordar { min-height: 60px; padding: 8px 0; display: flex; align-items: center; gap: 12px; border-bottom: 1px solid var(--m-linea); }
.mc-recordar-texto { flex: 1; min-width: 0; text-align: left; }
.mc-recordar-texto strong { display: block; font-size: 15px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mc-recordar-texto span { display: block; font-size: 13px; color: var(--m-tinta-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@media (hover: hover) { .mc button.mc-recordar-texto:hover strong { color: var(--m-acento); } }
.mc-recordar-acciones { flex-shrink: 0; display: flex; align-items: center; gap: 2px; }
.mc-entrada-hoy { flex-shrink: 0; margin: 2px 16px 6px; padding: 10px 12px; width: calc(100% - 32px); display: flex; align-items: center; justify-content: space-between; gap: 8px; border-radius: 12px; background: var(--m-superficie); font-size: 15px; font-weight: 500; text-align: left; }
.mc-entrada-hoy span { color: var(--m-acento); }
@media (max-width: 767px) {
  .mc-recordar { flex-wrap: wrap; padding: 10px 0; gap: 4px 12px; }
  .mc-recordar-texto { flex-basis: 100%; }
  .mc-recordar-texto span { white-space: normal; }
  .mc-recordar-acciones { margin-left: auto; }
  .mc-contenido { padding: 16px 16px 112px; }
  .mc-hoy-titulo { font-size: 21px; }
  .mc-fila-etiqueta { flex-basis: 84px; }
}

/* Ficha */
.mc-ficha-cabeza { display: flex; align-items: center; gap: 16px; }
.mc-ficha-nombre { flex: 1; min-width: 0; }
.mc-ficha-nombre h1 { font-size: 28px; font-weight: 600; letter-spacing: -.02em; line-height: 1.15; overflow-wrap: anywhere; }
.mc-ficha-nombre p { margin-top: 3px; color: var(--m-tinta-2); font-size: 15px; }
.mc-ficha-acciones { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 16px; }
@media (max-width: 767px) {
  /* En el telefono la accion principal va sola y las demas se reparten la fila de debajo. */
  .mc-ficha-acciones > .mc-btn-primario { flex: 1 0 100%; }
  .mc-ficha-acciones > .mc-btn-secundario { flex: 1 1 0; }
}
.mc-ficha-rejilla { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 0 48px; align-items: start; }
.mc-ficha-col { min-width: 0; }
/* En una columna las secciones se reordenan: las notas pesan mas que los mensajes. */
@media (max-width: 1279px) {
  .mc-ficha-rejilla { display: flex; flex-direction: column; align-items: stretch; }
  .mc-ficha-col { display: contents; }
  .mc-orden-1 { order: 1; } .mc-orden-2 { order: 2; } .mc-orden-3 { order: 3; } .mc-orden-4 { order: 4; } .mc-orden-5 { order: 5; }
}
.mc-volver { min-height: 44px; display: inline-flex; align-items: center; gap: 2px; color: var(--m-tinta-2); font-size: 15px; margin: -6px 0 6px -6px; }
.mc-etiquetas { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.mc-etiqueta-item { display: inline-flex; align-items: center; gap: 6px; min-height: 26px; padding: 0 10px; border-radius: 980px; background: var(--m-superficie); font-size: 13px; }
.mc-etiqueta-item button { color: var(--m-pista); font-size: 15px; line-height: 1; }
@media (hover: hover) { .mc-etiqueta-item button:hover { color: var(--m-tinta); } }

/* Objetos reales: una formula, un bono */
.mc-objeto { margin-top: 12px; padding: 16px; border-radius: 18px; background: var(--m-superficie); }
.mc-objeto-cabeza { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.mc-objeto h3 { font-size: 15px; font-weight: 600; }
.mc-mezcla { margin-top: 8px; font-size: 21px; font-weight: 600; letter-spacing: -.015em; font-variant-numeric: tabular-nums; line-height: 1.3; overflow-wrap: anywhere; }
.mc-datos { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 2px 16px; font-size: 13px; color: var(--m-tinta-2); }
.mc-datos b { font-weight: 500; color: var(--m-tinta); }
.mc-objeto-acciones { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 4px 14px; }

/* Historial */
.mc-visita { width: 100%; min-height: 52px; padding: 8px 0; display: flex; align-items: center; gap: 12px; border-bottom: 1px solid var(--m-linea); text-align: left; }
.mc-visita-fecha { flex: 0 0 72px; font-size: 13px; color: var(--m-tinta-2); font-variant-numeric: tabular-nums; }
.mc-visita-texto { flex: 1; min-width: 0; }
.mc-visita-texto strong { display: block; font-size: 15px; font-weight: 500; }
.mc-visita-texto span { display: block; font-size: 13px; color: var(--m-tinta-2); }
.mc-visita-importe { flex-shrink: 0; font-size: 15px; font-variant-numeric: tabular-nums; }
@media (hover: hover) { button.mc-visita:hover .mc-visita-texto strong { color: var(--m-acento); } }
.mc-visita-perdida .mc-visita-texto strong { font-weight: 400; color: var(--m-tinta-2); text-decoration: line-through; }
.mc-visita-detalle { padding: 2px 0 14px 84px; border-bottom: 1px solid var(--m-linea); font-size: 13px; color: var(--m-tinta-2); }
.mc-visita-detalle p + p { margin-top: 4px; }

/* Fotos */
.mc-fotos { margin-top: 12px; display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 8px; }
.mc-foto { position: relative; aspect-ratio: 1 / 1; border-radius: 12px; overflow: hidden; background: var(--m-superficie); display: block; width: 100%; }
.mc-foto img { width: 100%; height: 100%; object-fit: cover; display: block; }
.mc-foto-mas { display: grid; place-items: center; color: var(--m-tinta-2); font-size: 21px; }
@media (hover: hover) { .mc-foto-mas:hover { background: var(--m-superficie-2); color: var(--m-tinta); } }
.mc-visor { position: fixed; inset: 0; z-index: 1250; background: rgba(0,0,0,.86); display: grid; place-items: center; padding: 24px; }
.mc-visor img { max-width: 100%; max-height: calc(86vh / var(--mecha-zoom, 1)); border-radius: 12px; }
.mc-visor-acciones { position: fixed; top: 16px; right: 16px; display: flex; gap: 8px; }

/* Sesiones de un bono: por forma, relleno gastado y contorno disponible */
.mc-sesiones { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
.mc-sesiones i { width: 11px; height: 11px; border-radius: 50%; border: 1.5px solid var(--m-tinta-3); }
.mc-sesiones i.hecha { background: var(--m-tinta); border-color: var(--m-tinta); }

/* Mensajes */
.mc-hilos { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; }
.mc-hilo { width: 100%; min-height: 64px; padding: 10px 16px; display: flex; align-items: flex-start; gap: 10px; text-align: left; transition: background .15s var(--m-curva); position: relative; }
@media (hover: hover) { .mc-hilo:hover { background: var(--m-superficie); } }
.mc-hilo[aria-current="true"] { background: var(--m-superficie); }
.mc-hilo[aria-current="true"]::before { content: ""; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 0 3px 3px 0; background: var(--m-acento); }
.mc-hilo-punto { flex: 0 0 8px; width: 8px; height: 8px; margin-top: 7px; border-radius: 50%; }
.mc-hilo-punto.sinleer { background: var(--m-acento); }
.mc-hilo-texto { flex: 1; min-width: 0; }
.mc-hilo-linea { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.mc-hilo-linea strong { font-size: 15px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mc-hilo-linea small { flex-shrink: 0; font-size: 12px; color: var(--m-tinta-2); }
.mc-hilo-texto p { margin-top: 1px; font-size: 13px; color: var(--m-tinta-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mc-conversacion { height: 100%; display: flex; flex-direction: column; min-height: 0; }
.mc-conversacion-cabeza { flex-shrink: 0; padding: 16px 24px 12px; display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; border-bottom: 1px solid var(--m-linea); }
.mc-conversacion-cabeza h2 { font-size: 21px; font-weight: 600; letter-spacing: -.015em; }
.mc-conversacion-cabeza p { margin-top: 2px; font-size: 13px; color: var(--m-tinta-2); overflow-wrap: anywhere; }
.mc-trozo { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom; white-space: pre; }
.mc-conversacion-acciones { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
.mc-burbujas { flex: 1; min-height: 0; overflow-y: auto; padding: 20px 24px; display: flex; flex-direction: column; gap: 10px; }
.mc-burbuja { max-width: min(78%, 560px); padding: 9px 13px; border-radius: 18px; font-size: 15px; line-height: 1.4; white-space: pre-wrap; overflow-wrap: anywhere; }
.mc-burbuja-suya { align-self: flex-start; background: var(--m-superficie); }
.mc-burbuja-nuestra { align-self: flex-end; background: var(--m-tinta); color: var(--m-sobre-tinta); }
.mc-burbuja-pie { font-size: 12px; color: var(--m-tinta-2); margin-top: -6px; }
.mc-burbuja-pie.nuestro { align-self: flex-end; }
.mc-burbuja-tipo { display: block; font-size: 12px; font-weight: 600; margin-bottom: 2px; color: var(--m-tinta-2); }
.mc-responder { flex-shrink: 0; padding: 12px 24px calc(16px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--m-linea); }
.mc-responder-fila { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
@media (max-width: 767px) {
  /* Las acciones suben a la linea de volver para que el nombre y el contacto tengan todo el ancho. */
  .mc-conversacion-cabeza { position: relative; padding: 12px 16px; }
  .mc-conversacion-acciones { position: absolute; top: 8px; right: 16px; }
  .mc-burbujas { padding: 16px; }
  .mc-responder { padding: 10px 16px 16px; }
}

/* Paginas de lectura: campanas y resenas */
.mc-pagina { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; }
.mc-pagina-dentro { max-width: 860px; margin: 0 auto; padding: 8px 24px 96px; }
.mc-pagina-cabeza { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; padding-top: 32px; }
.mc-pagina-cabeza h1 { font-size: 28px; font-weight: 600; letter-spacing: -.02em; line-height: 1.15; }
.mc-pagina-cabeza p { margin-top: 3px; color: var(--m-tinta-2); }
.mc-cifra { font-size: 28px; font-weight: 600; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.mc-estrellas { letter-spacing: 1px; color: var(--m-tinta); font-size: 13px; }
.mc-estrellas i { font-style: normal; color: var(--m-linea-3); }
.mc-resena { display: flex; gap: 16px; padding: 16px 0; border-bottom: 1px solid var(--m-linea); }
/* La nota, en columna: se baja por ella y una baja salta sin leer nada. */
.mc-resena-nota { flex-shrink: 0; width: 72px; }
.mc-resena-nota b { display: block; font-size: 28px; line-height: 1.1; font-weight: 600; letter-spacing: -.022em; font-variant-numeric: tabular-nums; color: var(--m-tinta); }
.mc-resena[data-baja="si"] .mc-resena-nota b { color: var(--mc-aviso); }
.mc-resena-cuerpo { flex: 1; min-width: 0; }
@media (max-width: 767px) {
  .mc-resena { flex-direction: column; gap: 4px; }
  .mc-resena-nota { width: auto; display: flex; align-items: baseline; gap: 8px; }
}
.mc-resena-linea { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.mc-resena-linea strong { font-size: 15px; font-weight: 500; }
.mc-resena-linea small { flex-shrink: 0; font-size: 13px; color: var(--m-tinta-2); }
.mc-resena p { margin-top: 4px; font-size: 15px; line-height: 1.45; }
.mc-resena-acciones { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: center; }
/* Con raton, las acciones salen al pasar por encima: la lista se lee, no se opera. Encima de la
   ultima linea y no debajo, para no reservar en cada fila un hueco que casi nunca se usa. Las bajas
   se quedan con las suyas a la vista: esas si hay que contestarlas. */
@media (hover: hover) {
  .mc-resena { position: relative; }
  .mc-resena:not([data-baja="si"]) .mc-resena-acciones { position: absolute; right: 0; bottom: 12px; margin: 0; padding-left: 16px; background: var(--m-fondo); opacity: 0; transition: opacity .15s var(--m-curva); }
  .mc-resena:hover .mc-resena-acciones, .mc-resena:focus-within .mc-resena-acciones { opacity: 1 !important; }
}
.mc-oculta { opacity: .55; }
.mc-barra-media { position: relative; flex: 1; height: 4px; border-radius: 2px; background: var(--mc-superficie-2); overflow: hidden; }
.mc-barra-media i { position: absolute; inset: 0 auto 0 0; background: var(--m-tinta); border-radius: 2px; }
.mc-burbuja-previa { padding: 10px 13px; border-radius: 18px 18px 18px 4px; background: var(--m-superficie); font-size: 15px; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 767px) {
  .mc-pagina-dentro { padding: 0 16px 112px; }
  .mc-pagina-cabeza { padding-top: 16px; }
  .mc-pagina-cabeza h1 { font-size: 21px; }
}
`;
