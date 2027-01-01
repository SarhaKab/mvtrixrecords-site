// Rendez-vous téléphoniques de NextGen Tours, réservés depuis mvtrixrecords.fr/rendez-vous.
//   GET                                -> créneaux libres (?propres=1 : sans tenir compte de l'autre agenda)
//   POST { action: 'reserver', ... }   -> enregistre, confirme par e-mail (avec fichier agenda) et prévient l'équipe
//   POST { action: 'annuler', jeton }  -> annule avec le jeton du lien reçu par e-mail
// Les règles (horaires, jours fériés, jours bloqués, un seul rendez-vous à venir par e-mail) sont dans la base : rdv_*.
import { admin, corps, echapper, empreinte, entetes, envoyer, EQUIPE, origineConnue } from '../_commun/commun.ts';

const DUREE = 30;
// La même personne répond aux appels de Relève : seules les heures libres sont lues là-bas, aucune donnée personnelle n'est échangée.
const AUTRE_AGENDA = 'https://judrezukopidnhibodek.supabase.co/functions/v1/rendez-vous?propres=1';

async function libres(propres: boolean): Promise<string[]> {
  const { data, error } = await admin.rpc('rdv_creneaux');
  if (error) throw new Error('rdv_creneaux ' + error.code);
  const ici = (data as { debut: string }[]).map((c) => c.debut);
  if (propres) return ici;
  try {
    const r = await fetch(AUTRE_AGENDA, { signal: AbortSignal.timeout(3000) });
    if (!r.ok) throw new Error(String(r.status));
    const la = new Set(((await r.json()).creneaux as string[]).map((c) => Date.parse(c)));
    return ici.filter((c) => la.has(Date.parse(c)));
  } catch (e) { console.error('autre agenda injoignable', String(e)); return ici; } // jamais bloqué par l'autre agenda
}

