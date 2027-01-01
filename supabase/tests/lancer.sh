#!/bin/sh
# Essai sur une base PostgreSQL locale jetable, avec des doublures pour auth et pg_cron. Usage : lancer.sh <url-postgres>
set -e
cd "$(dirname "$0")"
psql "$1" -q -v ON_ERROR_STOP=1 <<'SQL'
do $$ declare r text; begin foreach r in array array['anon','authenticated','service_role'] loop
  if not exists (select 1 from pg_roles where rolname = r) then execute 'create role ' || r; end if; end loop; end $$;
create schema auth; create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated;
create schema cron; create function cron.schedule(text, text, text) returns bigint language sql as 'select 1::bigint';
SQL
cat ../migrations/*.sql | sed "/create extension/d" | psql "$1" -q -v ON_ERROR_STOP=1 >/dev/null
for t in gestion rendez_vous; do psql "$1" -q -f "${t}_test.sql"; done
