# Inventario de Ajustes

Cada ajuste que había en `app/(tabs)/configuracion.web.tsx` a 6 nov 2026: qué escribe, quién lo lee de
verdad y a quién afecta.

**Cómo se ha comprobado.** Tres fuentes, porque una sola miente:

1. `grep` de cada clave en `app/`, `components/`, `lib/` y `supabase/functions/`.
2. El cuerpo de las funciones **desplegadas** (`pg_proc.prosrc`, solo lectura). `archive/migraciones-legacy`
   no vale: casi todas las claves salen ahí, pero en las semillas de la demo.
3. Las claves que existen de verdad en `negocio_config` (nombres y recuentos, sin valores), 12 filas.

## Marcas

| Marca | Significa | Qué se hace |
|---|---|---|
| VIVO | Alguien lo lee y cambia algo | Se queda |
| MUERTO | Nadie lo lee | Se quita de la pantalla. El dato sigue en la BD |
| DEBERÍA FUNCIONAR | Nadie lo lee todavía, pero un salón lo necesita | Se queda, con la clave intacta y una línea que dice que aún no hace efecto |
| VIVO (BD) | Lo hace efectivo la migración `20261106202318` (`reglas_reserva`), ya aplicada | Se queda, descrito por su efecto real |
| AGENDA | Lo cablea el frente Agenda | Se queda, sin la línea de «aún no hace efecto» |
| DUPLICADO | Dos sitios para lo mismo | Se fusiona |
| ANTICUADO | Texto o control que ya no es verdad | Se rehace o se quita |
| PELIGROSO | Un toque puede hacer daño | Se protege con una confirmación que dice qué pasa |
| SIN PANTALLA | Se lee, pero no hay dónde cambiarlo | Se añade, salvo que se diga lo contrario |

## Resumen

De las 82 claves de `ConfigState`:

- **Al empezar, 20 no hacían nada y un salón las necesita.** 7 ya hacen efecto en BD (`20261106202318`), 10 las cablea
  el frente Agenda, `confirmacionTimeout` cambia de significado, `confirmacionNotificar` sale de la pantalla y
  `plantillasFormula` sigue pendiente.
- **8 no hacen nada y se quitan**: `moneda`, `theme`, `brandColor` (sustituida por la real), `comisionPeriodo`
  y las cuatro `bonus*`.
- 2 tablas enteras del catálogo tampoco llegan a ningún sitio: `service_variants` y `service_category_pricing`.
- 7 cosas que se leen no tenían pantalla, entre ellas el interruptor que enciende el asistente.
- 5 botones o secciones eran atrezzo: el logo, «Cancelación de citas», «Cobro después del servicio», el
  estado «Verificado» y «Plazas 0 / 10».

Lo peor no es lo que sobra: es lo que **decía una cosa y hacía otra**. Está en la sección siguiente.

## Lo que decía una cosa y hacía otra