const ligne = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '') || null;
const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', ...o }).format(d);
const quand = (d: Date) => `${fmt(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} à ${fmt(d, { hour: '2-digit', minute: '2-digit' }).replace(/^0/, '').replace(':', '\u00a0h\u00a0')}`;
function numero(v: string): string | null {
  const n = v.replace(/\(0\)/g, '').replace(/[\s.\-()\/]/g, '').replace(/^00/, '+');
  return /^(0[1-9]\d{8}|\+[1-9]\d{7,14})$/.test(n) ? n : null;
}
// Fichier agenda (.ics), en base64 pour Resend
function agenda(id: string, debut: Date, titre: string, description: string): string {
  const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const t = (v: string) => v.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NextGen Tours//Rendez-vous//FR', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${id}@mvtrixrecords.fr`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(debut)}`, `DTEND:${utc(new Date(debut.getTime() + DUREE * 60_000))}`,
    `SUMMARY:${t(titre)}`, `DESCRIPTION:${t(description)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15M', `DESCRIPTION:${t(titre)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  return btoa(String.fromCharCode(...new TextEncoder().encode(ics)));
}

type Reponse = [unknown, number?];
async function reserver(b: Record<string, unknown>): Promise<Reponse> {
  const nom = ligne(b.nom, 120), email = ligne(b.email, 254)?.toLowerCase(), telephone = numero(ligne(b.telephone, 40) ?? ''), sujet = ligne(b.sujet, 500);
  const source = ['site', 'email', 'formulaire'].includes(b.source as string) ? b.source : 'site';
  const debut = new Date(typeof b.debut === 'string' ? b.debut : NaN);
  if (!nom || !telephone || isNaN(debut.getTime()) || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return [{ erreur: 'invalide' }, 400];
  if (b.consentement !== true) return [{ erreur: 'consentement' }, 400];
  if (!(await libres(false)).some((c) => Date.parse(c) === debut.getTime())) return [{ erreur: 'pris' }, 409];
  const { data, error } = await admin.rpc('rdv_reserver', { p_debut: debut.toISOString(), p_nom: nom, p_email: email, p_telephone: telephone, p_sujet: sujet, p_source: source });
  if (error) throw new Error('rdv_reserver ' + error.code);
  if (data.erreur) return [{ erreur: data.erreur }, 409];

  const date = quand(debut), annulation = `https://mvtrixrecords.fr/rendez-vous/#annuler=${data.jeton}`;
  const envoye = await envoyer(email, `NextGen Tours : ton rendez-vous du ${date}`, `<p>Bonjour ${echapper(nom)},</p>
    <p>Ton rendez-vous téléphonique avec NextGen Tours est confirmé. On fera le point sur la suite de ton dossier.</p>
    <div style="margin:18px 0;padding:16px 18px;border-radius:14px;background:#EFEBFE"><strong>${date}</strong> (heure de Paris)<br>On t'appelle au ${echapper(telephone)}. Prévois ${DUREE} minutes.</div>
    <p>Un fichier est joint pour ajouter ce rendez-vous à ton agenda.</p>
    <p>Tu n'es plus disponible ? <a href="${annulation}" style="color:#6C3CF4">Annule ce rendez-vous</a>, puis choisis un autre créneau.</p>
    <p>À bientôt,<br><strong>L'équipe NextGen Tours</strong></p>`, EQUIPE,
    agenda(data.id, debut, 'Appel avec NextGen Tours', `Appel de NextGen Tours au ${telephone}.\nAnnuler : ${annulation}`));
  await envoyer(EQUIPE, `Rendez-vous NextGen Tours : ${nom}, ${date}`, `<p><strong>Nouveau rendez-vous téléphonique</strong></p>
    <p>Quand : <strong>${date}</strong><br>Nom : ${echapper(nom)}<br>Téléphone : <a href="tel:${telephone}">${telephone}</a><br>E-mail : ${echapper(email)}<br>Sujet : ${sujet ? echapper(sujet) : '—'}</p>`,
    email, agenda(data.id, debut, `Appeler ${nom} (NextGen Tours)`, `Téléphone : ${telephone}\nE-mail : ${email}\nSujet : ${sujet ?? '—'}`));
  if (envoye) await admin.from('rendez_vous').update({ confirmation_envoyee_le: new Date().toISOString() }).eq('id', data.id);
  return [{ statut: 'ok', debut: debut.toISOString(), email_envoye: envoye }];
}

async function annuler(b: Record<string, unknown>): Promise<Reponse> {
  if (typeof b.jeton !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(b.jeton)) return [{ erreur: 'introuvable' }, 404];
  const { data: r, error } = await admin.rpc('rdv_annuler', { p_jeton: b.jeton });
  if (error) throw new Error('rdv_annuler ' + error.code);
  if (!r) return [{ erreur: 'introuvable' }, 404];
  const date = quand(new Date(r.debut));
  await envoyer(EQUIPE, `Rendez-vous NextGen Tours annulé : ${r.nom}, ${date}`, `<p><strong>Rendez-vous annulé par la personne</strong></p>
    <p>Quand : ${date}<br>Nom : ${echapper(r.nom)}</p><p>Le créneau est de nouveau libre. Pense à retirer l'appel de ton agenda.</p>`, r.email);
  return [{ statut: 'annule', debut: r.debut }];
}

Deno.serve(async (req) => {
  const json = (d: unknown, code = 200) => new Response(JSON.stringify(d), { status: code, headers: { ...entetes(req), 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: entetes(req) });
  try {
    if (req.method === 'GET') return json({ duree: DUREE, creneaux: await libres(new URL(req.url).searchParams.has('propres')) });
    if (req.method !== 'POST' || !origineConnue(req)) return json({ erreur: 'refuse' }, 403);
    const b = await corps(req);
    if (!b) return json({ erreur: 'invalide' }, 400);
    if (b.site_web) return json({ statut: 'ok' }); // piège à robots
    const { data: autorise } = await admin.rpc('envoi_autorise', { p_empreinte: 'rdv:' + await empreinte(req), p_max: 8 });
    if (!autorise) return json({ erreur: 'trop' }, 429);
    if (b.action === 'reserver') return json(...await reserver(b));
    if (b.action === 'annuler') return json(...await annuler(b));
    return json({ erreur: 'action' }, 400);
  } catch (e) { console.error(String(e)); return json({ erreur: 'serveur' }, 500); }
});
