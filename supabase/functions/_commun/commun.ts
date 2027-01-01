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
// ---------- Mise en page des e-mails ----------
// L'en-tête est une image : Gmail sur téléphone inverse les couleurs en mode sombre, mais ne touche pas aux images.
// Les couleurs du corps restent lisibles une fois inversées ; les messageries qui suivent « prefers-color-scheme » ont leur palette sombre.
export const NOM = 'NextGen Tours (ex MVTRIX RECORDS)';
export const NOM_HTML = 'NextGen Tours (ex&nbsp;MVTRIX&nbsp;RECORDS)'; // la mention ne se coupe pas en fin de ligne
const POLICE = 'font-family:Arial,Helvetica,sans-serif';
export const paragraphe = (html: string) => `<p class="t" style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#2A2344">${html}</p>`;
export const signature = (formule: string) => paragraphe(`${formule}<br><strong>L'équipe ${NOM_HTML}</strong>`);
export const lien = (href: string, texte: string) => `<a class="v" href="${href}" style="color:#5B2BE0;font-weight:bold">${texte}</a>`;
export const bouton = (href: string, texte: string) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px"><tr>
  <td class="b" style="background:#5B2BE0;border-radius:999px"><a class="bt" href="${href}" style="display:inline-block;padding:14px 26px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none">${texte}</a></td></tr></table>`;
// Encadré avec une ligne importante, puis des précisions
export const encadre = (petit: string, grand: string, suite: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 22px"><tr>
  <td class="e" style="background:#F0EBFF;border-radius:12px;padding:18px 20px">
  <div class="v" style="font-size:13px;font-weight:bold;color:#5B2BE0">${petit}</div>
  <div class="t" style="font-size:20px;line-height:1.35;font-weight:bold;color:#140E2C;margin:4px 0 6px">${grand}</div>
  <div class="t" style="font-size:15px;line-height:1.55;color:#2A2344">${suite}</div></td></tr></table>`;
// Lignes « intitulé / valeur »
export const fiche = (lignes: [string, string][]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px">${lignes.map(([k, v]) => `<tr>
  <td class="g l" valign="top" style="padding:11px 12px 11px 0;border-bottom:1px solid #E3DCF7;font-size:14px;color:#665C80;width:110px">${k}</td>
  <td class="t l" valign="top" style="padding:11px 0;border-bottom:1px solid #E3DCF7;font-size:16px;line-height:1.45;color:#140E2C">${v}</td></tr>`).join('')}</table>`;

type Courriel = { a: string; objet: string; titre: string; resume: string; contenu: string; equipe?: boolean; repondreA?: string; ics?: string };
// « equipe » : alerte interne, sans la mention destinée à la personne. L'adresse est un vrai lien, sinon l'iPhone en fabrique un avec « 1901 ».
const page = (c: Courriel) => `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${echapper(c.objet)}</title>
<style>:root{color-scheme:light dark}@media(max-width:480px){.p{padding-left:22px!important;padding-right:22px!important}}
@media(prefers-color-scheme:dark){.f{background:#0D0920!important}.c{background:#1C1440!important}.t,h1{color:#F5F2FF!important}.g{color:#BDB3DC!important}.v{color:#C6F23C!important}.e{background:#2A1F5C!important}.l{border-color:#3A2F6B!important}.b{background:#C6F23C!important}.bt{color:#140E2C!important}}</style></head>
<body class="f" style="margin:0;padding:0;background:#F4F1FB;${POLICE}"><div style="display:none;max-height:0;overflow:hidden">${c.resume}</div>
<table role="presentation" class="f" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F1FB"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" class="c" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#140E2C;border-radius:16px 16px 0 0"><img src="https://mvtrixrecords.fr/images/email-nextgen-tours.png" width="600" alt="${NOM}" style="display:block;width:100%;height:auto;border:0;border-radius:16px 16px 0 0;color:#ffffff;font-size:20px;font-weight:bold"></td></tr>
<tr><td class="p" style="padding:30px 32px 10px;${POLICE}"><h1 style="margin:0 0 18px;font-size:25px;line-height:1.25;color:#140E2C">${c.titre}</h1>${c.contenu}</td></tr>
<tr><td class="p" style="padding:0 32px 28px;${POLICE}"><div class="g l" style="border-top:1px solid #E3DCF7;padding-top:18px;font-size:13px;line-height:1.6;color:#665C80">
<strong>${NOM_HTML}</strong><br>Association loi 1901<br><a class="g" href="https://www.google.com/maps/search/?api=1&query=46+rue+Daniel+Mayer+37100+Tours" style="color:#665C80;text-decoration:none">46 rue Daniel Mayer, 37100 Tours</a><br><a class="v" href="https://mvtrixrecords.fr" style="color:#5B2BE0">mvtrixrecords.fr</a>
<div style="margin-top:12px">${c.equipe ? "Alerte envoyée à l'équipe par le site." : 'Tes informations servent uniquement à ton accompagnement. Tu peux demander leur suppression à tout moment en répondant à cet e-mail.'}</div></div></td></tr></table></td></tr></table></body></html>`;

// Un e-mail en échec ne fait jamais échouer ce qui est déjà enregistré
export async function envoyer(c: Courriel): Promise<boolean> {
  const cle = Deno.env.get('RESEND_API_KEY');
  if (!cle) { console.error('RESEND_API_KEY manquante'); return false; }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: `"${NOM}" <contact@mvtrixrecords.fr>`, to: [c.a], subject: c.objet, html: page(c), reply_to: c.repondreA ?? EQUIPE,
        ...(c.ics ? { attachments: [{ filename: 'rendez-vous-nextgen.ics', content: c.ics }] } : {}) }),
    });
    if (!r.ok) console.error('Resend', r.status);
    return r.ok;
  } catch { console.error('Resend injoignable'); return false; }
}