| Decía | Hacía | Arreglo |
|---|---|---|
| «El asistente Chispa IA está siempre activo» | Se apaga con `asistenteAgendaActivo`, sin interruptor en ninguna pantalla | Interruptor real en Asistente |
| Botón «Subir nuevo logo» | Sin `onClick`. `negocio_portal.logo_url` lo leen portal, pago, presupuesto, contacto y directorio, y **nadie lo escribía** | Subida real al bucket `salon-fotos` |
| «Color de marca: acento usado en botones» | Escribía `brandColor`, que nadie lee. El de verdad es `negocio_portal.color_acento`, sin pantalla | El control escribe `color_acento` |
| «Si no la conectas, se usa la cuenta de Mecha» | Falso desde la Fase A (H-11.2): sin pasarela no se cobra | Texto corregido en estado y confirmación |
| Fiscalidad «Datos guardados» | Informes lee NIF y razón social de `negocio_portal`, no de `config_fiscal`. **0 de 6 portales tienen NIF**: el aviso «faltan datos fiscales» no se iba nunca | El formulario escribe en los dos sitios |
| «Nombre del salón», se edita en General | General escribe `config.nombre`; lo público es `nombre_publico` y la cabecera es `profiles.nombre_negocio` | Un campo, tres destinos |
| Editor de duración por profesional en la fila | Escribía `duraciones_profesional`, pero `duracion_efectiva_profesional` hace ganar a `professional_service_overrides`. Con override, editar la fila no hacía nada | Un solo editor |
| Zona horaria: Madrid, Londres, Lisboa, México | Sin Canarias, aunque el onboarding y el control horario sí la ofrecen: una sola zona en dos claves | Un control, dos claves |
| `Guardar cambios` | `upsert` del blob entero leído al entrar: pisaba lo escrito después por Clientes, Presupuestos, onboarding o Chispa | Autoguardado por clave, relee y fusiona |
| Defecto de comisión 30 % | El servidor usa 15 % si falta la clave. La pantalla enseñaba un número y se calculaba con otro | Defectos iguales a los del servidor |
| «Fichas en la agenda: X / 10» | Número escrito a mano. La web promete profesionales ilimitados y el tope real está en `negocio_limites` | Fuera |
| Correo «Verificado» | Etiqueta fija, sin comprobar nada | Fuera |
| Analytics en el buscador de Ajustes | El portal carga GA4 con `analytics_config`, pero el campo había desaparecido de la pantalla | Campo de vuelta |

## Ajustes, pestaña por pestaña

Destino: grupo y sección de la pantalla nueva. Salvo que se indique, las claves viven en `negocio_config.config`.

### General

| Ajuste | Escribe | Lo lee de verdad | Afecta a | Marca | Destino |
|---|---|---|---|---|---|
| Nombre | `nombre` | `useOnboardingStatus`, `onboardingAgent` | Checklist de puesta en marcha | DUPLICADO de `negocio_portal.nombre_publico` y `profiles.nombre_negocio` | Tu salón › Datos |
| Dirección | `direccion` | Igual | Igual | DUPLICADO de `negocio_portal.direccion` | Tu salón › Datos |
| Teléfono | `telefono` | Igual | Igual | DUPLICADO de `negocio_portal.telefono` | Tu salón › Datos |
| Correo | `email` | edge `enviar-presupuesto`, `TabPresupuestoConceptos` | Clientas: a quién responden un presupuesto | VIVO | Tu salón › Datos |
| Moneda | `moneda` | Nadie. `pago_info_publica` devuelve `'EUR'` escrito a mano y todo pinta € | Nadie | MUERTO | Fuera |
| Zona horaria | `timezone` | `disponibilidad_publica`, `avisos_del_negocio`, `crear_serie_citas`, `mint_ticket_verifactu` | Portal, avisos, tickets | VIVO, DUPLICADO de `control_horario_zona`, PELIGROSO | Tu salón › Datos |
| Logo | Nada: botón sin efecto | `logo_url`: `portal_info`, `pago_info_publica`, `presupuesto_publico`, `negocio_contacto_publico`, directorio | Clientas | ANTICUADO | Tu salón › Datos |
| Color de marca | `brandColor` | Nadie | Nadie | MUERTO, sustituido por `negocio_portal.color_acento` | Tu salón › Datos |
| Tema | `theme` | Nadie. Decía «modo claro próximamente» en una app clara | Nadie | MUERTO, ANTICUADO | Fuera |
| Tamaño del texto | `tamanoTexto` | `app/_layout.tsx`, `lib/tamanoTexto.ts` | Quien usa la cuenta | VIVO | Tu cuenta › Tus datos |
| Auditoría de configuración | Llamada de IA | — | Sin efecto: contaba servicios y profesionales | ANTICUADO | Fuera, sustituida por el estado de cada fila |
| Guía de puesta en marcha | Enlace a `?onboarding=1` | Agenda | Dueño | VIVO | Tu cuenta › Ayuda |

### Horarios

