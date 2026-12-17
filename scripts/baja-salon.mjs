#!/usr/bin/env node
// Baja de un salon. Procedimiento completo: docs/RUNBOOK-BAJA-SALON.md
//
//   node scripts/baja-salon.mjs <negocio_id>
//       Solo mira: que hay, que se borraria y que lo impide. No escribe nada.
//
//   node scripts/baja-salon.mjs <negocio_id> --ejecutar --confirmar <negocio_id>
//       Exporta, da de baja y borra los ficheros. IRREVERSIBLE.
//
//   node scripts/baja-salon.mjs --limpiar-storage
//       Borra los ficheros que queden de salones ya dados de baja.
//
// La exportacion se guarda fuera del repo (~/Documentos/mecha-bajas): lleva datos personales,
// se entrega al salon y se borra. Lo que hace la baja lo decide baja_salon_clasificacion() en BD.

import { createClient } from '@supabase/supabase-js';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { CLAVE, URL_BASE, hayCredencial } from './vigilantes/bd-comun.mjs';

const TROZO_BORRADO = 100;

function fallar(mensaje) {
  console.error(`\n${mensaje}\n`);
  process.exit(1);
}

function argumentos(argv) {
  const opciones = { ejecutar: false, limpiar: false, confirmar: null, negocio: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--ejecutar') opciones.ejecutar = true;
    else if (a === '--limpiar-storage') opciones.limpiar = true;
    else if (a === '--confirmar') {
      opciones.confirmar = argv[i + 1] ?? null;
      i += 1;
    } else if (a.startsWith('--')) fallar(`Opcion desconocida: ${a}`);
    else opciones.negocio = a;
  }
  return opciones;
}

async function rpc(supabase, nombre, parametros) {
  const { data, error } = await supabase.rpc(nombre, parametros);
  if (error) fallar(`${nombre}() ha fallado: ${error.message}`);
  return data;
}

function mostrarPrevia(previa) {
  console.log(`\nSalon: ${previa.negocio_id}`);
  console.log(`Citas futuras: ${previa.citas_futuras} (con pago: ${previa.citas_futuras_con_pago})`);
  console.log(`Ficheros en Storage: ${previa.objetos_storage}`);
  for (const tratamiento of ['borrar', 'limpiar', 'legal', 'sin_datos', 'cuentas']) {
    const tablas = previa.tablas?.[tratamiento];
    if (!tablas) continue;
    console.log(`\n${tratamiento}:`);
    for (const [tabla, filas] of Object.entries(tablas)) console.log(`  ${tabla}: ${filas}`);
  }
  if (previa.bloqueos.length > 0) {
    console.log(`\nBLOQUEADA por: ${previa.bloqueos.join(', ')}`);
    console.log('Que hacer con cada bloqueo: docs/RUNBOOK-BAJA-SALON.md');
  } else {
    console.log('\nSin bloqueos.');
  }
}

async function ficherosDe(supabase, negocio) {
  const { data: buckets, error } = await supabase.storage.listBuckets();
  if (error) fallar(`No se pueden listar los buckets: ${error.message}`);
  const ficheros = [];
  const recorrer = async (bucket, carpeta) => {
    const { data: entradas, error: errorLista } = await supabase.storage
      .from(bucket)
      .list(carpeta, { limit: 1000 });
    if (errorLista) fallar(`No se puede listar ${bucket}/${carpeta}: ${errorLista.message}`);
    for (const entrada of entradas) {
      const ruta = `${carpeta}/${entrada.name}`;
      // Las carpetas vienen sin id.
      if (entrada.id) ficheros.push({ bucket, ruta });
      else await recorrer(bucket, ruta);
    }
  };
  for (const { name } of buckets) await recorrer(name, negocio);
  return ficheros;
}

async function exportar(supabase, negocio) {
  const fecha = new Date().toISOString().slice(0, 10);
  const carpeta = path.join(os.homedir(), 'Documentos', 'mecha-bajas', negocio, fecha);
  mkdirSync(carpeta, { recursive: true, mode: 0o700 });

  const datos = await rpc(supabase, 'exportar_negocio_datos', { p_negocio_id: negocio });
  writeFileSync(path.join(carpeta, 'datos.json'), JSON.stringify(datos, null, 2), { mode: 0o600 });

  const ficheros = await ficherosDe(supabase, negocio);
  for (const { bucket, ruta } of ficheros) {
    const { data, error } = await supabase.storage.from(bucket).download(ruta);
    if (error) fallar(`No se puede descargar ${bucket}/${ruta}: ${error.message}. No se ha dado de baja nada.`);
    const destino = path.join(carpeta, 'ficheros', bucket, ruta);
    mkdirSync(path.dirname(destino), { recursive: true, mode: 0o700 });
    writeFileSync(destino, Buffer.from(await data.arrayBuffer()), { mode: 0o600 });
  }
  console.log(`\nExportado en ${carpeta} (${ficheros.length} ficheros)`);
  return carpeta;
}

async function limpiarStorage(supabase) {
  const pendientes = await rpc(supabase, 'baja_salon_storage_pendiente');
  if (pendientes.length === 0) {
    console.log('No quedan ficheros de salones dados de baja.');
    return;
  }
  const porBucket = new Map();
  for (const { bucket, ruta } of pendientes) {
    if (!porBucket.has(bucket)) porBucket.set(bucket, []);
    porBucket.get(bucket).push(ruta);
  }
  for (const [bucket, rutas] of porBucket) {
    for (let i = 0; i < rutas.length; i += TROZO_BORRADO) {
      const { error } = await supabase.storage.from(bucket).remove(rutas.slice(i, i + TROZO_BORRADO));
      if (error) fallar(`No se han podido borrar ficheros de ${bucket}: ${error.message}`);
    }
  }
  const quedan = await rpc(supabase, 'baja_salon_storage_pendiente');
  console.log(`Ficheros borrados: ${pendientes.length - quedan.length}. Quedan: ${quedan.length}.`);
  if (quedan.length > 0) fallar('Han quedado ficheros sin borrar: repite --limpiar-storage.');
}

async function main() {
  if (!hayCredencial()) fallar('Faltan EXPO_PUBLIC_SUPABASE_URL y SUPABASE_SECRET_KEY en .env.');
  const opciones = argumentos(process.argv.slice(2));
  const supabase = createClient(URL_BASE, CLAVE, { auth: { persistSession: false } });

  if (opciones.limpiar) {
    await limpiarStorage(supabase);
    return;
  }

  const { negocio } = opciones;
  if (!negocio) fallar('Uso: node scripts/baja-salon.mjs <negocio_id> [--ejecutar --confirmar <negocio_id>]');

  const previa = await rpc(supabase, 'baja_salon_previa', { p_negocio_id: negocio });
  mostrarPrevia(previa);
  if (!opciones.ejecutar) {
    console.log('\nNo se ha cambiado nada. Para ejecutarla: --ejecutar --confirmar <negocio_id>');
    return;
  }

  if (opciones.confirmar !== negocio) fallar('--confirmar tiene que repetir el negocio_id exacto.');
  if (previa.bloqueos.length > 0) fallar('La baja esta bloqueada: resuelve lo de arriba primero.');

  // Primero la copia: despues de la baja ya no hay nada que devolver.
  await exportar(supabase, negocio);
  const resultado = await rpc(supabase, 'baja_salon_ejecutar', {
    p_negocio_id: negocio,
    p_confirmacion: opciones.confirmar,
  });
  console.log('\nBaja hecha:', JSON.stringify(resultado.recuentos, null, 2));
  await limpiarStorage(supabase);
}

await main();
