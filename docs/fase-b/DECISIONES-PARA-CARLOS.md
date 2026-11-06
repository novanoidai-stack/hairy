# Decisiones para Carlos

Lo que no he querido decidir solo. Se repasa cuando digas «he vuelto».

## Pendiente de tu sí

1. **Subir a producción.** Nada del rework ni del front de la Fase A está publicado. Las migraciones
   de BD y las edge functions sí están en producción. Subir a `master` despliega a un salón real: lo
   hacemos juntos.
2. **Logo.** He elegido la «m» cuyo trazo derecho se afila como un mechón. Las alternativas están en
   `informes/fase-b/logo/`.
3. **Propinas en el ticket.** Hoy el ticket calcula el IVA sobre el total con propina. Lo normal es
   que la propina voluntaria quede fuera de la base. Afecta a 17 de 411 cobros. Está sin tocar porque
   es fiscal: pregúntalo a tu asesor y lo cambio en una línea para los tickets nuevos.
4. **Señal perdida en un no-show.** Si se captura la fianza, ese dinero no crea cobro ni ticket, así
   que no sale en ingresos. Hoy no pasa porque no hay Stripe activo. Antes de activarlo, decide si
   cuenta como venta o como indemnización: el tratamiento fiscal cambia.
5. **Comisión de bonos.** La comisión va a quien vende el bono. Quien hace cada sesión no cobra
   comisión por ella. Dime si lo quieres repartir por sesión.
6. **Anular un cobro.** El cobro pasa a anulado, pero su ticket sigue en el libro sin rectificativa.
   Para el envío a la AEAT hará falta un registro de anulación.
7. **Mensaje de reserva no confirmada.** Avisar a la clienta si el salón no confirma exige una
   plantilla nueva aprobada en Meta. Por eso `confirmacionTimeout` solo avisa al salón y no cancela.
8. **Cancelar a tiempo con señal pagada.** Hoy la cita se cancela y la señal no se devuelve sola. Antes
   de activar Stripe, decide si se devuelve automáticamente dentro del plazo.
9. **Páginas SEO por ciudad sin salones.** Decide si se indexan o llevan `noindex`.

## Decidido por mí, reversible

- Acento único `#D83A00`: el fuego de Mecha, plano y solo en la acción principal.
- Cuatro destinos en la app: Hoy, Clientes, Caja y Salón.
- El no-show nunca se marca solo: la agenda pregunta y una persona decide, porque puede capturar una
  fianza y muchos salones no hacen check-in.
- `confirmacionTimeout` deja de cancelar. Sube el tono del aviso al salón.
- `confirmacionModo` pasa a tener `auto` por defecto. Los dos únicos salones en `manual` son de
  pruebas.

## Solo tú o Alexandro

- Seguridad de cuentas, accesos y claves: en `informes/fase-b/SEGURIDAD-PENDIENTE.md`, en tu
  ordenador. No se sube mientras el repo sea público.
- Webhook de Meta a n8n: 83 mensajes en 7 días sin acuse de entrega.
- Supabase Pro con PITR, Stripe en vivo, NIF y domicilio.
