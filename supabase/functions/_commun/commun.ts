// Partagé par les fonctions de NextGen Tours : réponses, anti-spam et e-mails.
// Secret à poser dans Supabase (Edge Functions, Secrets) : RESEND_API_KEY, clé propre à NextGen Tours, limitée à mvtrixrecords.fr.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
export const admin = createClient(Deno.env.get('SUPABASE_URL')!, CLE);
export const EQUIPE = 'mvtrixrecords@gmail.com';
const ORIGINES = ['https://mvtrixrecords.fr', 'https://www.mvtrixrecords.fr'];

export const origineConnue = (req: Request) => ORIGINES.includes(req.headers.get('origin') ?? '');
export function entetes(req: Request): Record<string, string> {
  const o = req.headers.get('origin') ?? '';
  return { 'Access-Control-Allow-Origin': ORIGINES.includes(o) ? o : ORIGINES[0], Vary: 'Origin', 'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Cache-Control': 'no-store' };
}
export async function corps(req: Request): Promise<Record<string, unknown> | null> {
  try { const b = JSON.parse((await req.text()).slice(0, 10_000)); return b && typeof b === 'object' ? b : null; } catch { return null; }
}

// Empreinte salée par une clé secrète : l'adresse IP ne peut pas être retrouvée
export async function empreinte(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'inconnue', enc = new TextEncoder();
  const cle = await crypto.subtle.importKey('raw', enc.encode(CLE), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', cle, enc.encode(ip)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const echapper = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cadre = (contenu: string) => `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#140E2C;font-size:15px;line-height:1.6">
  <div style="background:#140E2C;padding:22px 26px;border-radius:14px 14px 0 0"><span style="font-size:22px;font-weight:900;font-style:italic;color:#ffffff;letter-spacing:.02em">NEXT<span style="color:#C6F23C">GEN</span> TOURS</span></div>
  <div style="border:1px solid #e6e2f3;border-top:none;padding:26px;border-radius:0 0 14px 14px">${contenu}
  <p style="font-size:12px;color:#6E6177;margin:26px 0 0">NextGen Tours, association loi 1901 · 46 rue Daniel Mayer, 37100 Tours · <a href="https://mvtrixrecords.fr" style="color:#6C3CF4">mvtrixrecords.fr</a><br>
  Tes informations servent uniquement à ton accompagnement. Tu peux demander leur suppression à tout moment en répondant à cet e-mail.</p></div></div>`;

// Un e-mail en échec ne fait jamais échouer ce qui est déjà enregistré
export async function envoyer(to: string, subject: string, contenu: string, replyTo = EQUIPE, ics?: string): Promise<boolean> {
  const cle = Deno.env.get('RESEND_API_KEY');
  if (!cle) { console.error('RESEND_API_KEY manquante'); return false; }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'NextGen Tours <contact@mvtrixrecords.fr>', to: [to], subject, html: cadre(contenu), reply_to: replyTo,
        ...(ics ? { attachments: [{ filename: 'rendez-vous-nextgen.ics', content: ics }] } : {}) }),
    });
    if (!r.ok) console.error('Resend', r.status);
    return r.ok;
  } catch { console.error('Resend injoignable'); return false; }
}
