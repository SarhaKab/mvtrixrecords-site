-- Base propre à NextGen Tours, séparée de celle de Relève (règle du 01/01/2027 : deux entités, rien en commun).
create extension if not exists pg_cron;

-- Comptes autorisés dans le back-office. Un compte absent de cette table ne voit rien.
create table public.administrateurs (
  compte uuid primary key references auth.users (id) on delete cascade,
  cree_le timestamptz not null default now()
);
alter table public.administrateurs enable row level security;
revoke all on public.administrateurs from anon, authenticated;

create function public.est_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.administrateurs where compte = auth.uid())
$$;
revoke execute on function public.est_admin() from public, anon;
grant execute on function public.est_admin() to authenticated;

-- Demandes « Lance ton activité »
create table public.demandes (
  id uuid primary key default gen_random_uuid(),
  cree_le timestamptz not null default now(),
  prenom text not null check (char_length(prenom) between 1 and 60),
  nom text not null check (char_length(nom) between 1 and 60),
  naissance date not null,
  telephone text not null check (char_length(telephone) between 1 and 30),
  email text not null check (char_length(email) <= 254 and email like '%_@_%'),
  adresse text not null check (char_length(adresse) between 1 and 200),
  code_postal text not null check (code_postal ~ '^[0-9]{5}$'),
  commune text not null check (char_length(commune) between 1 and 80),
  quartier text check (char_length(quartier) <= 80),
  rqth boolean not null default false,
  activite text not null check (char_length(activite) between 1 and 80),
  message text check (char_length(message) <= 2000),
  statut text not null default 'nouvelle' check (statut in ('nouvelle', 'en_cours', 'terminee', 'sans_suite')),
  note text check (char_length(note) <= 2000)
);
create index demandes_cree_le on public.demandes (cree_le desc);
alter table public.demandes enable row level security;
revoke all on public.demandes from anon, authenticated;
grant select, delete, update (statut, note) on public.demandes to authenticated;
create policy demandes_lire on public.demandes for select to authenticated using (public.est_admin());
create policy demandes_suivre on public.demandes for update to authenticated using (public.est_admin()) with check (public.est_admin());
create policy demandes_effacer on public.demandes for delete to authenticated using (public.est_admin());

-- Limite d'envois : empreintes d'adresses IP gardées une heure, jamais reliées à une demande
create table public.demandes_controle (empreinte text not null, le timestamptz not null default now());
create index demandes_controle_le on public.demandes_controle (empreinte, le);
alter table public.demandes_controle enable row level security;
revoke all on public.demandes_controle from anon, authenticated;

create function public.demande_deposer(p jsonb, p_empreinte text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(p_empreinte));
  if (select count(*) from public.demandes_controle where empreinte = p_empreinte and le > now() - interval '1 hour') >= 5 then
    return 'limite';
  end if;
  insert into public.demandes_controle (empreinte) values (p_empreinte);
  insert into public.demandes (prenom, nom, naissance, telephone, email, adresse, code_postal, commune, quartier, rqth, activite, message)
  values (p->>'prenom', p->>'nom', (p->>'naissance')::date, p->>'tel', lower(p->>'email'), p->>'adresse', p->>'code_postal',
    p->>'commune', nullif(p->>'quartier', ''), coalesce(p->>'rqth' = 'Oui', false), p->>'activite', nullif(p->>'message', ''));
  return 'ok';
end $$;
revoke execute on function public.demande_deposer(jsonb, text) from public, anon, authenticated;
grant execute on function public.demande_deposer(jsonb, text) to service_role;

-- Visites du site : seulement des totaux par jour, sans cookie, sans adresse IP, sans identifiant.
-- Passer d'une page à l'autre a pour source « interne » et ne compte que comme page vue.
create table public.visites_jour (
  jour date not null,
  page text not null check (char_length(page) <= 120),
  source text not null check (char_length(source) <= 80),
  appareil text not null check (appareil in ('telephone', 'ordinateur')),
  vues integer not null default 1 check (vues > 0),
  primary key (jour, page, source, appareil)
);
alter table public.visites_jour enable row level security;
revoke all on public.visites_jour from anon, authenticated;

-- Au-delà de 400 lignes par jour (adresses inventées par des robots), le détail est regroupé.
create function public.visite_compter(p_page text, p_source text, p_appareil text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_jour date := (now() at time zone 'Europe/Paris')::date;
begin
  if not exists (select 1 from public.visites_jour where jour = v_jour and page = p_page and source = p_source and appareil = p_appareil)
    and (select count(*) from public.visites_jour where jour = v_jour) >= 400 then
    p_page := '(autres)';
    if p_source <> 'interne' then p_source := '(autres)'; end if;
  end if;
  insert into public.visites_jour (jour, page, source, appareil) values (v_jour, p_page, p_source, p_appareil)
  on conflict (jour, page, source, appareil) do update set vues = public.visites_jour.vues + 1;
end $$;
revoke execute on function public.visite_compter(text, text, text) from public, anon, authenticated;
grant execute on function public.visite_compter(text, text, text) to service_role;

create function public.admin_visites(p_jours integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_fin date := (now() at time zone 'Europe/Paris')::date;
  v_debut date := v_fin - least(greatest(coalesce(p_jours, 30), 1), 365) + 1;
begin
  if not public.est_admin() then raise exception 'Accès réservé' using errcode = '42501'; end if;
  return jsonb_build_object(
    'debut', v_debut, 'fin', v_fin,
    'mesure_depuis', (select min(jour) from public.visites_jour),
    'jours', coalesce((select jsonb_agg(x order by x.jour) from (
      select jour, coalesce(sum(vues) filter (where source <> 'interne'), 0) as visites, sum(vues) as vues
      from public.visites_jour where jour between v_debut and v_fin group by jour) x), '[]'),
    'pages', coalesce((select jsonb_agg(x order by x.nombre desc) from (
      select page as nom, sum(vues) as nombre from public.visites_jour
      where jour between v_debut and v_fin group by page order by 2 desc limit 10) x), '[]'),
    'sources', coalesce((select jsonb_agg(x order by x.nombre desc) from (
      select source as nom, sum(vues) as nombre from public.visites_jour
      where jour between v_debut and v_fin and source <> 'interne' group by source order by 2 desc limit 10) x), '[]'),
    'appareils', coalesce((select jsonb_agg(x order by x.nombre desc) from (
      select appareil as nom, sum(vues) as nombre from public.visites_jour
      where jour between v_debut and v_fin and source <> 'interne' group by appareil) x), '[]'));
end $$;
revoke execute on function public.admin_visites(integer) from public, anon;
grant execute on function public.admin_visites(integer) to authenticated;

-- Durées annoncées dans les mentions légales : 12 mois pour les demandes, 25 mois pour les visites
select cron.schedule('nextgen_purge_demandes', '15 3 * * *', $$ delete from public.demandes where cree_le < now() - interval '12 months' $$);
select cron.schedule('nextgen_purge_visites', '25 3 * * *', $$ delete from public.visites_jour where jour < (now() at time zone 'Europe/Paris')::date - interval '25 months' $$);
select cron.schedule('nextgen_purge_controle', '5 * * * *', $$ delete from public.demandes_controle where le < now() - interval '1 hour' $$);
