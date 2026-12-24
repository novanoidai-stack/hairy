# CLAUDE.md — Contexto del proyecto Mecha (repo "Hairy")

> Claude Code lee este archivo automáticamente al arrancar en este repo.
> **Fuente de verdad del estado del producto: `informes/MEGA_INFORME_MECHA.md`** (carpeta informes).
> Los specs del socio (Jose) están en `Documentacion/` (NO versionada: contiene secretos).

## Qué es esto

**Mecha** (antes "Hairy") — SaaS multi-tenant de gestión para peluquerías/barberías.
Diferencial: verticalización peluquería (fases activa/reposo de tintes, fichas de color)
+ capa de IA (WhatsApp + voz, vía n8n y Retell AI).

**Equipo:** Carlos (frontend/UX/backend ligero — el que suele estar en esta sesión) ·
Alexandro (pagos, IA, mensajería, integraciones) · Jose Suárez (producto/specs).

**Estructura local:** este repo vive dentro de la carpeta gestora `novanoidai/` (repo
paraguas de la agencia) junto a `web_vercel/` (el sitio/proyecto de novanoidai.com, con su
propio Supabase). Son proyectos DISTINTOS: no mezclar migraciones ni claves entre ellos.
Git de Mecha: remoto `novanoidai-stack/hairy`; rama de trabajo `feat/portal-reserva-online`;
**producción despliega desde `master`** (Vercel via Git).
Regla de reparto: si una tarea envía mensajes reales, mueve dinero, usa IA o integra
OAuth de terceros → es de Alexandro. El resto → Carlos. (Detalle en §6 del mega informe.)

## Stack y arquitectura

- **App de gestión:** Expo ~54 + expo-router 6, React Native 0.81, **react-native-web**.
  Misma base para nativo y web; cada pantalla tiene `.tsx` (nativo) y `.web.tsx` (web, la rica).
  **Hoy el producto real es la web**; el nativo va por detrás.
- **Datos:** Supabase, proyecto `vtrggiogjrhqtwbhbgia`. Multi-tenant por `negocio_id` (text)
  en TODAS las consultas y políticas RLS.
- **Web pública:** `web/` (HTML/CSS/JS estático): `index.html` (landing), `demo.html`,
  `acceso.html` (login/signup), `reservar.html` (llamada comercial), `admin.html` (panel staff),
  legales. El build de la app (`expo export -p web`) va a `web/app/` (gitignored; Vercel lo genera).
- **Deploy:** Vercel (`vercel.json`); el dominio sirve `web/` y reescribe `/app/*` a la SPA.
  **Dominio canónico: `https://www.mechaa.es`** (apex redirige a www; `hairy-two.vercel.app`
  hace 308 al canónico desde el 2 jul). Las allowlists CORS de las edge functions y el
  Site URL de Supabase Auth deben incluir mechaa.es — no volver a hornear hairy-two.
- **Migraciones:** archivos en `supabase/migrations/` (las históricas se movieron a
  `archive/migraciones-legacy/`) + aplicadas en remoto (el historial remoto manda).
  Edge functions en `supabase/functions/`.

## Decisiones de diseño VIGENTES (no romper)

