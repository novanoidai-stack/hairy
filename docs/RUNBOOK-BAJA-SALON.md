# Baja de un salón

Cuándo: el titular la pide (llega a Soporte con el asunto «Solicitud de baja del salón»), se
acaba el contrato o se cierra una cuenta por impago. Plazo: **30 días** desde la solicitud, es
lo que promete la política de privacidad.

Mecha es encargado del tratamiento: al acabar el contrato hay que devolver los datos y borrarlos
(art. 28.3.g RGPD), salvo lo que la ley obliga a conservar.

## 1. Mirar

```bash
node scripts/baja-salon.mjs NEGOCIO_ID
```

No escribe nada. Dice qué hay en cada tabla, qué se haría con ello y qué lo impide.

| Bloqueo | Qué significa | Qué hacer |
|---|---|---|
| `suscripcion_viva` | Stripe sigue cobrando al salón | Cancelar la suscripción en Stripe y esperar a que el webhook cambie `suscripcion_estado` |
| `senales_por_devolver` | Hay citas futuras con dinero de clientas | Devolverlo desde el panel del salón o desde Stripe |
| `negocio_protegido` | Es la demo | La demo no se da de baja |
| `ya_dado_de_baja` | Ya está hecha | Mirar `bajas_salon` |
| `negocio_no_encontrado` | El id no existe | Revisar el `negocio_id` |

## 2. Ejecutar

Irreversible. Comprueba antes que quien la pide es de verdad el titular.

```bash
node scripts/baja-salon.mjs NEGOCIO_ID --ejecutar --confirmar NEGOCIO_ID
```

Hace, por este orden:

1. Exporta datos y ficheros a `~/Documentos/mecha-bajas/NEGOCIO_ID/FECHA/`. Si la copia falla, no
   se toca nada.
2. Ejecuta la baja en una sola transacción: o se hace entera o no se hace.
3. Borra los ficheros de Storage.

Si el paso 3 se corta, los ficheros quedan pendientes y el vigilante `bd-baja-salon` lo avisa.
Se terminan con:

```bash
node scripts/baja-salon.mjs --limpiar-storage
```

## 3. Después

- Entregar `datos.json` y `ficheros/` al titular por un canal seguro.
- **Borrar la carpeta local**: lleva datos personales de clientas.
- Confirmar por escrito la baja. La prueba queda en `bajas_salon`.
- Si tenía Stripe Connect, recordarle que su cuenta de Stripe es suya: la desconecta él.
- Las copias de seguridad de `~/Documentos/mecha-copias-bd/` siguen llevando sus datos hasta que
  rotan. Las copias no se editan: se dejan caducar.

## Qué pasa con cada dato

Manda `baja_salon_clasificacion()` en BD. Una tabla nueva con `negocio_id` que no esté ahí bloquea
el vigilante.

| Tratamiento | Tablas (resumen) | Por qué |
|---|---|---|
| `borrar` | Fotos, fichas de color, alergias, notas, consentimientos, conversaciones, reseñas, presupuestos, campañas, lista de espera, avisos, memoria de Chispa, registros técnicos | Nada obliga a guardarlas |
| `limpiar` | `clientes`, `citas`, `profesionales`, `negocio_portal`, `negocio_pasarela` | Las referencian registros que se conservan: la fila se queda sin datos personales |
| `legal` | `cobros`, `pagos`, `facturas`, `tickets_verifactu`, `gastos`, `sesiones_caja`, `tarjetas_regalo`, `config_fiscal`, `fichajes`, `jornada_correcciones` | Obligación fiscal o laboral. Quedan bloqueadas (art. 33.3 LOPDGDD) |
| `sin_datos` | Catálogo, horarios, comisiones, bonos | Sin datos personales |
| `cuentas` | `profiles` y `auth.users` | Se borran. Las de staff se conservan |

De `profesionales` se queda el nombre porque el registro de jornada, que se conserva, tiene que
identificar a la persona. De `negocio_portal` se quedan razón social, NIF y dirección fiscal porque
identifican al emisor de los registros fiscales.

## Cuando vence el plazo

`bajas_salon.conservar_hasta` son 6 años desde la baja (art. 30 del Código de Comercio). El registro
de jornada se puede borrar antes, a los 4 (art. 34.9 del Estatuto de los Trabajadores). Conservar
de más tampoco es legal: al vencer, `bd-baja-salon` avisa.

Purgar es una decisión con la asesoría, no un comando: `cobros` tiene un trigger que impide
borrarlos, y eso hay que levantarlo a propósito en una migración.

## Salones vacíos y cuentas sueltas

- Un titular sin clientas, citas, cobros ni más cuentas puede cerrar solo desde Ajustes: la cuenta
  y el salón se van juntos (`origen = 'autoservicio'`). Sus ficheros quedan pendientes: se limpian
  con `--limpiar-storage`.
- Un empleado puede borrar su cuenta sin afectar al salón.
- Staff puede borrar desde `admin.html` la cuenta de un titular de salón vacío. Si tiene datos, se
  niega con `baja_salon_requerida`: toca este runbook.

## Supresión de una clienta

La hace el salón desde la ficha de la clienta, porque es el responsable del tratamiento. Si la
petición llega a Mecha, se le reenvía al salón; la política de privacidad da 30 días.

Anonimiza la ficha y borra lo demás en `anonimizar_cliente_datos()`. Citas y cobros se conservan
sin nada que la identifique. Si el salón no responde o ya no existe, se ejecuta con la clave de
servicio, con los dos ids a la vista.
