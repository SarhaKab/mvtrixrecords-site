// Compteur de visites sans cookie de mvtrixrecords.fr. N'enregistre ni adresse IP ni identifiant, seulement des totaux par jour.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { lire } from './lire.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (req) => {
  const origine = req.headers.get('origin') ?? '';
  const entetes = { 'Access-Control-Allow-Origin': origine || '*', Vary: 'Origin', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  const fin = () => new Response(null, { status: 204, headers: entetes });
  if (req.method !== 'POST') return fin();
  const v = lire(origine, req.headers.get('user-agent') ?? '', (await req.text()).slice(0, 1000));
  if (v) {
    const { error } = await admin.rpc('visite_compter', { p_page: v.page, p_source: v.source, p_appareil: v.appareil });
    if (error) console.error('visite_compter', error.message);
  }
  return fin();
});
