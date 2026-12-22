// Pone la contrasena de una cuenta que hemos creado nosotros. La escribe quien la va a usar, en su
// terminal y sin que se vea: no pasa por ningun chat, ni por un fichero, ni por el historial.
//
//   node scripts/poner-contrasena.mjs correo@ejemplo.com
//
// Necesita SUPABASE_SECRET_KEY en .env. Mismas reglas que la web: ocho caracteres o mas, y que no
// este en una filtracion conocida (se pregunta con los cinco primeros caracteres de su huella).

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const env = join(dirname(dirname(fileURLToPath(import.meta.url))), '.env');
if (existsSync(env)) process.loadEnvFile(env);
const BASE = (process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
const CLAVE = process.env.SUPABASE_SECRET_KEY;

function salir(texto) {
  console.error(texto);
  process.exit(1);
}

function preguntarOculto(texto) {
  return new Promise((ok) => {
    const { stdin, stdout } = process;
    let valor = '';
    stdout.write(texto);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const alEscribir = (trozo) => {
      for (const c of trozo) {
        if (c === '\u0003') { stdout.write('\n'); process.exit(130); }
        if (c === '\r' || c === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', alEscribir);
          stdout.write('\n');
          ok(valor);
          return;
        }
        if (c === '\u007f' || c === '\b') valor = [...valor].slice(0, -1).join('');
        else if (c >= ' ') valor += c;
      }
    };
    stdin.on('data', alEscribir);
  });
}

async function vecesFiltrada(contrasena) {
  const huella = createHash('sha1').update(contrasena).digest('hex').toUpperCase();
  const res = await fetch(`https://api.pwnedpasswords.com/range/${huella.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const linea = (await res.text()).split('\n').find((l) => l.startsWith(huella.slice(5)));
  return linea ? Number(linea.split(':')[1]) : 0;
}

const correo = (process.argv[2] ?? '').trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) salir('Di de que cuenta: node scripts/poner-contrasena.mjs correo@ejemplo.com');
if (!BASE || !CLAVE) salir('Falta SUPABASE_SECRET_KEY o la direccion de Supabase en .env.');
if (!process.stdin.isTTY) salir('Tiene que ejecutarse en una terminal, para poder escribir la contrasena.');

const cabeceras = { apikey: CLAVE, 'Content-Type': 'application/json' };
const res = await fetch(`${BASE}/rest/v1/profiles?email=eq.${encodeURIComponent(correo)}&select=id`, { headers: cabeceras });
if (!res.ok) salir(`No se ha podido buscar la cuenta (HTTP ${res.status}).`);
const [cuenta] = await res.json();
if (!cuenta) salir(`No hay ninguna cuenta con ${correo}.`);

console.log(`Contraseña para ${correo}. No se ve mientras la escribes.`);
const contrasena = await preguntarOculto('Contraseña nueva: ');
if ([...contrasena].length < 8) salir('Tiene que tener 8 caracteres o más. No se ha cambiado nada.');
if ((await preguntarOculto('Otra vez: ')) !== contrasena) salir('No coinciden. No se ha cambiado nada.');
const filtrada = await vecesFiltrada(contrasena).catch(() => 0);
if (filtrada > 0) salir('Esa contraseña sale en filtraciones conocidas. Elige otra. No se ha cambiado nada.');

const cambio = await fetch(`${BASE}/auth/v1/admin/users/${cuenta.id}`, { method: 'PUT', headers: cabeceras, body: JSON.stringify({ password: contrasena }) });
if (!cambio.ok) salir(`No se ha guardado (HTTP ${cambio.status}).`);
console.log('Guardada. Ya se puede entrar con ella.');
