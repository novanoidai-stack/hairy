# Decisiones para Carlos

Lo que no he querido decidir solo. Se repasa cuando digas «he vuelto».

## Pendiente de tu sí

1. **Subir a producción.** Hecho el 17 dic 2026 con tu sí («puedes hacerlo ya todo en prod»): merge
   `8bc96856` y las 11 edge functions de `SUBIDA.md` desplegadas. Vuelta atrás: promocionar en Vercel
   el despliegue de `d3846402`; la base de datos no cambia.
2. **Propinas en el ticket.** Hoy el ticket calcula el IVA sobre el total con propina. Lo normal es
   que la propina voluntaria quede fuera de la base. Afecta a 17 de 411 cobros. Está sin tocar porque
   es fiscal: pregúntalo a tu asesor y lo cambio en una línea para los tickets nuevos.
3. **Señal perdida en un no-show.** Si se captura la fianza, ese dinero no crea cobro ni ticket, así
   que no sale en ingresos. Hoy no pasa porque no hay Stripe activo. Antes de activarlo, decide si
   cuenta como venta o como indemnización: el tratamiento fiscal cambia.
4. **Comisión de bonos.** La comisión va a quien vende el bono. Quien hace cada sesión no cobra
   comisión por ella. Dime si lo quieres repartir por sesión.
5. **Anular un cobro.** El cobro pasa a anulado, pero su ticket sigue en el libro sin rectificativa.
   Para el envío a la AEAT hará falta un registro de anulación.
6. **Mensaje de reserva no confirmada.** Avisar a la clienta si el salón no confirma exige una
   plantilla nueva aprobada en Meta. Por eso `confirmacionTimeout` solo avisa al salón y no cancela.
7. **Cancelar a tiempo con señal pagada.** Hoy la cita se cancela y la señal no se devuelve sola. Antes
   de activar Stripe, decide si se devuelve automáticamente dentro del plazo.
8. **Páginas SEO por ciudad sin salones.** Decide si se indexan o llevan `noindex`.
9. **La demo pide cuenta.** `?share=1` ya entra sin registro. Abrirla desde la landing quitaría
   fricción a cambio de menos datos de contacto.
10. **Recepcionista por teléfono.** La landing la vende como pediste. Falta confirmar que está en
   servicio, con su bolsa de minutos y su locución legal.
11. **Identidad legal.** Las páginas legales siguen con «Mecha OS Technologies, S.L. (en
   constitución)».
12. **Campañas sin envío.** No hay nada que las mande: 0 enviadas y 9 pendientes en toda la BD. Hay que decidir quién las envía, y si exigimos consentimiento expreso o seguimos con quien no lo haya retirado.
13. **Captcha.** 2 de 6 portales lo tienen apagado y ya no hay interruptor en Ajustes. ¿Se encienden todos?
14. **Arqueo ciego.** Enseñar lo esperado con la caja abierta le quita control al cierre. La hoja de contar no lo muestra, pero se ve justo antes.
15. **Recepción.** Puede abrir y cerrar caja por BD, pero la pantalla sigue siendo de dirección, y tampoco entra en Ajustes ni para su contraseña.
16. **Stock del salón real.** 106 de 106 productos bajo mínimo y ninguno con coste. Puede que la importación guardara costes como precio de venta. Sin comprobar.
17. **Variantes, precios por categoría y fórmulas guardadas.** Nadie las lee. ¿Se conectan o se quitan?
18. **Mover y bloquear por frase** funcionan sin el extra del asistente. ¿Se regala o se reserva?
19. **«Escuchar» en voz alta.** Vuelve como botón, y en julio se quitó a propósito.

## Decidido por mí, reversible

- Logo: el K que elegiste, aplicado en la web, la app, el favicon y las imágenes para compartir.
- Acento único `#D83A00`: el fuego de Mecha, plano y solo en la acción principal.
- Cuatro destinos en la app: Hoy, Clientes, Caja y Salón.
- El no-show nunca se marca solo: la agenda pregunta y una persona decide, porque puede capturar una
  fianza y muchos salones no hacen check-in.
- `confirmacionTimeout` deja de cancelar. Sube el tono del aviso al salón.
- Modo barbería (17 dic, en producción): una barbería habla de clientes y nace sin color, reposos
  ni presupuestos. Cada salón lo cambia en Ajustes → Datos del salón → Tu negocio. Las instrucciones a
  los modelos de IA siguen en femenino: si cambian para las barberías lo decide Alexandro.
- `confirmacionModo` pasa a tener `auto` por defecto. Los dos únicos salones en `manual` son de
  pruebas.

## Solo tú o Alexandro

- Seguridad de cuentas, accesos y claves: en `informes/fase-b/SEGURIDAD-PENDIENTE.md`, en tu
  ordenador. No se sube mientras el repo sea público.
- Webhook de Meta a n8n: 83 mensajes en 7 días sin acuse de entrega.
- Supabase Pro con PITR, Stripe en vivo, NIF y domicilio.