| Ajuste | Escribe | Lo lee de verdad | Afecta a | Marca | Destino |
|---|---|---|---|---|---|
| Horario por día y cierre de mediodía | `negocio_horarios` | Agenda, `disponibilidad_publica` | Agenda, portal | VIVO | Tu salón › Horario |
| Plantilla rápida | Rellena lo anterior | — | — | VIVO | Tu salón › Horario |
| Festivos y cierres | `cierres_negocio` | Agenda, `disponibilidad_publica`, `portal_dias_disponibles` | Agenda, portal | VIVO | Tu salón › Horario |
| Intervalo de slots | `slotInterval` | `reglas_reserva`. Solo el portal, y trata 60 como 30 | Portal | VIVO (BD). La pantalla ofrece 15 y 30; un 60 guardado se enseña como 30 | Reservas y pagos › Portal |
| Vista por defecto | `defaultView` | Nadie | Agenda | AGENDA | Agenda y servicios › Agenda |
| Inicio de semana | `startOfWeek` | Nadie. Los `startOfWeek` del código son de date-fns | Agenda, informes | AGENDA | Agenda y servicios › Agenda |
| Horas no laborables | `showOutsideHours` | Nadie | Agenda | AGENDA | Agenda y servicios › Agenda |
| Compactar horas vacías | `compactEmpty` | Nadie | Agenda | AGENDA | Agenda y servicios › Agenda |

### Servicios

Columnas de `servicios` salvo que se indique.

| Ajuste | Escribe | Lo lee de verdad | Afecta a | Marca |
|---|---|---|---|---|
| Nombre, precio, categoría, activo | `nombre`, `precio`, `categoria_id`, `activo` | Agenda, portal, caja | Todos | VIVO |
| Tiempos activo, reposo, activo extra | `duracion_activa_min`, `duracion_espera_min`, `duracion_activa_extra_min` | `disponibilidad_publica`, agenda | Agenda, portal | VIVO |
| Antelación del servicio | `min_antelacion_min` | `disponibilidad_publica*`, `crear_cita_publica_cadena`, `modificar_cita_publica`, `portal_dias_disponibles` | Portal | VIVO |
| Reservable online | `reservable_online` | Portal y directorio | Clientas | VIVO |
| Señal del servicio | `prepago_requerido`, `prepago_porcentaje`, `prepago_cantidad_fija` | `importe_senal_servicio`, `crear_cita_publica_cadena`. Trigger `servicio_prepago_exige_plan` | Clientas | VIVO, exige plan Estudio |
| Plazo para cancelar | `cancelacion_horas` | `cancelar_cita_publica`: no impide cancelar, marca `fuera_de_plazo`; `/cita` y `/pago` avisan | Clientas | VIVO |
| Categoría mínima | `categoria_minima` | `lib/organizarAgenda.ts` | Organizador | VIVO |
| Duración mínima | `duracion_minima_min` | `lib/organizarAgenda.ts` | Organizador | SIN PANTALLA, añadido |
| Foto | `foto_url` | `portal_info` | Clientas | VIVO |
| Puesto y cuándo lo ocupa | `recurso_tipo`, `recurso_fase` | `disponibilidad_publica`, `recursos_ocupados_negocio` | Portal, agenda | VIVO |
| Servicios puntuales | `es_puntual` | Solo agrupa la lista | Salón | VIVO |
| Categorías | `categorias_servicio` | Agenda, portal, directorio | Todos | VIVO |
| Extras | `service_addons` | `crear_cobro_desde_cita`, `consumir_bono_cita`, agenda | Caja, portal | VIVO |
| Sugerencias | `servicios_sugeridos` | `sugerencias_portal` | Clientas | VIVO |
| Por profesional: precio, duración, «no lo hace» | `professional_service_overrides` | `duracion_efectiva_profesional`, `NewCitaModal` | Agenda, portal | VIVO |
| Por profesional: fila desplegable | `duraciones_profesional` | La misma función, **con menos prioridad** | Agenda, portal | DUPLICADO, fusionado: se escribe el override y al restablecer se limpian los dos |
| **Variantes** | `service_variants` | **Nadie.** Ni agenda, ni portal, ni caja | Nadie | DEBERÍA FUNCIONAR |
| **Precios por categoría** | `service_category_pricing` | **Nadie.** Solo se pintaban en esta misma lista | Nadie | DEBERÍA FUNCIONAR |
| Cobro después del servicio | Nada: interruptor falso «Próximamente» | — | — | ANTICUADO, fuera. El cobro por enlace ya existe en `/app/pagar` |
| Tecnificar catálogo | Edge `tecnificar-catalogo` | `aplicar_tecnificacion_servicios` | Salón | VIVO, sin etiqueta de IA |
| Importar tarifas | `ModalImportarTarifasIA` | Nada lo abría: `setModalImportarTarifasOpen(true)` no existe | Nadie | MUERTO, módulo borrado. Lo cubre `TabMigracionMagica` |

