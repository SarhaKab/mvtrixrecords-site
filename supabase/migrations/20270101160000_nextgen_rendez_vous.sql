-- Rendez-vous téléphoniques de NextGen Tours, dans sa propre base (séparés de Relève le 01/01/2027).
-- Du lundi au vendredi, 9 h - 12 h et 14 h - 17 h (heure de Paris), 30 minutes, du lendemain à 21 jours, hors jours fériés et jours bloqués.
create table public.rendez_vous (
  id uuid primary key default gen_random_uuid(),
  jeton uuid not null unique default gen_random_uuid(), -- secret du lien d'annulation
  debut timestamptz not null,
  nom text not null check (char_length(nom) between 1 and 120),
  email text not null check (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telephone text not null check (telephone ~ '^(0[1-9][0-9]{8}|\+[1-9][0-9]{7,14})$'),
  sujet text check (char_length(sujet) <= 500),
  source text not null default 'site' check (source in ('site', 'email', 'formulaire')),
  annule_le timestamptz,
  confirmation_envoyee_le timestamptz,
  cree_le timestamptz not null default now()
);
-- Un créneau ne peut être pris qu'une fois, même si deux personnes valident en même temps
create unique index rendez_vous_creneau_unique on public.rendez_vous (debut) where annule_le is null;
alter table public.rendez_vous enable row level security;
revoke all on public.rendez_vous from anon, authenticated;
-- Le jeton d'annulation n'est pas lisible depuis le back-office
grant select (id, debut, nom, email, telephone, sujet, source, annule_le, confirmation_envoyee_le, cree_le), delete on public.rendez_vous to authenticated;
create policy rendez_vous_lire on public.rendez_vous for select to authenticated using (public.est_admin());
create policy rendez_vous_effacer on public.rendez_vous for delete to authenticated using (public.est_admin());

create table public.jours_bloques (jour date primary key);
alter table public.jours_bloques enable row level security;
revoke all on public.jours_bloques from anon, authenticated;
grant select, insert, delete on public.jours_bloques to authenticated;
create policy jours_bloques_gerer on public.jours_bloques for all to authenticated using (public.est_admin()) with check (public.est_admin());

-- Jours fériés de métropole, calculés (Pâques : algorithme de Butcher-Meeus), donc rien à mettre à jour chaque année
create function public.est_ferie(j date) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  y int := extract(year from j); a int := y % 19; b int := y / 100; c int := y % 100;
  h int := (19 * a + b - b / 4 - (b - (b + 8) / 25 + 1) / 3 + 15) % 30;
  l int := (32 + 2 * (b % 4) + 2 * (c / 4) - h - c % 4) % 7;
  m int := (a + 11 * h + 22 * l) / 451;
  n int := h + l - 7 * m + 114;
  paques date := make_date(y, n / 31, n % 31 + 1);
begin
  return to_char(j, 'MM-DD') in ('01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25')
    or j - paques in (1, 39, 50);
end $$;
revoke execute on function public.est_ferie(date) from public, anon, authenticated;

create function public.rdv_creneaux() returns table (debut timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.debut
  from generate_series(1, 21) as n
  cross join lateral (select (now() at time zone 'Europe/Paris')::date + n as jour) j
  cross join unnest(array[9, 14]) as h
  cross join generate_series(0, 5) as k
  cross join lateral (select (j.jour + make_interval(hours => h, mins => k * 30)) at time zone 'Europe/Paris' as debut) c
  where extract(isodow from j.jour) <= 5 and not public.est_ferie(j.jour)
    and not exists (select 1 from public.jours_bloques b where b.jour = j.jour)
    and not exists (select 1 from public.rendez_vous r where r.debut = c.debut and r.annule_le is null)
  order by c.debut
$$;

-- Renvoie {id, jeton} ou {erreur: 'pris' | 'deja'} ('deja' : un appel à venir existe pour cet e-mail)
create function public.rdv_reserver(p_debut timestamptz, p_nom text, p_email text, p_telephone text, p_sujet text, p_source text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.rendez_vous;
begin
  perform pg_advisory_xact_lock(hashtext('rdv:' || lower(p_email)));
  if exists (select 1 from public.rendez_vous where email = lower(p_email) and annule_le is null and debut > now()) then
    return jsonb_build_object('erreur', 'deja');
  end if;
  if not exists (select 1 from public.rdv_creneaux() c where c.debut = p_debut) then return jsonb_build_object('erreur', 'pris'); end if;
  insert into public.rendez_vous (debut, nom, email, telephone, sujet, source)
  values (p_debut, p_nom, lower(p_email), p_telephone, p_sujet, p_source) returning * into v;
  return jsonb_build_object('id', v.id, 'jeton', v.jeton);
exception when unique_violation then return jsonb_build_object('erreur', 'pris');
end $$;

create function public.rdv_annuler(p_jeton uuid) returns jsonb
language sql security definer set search_path = '' as $$
  update public.rendez_vous set annule_le = now() where jeton = p_jeton and annule_le is null and debut > now()
  returning jsonb_build_object('debut', debut, 'nom', nom, 'email', email)
$$;

-- Limite d'envois par heure et par empreinte d'adresse IP
create function public.envoi_autorise(p_empreinte text, p_max integer) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(p_empreinte));
  if (select count(*) from public.demandes_controle where empreinte = p_empreinte and le > now() - interval '1 hour') >= p_max then return false; end if;
  insert into public.demandes_controle (empreinte) values (p_empreinte);
  return true;
end $$;

revoke execute on function public.rdv_creneaux(), public.rdv_reserver(timestamptz, text, text, text, text, text), public.rdv_annuler(uuid),
  public.envoi_autorise(text, integer) from public, anon, authenticated;
grant execute on function public.rdv_creneaux(), public.rdv_reserver(timestamptz, text, text, text, text, text), public.rdv_annuler(uuid),
  public.envoi_autorise(text, integer) to service_role;

select cron.schedule('nextgen_purge_rendez_vous', '20 3 * * *', $$ delete from public.rendez_vous where debut < now() - interval '12 months' $$);
