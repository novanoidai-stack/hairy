# Lenguaje de Mecha

Fuente de verdad del rework. Lo que no esté aquí se decide con esta pregunta: **¿esto hace que el
salón entienda antes qué pasa y qué tiene que hacer?** Si no, sobra.

Referencia: la web de Wclips (`~/Dev/Primo/BrutoCut/brutocut/web`). Mecha habla ese idioma con
identidad propia: negro, blanco, aire, tipografía grande y el producto como protagonista.

## Principios

1. **El producto se explica solo.** Se enseña, no se describe. Una agenda de verdad dice más que
   tres párrafos.
2. **Una idea por sección y una decisión por pantalla.**
3. **El color significa algo.** Neutros y un acento, que marca la acción principal, el «ahora» y lo
   seleccionado. Desde el 22 dic 2026 («más intuitivo que bonito») hay tres usos más, y ninguno es
   decorar: **qué se le hace** a cada cita en la agenda (abajo), **el estado** en las listas (pastilla
   de `EstadoCita`) y **si una variación es buena o mala** (verde o rojo, y quien la pinta dice cuál:
   más gastos es malo).
4. **Jerarquía con tamaño y aire, no con cajas.** Una tarjeta solo existe si es un objeto real: una
   cita, un cobro. Para agrupar basta el espacio y una línea fina.
5. **El estado se ve por la forma** (relleno, contorno, rayas), para no depender del color.
6. **Lo común a la vista, lo avanzado a un gesto.** Toda la potencia sigue ahí, pero aparece cuando
   hace falta. El salón puede configurarlo todo; nadie tiene que verlo todo.
7. **Una sola forma de hacer cada cosa.** Si dos funciones hacen casi lo mismo, se fusionan.
8. **Rápido.** Cualquier acción frecuente en dos toques y sin esperar.

## Prohibido, porque parece hecho por IA

- Degradados en texto o en botones. Palabras resaltadas en otro color.
- *Eyebrows*: texto pequeño en mayúsculas encima de un título.
- El esquema título + subtítulo + tres tarjetas con icono.
- Brillos, resplandores, sombras de color, cristal exagerado, bordes de neón.
- Emojis, iconos decorativos, listas con ✓ de colores, iconos dentro de cuadraditos de color.
- Etiquetas «IA», chispas ✨ y destellos. La IA se nota porque resuelve, no porque se anuncie.
- Tipografías serif de adorno. Cursivas de énfasis.
- Exclamaciones y marketing hinchado: «revoluciona», «potencia», «increíble», «el mejor».
- Animaciones llamativas. Rebotes.
- Una tarjeta con borde para cada dato. Filas de cinco KPI iguales.

## Color

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| Fondo | `#FFFFFF` | `#000000` | Lienzo |
| Superficie | `#F5F5F7` | `#161617` | Lo que se separa del lienzo |
| Tinta | `#1D1D1F` | `#F5F5F7` | Texto principal |
| Tinta 2 | `#6E6E73` | `#86868B` | Texto secundario |
| Tinta 3 | `#86868B` | `#6E6E73` | Pistas, solo en tamaño grande o sin valor crítico |
| Línea | `rgba(0,0,0,.08)` | `rgba(255,255,255,.14)` | Separadores |
| **Acento** | `#D83A00` | `#FF6A2B` | Acción principal, ahora, seleccionado |
| Bien | `#1E7F4F` | `#30D158` | Solo confirmaciones |
| Aviso | `#B25000` | `#FF9F0A` | Solo avisos |
| Error | `#D70015` | `#FF453A` | Solo errores |

`#D83A00` sobre blanco da 4,6:1: pasa AA con texto blanco encima.

### Tema

Automático, Claro u Oscuro, por dispositivo. Por defecto, Claro. Solo la app de gestión: el portal, la
landing y lo que se imprime salen siempre en claro.

