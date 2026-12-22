// Avisa a los buscadores con IndexNow (Bing, Yandex, Seznam, Naver) de las URL del sitemap. Google no lo
// usa: para Google estan el sitemap y Search Console. La clave es publica por diseno (la comprueban
// leyendo web/<clave>.txt); no abre nada.
//
//   node scripts/seo/indexnow.mjs            manda lo cambiado en los ultimos 7 dias
//   node scripts/seo/indexnow.mjs --todo     manda todo el sitemap
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, BASE_URL } from './data.mjs';

const CLAVE = '35d49f62ef487b0ab4fe9f5ff96dd482';
const xml = readFileSync(join(root, 'web', 'sitemap.xml'), 'utf8');
const desde = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)]
  .filter(([, , fecha]) => process.argv.includes('--todo') || fecha >= desde)
  .map(([, loc]) => loc);

if (urlList.length === 0) { console.log('[indexnow] nada que avisar.'); process.exit(0); }
const r = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(BASE_URL).host, key: CLAVE, keyLocation: `${BASE_URL}/${CLAVE}.txt`, urlList }),
});
console.log(`[indexnow] ${urlList.length} URL enviadas: HTTP ${r.status}`);
process.exit(r.ok ? 0 : 1);
