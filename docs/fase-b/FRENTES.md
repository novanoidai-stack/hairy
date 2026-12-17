# Frentes de la Fase B

Encargo íntegro de Carlos: `/home/carketes/Dev/NovanoidAI/Hairy/informes/FASE-B-ENCARGO-2026-11-06.md`.
Lenguaje visual y arquitectura: `docs/fase-b/LENGUAJE.md`. Léelos enteros antes de tocar nada.

## Reglas de todos los frentes

**Producción.** La base de datos es la de producción y hay un salón real usándola. No hay staging.

- Nunca apliques SQL de escritura, migraciones ni `supabase db push`. Nunca despliegues edge functions.
- Si necesitas un cambio de BD, escribe la migración en `supabase/migrations/` (nombre con
  `date +%Y%m%d%H%M%S`), sigue la skill `.agents/skills/migracion-bd-segura/SKILL.md` y menciónala
  en tu informe: la revisa, la ensaya y la aplica la guía.
- Nunca hagas `git push`. Nunca toques `master`. Trabaja solo en tu worktree y en tu rama.
- Nunca envíes mensajes reales. Prueba solo sobre la demo (`demo_salon_001`), que se regenera sola.
- No escribas contraseñas ni claves en ningún fichero.

**Producto.**

- Ninguna capacidad se pierde en silencio. Si fusionas o quitas algo, dilo en tu informe y por qué.
  Si algo está hecho pero mal pensado, repiénsalo y rehazlo: no te limites a cambiar colores.
- Las rutas no cambian de URL. Los permisos por rol (`can`) y por plan (`incluyePlan`) se mantienen.
- La lógica de disponibilidad, solapes, fases, cobros y permisos no se reescribe a ojo: si la
  tocas, primero sácala a funciones puras con tests.
- Promete solo lo que el producto hace hoy. Lee las reglas de textos de `LENGUAJE.md`.
- Comentarios en español, sin acentos en el código si el fichero no los usa, explicando el porqué.

**Comprobar.** No des nada por bueno sin mirarlo.

- `npx tsc --noEmit` limpio.
- `npm run -s vigilar:test` sin fallos nuevos. Si cambias lo que ancla un vigilante, actualiza el
  vigilante o su test, sin debilitarlo.
- Míralo con tus ojos, en 1440 y en 390 de ancho. Compila y captura:

  ```bash
  npx expo export -p web --output-dir web/app && node scripts/postbuild-web.mjs
  PORT=<tu puerto> nohup node scripts/serve-web.mjs > /tmp/serve-<frente>.log 2>&1 &
  node scripts/capturar-pantallas.mjs /tmp/capturas-<frente> <tu puerto> [--movil] [ruta ...]
  ```

  Abre los PNG con la herramienta Read y corrige lo que no esté a la altura. Para interacciones
  (abrir una cita, arrastrar), escribe tu propio script de Playwright sobre el de capturas.
- Si te quedas sin ideas, compara con la web de Wclips: `~/Dev/Primo/BrutoCut/brutocut/web`.

**Entrega.** Commits pequeños en tu rama, con el mensaje en español. El último mensaje a la guía
es un informe breve: qué ha cambiado, qué hay nuevo, qué has fusionado o quitado, qué migraciones
propones, qué decisiones debe tomar Carlos y qué ha quedado sin hacer. Las capturas finales, en
`/tmp/capturas-<frente>/`.

## Frente Agenda

Propietario de: `components/agenda/AgendaCalendar.web.tsx` y lo que dibuja la rejilla,
`app/(tabs)/index*`, `citas.web.tsx`, `lista-espera.web.tsx`, `components/cola/`.

Es el corazón de Mecha: lo que un salón mira 200 veces al día. Hoy es una función de 7.000 líneas.

- Lienzo blanco a sangre. Una sola fila arriba: `‹ Viernes 6 › Hoy`, `Día Semana Mes`, filtros
  recogidos y `Nueva cita`. Fuera chapas, porcentajes y columnas pastel.
- Cabecera de profesional fija: avatar pequeño y nombre. Al pulsarla, foco en esa persona.
- Tiempo: horas en el margen, línea fina en las medias. La línea de «ahora» es el acento.
- Densidad ajustable (compacta, normal, amplia), que se recuerda. Scroll horizontal con la columna
  de horas fija si no caben los profesionales.
- Cita por forma: tabla de `LENGUAJE.md`. El contenido se adapta a la altura: en 15 minutos, solo
  el nombre; en una hora, nombre, servicio y lo que importe.