- Cada color es una variable `--m-*` de `app/globals.css`, y el oscuro las redefine bajo
  `<html data-tema="oscuro">`. `lib/designTokens` resuelve a esas variables en web y a su valor en
  nativo. Lo que sale de la pantalla (PDF, impresión, lo que se guarda) usa `TOKENS_CLARO`.
- Nada de colores a mano. Lo único fijo es lo que no depende del tema, y `scripts/vigilantes/tema.test.mjs`
  lleva la lista con su motivo: la paleta de un salón, un avatar, el papel.
- Encima de un relleno, nunca `#fff`: `--m-sobre-acento`, `--m-sobre-tinta` y `--m-sobre-estado`. En oscuro
  el acento y la tinta son claros y encima va negro: blanco sobre `#FF6A2B` se queda en 2,8:1.
- Tinta 3 en letra pequeña: `--m-pista`. En oscuro la tabla la deja en 4,1:1 y no llega a AA, y esta sube a tinta 2.
- Transparencia: `alfa(T.primary, .12)` en código y `rgb(var(--m-acento-rgb) / .12)` en CSS. `${color}22`
  da un color inválido con una variable.
- Lo que flota sube un peldaño: dentro de un menú, hoja o panel, «fondo» es `#161617` y «superficie» `#2C2C2E`.
  Se reasignan los tokens en un bloque de `globals.css`: una hoja nueva solo tiene que entrar en esa lista.
- La sombra no separa sobre negro. Lo hace el fondo más claro y el filo.

## Tipografía

`-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Helvetica Neue", Arial, sans-serif`.

Una sola familia. Cuatro pesos: 400, 500, 600 y, solo en titulares de web, 700. Sin mayúsculas
sostenidas. Letter-spacing negativo en grande (`-.022em` en texto, `-.015em` en titulares).

Escala: 12 · 13 · 15 · 17 · 21 · 28 · 40 · 56 · 80. En la app no se pasa de 28.

## Forma y movimiento

- Radios: 8 en controles pequeños, 12 en controles, 18 en objetos, 980 en píldoras.
- Sombras: solo en lo que flota, y neutras. `0 8px 30px rgba(0,0,0,.12)`.
- Curva: `cubic-bezier(.28,.11,.32,1)`. Duraciones: 150 ms en gestos, 240 ms en paneles, 400 ms en
  entradas. Siempre con `prefers-reduced-motion`.
- Iconos: de línea, monocromos, un solo grosor. Solo si dicen algo que el texto no diga mejor.

## Arquitectura de la aplicación

Cuatro destinos en una barra superior, cada uno con su icono y su palabra (los mismos en el móvil):

| Destino | Contiene |
|---|---|
| **Agenda** | Día, semana, mes, lista de citas, lista de espera, pendiente, bloqueos. Se llamó «Hoy», igual que el botón que vuelve al día de hoy |
| **Clientes** | Clientas, ficha, historial, color, bonos y mensajes |
| **Caja** | Cobros, arqueo, gastos y presupuestos |
| **Salón** | Números, equipo, jornada, stock, campañas y reseñas |

Arriba a la derecha: buscador que también entiende órdenes (⌘K), avisos y persona. Ajustes vive en
el menú de la persona. Las rutas existentes no cambian de URL.

Patrones comunes:

- **Inspector:** panel lateral que no tapa la agenda. Sustituye a los modales grandes.
- **Hoja:** en móvil, lo mismo desde abajo.
- **Fila:** etiqueta a la izquierda, valor o control a la derecha, línea fina debajo.
- **Acción principal única:** una por pantalla, y cambia según el estado.

**Avisos.** En ordenador, un panel junto a la campana; en móvil, una hoja. Ordenados por prisa («Para
ahora», «Cuando puedas», «Para saber»), no por categorías, y cada fila termina en el verbo que la
resuelve. El número de la campana es lo que se ve al abrirla; un cumpleaños no cuenta.

**Una acción se titula con lo que hace**: «Adelantar a Carmen a las 09:00», no «Hueco muerto». El
porqué va plegado.

