// Reçoit une demande « Lance ton activité » depuis mvtrixrecords.fr, l'enregistre, puis envoie l'e-mail de confirmation.
// Les contrôles de fond (champs obligatoires, longueurs, code postal) sont faits par la base. Le contenu de l'e-mail est fixe :
// seuls le prénom et l'activité y sont repris, échappés.
import { admin, bouton, corps, echapper, empreinte, encadre, entetes, envoyer, fiche, NOM_HTML, origineConnue, paragraphe, signature } from '../_commun/commun.ts';

const CHAMPS = ['prenom', 'nom', 'naissance', 'tel', 'email', 'adresse', 'code_postal', 'commune', 'quartier', 'rqth', 'activite', 'message'];

const prix = (v: string) => `<strong class="t" style="font-size:16px;color:#140E2C">${v}</strong>`;
const message = (prenom: string, activite: string) => paragraphe(`Bonjour ${echapper(prenom)},`)
  + paragraphe(`Merci ! Ta demande « Lance ton activité » pour créer ton auto-entreprise avec ${NOM_HTML} est bien arrivée.`)
  + encadre('Activité choisie', echapper(activite), "L'équipe étudie ta demande et te recontacte très vite, pour faire le point sur ton projet et vérifier que ton activité peut se faire en auto-entreprise.")
  + paragraphe("<strong>Pour avancer plus vite</strong>, choisis le moment où on t'appelle, du lundi au vendredi. Si c'est déjà fait, tu n'as rien à faire.")
  + bouton('https://mvtrixrecords.fr/rendez-vous/?de=email', 'Choisir mon rendez-vous')
  + paragraphe('<strong>Tarifs de la création accompagnée</strong>')
  + fiche([[prix('Gratuit'), 'Quartiers prioritaires, moins de 30 ans'], [prix('20 €'), 'Quartiers prioritaires, 30 ans et plus'], [prix('50 €'), 'Autres quartiers et communes, à tout âge']])
  + paragraphe("Quartiers prioritaires : l'Europe – Beffroi, La Rabière, La Rabaterie, le Sanitas. L'adhésion est gratuite pour toute personne reconnue en situation de handicap.")
  + paragraphe("Une question d'ici là ? Réponds simplement à cet e-mail.")
  + signature('À très vite,');

Deno.serve(async (req) => {
  const json = (d: unknown, code: number) => new Response(JSON.stringify(d), { status: code, headers: { ...entetes(req), 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: entetes(req) });
  if (req.method !== 'POST' || !origineConnue(req)) return json({ statut: 'refuse' }, 403);
  const b = await corps(req);
  if (!b) return json({ statut: 'invalide' }, 400);
  if (b._gotcha) return json({ statut: 'ok' }, 200); // piège à robots
  const p = Object.fromEntries(CHAMPS.map((c) => [c, typeof b[c] === 'string' ? (b[c] as string).trim() : '']));
  const { data, error } = await admin.rpc('demande_deposer', { p, p_empreinte: await empreinte(req) });
  if (error) { console.error('demande_deposer', error.code); return json({ statut: 'invalide' }, 400); } // jamais le contenu dans les journaux
  if (data !== 'ok') return json({ statut: data }, 429);
  const envoye = await envoyer({ a: p.email, objet: 'NextGen Tours : on a bien reçu ta demande ⚡', titre: 'On a bien reçu ta demande',
    resume: "L'équipe te recontacte très vite. Tu peux déjà choisir ton rendez-vous.", contenu: message(p.prenom, p.activite) });
  return json({ statut: 'ok', email_envoye: envoye }, 200);
});
