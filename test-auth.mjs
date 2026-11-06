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
  const { data, error } = await supabase.auth.signInWithPassword({
    email: process.env.E2E_EMAIL,
    password: process.env.E2E_PASSWORD,
  });

  if (error) {
    console.error('Error logging in:', error);
    return;
  }
  
  console.log('Logged in user:', data.user.id);
  
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, negocio_id')
    .eq('id', data.user.id)
    .single();
    
  if (profileError) {
    console.error('Error fetching profile:', profileError);
    return;
  }
  
  console.log('Profile:', profile);
  
  // Test if we can fetch profesionales
  const { data: profesionales } = await supabase
    .from('profesionales')
    .select('*')
    .eq('negocio_id', profile.negocio_id);
    
  console.log('Profesionales count:', profesionales?.length);
}

test();
