# Rama `fase-b/rework`

Fase A (arreglos de seguridad y de lógica) y Fase B (rework de la web, el portal y la app, con el
logo K y el modo oscuro). No está en producción.

## Antes de tocar nada

- **Producción sale de `master`.** Vercel publica `master` en mechaa.es y hay un salón real
  usándola. No fusiones esta rama en `master` sin Carlos: la subida se hace con él (`SUBIDA.md`).
- **La base de datos ya va por delante.** Las migraciones de esta rama ya están aplicadas en
  producción. No las relances ni hagas `supabase db push`. Para un cambio nuevo, sigue
  `.agents/skills/migracion-bd-segura/SKILL.md`.
- **El repo es público.** Ninguna clave en ficheros, nada de `informes/` y ningún dato de clientas.
  Las claves van en `.env`, con la plantilla de `.env.example`.
- Prueba solo sobre la demo (`demo_salon_001`) y no mandes mensajes reales.

## Verla en local

```bash
npm install
npx expo export -p web --output-dir web/app && node scripts/postbuild-web.mjs
PORT=8095 node scripts/serve-web.mjs
```

- Landing: http://localhost:8095/
- Entrar: http://localhost:8095/acceso.html
- Demo sin cuenta: http://localhost:8095/demo.html?share=1
- Portal de reservas: http://localhost:8095/app/r/demo

No uses `npm run build:web` solo para verla: regenera las páginas SEO y los sitemaps versionados.

## Comprobar

```bash
npx tsc --noEmit
npm run -s vigilar:test
PW_NO_SERVER=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:8095 npx playwright test tests/smoke/pantallas.spec.ts tests/smoke/silencios.spec.ts --project=publico
```

Al subirla, el 9 nov 2026: `tsc` limpio, 496 de 496 pruebas y humo 25 de 25. Parte de las pruebas
llama a Supabase y necesita el `.env`. Si `tsc` se queja de rutas que no existen, borra
`.expo/types/router.d.ts`: es generado y se queda viejo.

## Qué leer

- `LENGUAJE.md`: el lenguaje visual y las reglas de los textos. Manda sobre lo demás.
- `FRENTES.md`: cómo se repartió el trabajo y las reglas que siguió cada frente.
- `DECISIONES-PARA-CARLOS.md`: lo que espera su sí.
- `SUBIDA.md`: los pasos para publicar y las edge functions que salen con la subida.
- `inventario-ajustes.md`: cada ajuste, quién lo lee de verdad y qué se hizo con él.
