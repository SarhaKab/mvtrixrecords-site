// Reçoit une demande « Lance ton activité » depuis mvtrixrecords.fr, l'enregistre, puis envoie l'e-mail de confirmation.
// Les contrôles de fond (champs obligatoires, longueurs, code postal) sont faits par la base. Le contenu de l'e-mail est fixe :
// seuls le prénom et l'activité y sont repris, échappés.
import { admin, corps, echapper, empreinte, entetes, envoyer, origineConnue } from '../_commun/commun.ts';

const CHAMPS = ['prenom', 'nom', 'naissance', 'tel', 'email', 'adresse', 'code_postal', 'commune', 'quartier', 'rqth', 'activite', 'message'];

const message = (prenom: string, activite: string) => `<p style="margin:0 0 14px">Bonjour ${echapper(prenom)},</p>
    <p style="margin:0 0 14px">Merci ! On a bien reçu ta demande <strong>« Lance ton activité »</strong> pour créer ton auto-entreprise avec NextGen Tours.</p>
    <p style="margin:0 0 14px">Activité choisie : <strong>${echapper(activite)}</strong></p>
    <p style="margin:0 0 14px">Un membre de l'équipe va étudier ta demande et te recontacter très vite pour faire le point sur ton projet et vérifier que ton activité peut se faire en auto-entreprise.</p>
    <p style="margin:0 0 14px"><strong>Bon à savoir :</strong> la création est gratuite pour les moins de 30 ans qui habitent un quartier prioritaire (l'Europe – Beffroi, La Rabière, La Rabaterie, le Sanitas), et l'adhésion est gratuite pour toute personne reconnue en situation de handicap.</p>
    <p style="margin:0 0 6px"><strong>Tarifs de la création accompagnée</strong></p>
    <ul style="margin:0 0 14px;padding-left:20px">
      <li>Quartiers prioritaires, moins de 30 ans : <strong>gratuit</strong></li>
      <li>Quartiers prioritaires, 30 ans et plus : <strong>20 €</strong></li>
      <li>Autres quartiers et communes, à tout âge : <strong>50 €</strong></li>
    </ul>
    <p style="margin:0 0 14px">Si ce n'est pas déjà fait, tu peux <a href="https://mvtrixrecords.fr/rendez-vous/?de=email" style="color:#6C3CF4"><strong>choisir un rendez-vous téléphonique</strong></a> pour la suite de ton dossier : on t'appelle, du lundi au vendredi.</p>
    <p style="margin:0 0 22px">Une question d'ici là ? Réponds simplement à cet e-mail.</p>
    <p style="margin:0">À très vite,<br><strong>L'équipe NextGen Tours</strong></p>`;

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
  return json({ statut: 'ok', email_envoye: await envoyer(p.email, 'NextGen Tours : on a bien reçu ta demande ⚡', message(p.prenom, p.activite)) }, 200);
});
