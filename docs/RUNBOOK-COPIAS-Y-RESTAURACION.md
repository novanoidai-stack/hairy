# Copias y restauración

Supabase Free no hace copias, y el historial de migraciones no reconstruye la BD (406 versiones
aplicadas, 123 ficheros). Esta copia es lo único que permite levantar Mecha desde cero.

## Qué hay

`~/Documentos/mecha-copias-bd/AAAA-MM-DD/`, una carpeta por día, se conservan 14:

| Fichero | Qué es |
|---|---|
| `esquema.sql` | Tablas, funciones, políticas y triggers de `public` |
| `esquema-auth.sql` | Esquema de `auth`, solo para la prueba de restauración |
| `extras.sql` | Lo que el dump no trae: crons, buckets, políticas de Storage, triggers de `auth` y **los permisos exactos** |
| `datos-public.sql`, `datos-auth.sql` | Los datos |
| `historial-migraciones.sql` | El historial remoto |
| `ficheros/` | Fotos, logos y PDF de Storage |
| `SHA256SUMS` | Huellas de todo lo anterior |

Lleva datos personales: no sale de este ordenador sin cifrar, ni va al repo.

## Hacer una copia

Corre sola cada día (`mecha-copia.timer`). Si el ordenador estaba apagado, al encenderlo. A mano:

```bash
node scripts/copia-bd.mjs
```

Ver cómo fue la última:

```bash
journalctl --user -u mecha-copia -n 20
```

## Probar que restaura

```bash
node scripts/restaurar-bd-prueba.mjs
```

Levanta un Postgres de Supabase desechable, carga la copia y compara con producción tablas,
columnas, código de funciones, políticas, triggers, índices, permisos, crons y filas. Solo lee de
producción. **Hacerlo una vez al mes y después de cualquier cambio en estos scripts.**

## Restaurar de verdad en un proyecto nuevo

1. Crear el proyecto en la misma región (`eu-west-1`).
2. Cargar, en este orden y con la cadena de conexión del proyecto nuevo:

   ```bash
   read -rsp "Cadena de conexion del proyecto nuevo: " DB; echo
   D=~/Documentos/mecha-copias-bd/$(ls ~/Documentos/mecha-copias-bd | tail -1)
   psql "$DB" -f "$D/esquema.sql"
   psql "$DB" -c "set session_replication_role = replica" -f "$D/datos-auth.sql"
   psql "$DB" -c "set session_replication_role = replica" -f "$D/datos-public.sql"
   psql "$DB" -f "$D/extras.sql"
   ```

3. **`extras.sql` no es opcional.** Un proyecto nuevo da `EXECUTE` a `anon` y `authenticated` al crear
   cada función, y el `REVOKE` del dump no lo quita: sin los permisos de `extras.sql`, las 391
   funciones quedan abiertas a cualquiera sin cuenta.
4. Recrear a mano lo que no está en ninguna copia: los secretos del Vault (`extras.sql` lista sus
   nombres), los secrets de las edge functions, los ajustes de Auth del panel y la URL del proyecto
   en Vercel y n8n.
5. Subir `ficheros/` a sus buckets y desplegar las edge functions con `supabase functions deploy`.
6. Pasar los vigilantes: `node scripts/vigilantes/index.mjs --bd`.
