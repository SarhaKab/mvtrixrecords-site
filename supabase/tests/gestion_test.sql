-- À lancer sur une base locale vide : voir supabase/tests/lancer.sh
\set ON_ERROR_STOP on
begin;
insert into auth.users (id) values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
insert into administrateurs (compte) values ('00000000-0000-0000-0000-000000000001');

set local role service_role;
do $$
declare d jsonb := '{"prenom":"Test","nom":"Essai","naissance":"2001-02-03","tel":"0600000000","email":"Essai@exemple.fr","adresse":"1 rue Test","code_postal":"37000","commune":"Tours","quartier":"","rqth":"Oui","activite":"Vente"}';
begin
  for i in 1..5 loop assert demande_deposer(d, 'a') = 'ok'; end loop;
  assert demande_deposer(d, 'a') = 'limite', 'sixième envoi refusé';
  assert demande_deposer(d, 'b') = 'ok', 'autre adresse acceptée';
  begin perform demande_deposer(d || '{"code_postal":"37"}', 'c'); assert false, 'code postal invalide accepté';
  exception when check_violation then null; end;
  perform visite_compter('/', 'direct', 'telephone'); perform visite_compter('/', 'direct', 'telephone');
  perform visite_compter('/rendez-vous', 'interne', 'telephone');
end $$;

-- Un visiteur non connecté n'a accès à rien
set local role anon;
do $$ declare q text; begin
  foreach q in array array['select * from public.demandes', 'select * from public.visites_jour', 'select public.admin_visites(7)',
    'select public.est_admin()', 'select public.visite_compter(''/'',''x'',''telephone'')', 'select public.demande_deposer(''{}'',''z'')'] loop
    begin execute q; assert false, q; exception when insufficient_privilege then null; end;
  end loop;
end $$;

-- Un compte connecté mais non administrateur ne voit rien
set local role authenticated;
set local request.uid = '00000000-0000-0000-0000-000000000002';
do $$ begin
  assert not est_admin();
  assert (select count(*) from demandes) = 0;
  begin perform admin_visites(7); assert false; exception when insufficient_privilege then null; end;
  begin insert into administrateurs values (auth.uid()); assert false; exception when insufficient_privilege then null; end;
end $$;

-- L'administrateur lit, suit et efface, sans pouvoir réécrire la demande
set local request.uid = '00000000-0000-0000-0000-000000000001';
do $$ declare v jsonb; begin
  assert est_admin();
  assert (select count(*) from demandes) = 6;
  assert (select bool_and(email = 'essai@exemple.fr' and rqth and quartier is null) from demandes);
  update demandes set statut = 'en_cours', note = 'rappelé';
  assert (select bool_and(statut = 'en_cours') from demandes);
  begin update demandes set email = 'x@y.fr'; assert false; exception when insufficient_privilege then null; end;
  delete from demandes;
  assert (select count(*) from demandes) = 0;
  v := admin_visites(7);
  assert (v->'jours'->0->>'visites')::int = 2 and (v->'jours'->0->>'vues')::int = 3, v::text;
  assert jsonb_array_length(v->'sources') = 1;
end $$;
rollback;
\echo OK