## La cita, por color

El color dice qué se le hace (la familia del servicio) y la forma, en qué estado está. Las dos cosas a la
vez y sin mezclarse: el negro de «en el salón» no se tiñe, solo lleva el canto. Se elige en «···» →
Color por: servicio (de serie), persona o nada. Sale de `lib/agenda/colorCita.ts` (primero el color de la
categoría; si el salón no tiene categorías, por el nombre del servicio) y se pinta con
`components/agenda/rejilla/tono.web.tsx`. La leyenda enseña los colores de ese día.

## La cita, por forma

| Estado | Forma |
|---|---|
| Sin confirmar | Contorno discontinuo, fondo blanco |
| Confirmada | Superficie con un tinte del color del servicio (gris si no hay color), sin borde |
| En el salón | Tinta: fondo negro, texto blanco. De un vistazo, quién está en silla |
| Terminada, sin cobrar | Superficie con filo de tinta y pastilla llena «Sin cobrar»: es lo único de la rejilla que pide hacer algo ya |
| Cobrada | Muy tenue, con ✓ |
| No vino | Rayada y tachada |
| Cancelada | Fuera de la rejilla salvo que se pida |
| Reposo | Rayas finas: es tiempo libre y en él cabe otra cita |
| Trayecto (a domicilio) | Rayas con contorno discontinuo, pegado a la cita: ocupa |
| Cadena | Línea con dos puntos que une las citas de una misma persona. En el móvil, una cola corta por el lado de la columna con la que sigue |
| Pausa o bloqueo | Persiana de líneas horizontales |

**La leyenda.** Más → «Qué significa cada cosa» (también desde Filtros → Estado) lo explica con las
tarjetas de verdad en pequeño y, en la vista de día, cuenta cuántas hay de cada una. Las muestras
llevan las mismas clases que la rejilla y las reglas salen de `formaDeCita`: no hay una segunda
definición que pueda quedarse atrás. Una forma, pieza o marca nueva se añade en
`lib/agenda/leyenda.ts` en el mismo commit; solo se explica lo que ese negocio usa (una barbería
no ve «Reposo»).

**La agenda en el móvil.** Día, Semana y Mes van siempre a la vista en la barra, nunca dentro de
«···». En el día se ve una persona por pantalla, entera, y se desliza a la siguiente; quién se mira
lo dice la tira de nombres. La semana de todo el equipo es una lista por días (la rejilla eran
veintiuna calles sin un nombre legible); eligiendo a una persona vuelve a ser rejilla. En semana y
mes, deslizar a los lados cambia de periodo.

En oscuro la confirmada sube a `#2C2C2E` con un filo, porque sobre negro la superficie no se despega. En el
salón se invierte: blanca con texto negro, y sigue siendo la más fuerte de la rejilla.

## Textos

Frases cortas. Tuteo. Sin adjetivos que no aporten. Tildes siempre. El botón dice lo que pasa al
pulsarlo: «Cobrar 45 €», no «Aceptar». Un error dice qué hacer.

Solo se promete lo que el producto hace hoy. Lo fiscal: «libro de tickets encadenado», nunca
«VeriFactu» como algo hecho, mientras `ENVIO_AEAT_DISPONIBLE` sea `false`. De la competencia, solo
lo que publica ella misma (`scripts/seo/pages.mjs`).

## Accesibilidad y rendimiento

No son un extra: son criterios de aceptación de cada pantalla.

- Contraste AA. Foco visible con `:focus-visible`. Toda entrada con su etiqueta.
- Objetivos táctiles de 44 px. Sin bloquear el zoom. `lang="es"`.
- Teclado: todo lo frecuente tiene atajo, y `Esc` cierra.
- Las rutas públicas no cargan el JavaScript de la app de gestión.
- Sin scripts en línea en las páginas públicas nuevas, para poder quitar `unsafe-inline` de la CSP.