### Agenda

| Ajuste | Escribe | Lo lee de verdad | Afecta a | Marca | Destino |
|---|---|---|---|---|---|
| Antelación mínima global | `antelacionGlobal` | `reglas_reserva`. Defecto 0, no 60 | Portal | VIVO (BD) | Reservas y pagos › Portal |
| Antelación máxima | `antelacionMax` | `reglas_reserva` | Portal | VIVO (BD) | Reservas y pagos › Portal |
| Reservas el mismo día | `permitirMismoDia` | `reglas_reserva` | Portal | VIVO (BD) | Reservas y pagos › Portal |
| Solapamiento | `solapamiento` | `reglas_reserva`: `nunca` impide usar el reposo. En la agenda, frente Agenda | Agenda, portal | VIVO (BD) y AGENDA. Defecto `siempre`, para conservar forzar con aviso | Agenda y servicios › Agenda |
| Modo de confirmación | `confirmacionModo` | `reglas_reserva`, `crear_cita_publica_cadena`. Defecto `auto`. Ningún salón real lo tiene en `manual`: solo 2 internos | Portal | VIVO (BD) | Reservas y pagos › Portal |
| Avisar de reservas sin confirmar | `confirmacionTimeout` | Cambia de significado: ya no cancela, solo avisa. Admite 0 para no avisar. Cancelar sin decírselo a la clienta es lo peor, y no hay plantilla de WhatsApp aprobada | Salón | VIVO | Reservas y pagos › Portal |
| Avisar al equipo | `confirmacionNotificar` | Nadie | Equipo | Fuera de la pantalla: las reservas por confirmar siempre salen en Avisos (`por_confirmar` de `avisos_del_negocio()`) | Fuera |
| Completar a mano | `completarManual` | `autocompletar_citas`, agenda | Agenda | VIVO | Agenda y servicios › Agenda |
| Preguntar si no vino | `noShowGrace` | Frente Agenda. Nunca se marca solo: no-show puede capturar una fianza | Agenda | AGENDA | Agenda y servicios › Agenda |
| La cita va tarde | `retrasoGrace` | Frente Agenda | Agenda | AGENDA | Agenda y servicios › Agenda |
| Contador en la cita | `contadorRetraso` | Nadie | Agenda | AGENDA | Agenda y servicios › Agenda |
| Recolocar por retraso | `recolocarRetraso` | `AgendaCalendar` | Agenda | VIVO | Agenda y servicios › Agenda |
| Margen de reposo | `reposoMargen` | Nadie | Agenda, portal | VIVO (BD) | Agenda y servicios › Agenda |
| Aprovechar reposo | `aprovecharReposo` | Nadie | Agenda, portal | VIVO (BD) | Agenda y servicios › Agenda |
| Alerta de reposos simultáneos | `alertaReposo`, `alertaReposoUmbral` | Nadie | Agenda | AGENDA | Agenda y servicios › Agenda |
| Bloqueos y descansos | Solo un contador | — | — | DUPLICADO de Equipo, fuera | Se gestionan en Equipo |

### Puestos, Presupuestos, Plantillas, Recompensas

