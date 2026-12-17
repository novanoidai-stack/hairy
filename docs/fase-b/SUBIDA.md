# Subida del rework a producción

> **Subido el 17 dic 2026** (merge `8bc96856`, con las 11 edge functions de abajo desplegadas).
> Lo que sigue es el registro de cómo se preparó; donde dice «nada está en `master`», era antes.

La rama es `fase-b/rework`. Nada está en `master`. Subir a `master` publica la web y la app en Vercel,
y hay un salón real usándolas: se hace con Carlos delante y en una hora tranquila.

## Ya está en producción

Las migraciones de BD de la Fase A y de la Fase B. El front actual sigue funcionando con ellas.

Edge functions desplegadas: `ejecutar-vigilancia-bd`, `stripe-webhook`, `chispa-landing`,
`chispa-dudas-demo`, `agenda-asistente` y `enviar-informe-periodico` (sin los colores nuevos del PDF).

## Sale con la subida

Edge functions con la marca nueva, en la rama y sin desplegar:

```bash
for f in agenda-asistente tecnificar-catalogo avisar-fin-prueba send-reset notificar-soporte crear-acceso-empleado enviar-presupuesto notificar-bandeja notificar-solicitud responder-mensaje-bandeja enviar-informe-periodico; do supabase functions deploy "$f" --project-ref vtrggiogjrhqtwbhbgia --use-api </dev/null; done
```

## Pasos

1. Copia de la BD: `node scripts/copia-bd.mjs`.
2. `npx tsc --noEmit`, `npm run -s vigilar:test` y `node scripts/vigilantes/index.mjs --bd`.
3. Fusionar `fase-b/rework` en `master` y empujar.
4. Comprobar el despliegue en Vercel y, en `mechaa.es`: la landing, entrar, la agenda, un portal real
   y una página de pago.
5. Desplegar las edge functions de arriba.
6. Mirar `errores_cliente` durante la primera hora.

## Si algo va mal

Promocionar el despliegue anterior en Vercel devuelve la web y la app sin tocar la BD.
