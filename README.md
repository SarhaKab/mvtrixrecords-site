# Mvtrix Records (MR)

Site officiel de l'association Mvtrix Records — https://mvtrixrecords.fr


## Back-office (`gestion/`)

Réservé à NextGen Tours, avec sa propre base Supabase, séparée de celle de Relève. `gestion/config.js` contient l'adresse et la clé publique de cette base ; aucun secret ne va dans ce dépôt public.

- Base et droits : `supabase/migrations/`. Essai local : `supabase/tests/lancer.sh <url-postgres>` sur une base vide.
- Fonctions serveur `visite` et `demande`, à déployer sans vérification JWT. Essai : `node --test supabase/functions/visite/`.
- Donner accès à une personne : créer son compte dans Supabase (Authentication), puis ajouter son identifiant dans la table `administrateurs`.