| Ajuste | Escribe | Lo lee de verdad | Marca | Destino |
|---|---|---|---|---|
| Puestos | `recursos` | `disponibilidad_publica`, `recursos_ocupados_negocio` | VIVO | Tu salón › Puestos |
| Conceptos de presupuesto | `presupuesto_conceptos` | Presupuestos | VIVO | Agenda y servicios › Presupuestos |
| Responder a | `presupuesto_reply_to` | Edge `enviar-presupuesto` | VIVO | Agenda y servicios › Presupuestos |
| Alergias frecuentes | `catalogoAlergias` | `clientes.web.tsx` | VIVO | Agenda y servicios › Plantillas |
| Plantillas de notas | `plantillasNota` | `clientes.web.tsx` | VIVO | Agenda y servicios › Plantillas |
| **Fórmulas guardadas** | `plantillasFormula` | **Nadie.** 1 salón tiene datos | DEBERÍA FUNCIONAR, lo cablea el frente Clientes en la ficha de color | Agenda y servicios › Plantillas |
| Niveles, recompensas, logros | `niveles_fidelizacion`, `recompensas`, `logros` | `obtener_nivel_cliente`, `canjear_recompensa`, `verificar_logros_cliente` | VIVO | Mensajes › Fidelización |

### Comisiones y jornada

| Ajuste | Escribe | Lo lee de verdad | Afecta a | Marca | Destino |
|---|---|---|---|---|---|
| Porcentaje base | `comisionBase` | `comision_de_fichas` | Equipo | VIVO. Defecto corregido a 15 | Equipo › Comisiones |
| Base de cálculo | `comisionBaseImporte` | Igual | Equipo | VIVO | Equipo › Comisiones |
| Incluir extras | `comisionAddons` | Igual | Equipo | VIVO | Equipo › Comisiones |
| Incluir propinas | `comisionPropinas` | Igual | Equipo | VIVO | Equipo › Comisiones |
| Porcentaje por persona | `profesionales.comision_pct` | Igual | Equipo | VIVO | Equipo › Comisiones |
| Periodo de liquidación | `comisionPeriodo` | Nadie. Informes elige su periodo | Nadie | MUERTO | Fuera |
| Bonus de producto, objetivo y estrella | `bonusProducto`, `bonusObjetivo`, `bonusObjetivoImporte`, `bonusEstrella` | Nadie: `comision_de_fichas` no los suma | Nadie. Prometían un dinero que no se pagaba | MUERTO. El bonus por objetivo de verdad existe por persona en Equipo (`objetivos_profesional`) | Fuera |
| Mostrar importes | `mi_jornada_mostrar_importes` | `mi_jornada_resumen`, `mis_objetivos_progreso` | Equipo | VIVO | Equipo › Jornada |
| Mostrar comisión | `mi_jornada_mostrar_comision` | `mi_jornada_resumen` | Equipo | VIVO | Equipo › Jornada |
| Recordar fichar | `control_horario_exigir_fichaje` | `jornada_config` | Equipo | VIVO | Equipo › Jornada |
| Bloquear sin fichar | `control_horario_bloquear` | `jornada_config` | Equipo | VIVO, PELIGROSO | Equipo › Jornada |
| Jornada semanal | `control_horario_jornada_semanal` | `jornada_config` | Informes | VIVO | Equipo › Jornada |
| Zona del centro | `control_horario_zona` | `jornada_config`, `mi_jornada_resumen`, `equipo_jornada_ranking` | Fichajes | VIVO, DUPLICADO de `timezone` | Tu salón › Datos, un control para las dos |

### Pagos y políticas

