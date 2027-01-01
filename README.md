# Mvtrix Records (MR)

Site officiel de l'association Mvtrix Records — https://mvtrixrecords.fr


## Back-office (`gestion/`)

Réservé à NextGen Tours, avec sa propre base Supabase, séparée de celle de Relève. `gestion/config.js` contient l'adresse et la clé publique de cette base ; aucun secret ne va dans ce dépôt public.

- Base et droits : `supabase/migrations/`. Essai local : `supabase/tests/lancer.sh <url-postgres>` sur une base vide.
- Fonctions serveur `visite`, `demande` et `rendez-vous`, à déployer sans vérification JWT (les deux dernières avec `_commun/commun.ts`). Secret à poser dans Supabase : `RESEND_API_KEY`, une clé propre à NextGen Tours. Essai : `node --test supabase/functions/visite/`.
- Donner accès à une personne : créer son compte dans Supabase (Authentication), puis ajouter son identifiant dans la table `administrateurs`.
- Rendez-vous : l'agenda est propre à NextGen Tours. Comme la même personne répond aussi pour Relève, chaque agenda lit seulement les heures libres de l'autre, sans aucune donnée personnelle.