1. **Demo compartida:** TODO visitante ve la misma demo (tenant `demo_salon_001`).
   - `demo.html` embebe `/app?demo=1` en un iframe.
   - En modo demo la app usa una **sesión Supabase aislada** (`storageKey: 'mecha-demo-auth'`,
     ver `lib/supabase.ts`) y entra sola con `demo.publico@mecha.app` / `MechaDemoView_2026`
     (credenciales públicas a propósito). La sesión personal del visitante NO se toca.
   - Solo cuenta como demo si va EMBEBIDA en iframe del mismo origen; `/app?demo=1` directo no.
   - `demo.publico` está EXENTA del límite de 3 visitas (los prospectos free no).
   - **DEROGADO el 19 ago 2026** (antes: "las cuentas nuevas nacen en `demo_salon_001` plan
     free"). Hoy el alta es AUTOSERVICIO: `handle_new_user` crea `negocio_id` propio con
     `generar_negocio_id_unico()` y sella `plan='esencial'`, `suscripcion_estado='prueba'` y
     `trial_ends_at = now()+30d`. `free` ya solo significa **prueba agotada**. El trigger NO
     crea perfil en una invitación de empleado: ese lo crea `crear-acceso-empleado` con el negocio
     y el plan heredados. La reconoce por `invitado_al_equipo` en los metadatos y no solo por
     `invited_at`, que Supabase rellena DESPUÉS de insertar la fila: hasta el 23 dic 2026 cada
     invitado nacía con un negocio propio y vacío, y `guard_profile_identity_columns` revertía en
     silencio el intento de meterlo en el bueno.
     `staff_grant_full_access` sigue existiendo para los salones que preconfiguramos nosotros.
2. **Portal público de reserva:** `/app/r/<slug>` (+ reseñas en `/app/resena/<slug>`).
   Anónimo; todo pasa por RPCs `security definer` (`portal_info`, `disponibilidad_publica`,
   `crear_cita_publica`, `crear_resena_publica`, `resenas_publicas`) con **anti-abuso en
   servidor** (límites por teléfono/IP/negocio). NO abrir SELECT directo a `anon`.
   Las rutas `r`, `resena`, `cita`, `pago`, `pagar`, `presupuesto` y `contacto` están
  exentas de los guards de auth en `app/_layout.tsx` (la lista exacta la vigila
  `scripts/vigilantes/rutas-publicas.mjs`: tocarla sin actualizar el vigilante para la CI).
   **Desde nov 2026 esas páginas NO son la app:** viven en `components/portal/` (React normal, sin
   React Native ni supabase-js) y `scripts/build-portal.mjs` las compila a `web/portal/` (gitignorado,
   lo llama `postbuild-web.mjs`) sustituyendo `react` por `preact/compat`. `vercel.json` y `scripts/serve-web.mjs` reescriben `/app/r/*` y las
   demás hacia ahí: las URL no cambian. `app/r/[slug].web.tsx` y hermanas son solo un redirect para
   la navegación interna de la demo. Medido en 4G lento con CPU x4: de 969 KB de JS y 10,9 s a 35 KB
   y 1,4 s. El build falla si una página pública importa algo de la app, y `portal-ligero` vigila
   rutas, peso y que Mecha no se nombre.
3. **Fotos de clientas:** bucket `cliente-fotos` PRIVADO, políticas por carpeta de negocio,
   render con `createSignedUrls` (no `getPublicUrl`).
4. **Seguridad:** tras CUALQUIER migración, pasar los advisors de Supabase (security).
   Nunca políticas `USING (true)` de escritura, nunca funciones tipo `exec_sql`.
   Desde el round 4 (2 jul, `security-round4-superficie-funciones.sql`) las funciones nuevas
   NO nacen ejecutables por `anon`: toda RPC pública nueva necesita `grant execute ... to anon`
   explícito en su migración, y las RPCs internas sensibles chequean rol owner/admin DENTRO.
   `Documentacion/` está en `.gitignore` porque contiene client secrets de Google — no versionar.
   - **La regla del parámetro (23 ago 2026).** Si una RPC recibe `negocio_id`, o un id del que
     se deduce (`p_cliente_id`, `p_cobro_id`, `p_factura_id`, `p_profesional_id`), **tiene que
     atarse a quien llama**: `perform public.exige_mi_negocio(<negocio>, <solo_gestor>)`.
     Sin eso el multi-tenant no existe — basta cambiar un uuid para operar sobre otro salón.
     Así se colaron doce, incluidas las que reescribían el NIF de otro salón y las que metían
     eslabones en su cadena de huellas VeriFactu. Migraciones `seguridad-multitenant-*.sql`.
     El guard deja pasar el `uid` nulo A PROPÓSITO: como esas funciones no están concedidas a
     `anon`, un uid nulo solo puede ser una llamada interna del portal público o service_role.
   - **La misma regla, pero en las POLÍTICAS RLS (29 ago 2026).** Una política puede nombrar
     una columna de la fila destino creyendo que habla del llamante. Las cuatro de `profiles`
     decían `role = 'admin'` — que significa "puedes tocar cualquier fila **cuyo** rol sea
     admin", lo contrario de "puedes tocar filas **si tú eres** admin" — y la de SELECT era
     `using (true)`. Comprobado con `set local role authenticated` y un uid real: **un usuario
     veía los 11 perfiles de los 9 salones, y podía MODIFICAR y BORRAR la fila del admin de
     otro salón.** `profiles` guarda email, teléfono, NIF, `signup_ip`, `stripe_customer_id`
     y `pin_gestor`/`pin_barberia`, que son credenciales. Igual estaban `n8n_webhook_config`
     (con `webhook_url`: leerlo dispara los automatismos de un salón, escribirlo los desvía)
     y `contratos` (con `firma_token`), las dos con `for all to authenticated using (true)`.
     Migración `20260829092248_rls_profiles_y_multitenant.sql`. Lo vigila la comprobación 10
     de `vigilancia_bd()`: tabla con `negocio_id` + política permisiva que no menciona nada
     que ate al llamante. **Al escribir una política, lee el lado izquierdo en voz alta:
     si el sujeto es la fila y no quien llama, está mal.**
   - **Los advisors NO se limpian, se auditan.** La inmensa mayoría son
     `*_security_definer_function_executable`: es la arquitectura (el cliente no toca tablas,
     llama a RPCs definer que comprueban permiso dentro). "Arreglarlos" es apagar la API.
     `auth_leaked_password_protection` tampoco se irá nunca: el interruptor es de plan Pro y
     ya se resuelve contra HaveIBeenPwned por nuestra cuenta. Medido el 29 ago 2026: **214
     funciones definer al alcance de `anon` y 218 al de `authenticated`**, y ese es el suelo
     razonable — si alguien vuelve a proponer bajarlo, esto es por qué no.
   - **Contar advisors NO es auditarlos, y la consulta que había aquí daba un cero falso
     (29 ago 2026).** Decía "funciones `definer` abiertas a `authenticated` que reciban
     parámetros y no mencionen `auth.uid()`, `is_staff()`, `my_negocio_id_text()` ni
     `exige_mi_negocio()`; hoy da 0". Daba 0 por dos motivos y ninguno era que estuviera
     limpio: le faltaba `auth.role()` (que es como se atan las RPC de servicio) y no seguía
     la indirección (`jornada_estado()` no nombra `auth.uid()`, pero llama a
     `jornada_contexto()`, que sí). Corregida, encontró **29 funciones** abiertas a `anon`
     sin ninguna atadura — la peor devolvía nombre y teléfono de clientas de cualquier salón.
     No vuelvas a escribir esa consulta a mano: **la comprobación 2 de `public.vigilancia_bd()`
     ya la lleva**, con la indirección incluida. `npm run vigilar:bd`.
5. **Sin claims falsos:** nada de reseñas/ratings inventados en structured data ni cifras
   sin fuente en la landing (ya se retiraron una vez).
6. **RLS rápida (17 ago 2026):** toda política nueva envuelve sus llamadas en `(select ...)`
   — `(select auth.uid())`, `(select is_shared_demo_visitor())`, `(select my_negocio_id_text())`.
   Suelta, Postgres la ejecuta una vez POR FILA; dentro de un subselect la evalúa una vez por
   consulta (InitPlan). Y los ayudantes de RLS van `STABLE`, **nunca `VOLATILE`**: `is_staff()`
   volátil provocó por sí sola 24 M de seq scans sobre `staff` y 456 M de tuplas leídas en
   `citas`. Se comprueba en el plan (`One-Time Filter` + `InitPlan`) y con el advisor de
   rendimiento (aviso `auth_rls_initplan`). Migraciones: `archive/migraciones-legacy/rendimiento-rls-initplan.sql`
   (idempotente, se puede repasar tras añadir políticas) y `rendimiento-funciones-estables-e-indices.sql`.
7. **Caché de `/app` (17 ago 2026):** los estáticos del export de Expo llevan hash en el nombre,
   así que `/app/_expo/*` y `/app/assets/*` van `immutable` en `vercel.json`; solo `index.html`
   y el resto de `/app` van `no-store`. Estuvo TODO en `no-store` y eso obligaba a re-descargar
   el bundle de ~7 MB en cada carga, login y apertura de demo. No volver a poner `no-store` a `/app/(.*)`.

7bis. **Una pantalla que sondea son consultas x pestañas x usuarios (29 ago 2026).**
   `useAvisos` (la campana) lanzaba ~14 consultas en TRES viajes encadenados cada 45 s, por
   pestaña y por usuario: 1.120 consultas/hora por pestaña. Con CUATRO salones ya era lo que
   más base de datos consumía del producto (en 151 días: `negocio_config` 167.315 llamadas,
   `conversaciones` 151.260, `clientes` 146.464, `citas` 144.825 — todas de ahí). Ahora es
   **una** RPC, `avisos_del_negocio()`, que devuelve los mismos datos crudos; el cálculo
   (cumpleaños, ineficiencias, orden) sigue en el cliente. Si añades una fuente a la campana,
   va DENTRO de esa RPC, no como una consulta más al lado.

8. **Capa de IA: una sola puerta (20 ago 2026).** Toda llamada a un LLM pasa por
   `supabase/functions/shared/openrouterClient.ts`. **Ninguna edge function vuelve a hacer
   `fetch` a openrouter.ai ni a escribir un id de modelo a mano.** Los ids, capacidades y
   precios viven SOLO en `shared/modelos.ts`, verificado contra el catálogo real.
   - **Antes de tocar `modelos.ts`: `npm run verificar:modelos`** (o `deno task verificar:modelos`).
     Falla si un id no existe, si el precio se ha movido o si declaras una capacidad que el
     modelo no tiene. La versión anterior tenía tres modelos inventados (`qwen/qwq-32b`,
     `google/gemini-2.0-flash-001`, `qwen/qwen-2.5-vl-72b-instruct`) y nadie se enteró: la
     cascada se los saltaba en silencio y se pagaba el modelo caro creyendo usar el barato.
   - **La cascada NO se escribe a mano**: se pide por capacidad (`modalidades`, `tools`, `json`)
     y el cliente filtra. Si mandas un PDF, un modelo sin modalidad `archivo` ni se intenta.
     El primer fallback es siempre de OTRO proveedor (hay un test que lo vigila).
   - **Las variantes `:batch` NO valen para chat**: se consumen por `POST /api/beta/batches`
     (asíncrono, SLA de horas), no por `/v1/chat/completions`. Están en el catálogo marcadas
     `activo: false`, solo para tarifar. No volver a meterlas en una cascada síncrona.
   - **Un PDF va como parte `file`** (`parteArchivo`), nunca como `image_url` ni incrustado en
     el prompt de texto: eso metía megas de base64 en el contexto y costaba dinero real.
   - **Fotos de clientas**: a los modelos se les mandan los BYTES (`shared/imagenes.ts`), nunca
     la signed URL del bucket privado — es una credencial de acceso con TTL (decisión 3).
   - **Coste**: `shared/chispa-auditoria.ts` registra cada llamada en `chispa_auditoria` con el
     precio real de `modelos.ts`. Tope de gasto por usuario/hora en `cupo_ia_disponible`
     (`archive/migraciones-legacy/cupo-ia-por-usuario.sql`); si esa migración no está aplicada el límite
     **no se aplica** y se avisa a gritos en los logs.
   - Tests: `deno task test:ia`.

9. **CLAVES DE SUPABASE: nunca en el código, y las heredadas están muertas de verdad
   (desactivadas el 29 ago 2026).** Se encontraron cinco ficheros versionados con la
   `service_role` en claro **en un repo que entonces era público**, y seguía viva. Detalle y
   runbook: `informes/MIGRACION-CLAVES-SUPABASE-2026-08-28.md`.
   **"Muertas" ya no es una intención: el gateway devuelve 401 con ellas.** Si algo falla con
   un 401 inexplicable, la primera hipótesis es que ese componente todavía las usa.
   - **Regla dura: ninguna clave se escribe en un fichero del repo. Ninguna.** Ni en `.ts`,
     ni en `.mjs`, ni en SQL, ni en un comentario, ni "temporalmente". Van en `.env`
     (gitignored, ver `.env.example`) o en el Vault. Y quien las lee **falla ruidosamente
     si faltan**, nunca tira de un valor por defecto: así fue como esto pasó desapercibido.
   - **Las heredadas (`anon` y `service_role`, JWT que empiezan por `eyJ`) NO SE PUEDEN
     ROTAR.** No es que no encuentres el botón: Supabase eliminó la operación. Se sustituyen
     por `sb_publishable_...` (cliente) y `sb_secret_...` (servidor), que sí se crean, nombran
     y revocan por separado. No pierdas el tiempo buscando "rotar".
   - **En edge functions, una sola puerta: `claveServicio()` de
     `supabase/functions/shared/claveServicio.ts`.** Nunca `Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')`
     a pelo. Devuelve la nueva si está y la heredada si no, para que un despliegue no tenga
     que coincidir con un cambio de clave.
   - **Para autorizar llamadas internas (crons, triggers, otro backend): `peticionDeServicio(req)`.**
     **PROHIBIDO** el patrón que había antes —decodificar el JWT y mirar si `role === 'service_role'`—
     porque **no verifica la firma**: con `verify_jwt` apagado, cualquiera fabrica ese token.
     Y falla igual con las claves nuevas, que no son JWT y no tienen tres partes.
   - **Una secret key no es un JWT: viaja en la cabecera `apikey`, no en `Authorization: Bearer`.**
     Vale para `pg_net`, Database Webhooks y n8n. La clave se lee del Vault en cada llamada,
     nunca incrustada en el SQL.
   - **Las funciones que llama la base de datos necesitan `verify_jwt = false`** en
     `supabase/config.toml` — el verificador de la plataforma solo entiende JWT — **y por eso
     autorizan por su cuenta**. Si añades una función a esa lista, añádele también su
     `peticionDeServicio` o la dejas abierta al mundo.
   - **El cliente ya usa la publishable (28 ago 2026).** `sb_publishable_...` sustituye a la
     `anon` en los 20 ficheros que la llevaban incrustada (app, landing, demo, marketplace,
     portal, scripts de diagnóstico y specs E2E), en `EXPO_PUBLIC_SUPABASE_ANON_KEY` (`.env` y
     `.env.example`) y en la función `public.chispa_tts_keepwarm`. Es pública por diseño, así
     que va en el código igual que iba la `anon` — **no es un secreto**.
     El nombre de la variable NO cambió a propósito: lo leen `app.config.js`, los scripts de
     SEO y el build de Expo, y renombrarlo era un segundo fallo posible sin ninguna ganancia.
     **Trampa verificada: Metro incrusta los `EXPO_PUBLIC_*` como literal y cachea esa
     transformación por fichero.** Cambiar `.env` NO invalida los ficheros que no tocaste:
     el bundle salió con la clave vieja en dos sitios aunque el código fuente estaba limpio
     y los tests pasaban. Tras tocar una clave, reconstruir con la caché limpia y verificar
     **el bundle**, no el código:
     `rm -rf web/app .expo node_modules/.cache/metro && npm run build:web`
     y luego `grep -rl 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9' web/app/` → tiene que dar 0.
   - **La clave PUBLICA también tiene su puerta: `clavePublicable()` (28 ago 2026).** No
     basta con `claveServicio()`: **22 edge functions** creaban además un `userClient` con
     `createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {headers:{Authorization}})`
     para actuar EN NOMBRE de quien llama. Esa variable es la `anon` **heredada** — la
     documentación de Supabase la clasifica como *legacy key* junto a `SUPABASE_SERVICE_ROLE_KEY`.
     Al desactivar las heredadas el gateway las rechaza y esas 22 dejan de funcionar, aunque
     su cliente admin ya use la clave nueva. La sustituta es `SUPABASE_PUBLISHABLE_KEYS`
     (JSON indexado por nombre, igual que `SUPABASE_SECRET_KEYS`).
     Nunca `Deno.env.get('SUPABASE_ANON_KEY')` a pelo: `clavePublicable()`, o
     `clavePublicableOpcional()` si la función ya trata la ausencia como caso normal.
   - **Para saber quién usa todavía una clave heredada, los logs lo dicen:** `edge_logs`
     guarda `request.sb.jwt.apikey.payload.role` por petición. `anon`/`service_role` = clave
     heredada; vacío = clave nueva (no son JWT y no tienen carga). Es la única forma fiable
     de contestar "¿puedo apagarlas ya?" — el `curl` a `/rest/v1/` NO sirve, devuelve 401
     con cualquier clave, viva o muerta.
   - **APAGADAS. Fecha exacta: 29 ago 2026. Último 200 a las 11:16:20 UTC, primer 401 a las
     11:18:17 UTC.** Estado de los tres pasos manuales que quedaban:
     1. ✅ Publishable en `EXPO_PUBLIC_SUPABASE_ANON_KEY` de Vercel y redesplegado.
        Verificado en el bundle de producción, no en el código: 0 apariciones de la JWT
        heredada en `__common-*.js` y `entry-*.js`.
     2. ⚠️→✅ **Se hizo TARDE: la credencial de n8n se cambió después del apagón.**
        27 minutos de caída (11:18–11:45). Ver abajo lo que enseñó.
     3. ✅ Desactivadas en Settings → API Keys. `get_publishable_keys` da la `anon`
        con `disabled: true`.
     **Qué sobrevivió, comprobado en vivo el mismo día:** landing, portal público y app
     entera (login, RLS, agenda con datos), las 41 edge functions, el Vault (ya tenía
     `sb_secret_...`) y los 15 crons de `pg_cron`/`pg_net`. Desde el 28 ago a las 17:50 UTC
     ningún navegador había vuelto a usar la `anon` heredada: el cliente estaba migrado.

   > ### La caída de n8n del 29 ago 2026 (27 min) — lo que enseñó
   >
   > **Qué pasó.** Se desactivaron las heredadas antes de cambiar la credencial de n8n.
   > Sus tres workflows (`notificaciones_pendientes`, `expirar_citas_sin_senal`,
   > `marcar_notificacion_enviada`) devolvieron **401 cada 2 minutos de 11:18 a 11:40**:
   > ningún WhatsApp de ningún salón y los huecos de señal impagada sin liberar. Resuelto
   > a las 11:45 cambiando la credencial por la secret key del Vault (`service_role_key`).
   >
   > **Cómo se identifica en `edge_logs`:** `user_agent = axios/1.13.5` es n8n.
   > `rol_clave` (`request.sb.jwt.apikey.payload.role`) con valor = clave HEREDADA;
   > **vacío = clave nueva** (no son JWT, no tienen carga). Ese campo pasando de
   > `service_role` a vacío es la prueba de que el cambio entró.
   >
   > **Trampa que sigue viva:** una secret key **no es un JWT**. En un nodo *HTTP Request*
   > con `Authorization: Bearer` no cuela — va en la cabecera **`apikey`**. Con el nodo
   > Supabase nativo da igual: manda las dos.
   >
   > **No hubo backlog que recuperar, y no lo habrá la próxima.**
   > `notificaciones_pendientes` NO es una tabla de cola: calcula en vivo desde las
   > banderas de `citas` (`confirmacion_enviada`, `recordatorio_enviado`, `resena_enviada`,
   > `senal_enviada`). Al volver el servicio sale solo todo lo pendiente — se vieron 15
   > `marcar_notificacion_enviada` seguidas al restablecerse. Lo único que se pierde de
   > verdad es lo que se salga de su ventana durante la caída (el recordatorio de una cita
   > que ya pasó). Para medir el daño real de una caída, no busques una tabla:
   > `select count(*) from jsonb_array_elements(public.notificaciones_pendientes(500));`
   >
   > **La lección de orden:** antes de apagar una credencial, cambiarla PRIMERO en todo lo
   > que no despliegas tú (n8n, crons externos, integraciones). El código del repo estaba
   > listo desde el 28 ago; lo que falló fue lo que vive fuera de él.

   - **Vigilante `claves` (29 ago 2026).** `npm run vigilar` ahora falla si aparece una
     clave heredada o una `sb_secret_...` en cualquier fichero versionado, si una edge
     function lee `SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_ANON_KEY` a pelo, si crea un
     cliente sin pasar por `claveServicio()`/`clavePublicable()`, o si el bundle de
     `web/app/` lleva una clave vieja (la trampa de la caché de Metro). Barre por
     `git ls-files --cached --others`: lo gitignorado no está publicado, y así tarda
     0,2 s en vez de 45. La publishable NO es un hallazgo (es pública por diseño) y las
     fixtures cortas tipo `sb_secret_nueva` tampoco.
   - **En scripts de Node la variable es `SUPABASE_SECRET_KEY`**, no la heredada. Los que
     tiraban solo de `SUPABASE_SERVICE_ROLE_KEY` (importadores, diagnósticos, seed, worker
     de VeriFactu) ya prefieren la nueva y caen a la vieja solo por compatibilidad.
   - Tests: `deno task test:claves` (edge) · `npm run vigilar:test` (vigilante).
   - Trampa de Windows: **nunca `echo "X=y" >> .env`** en PowerShell. Escribe UTF-16 y deja el
     fichero ilegible para el CLI de Supabase. A mano, con el editor.

10. **VIGILANTES: lo que se rompe en silencio ya tiene quien lo mire (28 ago 2026).**
    Detalle y runbook: `docs/superpowers/plans/2026-08-28-vigilantes-de-regresion.md`.
    - **Tres capas.** (1) `scripts/vigilantes/*.mjs`: invariantes estáticos, sin red, en
      cada PR (`npm run vigilar`). (2) `public.vigilancia_bd()`: lo que solo se puede
      comprobar dentro de Postgres (la regla del parámetro, RLS sin InitPlan, ayudantes
      volátiles). (3) `tests/smoke/`: una pantalla, un test — carga, consola, red y
      botones. Las tres publican en la pestaña **Salud** del panel de staff.
    - **Dos niveles.** `bloqueante` tumba la CI (un usuario real vería algo falso o roto);
      `aviso` solo informa. La deuda heredada nace en `aviso` con línea base congelada
      (`scripts/vigilantes/knip-baseline.json`): así el trinquete solo gira hacia abajo y
      nadie acaba quitando el linter porque la CI lleva un mes en rojo.
    - **Un ancla perdida FALLA.** Si un regex deja de casar, el vigilante se ha quedado
      ciego y eso es un hallazgo bloqueante, no un verde. Es el único modo de que esta
      herramienta no se pudra sola. Si molesta, se arregla el ancla, nunca la comprobación.
    - **Salud ≠ Errores.** `errores_cliente` es "se rompió en casa de un cliente real, ya
      pasó, hay alguien esperando". `vigilancia_*` es "lo cazamos antes". Mezclarlas
      entierra el crash de un salón que paga bajo 66 exports muertos. Por eso son dos
      tablas y dos pestañas.
    - **Los invariantes repartidos son la fábrica de regresiones**, no el código: precios
      en 3 sitios, referidos en 4, tipos de solicitud en 2. Al añadir uno nuevo, añade su
      vigilante en el mismo commit o la próxima deriva será silenciosa otra vez.
    - **GitHub Actions NUNCA ve una clave de Supabase.** El recolector
      (`registrar-vigilancia`) autoriza con `VIGILANCIA_TOKEN`, un token propio que solo
      sirve para escribir en `vigilancia_*`. Va con `verify_jwt = false` y por eso
      comprueba por su cuenta (regla 9).
    - **El canario mudo no es verde.** Si lleva más de 26 h sin correr,
      `staff_vigilancia_resumen` lo marca y el panel lo dice: un panel en verde porque
      nadie está mirando es peor que uno en rojo.
    - **Y el cron que mira poco tampoco (29 ago 2026).** El job de `vigilar-agenda` llevaba
      desde su creación con `body := {'negocio_id':'prueba_46980'}` incrustado: 4.144
      ejecuciones, todas en verde, todas sobre un tenant de pruebas vacío, y **cero hallazgos
      de agenda escritos en toda la vida del sistema** mientras la cartera real no tenía ojos.
      Un cron correcto y un cron que no vigila nada dan exactamente el mismo verde si nadie
      pregunta *a cuántos* mira. Por eso `vigilancia_bd()` comprueba ahora el **alcance** del
      job (7) y su **existencia** (8), no solo que corra.
    - **Un trigger no puede leer un campo que su tabla no tiene (29 ago 2026).**
      `agenda_ojos_notify()` hacía `new.negocio_id` sobre `horarios_profesional`, que se llega
      por `profesional_id`. En PL/pgSQL eso no da null: lanza `42703`, y al ser `FOR EACH ROW`
      **tumba la escritura entera** — no se podía guardar el horario de un trabajador ni
      terminar el alta de un salón nuevo. Se lee la fila con
      `to_jsonb(coalesce(new, old))->>'campo'`, que devuelve null y no rompe. Lo vigila la
      comprobación 9 de `vigilancia_bd()`. Ojo con el dato de partida: `bloqueos_profesional`
      **sí** tiene `negocio_id` (se añadió después); la que no lo tiene es
      `horarios_profesional`. Hay comentarios en el repo que aún dicen que ninguna de las dos.
    - Correr: `npm run vigilar` · `npm run vigilar:bd` · `npm run vigilar:test` ·
      `npx playwright test tests/smoke --project=publico`.
    - **Radar de GitHub (29 ago 2026, familia 12 de la fase 2).** Lo que ya existía,
      instalado y no construido; los vigilantes propios siguen siendo los únicos que
      entienden de invariantes Mecha. Detalle:
      `docs/superpowers/plans/2026-08-29-vigilantes-fase2-radiografia.md` §12.
      - **Semgrep + zizmor** (workflow `seguridad.yml`) nacieron sustituyendo a
        CodeQL (entonces imposible: repo privado de cuenta personal, exige
        GHAS); desde que el repo volvió a público conviven con CodeQL default
        setup. Semgrep: solo severity ERROR bloquea; los falsos positivos se
        ignoran con `// nosemgrep` INLINE en la línea del hallazgo y comentario de
        por qué (precedente: el 3DES-CBC de Redsys es node-forge, no crypto de Node).
        zizmor: `--min-severity medium`, y las acciones van fijadas por SHA (con
        `# vX` al lado) — una acción nueva sin fijar vuelve a ponerlo en rojo.
      - **CodeQL default setup** activado (el repo volvió a ser público el 29 ago).
      - **Renovate** (`.github/renovate.json`) agrupa expo y supabase; sus PRs pasan
        la CI completa antes de mergearse. **CodeRabbit** (`.coderabbit.yaml`) es el
        revisor IA; sus comentarios son SIEMPRE aviso, nunca bloquean — la IA no
        tumba una CI. Sus instrucciones: `.github/copilot-instructions.md`.
      - **Node 22 en CI/Canario** (no 20): `node --test` no expande globs en 20 y
        `vigilar:test` nació muerto en CI sin que nadie lo viera hasta el 29 ago.
    - **Rendimiento medido, no opinado (29 ago 2026, familia 1 de la fase 2).**
      El smoke ya MIDE además de comprobar: `ms_carga`, long tasks (>50 ms),
      fps de scroll y **peticiones a Supabase por pantalla** (el detector de N+1).
      - Dos líneas base **por origen** (`tests/smoke/rendimiento-baseline.json`
        la CI local, `...baseline.canario.json` producción): producción carga
        ~5× más rápido que el espejo de CI y comparar una contra la base de la
        otra es puro ruido. El canario mide como un usuario de verdad cada hora.
      - Solo degeneración extrema (carga >3× base y >15 s) es `bloqueante`;
        todo lo demás avisa. Bajar la base es `--aprobar` (`--origen canario`
        para la suya): un acto consciente cuyo diff se ve en el repo.
      - **El fps se mide y se guarda, pero YA NO AVISA (29 ago 2026).** Se creia
        que "el del canario si vale, que mide como un usuario de verdad". Para la
        red y el backend es cierto; para el fps no: el canario corre en el MISMO
        `ubuntu-latest` headless y sin GPU que la CI, y lo unico que cambia entre
        los dos es la URL. Sin pantalla ni vsync, el fps de `requestAnimationFrame`
        lo marca un compositor por software -- por eso la linea base de equipo son
        **106 fps**, que ninguna pantalla real puede dar. En cuatro corridas del
        canario del 29 ago delato **seis pantallas distintas, nunca el mismo grupo
        dos veces**, y con la carga MEJORANDO a la vez. Eso no es una regresion,
        es ruido; y un vigilante que grita en falso cada hora es justo el motivo
        por el que se deja de mirar el panel. De esa misma medicion si se vigilan
        `ms_carga`, `long_tasks` y `peticiones`: CPU y red, que un runner mide
        bien.
      - Peso del bundle: `scripts/vigilantes/peso-bundle.mjs` tras `build:web`
        avisa si sube >5% sobre `scripts/vigilantes/peso-baseline.json`
        (8,20 MB / entry 1,05 MB congelados el 29 ago).
    - **VIGILANCIA DE SISTEMA, INVARIANTES DE DATOS Y CANAL DE SALIDA (30 ago 2026).**
      Nacio de la forense del 30 ago: tres desastres de produccion que ninguna capa vio
      (trigger con columna fantasma que tumbaba TODA alta de citas, sobrecarga de
      crear_cita_publica que devolia HTTP 300, y cero escrituras de prueba en la
      vigilancia). Lo que existe ahora:
      - `bd-triggers-ciegos`: columnas inexistentes en NEW/OLD y en SELECT cross-table
        dentro de funciones trigger. Funcion compartida con TG_TABLE_NAME = aviso
        (la rama puede no ejecutarse); sin ramificacion = bloqueante (42703 seguro).
      - `bd-sobrecargas-rpc`: bloqueante SOLO con el mismo conjunto de nombres de
        parametro en dos firmas (PGRST203 real; cerrar_caja con 3 y 4 args es legitimo).
        Grants de anon incoherentes entre firmas de una misma funcion = aviso.
      - `bd-escritura-critica`: INSERT real en citas con rollback automatico (pg_net
        solo despacha en COMMIT, nada se envia). Prefiere demo_salon_001. Y ojo: NO
        existe tabla `negocios` (el tenant es negocio_id TEXT) y citas.canal solo
        admite manual|web|whatsapp|instagram|agente_voz|asistente_ia.
      - `bd-invariantes`: DATOS en reposo, no esquema — solapes de agenda (108 pares
        historicos: la carrera del portal sigue sin constraint EXCLUDE porque los grupos
        comparten profesional a proposito), bonos con saldo imposible y arqueo de caja.
        **Convencion de caja verificada contra CobroSheet.tsx: total_cents YA INCLUYE
        la propina** (el comentario de 20260830210025 que dice "= total + propina"
        esta mal; con esa formula 161 cobros buenos darian descuadre). En la demo
        quedan 6 cobros con la convencion opuesta: invariante repartido real.
      - `ci-cadena-rota` + `trigger-cadenas`: deno test sin --allow-env resolviendo
        `deno task` a traves de deno.json (la forma exacta del incidente), y cascadas
        mutuas INSERT<->UPDATE en migraciones (inventario final: los DROP cuentan).
      - `meta-registro`: ningun vigilante puede quedarse fuera del runner ni de la
        edge (los 6 ficheros sueltos del equipo multi-agente fueron el motivo).
      - **Canal de salida**: `notificar.mjs` (Telegram, solo bloqueantes, dedupe por
        clave) e `issues.mjs` (un issue por bloqueante, re-comenta si ya esta abierto).
        Corren en ci.yml, vigilancia-bd.yml y dr-mensual.yml con secrets
        TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID. Y `enviar.mjs` valida el contrato de
        hallazgos (clave/nivel/ambito/titulo): un informe fuera de contrato no se
        publica a medias.
      - **DR**: `dr-backups.mjs` + `dr-mensual.yml` (dia 1 de cada mes): backups
        diarios al dia, PITR activo y recordatorio mensual de la prueba de
        restauracion. El secret es un access token PERSONAL (sbp_...) de la
        Management API en SUPABASE_ACCESS_TOKEN.
    - **Errores tragados y fallos silenciosos (29 ago 2026, familia 2 de la fase 2).**
      - **2b estático (`scripts/vigilantes/errores-tragados.mjs`):** analiza AST de TypeScript
        en `app/` y `components/`. Detecta fuego-y-olvido en funciones que pueden rechazar,
        `await` sin try/catch/catch encadenado en handlers, y llamadas a `supabase-js` cuyo
        `error` se ignora (las promesas de Supabase no rechazan, resuelven con `{ data, error }`).
        Línea base congelada en `scripts/vigilantes/errores-tragados-baseline.json`.
        Tests: `node --test scripts/vigilantes/errores-tragados.test.mjs` (18 tests).
      - **2a navegador (`tests/smoke/silencios.ts` + `scripts/vigilantes/silencios.mjs`):**
        tres oídos en el smoke para capturar lo que el botón hizo sin decirlo: promesas rotas
        (`unhandledrejection` en todos los documentos e iframes), diálogos nativos (`alert()`
        descartados automáticamente) y mensajes de error de sistema según catálogo anclado a
        `lib/errores.ts`. Línea base congelada en `tests/smoke/silencios-baseline.json`.
        Prueba de vida: `npx playwright test tests/smoke/silencios.spec.ts` (5 tests).
    - **Cinco vigilantes más de capa 1 (29 ago 2026).** `npm run vigilar` son ya 15 (el 30 ago
      se añadió `ecosistema-cuentas`, la gemela barata de `bd-ecosistema` para el PR: guarda de
      identidad congelando de verdad, nadie deduciendo al titular a mano, el tope fuera de
      `negocio_config` y `crear-acceso-empleado` preguntando antes de invitar).
      Los cinco nuevos llevan al PR cosas que hasta ahora solo se cazaban leyendo la
      BD en producción — o no se cazaban.
      - `edges-autorizadas.mjs`: toda edge con `verify_jwt = false` autoriza por su
        cuenta. **No busca una FORMA de llamar a `peticionDeServicio` sino que su
        resultado se CONSUMA**; una lista de formas permitidas solo acierta hasta que
        alguien escribe la cuarta (`agenda-optimizador` la usa dentro de un `&&`).
        Acepta también autorizar por sesión (`getUser` + 401), que es como cierran su
        segunda rama las funciones de dos modos.
      - `migraciones.mjs`: tabla sin RLS, política de escritura `using (true)`, la regla
        del parámetro, `grant … to anon` sin motivo escrito y cualquier `exec_sql`.
        **Reconoce las TRES pruebas de tenencia válidas y hay que conocer las tres o
        miente:** atarse al llamante, estar revocada de `anon`/`authenticated` (así se
        cerraron 17 el 28 ago) y el portal público, que no puede usar `auth.uid()`
        porque no hay sesión y en su lugar deriva el negocio del slug y exige un
        secreto por registro. Deuda heredada congelada en `HEREDADO`.
      - `husos.mjs`: ninguna edge usa horarios de salón sin pasarlos por
        `horariosAlRelojDelRuntime`. Marca **solo `setHours(`** y por cierre transitivo:
        con `getDay`/`getDate`/`getMonth` salían 22 libs de 40 y eso no lo lee nadie.
      - `planes.mjs`: lo que incluye cada plan vs. lo que se promete. **Cazó que cuatro
        textos decían "el mismo software" mientras el código gateaba seis funciones** —
        ver la trampa anotada en la sección de PLANES.
      - `horarios-convenio.mjs`: nadie copia `dia_semana` entre las dos tablas de horario
        sin `% 7`. **Cazó que el seed de la demo corría un día la disponibilidad de
        `/r/demo`.**
      - `panel-ambitos.mjs`: el panel de Salud conoce todos los ámbitos que se emiten.
      - **Lo que enseñó la tanda:** los cinco tuvieron un falso positivo antes de valer, y
        cada falso positivo enseñó algo del diseño real que el plan no sabía. Estrenar un
        vigilante sin mirar uno a uno sus primeros hallazgos es como no tenerlo.
    - **LA CAPA 2 YA CORRE SOLA (29 ago 2026).** Era el agujero número uno del plan
      maestro: `vigilancia_bd()` existía desde el 28 ago y **no la ejecutaba nadie**.
      - Edge **`ejecutar-vigilancia-bd`** (`verify_jwt = false`) + workflow
        **`vigilancia-bd.yml`**: cada 6 h, en cada push a `master` que toque `supabase/`,
        y a mano. **Actions sigue sin ver una clave de Supabase** (regla 4): solo viaja
        `VIGILANCIA_TOKEN` y la de servicio se queda dentro de la función.
      - La puerta del token vive en **`shared/tokenVigilancia.ts`**, compartida por las dos
        funciones que llama Actions. Estaba escrita a mano en una y se iba a copiar en la
        otra: un chequeo de autorización duplicado es el invariante repartido de manual.
      - `npm run vigilar:bd` son ya **cuatro**: `bd` (invariantes), `bd-rendimiento`
        (`pg_stat_statements`), `bd-migraciones` (la guardia) y **`bd-ecosistema`** (30 ago
        2026: el ecosistema de cuentas). Comparten `bd-comun.mjs`.
      - **`bd-ecosistema` mira lo que ningún otro miraba: el CUERPO de una función crítica.**
        Su comprobación 1 lee `guard_profile_identity_columns()` palabra por palabra y exige
        que congele con `new.x := old.x` —nunca `COALESCE`— las ocho columnas de identidad y
        facturación. Nació porque la versión desplegada de ese guarda no era la del repo y
        durante meses cualquier usuario con sesión pudo darse `role='owner'` y cambiarse el
        `negocio_id`. **Que una migración conste aplicada no dice nada de lo que corre hoy:
        una función se reescribe desde el dashboard sin dejar rastro en `schema_migrations`.**
        Si añades un control de seguridad en SQL, añade su ancla aquí en el mismo commit.
      - **La guardia de migraciones trae un falso positivo de serie, y hay que conocerlo:**
        el editor SQL del dashboard aplica el SQL pero **registra la versión con SU PROPIO
        timestamp**. Una migración aplicada por ahí sale como "sin aplicar" para siempre.
        *"La versión no consta" NO es "no se aplicó"* — pero tampoco es "seguro que sí": las
        conocidas van en `scripts/vigilantes/migraciones-conocidas.json` **con la prueba de
        cada una**, y el vigilante avisa si esa exención se queda obsoleta.
      - **Deriva encontrada al hacerlo:** `vigilancia_bd_rendimiento()` y
        `migraciones_sin_aplicar()` estaban **aplicadas en producción y su SQL no estaba en
        el repo**. Reconstruidas leyendo `pg_get_functiondef()` de producción, no de memoria.
    - **EL VIGILANTE DE CLAVES ESTABA CIEGO EN CI (arreglado el 29 ago 2026).** Su
      comprobación más importante —la del bundle, que es la que caza la caché de Metro—
      **no se ejecutó nunca**: el job `check` corre los vigilantes pero no compila la web,
      y el job `e2e` compilaba pero no los corría. `web/app/` está gitignorado, el
      recorrido empezaba con `if (!existsSync) return` y salía **verde sin mirar nada**.
      - Se coló porque **el ancla que faltaba no era un regex sino un DIRECTORIO**.
      - Regla general que sale de ahí: **si un vigilante depende de un artefacto que puede
        no estar, tiene que decir "no he podido mirar" en voz alta.** `existsSync(...)
        return` es la forma más silenciosa de mentir.
      - Arreglo: `VIGILAR_BUNDLE=1` hace bloqueante la ausencia (sin la variable sigue
        siendo un no-aplica legítimo, que es lo correcto en local), y el vigilante corre
        **también en el job `e2e` tras `build:web`**.
      - Además caza ya los **tokens personales `sbp_...`**, que le pasaban por delante: no
        abren una base de datos, abren la **cuenta** (Management API de toda la
        organización). Quitarlo del código NO lo desactiva — hay que **revocarlo**.
    - **Caché del navegador de Playwright** en CI y canario: el canario reinstalaba
      Chromium entero **24 veces al día**. La clave va por `package-lock.json`; con acierto
      solo se instalan las librerías del sistema, que no viven en `~/.cache`.

11. **Cada negocio habla lo suyo: perfil y vocabulario (17 dic 2026).** `lib/negocio/perfil.ts`
   define el tipo (`peluqueria | barberia | estetica | unas`), el tratamiento (`clientas | clientes`)
   y los módulos (`color`, `fases`, `presupuestos`). Solo la barbería cambia los defectos: habla de
   clientes y nace sin color, reposos ni presupuestos. Vive en `negocio_config.config` (`tipoSalon`,
   `tratamiento`, `modulos`): son preferencias del salón, no límites, así que pueden estar en una
   tabla que escribe el propio salón (al revés que el tope de profesionales de la auditoría del 30 ago).
   - **Ningún texto de pantalla escribe «clienta» a pelo**: `voz('Sin clienta', 'Sin cliente')`, de
     `lib/negocio/voz.ts`. La concordancia va entera dentro del par (`voz('Todas', 'Todos')`), nunca
     se calcula. Lo vigila `scripts/vigilantes/voz.mjs` (bloqueante); las excepciones (instrucciones a
     modelos de IA, CSS, claves de búsqueda, identificadores) van en `voz-excepciones.json` con su
     motivo y su número de veces. El portal público (`components/portal/`) es otra compilación y no
     conoce el perfil: se escribe sin género.
   - `perfil.ts` no importa nada y no usa tipos del DOM: también lo compilan las edge functions
     (`deno task check:edges` falla con `document` o `window.top`).
   - El perfil arranca síncrono desde localStorage y se reconcilia con la cuenta al entrar. Cambiar
     el vocabulario recarga la página una vez (los textos se leen al cargar cada módulo); los módulos
     se aplican en caliente con `usePerfilNegocio()` / `useModulo()`.
   - **Un módulo apagado esconde la oferta, nunca el dato**: una fórmula escrita, una cita con
     reposo o un presupuesto pendiente siguen a la vista.
   - Ajustes, el buscador y el catálogo filtran con `enUso()` por el campo `modulo`. Una pantalla o un
     ajuste nuevo de color, reposos o presupuestos se marca con su `modulo` en el mismo commit.
   - Demo: `demo.html?tipo=barberia` la enseña como barbería solo en esa pestaña y sin guardar nada.

12. **Citas a domicilio: el trayecto ocupa la agenda (17 dic 2026).** Módulo `domicilio` del perfil
   (decisión 11), apagado en todos los tipos de negocio. La cita lleva `domicilio`,
   `domicilio_direccion`, `traslado_antes_min` y `traslado_despues_min` (migración
   `20261217160000_citas_a_domicilio.sql`).
   - **La ida y la vuelta son ocupación de verdad, no un dibujo.** Las sella el trigger
     `citas_sellar_ventanas_ocupadas` dentro de `ventanas_ocupadas`, así que las defiende la misma
     exclusión que el resto de solapes (`citas_solape_profesional_excl`), y `hueco_libre` las
     descuenta en el portal. El cliente calcula lo mismo en `lib/retrasos.ts` (`ventanasActivas`)
     solo para avisar antes: quien manda es la base de datos. Si tocas una de las dos, toca la otra.
   - La dirección es un dato personal: `limpiar_clientas_y_citas` la borra al anonimizar. Los
     minutos de trayecto no identifican a nadie y se quedan.
   - **Desde el 19 dic 2026 el portal SÍ reserva a domicilio** (migración
     `20261219120000_domicilio_en_el_portal.sql`), si el salón enciende `domicilioEnPortal` en
     Ajustes → Tu salón → A domicilio. La configuración vive en `negocio_config.config`
     (`domicilioIdaMin`, `domicilioVueltaMin`, `domicilioTarifa`, `domicilioCodigosPostales`,
     `domicilioEquipo`, `domicilioSinServicios`, `domicilioZonas`) y en el servidor la lee **solo**
     `config_domicilio()`; el cliente la lee con `defectosDomicilio()`, `reglasEquipo()` y `leerZonas()`
     de `lib/portal/domicilio.ts`. Si cambias una, cambia la otra.
   - **Quién va a dónde y qué se hace en casa (21 dic 2026,
     `20261221120000_domicilio_quien_y_que.sql`).** `domicilioEquipo` es
     `{ profesional: 'salon' | 'domicilio' }` (sin apuntar = en los dos) y `domicilioSinServicios` la
     lista de lo que NO se hace en casa (de exclusión a propósito: un servicio nuevo nace pudiéndose
     hacer). `config_domicilio()` devuelve `solo_salon`, `solo_domicilio` y `sin_servicios`, **vacías
     con el módulo apagado**: un módulo apagado no deja el salón sin gente. Lo cumplen `slots_portal`
     y `dias_con_hueco` (lo que se ofrece), `validar_reserva` (lo que se guarda o se mueve; al mover
     una cita ya puesta solo cuenta si cambia de profesional) y `crear_cita_publica_grupo_interna`,
     que no pasa por `validar_reserva`. Una reserva a domicilio se crea A TRAVÉS de
     `crear_cita_publica`, que no sabe del domicilio: `crear_cita_publica_domicilio` lo marca con
     `set_config('mecha.reserva_a_domicilio', 'on', true)` y `validar_reserva` lo respeta. En la agenda
     manda el salón: «Nueva cita» y la ficha avisan, no prohíben.
   - El trayecto se comprueba llamando a `hueco_libre` (misma firma de siempre) con el inicio
     adelantado la ida y la duración alargada ida+vuelta. A domicilio no se ofrece el reposo de
     otra cita, y una cita a domicilio ya puesta no presta su reposo (`p_aprovecha and not
     c.domicilio`): mientras se tiñe en casa de alguien, el profesional no está en el salón.
   - RPCs públicas nuevas: `portal_dias_domicilio`, `disponibilidad_publica_domicilio` y
     `crear_cita_publica_domicilio` (esta valida dirección y código postal, y luego
     reutiliza `crear_cita_publica`/`_cadena`, así que el anti-abuso es el mismo). Están en la
     lista blanca de `vigilancia_bd_superficie_anon()`: si añades otra pública, añádela ahí.
   - **Precio y trayecto por zona (21 dic 2026, `20261221140000_domicilio_zonas.sql`).**
     `domicilioZonas` es `[{ nombre, codigos, tarifa, ida, vuelta }]`; lo que una zona no apunta es lo
     general. No se calcula nada con mapas: el salón pone los números. **`viaje_domicilio(negocio, cp)`**
     es la única que decide cuánto cuesta y cuánto se tarda ir a un código postal (manda la primera zona
     que lo tenga, y un código de una zona se atiende aunque «Dónde vas» no lo nombre); en el cliente
     es `viajeA()`. `portal_dias_domicilio` y `disponibilidad_publica_domicilio` reciben
     `p_codigo_postal` (por defecto null = lo general: así siguen valiendo las páginas en caché) y la
     firma vieja se BORRÓ, no se dejó al lado (PGRST203). `crear_cita_publica_domicilio` pasa el código
     postal a `validar_reserva` por `mecha.reserva_a_domicilio_cp`, o la validación de dentro usaría el
     trayecto general y rechazaría horas que con el corto sí caben. `portal_info` publica el precio de
     cada zona, nunca su trayecto. En «Nueva cita», si la dirección lleva el código de una zona se
     proponen sus números (lo tocado a mano no se pisa); al cambiar la hora de una cita desde
     `/app/cita/<id>` el código sale del final de la dirección guardada (`codigoPostalDe`).
   - **Tarifa de desplazamiento**: `citas.domicilio_tarifa`, solo en la PRIMERA cita de una cadena
     (se cobra una vez por visita). Al cobrar sale como línea propia «Desplazamiento» del ticket
     (`lineaDesplazamiento()` de `lib/agenda/dineroCita.ts`), tipo `servicio` y sin `ref_id`;
     nunca dentro de `pendienteCents`, o se cobraría dos veces.
   - «Nueva cita» tiene «A domicilio» (dirección, ida, vuelta y precio, con los valores del salón y
     la última dirección de esa persona) y «Repetir» copia el domicilio de la cita de origen. Una
     serie repetida se marca a domicilio cita a cita después de crearla; la que no tenga sitio para
     el trayecto se queda en el salón y se avisa.
   - Una reserva de grupo sigue sin mirar el trayecto.

13. **La marca del salón dentro del programa (17 dic 2026).** `config.marcaEnPrograma` (apagado
   por defecto) hace que la app use el color y el logo del salón en vez de los de Mecha. La fuente
   es la del portal (`negocio_portal.color_acento` y `logo_url`): una sola, no dos.
   - Todo pasa por `lib/negocio/marca.ts`, que **pisa las variables `--m-acento*`** con una hoja
     de estilos; el resto del programa no se entera. Por eso un color escrito a mano
     (`#D83A00` en vez de `var(--m-acento)` o `T.primary`) no sigue la marca del salón.
   - El salón puede elegir cualquier color, así que el módulo garantiza la lectura: oscurece o
     aclara lo justo para pasar AA en claro y en oscuro. Hay un test que barre 4.096 colores. Si
     añades una variable de acento a `app/globals.css`, añádela también ahí (el test compara la lista).
   - Arranca síncrono desde localStorage (sin parpadeo naranja) y la cuenta manda al entrar. Con la
     marca apagada no se hace ninguna consulta de más.
   - La siguen también la pestaña y el icono al guardarlo en el móvil, a dónde lleva «Volver a la web»
     y «Cerrar sesión» (`lib/negocio/salida.ts`), y los correos y el informe de los lunes
     (`shared/correoNegocio.ts`: un correo nuevo sale de ahí, no con su propio HTML). En un correo un
     SVG no se ve y un asunto con acentos muy largo rompe las cabeceras: ya lo resuelven `cabeceraCliente()` y `asunto()`.

14. **Lo que ve Google (22 dic 2026).** Todo sale de `scripts/seo/` en el build; no se edita el HTML generado.
   - **Una página sin contenido propio no se indexa.** Las ciudades y las parejas ciudad × servicio sin
     ningún salón llevan `noindex, follow` y no entran en el sitemap (`seIndexa()`); vuelven solas cuando
     entra un salón. Los alias nunca se indexan. Lo comprueba `npm run test:seo`: noindex y sitemap no
     pueden contradecirse.
   - **Guías en `scripts/seo/guias.mjs`** (`/guias/<slug>`): tienen que servir aunque no se contrate Mecha.
     Un precio ajeno lleva su web y su fecha; un ejemplo se llama ejemplo. `revisada` solo se cambia al
     volver a comprobar lo que dice: de ahí sale el `lastmod` (y `LANDINGS_REVISADAS` para las landings).
   - **VeriFactu:** el plazo es «antes del 6 de octubre de 2028» (Real Decreto-ley 43/2026, nota de la AEAT
     del 10 dic 2026). Ha cambiado varias veces: comprobarlo en la AEAT antes de escribir una fecha.
   - `web/llms.txt` y `llms-full.txt` dicen también lo que Mecha NO hace; su copia en la raíz es idéntica.
   - Tras publicar páginas nuevas: `npm run seo:avisar` (IndexNow: Bing y otros; Google va por Search Console).

15. **Red a domicilio (22 dic 2026).** Barberos que van a casas con el sello de una barbería. Es un
   módulo de Mecha, no otra app ni un subdominio: dentro, `app/(tabs)/red.web.tsx` y `components/red/`;
   fuera, `/barberos-a-domicilio` (`web/barberos-a-domicilio.html`, `web/assets/red.js`). Migración
   `20261222160000_red_a_domicilio.sql`; sus pruebas, por rol y sin dejar nada, en
   `supabase/tests/red_a_domicilio.sql` (se pasan sobre la copia restaurada).
   - **Nace apagada.** La enciende el staff barbería a barbería: panel → Cuentas → «Red a domicilio: Da el
     sello» (`staff_red`). Sin ninguna encendida, la página dice «Abrimos muy pronto» y no hay buscador.
   - Las tablas `red_*` tienen RLS y ninguna política: solo se tocan por funciones. Públicas hay tres
     (`red_buscar`, `red_avisame`, `crear_cita_publica_red`). Una pública nueva va en las DOS listas:
     la de `vigilancia_bd()` y la de `vigilancia_bd_superficie_anon()`.
   - `red_falta()` es la única que dice qué le falta a alguien para salir en la página: la usan la página y
     el panel, para que no digan cosas distintas.
   - **La barbería ve de cada barbero su contacto, su valoración, su cuota y cuántos clientes le ha traído
     la red. Nunca su agenda ni quiénes son sus clientes**: trabaja por su cuenta, y así tiene que seguir.
   - **Mecha no cobra ni envía nada aquí.** La cuota se paga en el enlace de pago de la barbería y ella marca
     «Ya paga» o «No ha pagado» (a los quince días deja de salir). `red_cuotas` guarda cada periodo con lo que
     valía la cuota entonces. Cobrarla sola, o avisar por WhatsApp, es tarea de Alexandro.
   - Mientras está en la red, la cuenta del barbero va incluida (`exenta`, para una persona); al salir pasa a
     30 días de prueba. A quien ya paga a Mecha no se le toca.
   - La reserva es la del portal con `?red=1&cp=`: empieza en «A domicilio», sin grupos y solo con lo que se
     hace en una casa. Solo cuentan para la cuota las personas que ha traído la red y han venido.
   - Para enseñarla sin datos de nadie: `/barberos-a-domicilio?ejemplo=1` y `/demo.html?share=1&red=1`.
   - La página lleva `noindex` y solo la enlazan los términos. Al abrir la red de verdad: quitarlo,
     añadirla al sitemap y enlazarla desde la portada.


16. **Web propia, club de fichas y tienda (22 dic 2026).** Lo que un negocio puede tener además del portal. Nace todo
   apagado: la web y el club los enciende el staff (panel → Cuentas), la tienda el negocio en Ajustes. Migraciones
   `20261222190000_web_propia.sql`, `…200000_club_de_fichas.sql` y `…210000_tienda_apartados.sql`; sus pruebas, en
   `supabase/tests/` (sobre la copia restaurada). Las cabeceras de esas migraciones cuentan el porqué de cada regla.
   - **Web propia** (`negocio_web`): portada, reservas, club, tienda y domicilio en `<slug>.mechaa.es`, con su icono y su
     tarjeta al compartir. Las direcciones salen SIEMPRE de `lib/negocio/enlaces.ts` (`urlNegocio`, `urlCorta`), nunca a
     mano; dentro del programa, la del negocio la da `useDireccion()` (`lib/negocio/miNegocio.ts`). `vercel.json` lleva las reglas por dominio y `scripts/serve-web.mjs` las imita: `<slug>.localhost:8080`. Un enlace
     antiguo de www salta a su sitio (`enSuDireccion`); los de pago no se mueven. Dar de alta una: dominio en Vercel, CNAME en
     Hostinger, panel de staff y volver a desplegar (el build deja hecho su HTML). `buscadores` nace apagado: se enciende
     cuando el negocio abre de verdad. Cada página trae sus textos (`lib/portal/textos/`) y el inglés común se baja aparte:
     hay que esperar a `useIdioma()` antes de pintar.
   - **Su marca, también en el programa**: con `marcaEnPrograma`, la barra, la carga, la pestaña y la entrada
     (`/acceso.html?negocio=<slug>`) llevan su logo. Y en una barbería se lee «barbería»: **ningún texto dice «salón» a pelo**,
     va en `local('Horario del salón')` (`lib/negocio/local.ts`), que cambia el nombre y lo que concuerda. Con huecos, como
     etiqueta (``local`${nombre} no está en el salón` ``). Lo vigila `voz.mjs`.
   - **Club de fichas**: cada cobro da fichas (disparador diferido `club_cobro`, que nunca impide cobrar) y se cambian por
     premios con unidades al mes. Todo movimiento pasa por `club_mover()`. **Las fichas no se compran, no se pasan y no se
     cambian por dinero: no añadas nada que lo haga.** Se entra con una llave personal, sin contraseña; lo que gasta o da
     fichas lleva `p_clave`, y al reintentar se manda la misma. Con club, «Fidelización» desaparece de Ajustes.
   - **La mesa y los sobres tienen ley.** En Madrid la ruleta es exclusiva de los casinos (Ley 6/2001, art. 8.1) y un sorteo
     entre clientes se comunica antes (arts. 4.1 y 15.3). Por eso cada juego lo permite antes el staff
     (`club_ajustes.juegos`), solo con un sí por escrito de quien lleve lo legal, y solo para mayores de edad confirmados en
     el local. Quien está marcado «de la casa» puede probarlo todo con el club cerrado.
   - **Tienda**: el stock marcado «En la web» se aparta hasta el cierre del siguiente día abierto y se paga en el local. Aquí
     no se cobra ni se envía nada. Lo que queda lo dice `tienda_queda()`; nombre y móvil se borran a los 30 días.
   - **Lo que sortea algo o compara un PIN llama a `exige_peticion_limpia()` en su primera línea** (migración
     `20261222180000`). PostgREST mete los filtros de la dirección en la misma sentencia que la función: con uno que falle
     cuando el resultado no gusta, se deshace todo, también el intento que apunta el límite. Así se podía probar el PIN del
     propietario sin tope. Lo vigila `vigilancia_bd_ecosistema()`.
   - **El stock sigue a la venta** (`20261222185000` y `20261222187000`): solo sale por `stock_sacar()`, se venda en el
     mostrador, con una cita, con un bono o con un vale, y vuelve al anular (`stock_devolver`, por la referencia del
     movimiento). No lo descuentes en ningún otro sitio.
   - **Un cobro que se corta no se cobra dos veces.** Cobrar varias citas son varias llamadas: `lib/caja/intentoCobro.ts`
     lleva la cuenta de cuáles han contestado y la pantalla dice lo que falta. Repetir es seguro porque cada cita admite
     un solo cobro y la venta de mostrador lleva `p_clave`. Una llamada nueva que cobre necesita lo mismo.
   - **Recorrido** (`/recorrido` en la web propia; `lib/portal/recorrido.ts`): el paseo que se manda a quien lleva el negocio, con
     sus páginas dentro en marcos. Solo enseña lo que tiene encendido, y para que el club se pueda probar lleva la llave detrás
     (`/recorrido#<llave>`). Su CSP es la única con `frame-src 'self'`. `?ejemplo=1` en la tienda y en `/domicilio` enseña cosas
     inventadas (`lib/portal/ejemplo.ts`, que se baja aparte) y siempre lo dice. Nadie lo enlaza ni lo indexa.
   - Tablas nuevas con RLS y sin políticas, como la red: solo por funciones. Una pública nueva va en las DOS listas de la
     decisión 12.

**Aplicar una migración (17 dic 2026).** `supabase db push` no funciona en este proyecto
(`LegacyDbPushMissingLocalError`: el historial remoto tiene versiones que no están en local). Se
aplica con `supabase db query --linked -o json -f <fichero>` (con `begin; … commit;` si tiene varios
pasos) y se registra SOLO esa versión con `supabase migration repair --status applied <versión>
--linked`. Antes, probarla sobre la copia restaurada (`CONSERVAR_CONTENEDOR=1 node
scripts/restaurar-bd-prueba.mjs`). Nunca con la copia diaria en marcha
(`systemctl --user is-active mecha-copia.service`).

**El informe de cada mañana (17 dic 2026).** `scripts/informe-matinal.mjs` manda por Telegram, a
las 08:30 desde el portátil (`mecha-informe.timer`, lo instala `scripts/instalar-informe-matinal.sh`),
lo que hay que mirar: copia de la base de datos, GitHub, vigilancia, errores, leads, soporte y
pruebas que caducan. Solo cuenta, no manda datos de nadie, y lo que no ha podido mirar lo dice.
Cuenta los leads con la misma regla que el panel (`es_prueba = false`): si cambia una, cambia la
otra. Probar sin mandar: `node scripts/informe-matinal.mjs --simular`. Y probarlo **dentro de
systemd**, no solo a mano: la copia diaria estuvo 17 días rota por esa diferencia.

## Convenciones de código

- Código en inglés, comentarios en español (sin emojis en código/UI).
- Marca "fuego": acento `#f4501e` (profundo `#c0260a`), fondos crema (`#f6f1ea`/`#fffdfb`).
  Tokens en `lib/designTokens.ts` (ojo: los `.web.tsx` aún redefinen TOKENS locales — deuda C14).
- **Móvil primero en la web app:** usar `useResponsive()` (`lib/hooks/useResponsive.ts`,
  isMobile <768) en TODA pantalla nueva. Trampas conocidas ya corregidas que no hay que repetir:
  - Grids con columnas px fijas (`'1fr 110px...'`) aplastan la columna `1fr` en móvil →
    usar layouts apilados o `minmax(0,1fr)` (los grid items no encogen sin minWidth 0).
  - Filas de cabecera con botones: `flexWrap` + textos cortos en móvil.
  - El átomo `Section` (SettingsAtoms) ya envuelve su header; `FieldRow` ya apila en móvil.

## Cómo ejecutar y probar

```bash
npm run build:web          # compila la app a web/app (necesario tras tocar app/, lib/, components/)
node scripts/serve-web.mjs # espejo local de Vercel en http://localhost:8080
npx tsc --noEmit           # typecheck (ignorar errores de supabase/functions: son Deno)
```
- Landing: `http://localhost:8080/` · Demo sin gastar visitas: `/demo.html?share=1`
- Software: `/app` (login por `/acceso.html`) · Portal demo: `/app/r/demo`
- La demo es interactiva y comparte datos. Se rehace sola cada dos horas (cron `resembrar-demo`) y sus visitas
  y cajas se mueven a fechas recientes (`refrescar_demo()`), para que nunca parezca abandonada.

## Estado y pendientes (actualizado 17 jun 2026 — detalle en informes/MEGA_INFORME_MECHA.md y sus adendos)

- Hecho y verificado: portal+QR, reseñas, lista de espera (v1), bloqueo clientes, etiquetas,
  consentimientos, fidelización v1, demo compartida estable, móvil de landing y software,
  endurecimiento de seguridad (exec_sql fuera, addons cerrados, anti-abuso, bucket privado).
- Hecho 13-14 jun (rama `feat/portal-reserva-online` lista para mergear a `master` para producción):
  landing recortada/premium + `especificaciones.html` aparte con acordeón interactivo y detalles;
  **login SSO de Google arreglado** (la landing maneja el callback que aterriza en la Site URL);
  inputs del software ya no se salen del marco (`box-sizing:border-box` global); equipo/informes sin
  scroll horizontal en móvil; botón "Volver a la web" en Ajustes móvil; tab bar móvil afinada;
  **rediseño total de la navegación móvil** (panel lateral deslizante sin overflow); cita sintética
  para el tour de la demo (para evitar campos vacíos); y ficha/cierres sticky en móvil.
- **IA / mensajería / pagos (Alexandro, en `master`, 16-17 jun) — HECHO:**
  - **RPCs base agentes IA (A1–A6):** `identificar_cliente`, `citas_de_cliente`, `cancelar/modificar_cita_publica`,
    `crear_cita_publica` con canal, `cita_publica` (getter anónimo), tabla+RPC `conversaciones_ia`.
  - **Motor de notificaciones WhatsApp** ACTIVO (workflow n8n, cron-pull 2 min): confirmación + recordatorio +
    petición de reseña + **enlace de señal**; al reagendar reenvía la confirmación. Validado E2E (envío real a móvil).
  - **Agente WhatsApp entrante** (n8n + LLM gpt-4o vía OpenRouter + RPCs): responde, consulta catálogo y reserva.
  - **Stripe señal P1:** edge functions `crear-checkout-senal` + `stripe-webhook` (ya en `supabase/functions/`),
    **página de pago `/app/pago/[ref]`** (+ `/app/pago/ok`), y **cron de expiración** (`expirar_citas_sin_senal`:
    libera el hueco si no se paga en 15 min, workflow n8n "Mecha — Expirar señales").
  - **Página de autogestión del cliente `/app/cita/[id]`** (ver/cambiar/cancelar). Rutas `cita` y `pago`
    exentas de los guards de auth en `app/_layout.tsx` (como `r`/`resena`).
- **Precios PÚBLICOS (reestructura del 7 ago 2026):** Esencial **39 €/mes**, Estudio **59 €/mes**
  (+IVA). **Ojo: el precio SÍ gatea funciones** — Esencial trae la base (agenda, fichas, portal,
  recordatorios, caja, informes, equipo, VeriFactu) y Estudio añade presupuestos, inventario,
  reseñas, señales, campañas y lista de espera. Esta línea dijo lo contrario hasta el 29 ago 2026 y
  el código nunca fue eso: lo vigila ahora `scripts/vigilantes/planes.mjs`. Aparte y
  opcional sobre cualquiera de los dos: addon **Recepcionistas** (IA), por WhatsApp +19 €/mes, por
  voz +29 €/mes, o completo (WhatsApp+voz) +39 €/mes. 1 mes gratis sin tarjeta, sin permanencia, 0%
  comisiones, profesionales ilimitados. Viven en TRES sitios que hay que cambiar a la vez: la sección
  `#precios` de `web/index.html` (incluidos los datos estructurados y el FAQ), el `SYSTEM_PROMPT` de
  `supabase/functions/chispa-landing/index.ts` (el asistente los recita de memoria) y `lib/planes.ts`.
- **REFERIDOS (tabla fijada el 23 ago 2026).** Red de 3 niveles: **−10 %** por cada salón que traes
  tú, **−4 %** por los que traen ellos y **−2 %** por el tercer nivel, **tope 30 %**. Al llegar al
  tope, cada salón de pago que sigue entrando da **1 mes gratis** en vez de más porcentaje. Quien
  entra con tu enlace: **−15 %** de bienvenida + migración y configuración sin coste.
  Fuente única: `archive/migraciones-legacy/referidos-tope-30-y-meses-gratis.sql`. Vive en CUATRO sitios que hay
  que cambiar a la vez: esa migración, la sección `#hermano` de `web/index.html` (con su FAQ en los
  datos estructurados), el modal "Recomendar" de `web/demo.html` y `TabReferidos` en
  `app/(tabs)/configuracion.web.tsx`. Ojo con dos trampas ya pisadas: el motor contaba solo
  `plan='full'` (valor histórico, hoy no lo tiene casi nadie) y el plan por sí solo no dice que
  alguien pague — hace falta `suscripcion_estado`; y cuenta solo el `owner`, o un salón con seis
  empleados valdría por seis referidos.
- **QUIÉN PAGA (`suscripcion_estado`), y cómo se marca (23 ago 2026).** Es la única columna que
  dice si un salón paga; el plan no (un salón en prueba también tiene plan `estudio`). Normalmente
  la escribe **solo** el webhook de Stripe (`aplicar_suscripcion_stripe`, service_role). Para quien
  paga por transferencia, en efectivo o con un acuerdo aparte está `staff_set_cobro_manual`
  (`archive/migraciones-legacy/staff-marcar-cobro-fuera-de-stripe.sql`), en el panel de staff → Cuentas → "Cobro".
  Reglas: **Stripe manda** (si hay `stripe_subscription_id` la RPC se niega, o el siguiente evento
  lo revertiría), se marca en la fila del `owner`, no se marca un plan `free`, es reversible
  (guarda el estado previo) y deja rastro en `eventos_negocio`. **No es para regalar acceso**: una
  cortesía va por la prueba de 30 días o `staff_grant_full_access`, y no debe contar como referido
  de pago. `activa` significa siempre "este salón paga".
- **PLANES que limitan de verdad (3 ago 2026, IA separada en addon el 7 ago 2026).** `profiles.plan`
  ∈ `free | esencial | estudio` (`full` = valor histórico, se lee como `estudio`; ninguna cuenta
  antigua pierde nada). **Fuente única de qué incluye cada plan: `lib/planes.ts`** — debe cuadrar
  con la sección de precios.
  - **Esencial (8):** agenda, fichas, portal, recordatorios, caja, informes, equipo, VeriFactu.
    **Estudio (14):** todo lo anterior **+** presupuestos, inventario, reseñas, señales, campañas y
    lista de espera. Es lo que venden las tarjetas visibles de `#precios`.
  - Trampa que costó encontrarla: durante semanas cuatro sitios dijeron "los dos dan el mismo
    software" (esta línea, dos comentarios de `lib/planes.ts` y el JSON-LD de la landing) mientras
    `PLAN_FUNCIONES` gateaba seis funciones. Lo peor no era el SEO: `SeccionSuscripcion.web.tsx`
    le enseñaba a un salón que YA pagaba Esencial que su plan incluía señales, campañas y lista de
    espera. Hoy ese resumen se **compone** de `PLAN_FUNCIONES` en vez de escribirse a mano.
  - La IA (Chispa por WhatsApp y el agente de voz) ya NO depende del plan: es el addon
    `profiles.ia_nivel` (`ninguna | whatsapp | voz | completa`), ortogonal a Esencial/Estudio.
  - Se aplica en: menú lateral (esconde lo que no entra), pantallas (`withPlanGate`/`ia_nivel`) y
    **servidor** (la edge `agenda-asistente` devuelve 402 sin el nivel de IA correspondiente: gasta
    tokens, esconder el botón no es un control de acceso).
  - El plan lo contrata el **SALÓN, no la cuenta**: la fuente es el `owner` y el resto del equipo
    lo hereda (`plan_del_negocio` / `sincronizar_plan_negocio`). `staff_set_plan` y
    `staff_grant_full_access` propagan a todo el negocio. `demo_salon_001` queda fuera.
  - `profiles.plan` **no se puede tocar desde el cliente**: el trigger `guard_profile_identity_columns`
    congela `role`, `negocio_id` **y `plan`**. Solo cambia dentro de funciones `security definer`
    que marquen `mecha.identity_ctx`. (Antes cualquiera se ponía `plan='estudio'` y el 402 del
    servidor no servía de nada, porque leía ese mismo campo.)
  - `demo_salon_001` está EXENTA: la demo es el escaparate y debe enseñarlo todo.
- **ECOSISTEMA DE CUENTAS: propietario + trabajadores (3 ago 2026).** Un salón = un `owner` (quien
  paga) + sus trabajadores, todos con `negocio_id` común y su propio correo de acceso.
  - **Dos cosas distintas que se confunden:** la **ficha** (`profesionales`, la columna de la agenda,
    sirve aunque esa persona no entre nunca) y la **cuenta** (`profiles` + `auth`, el correo con el
    que se entra). Se unen por `profesionales.profile_id`. Ficha sin cuenta = normal; cuenta sin
    ficha (rol profesional) = error, entra pero nadie puede darle citas.
  - **Tener perfil ≠ poder entrar.** El perfil se crea AL INVITAR. El estado real (`activa` /
    `pendiente`) sale de `auth.users.last_sign_in_at` vía la RPC **`equipo_cuentas()`** (owner/admin).
  - **Invitar / reenviar / revocar**: todo en la edge `crear-acceso-empleado` (campo `accion`).
    La invitación aterriza en **`/restablecer.html`**, donde la persona ELIGE SU CONTRASEÑA
    (antes iba a `acceso.html`, que la trataba como login normal: entraba una vez y nunca más).
    El enlace es nuestro, firmado y de 7 días (`shared/invitacion.ts`; lo abre la edge pública
    `abrir-invitacion`): los de Supabase duran una hora y los gasta el antivirus del correo. El de
    cambiar la contraseña dura una hora y solo se gasta al guardar. **Sin un enlace bueno esa página
    nunca enseña el formulario**: antes cambiaba la contraseña de quien tuviera la sesión abierta.
    Retirar un acceso pasa por `borrar_cuenta_datos`, o quien ya había dado una cita no se podía borrar.
    Al invitar se puede pasar `profesional_id` (vincula la ficha en el servidor) o `crear_ficha`.
  - Capa común en el cliente: **`lib/equipoAccesos.ts`** — la usan Equipo y Ajustes → Accesos y roles.
  - Un trabajador NO ve la pantalla de "completa tu salón" ni la de contratar: `acceso.html`
    distingue por `role`.
  - El tenant de la demo **no expone cuentas reales**: ahí nacen todos los registros, así que la
    política de SELECT y `equipo_cuentas()` filtran por `profiles.es_cuenta_demo` (las 4 de atrezzo).

  > ### La auditoría del ecosistema de cuentas (30 ago 2026)
  >
  > Cinco cosas que llevaban meses rotas y que ningún vigilante miraba. Se cuentan juntas
  > porque comparten una forma: **nada fallaba**. Cada una devolvía un cero razonable y
  > seguía, y eso es lo que las hizo invisibles.
  >
  > **1. El guarda de identidad de `profiles` no guardaba nada.** La versión DESPLEGADA de
  > `guard_profile_identity_columns()` no era la del repo: alguien la reescribió desde el
  > editor SQL cambiando `new.plan := old.plan` por `COALESCE(new.plan, old.plan)`, quitando
  > la línea de `role` y añadiendo una salida por `service_role`. **COALESCE solo rellena
  > nulos**: si la fila nueva trae un valor —que es lo que trae cualquier UPDATE— lo deja
  > pasar. Con la política `profiles_update_all` (`id = auth.uid()`), eso significaba que
  > **cualquier usuario con sesión reescribía su propia fila**. Comprobado con
  > `set local role authenticated` y el uid de un empleado real: `role='owner'`,
  > `plan='estudio'`, `suscripcion_estado='activa'`, `trial_ends_at` a diez años y
  > **`negocio_id` apuntando a otro salón** — que es la columna de la que vive
  > `my_negocio_id_text()` y con ella TODA la RLS multi-tenant. Los seis cambios se
  > guardaron sin un solo error.
  > **La lección, que es la que importa:** el repo estaba BIEN. Lo que faltaba es que
  > **nada compara la definición desplegada de una función con la del repo** —
  > `bd-migraciones.mjs` compara *versiones de migración*, no *cuerpos de función*. De las
  > funciones que SON un control de seguridad no basta con saber que existen: hay que
  > comprobar que **siguen diciendo lo que tienen que decir**. Lo hace ahora la
  > comprobación 1 de `vigilancia_bd_ecosistema()`, palabra por palabra, y su gemela
  > barata en `scripts/vigilantes/ecosistema-cuentas.mjs` para el PR.
  >
  > **2. Cinco de siete salones no tenían propietario.** Nadie lo había cambiado (ni un
  > `rol_cambiado` en `eventos_negocio`): nacieron así. Y "salón sin propietario" apagaba
  > **seis subsistemas a la vez**, porque los seis deducían al titular con la misma consulta
  > copiada, `role='owner' order by created_at limit 1`, y ninguno fallaba al no encontrar
  > a nadie: `plan_del_negocio()` decía `free` mientras las filas decían `estudio`;
  > `sincronizar_plan_negocio()` hacía `return 0` y el plan no llegaba al equipo;
  > `caducar_pruebas_vencidas()` **no iba a caducar esas pruebas jamás**;
  > `staff_set_cobro_manual` contestaba `no_es_owner`; el motor de referidos los contaba
  > como cero; y el panel escondía el selector de Cobro. **Hoy hay una sola definición:
  > `titular_del_negocio()`**, que devuelve el owner más antiguo y, si no hay ninguno, la
  > cuenta más antigua — nunca null. La incoherencia sale por la vigilancia
  > (`bd/salon-sin-titular`), no por seis funciones apagándose en silencio.
  > `staff_set_role` ya no deja degradar al último propietario (`ultimo_propietario`).
  >
  > **3. El modo de acceso y las cuentas se contradecían.** Un salón puede entrar de dos
  > formas: `individual` (cada persona su correo) o `compartido` (un correo + selector de
  > "¿quién eres?" + PIN). Son **dos modelos de identidad distintos** — en compartido el rol
  > efectivo lo elige quien está delante de la tablet (`lib/identidadActiva.ts`), en
  > individual lo dice `profiles.role` — y nada impedía tenerlos encendidos a la vez.
  > El único salón real estaba así. Con los dos activos, *qué puede hacer una persona*
  > depende de por dónde entró, no de quién es. Ahora `set_acceso_salon_modo` y
  > `staff_set_acceso_modo` se niegan (`hay_cuentas_individuales:N`); staff puede
  > `p_forzar` para un salón a medio migrar, queda en `eventos_negocio` y el conflicto
  > se sigue viendo hasta resolverlo. **`revocar` nunca se bloquea**: es como el salón
  > sale del conflicto.
  >
  > **4. El tope de profesionales se lo subía el propio cliente.** Vivía en
  > `negocio_config.config->>'limiteProfesionales'`, y esa tabla tiene una política RLS que
  > deja a cualquier miembro del salón escribir el blob entero. Comprobado: 15 → 999 en un
  > solo `insert ... on conflict do update`. **Un límite que pone Mecha no puede vivir en
  > una tabla que escribe el cliente**: ahora está en `public.negocio_limites` (sin
  > políticas, solo por RPC de staff) y se lee con `limite_negocio(negocio_id, clave)`.
  > Regla general: antes de poner un límite, pregúntate quién puede escribir la fila donde
  > lo guardas.
  >
  > **5. `crear-acceso-empleado` invitaba sin mirar nada** — ni el modo, ni el plan
  > (`equipo` está en Esencial y Estudio, no en `free`), ni la prueba caducada, ni cuántas
  > cuentas había. La regla vive entera en **`evaluar_alta_de_acceso()`** y la preguntan los
  > dos lados: la edge antes de invitar y la pantalla (`mi_alta_de_acceso()` →
  > `consultarAltaDeAcceso()`) para saber si enseñar el botón. El texto del "por qué no"
  > lo escribe el SERVIDOR y lo relata el cliente: si cada pantalla lo redactara, sería
  > otro invariante repartido.
- **CUENTAS DE PRUEBA vs. CARTERA (30 ago 2026).** De siete salones, **seis eran nuestros**
  (demo, dos de pruebas, dos con correo `@novanoidai.com`, un "Testv3") y el panel los contaba
  como mercado: "9 cuentas en 7 negocios · 3 pruebas activas" no describía nada. En Leads,
  **22 de 23 eran pruebas propias** y el único real estaba en `ganada`; la pestaña anunciaba
  22 nuevos de ruido, que es la forma más rápida de que se deje de mirar un panel.
  - Fuente: `public.negocio_clasificacion` (`real | interno | prueba | demo`), que solo toca
    el staff (`staff_set_clasificacion`). La siembra inicial solo marca lo que se puede
    afirmar con una regla objetiva; **un falso "interno" esconde un cliente, que es el error
    caro**, así que el resto se deja en `real` y se marca a mano.
  - Los leads llevan `solicitudes.es_prueba` (+ columna `origen`, que antes solo vivía dentro
    de `meta->>origen` y solo la ponían dos de los cinco tipos). Auto-marcado solo por dominio
    propio (`@novanoidai.com`, `@novanoidtest.com`, `@mecha.app`) o correo del equipo.
  - **Los badges cuentan lo que hay que ATENDER, no lo que hay guardado.** Errores cuenta solo
    lo que le pasó a un salón real (o a un anónimo, que puede ser un prospecto); Leads, solo
    los reales sin contactar. Un número que nunca baja se deja de mirar.
- **DE DÓNDE VIENE CADA COSA QUE LLEGA AL STAFF (30 ago 2026).** Tres de las cinco corrientes
  no sabían decir de qué salón venían:
  - `crear_mensaje_soporte()` metía `nombre_negocio` (el **rótulo**, texto libre) dentro de la
    columna **`negocio_id`**. El join de `staff_mensajes_soporte` nunca casaba y caía al
    `coalesce`: en pantalla se veía bien **por accidente**, pero el mensaje no estaba atado a
    ningún tenant. Ahora van en columnas distintas y el panel enseña clasificación y plan de
    quien escribe.
  - **76 de los 130 errores** eran del portal público con `negocio_id` NULL, porque
    `registrar_error_cliente` lo saca de `my_negocio_id_text()` y ahí no hay sesión — pero la
    URL lleva el slug delante. Ahora el salón se **deduce de la ruta** (nunca se acepta por
    parámetro: el cliente ya controla su URL, así que no gana nada, y no abrimos un campo
    donde escribir el id de otro).
  - Y `deducirOrigen()` de `lib/reportarError.ts` buscaba `/r/` cuando la ruta real es
    **`/app/r/<slug>`** (la app va montada en `/app`): los errores del portal se clasificaban
    como `app` salvo los que traían el origen a mano. El panel filtra por ese campo, así que
    un error del portal escondido entre los de la app es un error que nadie mira.
- **Contacto comercial: TRES vías** en `#precios` (llamada de 10 min · mensaje · "quiero el
  software"). Todas dejan la solicitud en `solicitudes` **y** avisan por correo con la edge
  `notificar-solicitud` (SMTP de Hostinger): a `contacto@mechaa.es` con los datos y al interesado
  la confirmación. Al añadir un `tipo` de solicitud hay que tocar DOS sitios: la función
  `crear_solicitud_publica` **y** el CHECK de la tabla `solicitudes`.
- **Contraseñas filtradas: RESUELTO sin Supabase Pro.** La opción "Leaked password protection" del
  dashboard es de plan de pago, así que la comprobación se hace por nuestra cuenta contra
  HaveIBeenPwned con k-anonimato: en el servidor al crear cuenta (`supabase/functions/signup-free`)
  y en el navegador al cambiarla (`web/assets/auth.js`). NO buscar el interruptor del dashboard.
- **Pendientes prioritarios:**
  1. Manual (Carlos): rotar credenciales Google de `Documentacion/n8n/`.
  2. UI (Carlos): badge "señal pagada" en la ficha de la cita.
  3. Stripe: cobro por QR en el local (P2) — §8 del informe.
  4. Matching automático de lista de espera + avisos (el motor de envío ya existe = Alexandro; falta el matching SQL).
  5. Operacionalizar el **agente de voz Retell** (Alexandro; número Zadarma ya disponible) — se deja para el final.
  6. Externo (usuario): apuntar **DNS de `mecha.app`** a Vercel + pasar la app Meta a producción (para clientes reales).
  7. Caja fiscal M-CJ (doc modular 5): NO improvisar, requiere fiscalista.
- **No hacer aún** (disciplina del dossier): inventario, app nativa del cliente final,
  contabilidad, precios dinámicos. (El marketplace estaba aquí: la red a domicilio, decisión 15, la pidió
  Carlos el 22 dic 2026.)