| Ajuste | Escribe | Lo lee de verdad | Marca | Destino |
|---|---|---|---|---|
| Stripe Connect | `negocio_pasarela.stripe_account_id` | `pasarela_stripe_account`, `stripeParaNegocio` | VIVO, PELIGROSO al desconectar | Reservas y pagos › Cobros |
| Clave propia de Stripe | `guardar_pasarela_stripe` | `pasarela_stripe_secret`, «legacy, en retirada» | VIVO, plegado | Reservas y pagos › Cobros |
| Redsys y Bizum | `guardar_pasarela_redsys` | Edges de Redsys | VIVO, PELIGROSO: modo real | Reservas y pagos › Cobros |
| NIF, razón social, domicilio | `upsert_config_fiscal` | `mint_ticket_verifactu`, `crear_factura_borrador`. Informes lee `negocio_portal.*` | DUPLICADO, se escriben los dos | Reservas y pagos › Tickets |
| CP y población | `negocio_portal.cp_fiscal`, `poblacion_fiscal` | `FacturasRegistroSection` | SIN PANTALLA, añadido | Reservas y pagos › Tickets |
| Serie e IVA | `serie_defecto`, `tipo_iva_defecto` | `mint_ticket_verifactu`, `crear_factura_borrador` | VIVO | Reservas y pagos › Tickets |
| Territorio | `territorio` | Nadie, pero fija `aplica_verifactu` en foral | VIVO indirecto | Reservas y pagos › Tickets |
| Aplica VeriFactu | `aplica_verifactu` | `mint_ticket_verifactu` | VIVO, plegado y sin prometer envío a la AEAT | Reservas y pagos › Tickets |
| Modalidad | `modalidad` | Nadie | MUERTO. Se conserva el valor al guardar | Fuera |
| Depósito según riesgo | `depositoDinamicoActivo`, `depositoFactorRiesgo`, `depositoUmbralFiableCompletadas`, `depositoUmbralAltoNoShows` | `deposito_dinamico_cents`, `crear_cita_publica_cadena` | VIVO | Reservas y pagos › Señal |
| Clasificación y VIP | `depositoModoClasificacion`, `depositoVipExento` | `perfil_riesgo_cliente` | VIVO | Reservas y pagos › Señal |
| Señal en mostrador | `depositoStaffExigir` | `lib/senalStaff.ts` | VIVO | Reservas y pagos › Señal |
| Cobrar o retener | `depositoModoFianza` | `pago_info_publica`, edge `crear-checkout-senal` | VIVO | Reservas y pagos › Señal |
| Capturar en no-show | `depositoNoShowCapturaAuto` | `marcar_cita_no_show`, agenda | VIVO, PELIGROSO: mueve dinero | Reservas y pagos › Señal |
| Propinas | `propinasActivo`, `propinasSugeridas` | `pago_info_publica` | VIVO | Reservas y pagos › Cobros |
| Cancelación de citas | Nada: valores falsos, deshabilitado, «fase 4» | — | ANTICUADO, fuera. Lo real es `cancelacion_horas`: se añade «aplicar a todos los servicios» | Reservas y pagos › Portal |
| Retención RGPD | `ejecutar_retencion_rgpd` | — | VIVO, PELIGROSO: irreversible | Tu cuenta › Datos y privacidad |

### Mensajes

| Ajuste | Escribe | Lo lee de verdad | Marca | Destino |
|---|---|---|---|---|
| Confirmación, recordatorio y horas, reseña, señal, retraso | `notifConfirmacionActiva`, `notifRecordatorioActiva`, `notifRecordatorioHoras`, `notifResenaActiva`, `notifSenalActiva`, `notifRetrasoActiva` | `notificaciones_pendientes`. El retraso también en agenda | VIVO | Mensajes › Avisos |
| Cumpleaños y descuento | `notifCumpleanosActiva`, `notifCumpleanosDescuentoPct` | `cumpleanos_para_felicitar` | VIVO | Mensajes › Avisos |
| No molestar | `notifNoMolestar`, `notifNoMolestarInicio`, `notifNoMolestarFin` | `notificaciones_pendientes` | VIVO | Mensajes › Avisos |
| Lista de espera | `listaEspera*` (7 claves) | `procesar_lista_espera`, `revisar_hueco_lista_espera` | VIVO | Mensajes › Lista de espera |
| Canal | Nada: etiqueta | — | ANTICUADO, una línea de texto | Mensajes › Avisos |

### Reserva online

Columnas de `negocio_portal`.

