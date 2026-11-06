import { createClient } from '@supabase/supabase-js';
process.loadEnvFile?.();
if (!process.env.E2E_EMAIL || !process.env.E2E_PASSWORD) {
  console.error('Faltan E2E_EMAIL / E2E_PASSWORD en .env (ver .env.example).');
  process.exit(1);
}

const supabaseUrl = 'https://vtrggiogjrhqtwbhbgia.supabase.co';
const supabaseKey = 'sb_publishable_7cHF-908rCrGKTaFoYZ4Wg__Znc3kLR';

const supabase = createClient(supabaseUrl, supabaseKey);

async function test() {
  await supabase.auth.signInWithPassword({
    email: process.env.E2E_EMAIL,
    password: process.env.E2E_PASSWORD,
  });
  
  const negocioId = 'nose_03801';
  
  const { data: profs } = await supabase.from('profesionales').select('*').eq('negocio_id', negocioId);
  console.log('Profesionales:', profs);
  
  const { data: servs } = await supabase.from('servicios').select('*').eq('negocio_id', negocioId);
  console.log('Servicios:', servs);
  
  const { data: clientes, count } = await supabase.from('clientes').select('*', { count: 'exact', head: true }).eq('negocio_id', negocioId);
  console.log('Clientes count:', count);
  
  // Try checking if horarios table exists
  const { data: horarios, error } = await supabase.from('horarios').select('*').eq('negocio_id', negocioId).limit(2);
  console.log('Horarios:', horarios, error?.message);
}

test();
