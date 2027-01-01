// Reçoit une demande « Lance ton activité » depuis mvtrixrecords.fr et l'enregistre dans la base de NextGen Tours.
// Les contrôles de fond (champs obligatoires, longueurs, code postal) sont faits par la base.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, CLE);
const ORIGINES = ['https://mvtrixrecords.fr', 'https://www.mvtrixrecords.fr'];
const CHAMPS = ['prenom', 'nom', 'naissance', 'tel', 'email', 'adresse', 'code_postal', 'commune', 'quartier', 'rqth', 'activite', 'message'];

// Empreinte salée par une clé secrète : l'adresse IP ne peut pas être retrouvée
async function empreinte(ip: string) {
  const enc = new TextEncoder();
  const cle = await crypto.subtle.importKey('raw', enc.encode(CLE), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', cle, enc.encode(ip)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  const o = req.headers.get('origin') ?? '';
  const entetes = { 'Access-Control-Allow-Origin': ORIGINES.includes(o) ? o : ORIGINES[0], Vary: 'Origin', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  const json = (statut: string, code: number) => new Response(JSON.stringify({ statut }), { status: code, headers: { ...entetes, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: entetes });
  if (req.method !== 'POST' || !ORIGINES.includes(o)) return json('refuse', 403);
  let b: Record<string, unknown>;
  try { b = JSON.parse((await req.text()).slice(0, 10_000)); } catch { return json('invalide', 400); }
  if (!b || typeof b !== 'object') return json('invalide', 400);
  if (b._gotcha) return json('ok', 200); // piège à robots
  const p = Object.fromEntries(CHAMPS.map((c) => [c, typeof b[c] === 'string' ? (b[c] as string).trim() : '']));
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'inconnue';
  const { data, error } = await admin.rpc('demande_deposer', { p, p_empreinte: await empreinte(ip) });
  if (error) { console.error('demande_deposer', error.code); return json('invalide', 400); } // jamais le contenu dans les journaux
  return json(data, data === 'ok' ? 200 : 429);
});