| Ajuste | Escribe | Lo lee de verdad | Marca | Destino |
|---|---|---|---|---|
| Portal activo | `portal_activo` | Todas las RPC públicas | VIVO, PELIGROSO | Reservas y pagos › Portal |
| Enlace y QR | `slug` | Todas las RPC públicas | VIVO, PELIGROSO: rompe los QR impresos | Reservas y pagos › Portal |
| Foto de fondo | `fondo_portal_url` | `portal_info` | VIVO | Reservas y pagos › Portal |
| Idioma | `idioma` | `portal_info`, `cumpleanos_para_felicitar` | VIVO | Reservas y pagos › Portal |
| Mostrar precios | `mostrar_precios` | `portal_info` | VIVO | Reservas y pagos › Portal |
| Nombre, dirección, teléfono públicos | `nombre_publico`, `direccion`, `telefono` | Portal, mensajes, directorio | DUPLICADO, fusionado | Tu salón › Datos |
| Web | `web` | `portal_info`, directorio | VIVO | Tu salón › Datos |
| Captcha | `captcha_activo` | `crear_cita_publica`, `crear_cita_publica_grupo` | Nadie debería tocarlo. Fuera. **2 de 6 portales lo tienen apagado**: lo decide la guía | Fuera |
| Analytics | `analytics_config` | `app/r/[slug]`, `lib/analytics.ts` | SIN PANTALLA, recuperado | Reservas y pagos › Portal |
| Directorio: visible, descripción, ciudad, provincia, CP, coordenadas | `directorio_visible`, `descripcion`, `ciudad`, `provincia`, `codigo_postal`, `lat`, `lng` | `buscar_salones_publico`, `salon_directorio_publico` | VIVO | Reservas y pagos › Directorio |
| Fotos del local | `negocio_fotos` | Directorio | VIVO | Reservas y pagos › Directorio |
| Reseña de Google y su QR | `link_resena_google` | Solo genera el QR | VIVO | Mensajes › Reseñas |
| QR de reseñas propias | Calculado y nunca pintado | `/app/resena/<slug>` | SIN PANTALLA, recuperado | Mensajes › Reseñas |

### Cuenta, accesos, referidos, soporte

| Ajuste | Escribe | Marca | Destino |
|---|---|---|---|
| Nombre, apellidos, teléfono | `profiles` | VIVO | Tu cuenta › Tus datos |
| Contraseña | `supabase.auth.updateUser` | VIVO | Tu cuenta › Tus datos |
| Idioma de la app | `localStorage` (`useAppLang`) | VIVO | Tu cuenta › Tus datos |
| Plan | `SeccionSuscripcion` | VIVO | Tu cuenta › Plan |
| Plazas del equipo y «Gestionar plan» | Número fijo y `mailto` | ANTICUADO, DUPLICADO. Fuera | — |
| Miembro desde, Verificado, Rol | Solo lectura | Rol se queda; el resto, fuera | Tu cuenta › Tus datos |
| ID de negocio | Solo lectura | VIVO: referencia de soporte | Tu cuenta › Ayuda |
| Exportar datos | `exportar_datos_negocio` | VIVO | Tu cuenta › Datos y privacidad |
| Eliminar cuenta | `eliminar_propia_cuenta` | VIVO, PELIGROSO | Tu cuenta › Datos y privacidad |
| Panel de staff | Enlace a `admin.html` | VIVO, solo staff | Tu cuenta › Ayuda |
| Roles, invitar, reenviar, retirar | `set_member_role`, `crear-acceso-empleado` | VIVO, PELIGROSO | Equipo › Accesos |
| Modo de acceso y PIN | `set_acceso_salon_modo`, `set_pin_propietario` | VIVO, PELIGROSO | Equipo › Accesos |
| Invita y gana | `get_my_referral_stats`, `get_my_referrals` | VIVO | Tu cuenta › Invita y gana |
| Soporte: mensaje directo | `crear_mensaje_soporte` | VIVO | Tu cuenta › Ayuda |
| Soporte: cuatro temas por `mailto` | — | DUPLICADO del selector de asunto. Fuera | — |
| Soporte: correo y teléfono | Enlaces | VIVO | Tu cuenta › Ayuda |