- Reposo: rayas finas. La cita que cabe dentro se ve dentro. Es la firma visual de Mecha: tiene que
  ser preciosa y entenderse sin explicación. Encadenadas: una línea fina que las une.
- Horas cerradas, bloqueos, ausencias y festivos: distinguibles, sin ruido.
- Arrastrar para mover y estirar para cambiar duración, con fantasma, rechazo claro si no cabe y
  deshacer.
- Teclado: `N` nueva, `T` hoy, flechas para los días, `D S M` para la vista.
- Móvil: que sea igual de buena, no una versión encogida.

Saca el cálculo de la rejilla (posiciones, solapes, carriles, reposos) a funciones puras en
`lib/agenda/` con tests. Cubre los casos límite y déjalos en los tests: solape forzado, dos citas
en el mismo reposo, cita que cruza el cierre, duración cero, 5 minutos, 12 profesionales, profesional
sin horario, día cerrado, cambio de hora, cita de grupo, cadena entre profesionales, cancelada
visible, no vino, cobrada, señal pendiente, lista de espera, cola del día.

## Frente Cita

Propietario de: `components/agenda/modals/*`, `FasesCitaPanel.web.tsx` y lo relacionado con abrir,
crear y bloquear.

`DetalleCitaModal` tiene 7.277 líneas y `NewCitaModal`, 4.819. Es donde más se nota la complejidad.

- **Inspector.** Abrir una cita no tapa la agenda: panel lateral de unos 420 px; en móvil, hoja. Arriba,
  clienta, servicio y hora. Si tiene alergias, se ve antes que nada.
- **Una acción principal que cambia con el estado:** Confirmar → Ha llegado → Cobrar 45 €. Lo demás
  (mover, repetir, cancelar, no vino) a un gesto. Lo avanzado, plegado por secciones: servicios y
  fases, ficha, fórmula de color, señal y pagos, historial.
- **Crear.** Pulsas un hueco y escribes. Un compositor junto al hueco: quién (autocompletar, recientes,
  crear en el sitio), qué (servicios con duración y precio), cuándo y con quién ya vienen del hueco.
  Intro guarda. Una cita normal en tres gestos. Lo raro, plegado.
- **Bloquear.** El mismo compositor, otra pestaña. Una sola forma de poner bloqueos.
- Mantén todo lo que hace hoy: fases, encadenados, grupos, recursos, señales, recordatorios, bonos,
  extras, propuestas de cambio.

## Frente Web

Propietario de: `web/index.html`, `web/assets/`, logos y favicon, `web/acceso.html`, `web/demo.html`,
`web/reservar.html`, `web/salones.html`, `web/salon.html`, legales, plantillas de `scripts/seo/`, y los
vigilantes y tests anclados a la landing (`precios`, `planes`, `referidos`, `claims-*`, `pilar1`).

Rehaz la landing desde cero. No es un retoque: cambio de esquema completo.

- Estudia `~/Dev/Primo/BrutoCut/brutocut/web` (`index.html`, `estilo.css`, `web.js`, `ENCARGO.md`).
  Mismo nivel, identidad propia. Secciones que alternan negro y `#F5F5F7`, un solo acento.
- El héroe: «Mecha» enorme, una frase, un botón. Debajo, la agenda.
- El producto se explica solo con **escenas ligadas al scroll, hechas con HTML real, no con capturas**:
  un tinte se parte en activo, reposo y activo; en el reposo cae otra cita. Son las 23:40, una clienta
  escribe, Mecha contesta y la cita aparece en la agenda. Una clienta reserva sola desde el móvil.
- Una idea por sección. Pocas palabras. Precios, cambio desde otro programa en 10 minutos y dudas.
- Conserva lo que hace vender: 30 días gratis, sin tarjeta, sin permanencia. Datos exactos de precios
  en `lib/planes.ts`, con la skill `.agents/skills/precios-y-planes/SKILL.md`.
- Sin scripts en línea. Rendimiento impecable. Móvil tan cuidado como escritorio.
- Después, `acceso.html` (entrar y crear cuenta) y la demo con el mismo lenguaje. La demo tiene tres
  recorridos guiados: simplifícalos o quítalos si la landing ya explica el producto.

## Frente Portal

Propietario de: `app/r/`, `components/portal/`, `app/cita/`, `app/pago/`, `app/pagar/`, `app/presupuesto/`,
`app/resena/`, `app/contacto/`, `lib/reservaPublica.ts`.

