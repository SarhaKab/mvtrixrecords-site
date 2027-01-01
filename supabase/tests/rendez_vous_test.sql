\set ON_ERROR_STOP on
begin;
insert into auth.users (id) values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
insert into administrateurs (compte) values ('00000000-0000-0000-0000-000000000001');
-- Jours fériés comparés au calendrier officiel 2026 et 2027
do $$ begin
  assert (select array_agg(j::date order by j) from generate_series('2026-01-01'::date, '2027-12-31', '1 day') j where est_ferie(j::date)) = array[
   '2026-01-01','2026-04-06','2026-05-01','2026-05-08','2026-05-14','2026-05-25','2026-07-14','2026-08-15','2026-11-01','2026-11-11','2026-12-25',
   '2027-01-01','2027-03-29','2027-05-01','2027-05-06','2027-05-08','2027-05-17','2027-07-14','2027-08-15','2027-11-01','2027-11-11','2027-12-25']::date[];
end $$;
set local role service_role;
do $$ declare c timestamptz; c2 timestamptz; r jsonb; n int; begin
  select count(*), min(debut) into n, c from rdv_creneaux(); select min(debut) into c2 from rdv_creneaux() where debut > c;
  r := rdv_reserver(c, 'Essai', 'A@b.fr', '0600000000', null, 'site'); assert r ? 'jeton';
  assert rdv_reserver(c, 'Autre', 'c@d.fr', '0600000000', null, 'site')->>'erreur' = 'pris';
  assert rdv_reserver(c2, 'Essai', 'a@b.fr', '0600000000', null, 'site')->>'erreur' = 'deja';
  assert rdv_reserver(now(), 'Autre', 'c@d.fr', '0600000000', null, 'site')->>'erreur' = 'pris', 'hors créneau';
  assert (select count(*) from rdv_creneaux()) = n - 1;
  assert rdv_annuler((r->>'jeton')::uuid)->>'nom' = 'Essai'; assert rdv_annuler((r->>'jeton')::uuid) is null;
  assert (select count(*) from rdv_creneaux()) = n;
  assert rdv_reserver(c, 'Autre', 'c@d.fr', '0600000000', null, 'site') ? 'id';
  assert envoi_autorise('r', 2) and envoi_autorise('r', 2) and not envoi_autorise('r', 2);
end $$;
set local role anon;
do $$ declare q text; begin
  foreach q in array array['select * from public.rendez_vous','select * from public.jours_bloques','select * from public.rdv_creneaux()','select public.rdv_annuler(gen_random_uuid())'] loop
    begin execute q; assert false, q; exception when insufficient_privilege then null; end; end loop;
end $$;
set local role authenticated; set local request.uid = '00000000-0000-0000-0000-000000000002';
do $$ begin
  assert (select count(id) from rendez_vous) = 0;
  begin insert into jours_bloques values ('2027-02-01'); assert false; exception when insufficient_privilege then null; end;
end $$;
set local request.uid = '00000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(id) from rendez_vous) = 2;
  begin perform jeton from rendez_vous; assert false; exception when insufficient_privilege then null; end;
  insert into jours_bloques select (now() at time zone 'Europe/Paris')::date + n from generate_series(1, 21) n;
end $$;
set local role service_role;
do $$ begin assert (select count(*) from rdv_creneaux()) = 0; end $$;
rollback;
\echo OK
