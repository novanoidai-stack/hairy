# Lenguaje de Mecha

Fuente de verdad del rework. Lo que no esté aquí se decide con esta pregunta: **¿esto hace que el
salón entienda antes qué pasa y qué tiene que hacer?** Si no, sobra.

Referencia: la web de Wclips (`~/Dev/Primo/BrutoCut/brutocut/web`). Mecha habla ese idioma con
identidad propia: negro, blanco, aire, tipografía grande y el producto como protagonista.

## Principios

1. **El producto se explica solo.** Se enseña, no se describe. Una agenda de verdad dice más que
   tres párrafos.
2. **Una idea por sección y una decisión por pantalla.**
3. **El color significa algo.** Neutros y un solo acento. El acento marca la acción principal, el
   «ahora» y lo seleccionado. Nada más.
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

Cuatro destinos, en palabras, en una barra superior:

| Destino | Contiene |
|---|---|
| **Hoy** | Agenda (día, semana, mes), lista de citas, lista de espera, cola del día, bloqueos |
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

## La cita, por forma

| Estado | Forma |
|---|---|
| Sin confirmar | Contorno discontinuo, fondo blanco |
| Confirmada | Superficie gris clara, sin borde |
| En el salón | Tinta: fondo negro, texto blanco. De un vistazo, quién está en silla |
| Terminada, sin cobrar | Superficie con marca de cobro pendiente |
| Cobrada | Muy tenue, con ✓ |
| No vino | Rayada y tachada |
| Cancelada | Fuera de la rejilla salvo que se pida |
| Reposo | Rayas finas: es tiempo libre y en él cabe otra cita |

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