Lo que ve la clienta. Tiene que parecer de una gran marca aunque el salón sea pequeño.

- Una pregunta cada vez, con letra grande: qué quieres, con quién (opcional), cuándo, quién eres, listo.
- El salón es el protagonista, Mecha desaparece. Su logo y su color de acento (`negocio_portal`).
- Disponibilidad al instante, sin pantallas intermedias. Confirmación que se puede guardar y gestionar.
- Pensado para el móvil y para entrar desde Instagram o WhatsApp. Debe cargar sin el JavaScript de la
  app: mide el peso y redúcelo (H-8.2: hoy son 5,2 MB). Si hace falta, sácalo a una página estática
  en `web/` con su propio JS, llamando a las mismas RPC públicas.
- Mantén reservas múltiples, extras, encadenados, lista de espera, señal, captcha y consentimientos.
- Casos: sin huecos, salón cerrado, enlace roto, doble reserva, error de red, teléfono mal escrito.

## Frente Inicio

Propietario de: `components/onboarding/`, `components/chispa/Coach*`, `TourLauncher*`, `ProximaAccion*`,
`lib/hooks/useOnboardingStatus*`, `lib/tours.ts`, `lib/coachGuias.ts`, `app/(tabs)/ayuda.web.tsx`.

Para Carlos, lo más importante de todo. De la cuenta recién creada a la primera cita real en menos de
cinco minutos.

- Pantalla completa, una pregunta cada vez: cómo se llama tu salón (busca en `salones_externos` y
  rellena dirección y teléfono), quién trabaja, qué haces y cuánto cobras, cuándo abres, tus clientas.
- La IA hace el trabajo pesado: sube una foto de tu carta o tu agenda (`migracion-magica`, `importadorIA`)
  y sale lista para revisar. Sin nada que subir, plantillas por tipo de salón.
- Al terminar: tu agenda, tu enlace de reservas y una lista corta de lo que falta, que desaparece sola.
- Sustituye tours y marcas de coach por ayuda en el sitio donde se necesita. Quita lo que sobre.

## Frente Ajustes

Propietario de: `app/(tabs)/configuracion.web.tsx`, `components/config/`, `components/ui/SettingsAtoms.tsx`,
`components/ui/DesignComponents.tsx`.

17 pestañas y 6.600 líneas. La potencia se queda; lo que cambia es cómo se encuentra.

- Una sola página con buscador que entiende lo que quieres («quiero cobrar señal»). Pocos grupos claros:
  tu salón, agenda y servicios, reservas y pagos, mensajes, equipo y accesos, tu cuenta.
- Cada ajuste explica para qué sirve en una línea y muestra el efecto. Valores por defecto sensatos.
- Revisa ajuste por ajuste: quita lo anticuado, fusiona duplicados, y lo que nadie debería tocar, fuera.
  Haz inventario de cada ajuste y su uso real en el código.
- Reescribe `SettingsAtoms` con el nuevo lenguaje: lo usan muchas pantallas.

## Frente Clientes

Propietario de: `app/(tabs)/clientes.web.tsx`, `components/clientes/`, `bandeja.web.tsx`, `campanas.web.tsx`,
`resenas.web.tsx`, `components/campanas/`.

- Lista limpia que se busca bien (arregla H-2.6: un teléfono con espacios tiene que encontrarse). Ficha que
  se lee de un vistazo: quién es, cuándo vino, qué se hace, qué gasta, si avisa o falla.
- Fórmula de color, alergias, fotos, bonos, consentimientos y mensajes en un solo sitio.
- Mensajes dentro de Clientes. Campañas y reseñas simples: qué ha pasado y qué hacer.
- Supresión y exportación RGPD visibles y claras.

## Frente Números

Propietario de: `app/(tabs)/caja.web.tsx`, `components/pos/`, `presupuestos.web.tsx`, `informes.web.tsx`,
`components/informes/`, `components/charts/`, `equipo.web.tsx`, `components/equipo/`, `mi-jornada.web.tsx`,
`components/jornada/`, `inventario.web.tsx`.

- Caja: cobrar en dos toques, arqueo sin pensar, y lo importante del día arriba.
- Informes: una lectura del negocio, no un muro de 15 KPI. Lo que ha pasado, por qué y qué hacer. Piensa qué
  querría saber un dueño que hoy no se registra, y propón registrarlo.
- Equipo, jornada y stock con el mismo lenguaje. Avisos de cobro fallido (H-11.4) dentro de la app.