## Se leen y no tenían pantalla

| Clave | La lee | Decisión |
|---|---|---|
| `asistenteAgendaActivo` | `ChispaLauncher`, `ChispaPanel` | Añadido en Agenda y servicios › Asistente. Exige el addon |
| `briefingProactivoActivo` | `ChispaLauncher` | Añadido |
| `asistenteProfesionalEscribe` | Edge `agenda-asistente` | Añadido |
| Palabra de activación | `localStorage`. `TabVoz` era inalcanzable: `voz` no estaba en `TABS` | Añadido |
| `agendaMaxAdelantoMin`, `agendaUmbralHuecoMin`, `agendaMargenReaccionMin` | Agenda, `useAvisos`, edge del optimizador | Añadidos, plegados, en Agenda y servicios › Agenda |
| `merma_pct` | `descontar_consumo_formula` | Añadido en Plantillas, con el plan de stock |
| `asistenteEffort` | Edge `agenda-asistente` | No se añade: nadie en un salón debería decidirlo |
| `chispaVozId` | `ChispaLauncher`, pero Chispa ya no habla | ANTICUADO. No se añade |
| `fugaClientasActivo` | `procesar_alertas_fuga` | **No se añade.** Encola mensajes a clientas: decidirlo es cosa de Alexandro, según la regla de reparto |
| `bienvenidaVista` | Agenda | Interna, se queda sin pantalla |

Claves huérfanas en un salón, sin lector ni escritor: `antelacion_minima_horas`, `asistente_agenda_activo`,
`cancelacion_limite_horas`, `prepago_activo`. `organizadorVentanaDias` solo existe en un comentario.

## Encontrado al repasar

- **Fases.** Si un servicio tiene `servicios.fases`, `sembrar_fases_de_cita` usa esa plantilla: cambiar el reposo en los
  tres números no llegaba a la cita. El editor trabaja ahora con la secuencia (`lib/ajustes/fases.ts`).
- **6 servicios de un salón real** tienen cinco fases que suman 130-205 min en citas de 120-180. La agenda conserva los
  reposos y encoge el trabajo. No se ha tocado nada: el inspector lo avisa y solo cambia si el salón edita las fases.
- `comisiones_por_categoria`: tabla vacía y sin lector. Comisión distinta para color y para corte es una necesidad real,
  pero hace falta lógica en `comision_de_fichas`. Sin pantalla.
- Plantillas guardadas con otra forma: fórmulas `{nombre, producto, tono, tiempo}` y notas como texto suelto. Se leen
  con `normalizarPlantillas`; `clientes.web.tsx` sigue esperando `{nombre, texto}`.
- `calcular_comisiones_periodo` delega ahora en `comision_de_fichas`, que quita el IVA del salón, no un 21 fijo.

## Permisos y planes

- Entran Propietario y Dirección (`config.ver`). Profesional ve `MiPerfilProfesional`. Recepción ve «Acceso
  restringido»: no se cambia, pero significa que Recepción no puede ni cambiar su contraseña desde aquí.
- `set_negocio_config_key` solo admite `owner` y no invalida la caché de `negocio_config`. Por eso el autoguardado
  relee y fusiona con `upsert`, igual que `lib/onboardingWizard.ts`, en una cola para que dos cambios seguidos no
  se pisen. Dirección sigue pudiendo guardar.
- Señal, lista de espera, reseñas y presupuestos son de Estudio y el servidor lo hace cumplir. La pantalla ahora
  lo dice antes de que falle.

## Para cablear

Sigue sin lector y lo dice en pantalla: `plantillasFormula` (frente Clientes, en la ficha de color),
`service_variants` y `service_category_pricing` (reserva, agenda y caja).

Al cablear uno, quita su `pendiente` en `lib/ajustes/registro.ts`: la línea «aún no hace efecto» desaparece sola.
Un test de `lib/ajustes/buscar.test.ts` fija esa lista.
