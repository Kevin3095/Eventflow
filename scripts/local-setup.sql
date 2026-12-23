-- Solo para el entorno LOCAL. Imita lo que Supabase trae de serie (roles, auth.users
-- y auth.uid()) para que las migraciones sean las mismas en ambos sitios.
-- Se ejecuta en cada arranque: todo debe poder repetirse.

do $$
begin
  if not exists (select from pg_roles where rolname = 'anon') then
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create role authenticator login noinherit;
    grant anon, authenticated, service_role to authenticator;
  end if;
end;
$$;

create schema if not exists auth;
create table if not exists auth.users (
  id    uuid primary key default gen_random_uuid(),
  email text unique
);
alter table auth.users add column if not exists last_sign_in_at timestamptz;
create or replace function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role, authenticator;
grant select, insert (email), update (last_sign_in_at) on auth.users to authenticator;

-- Supabase concede todo por defecto en public; las migraciones deben retirarlo.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

-- Contraseñas y sesiones locales. En Supabase las gestiona Supabase Auth.
create schema if not exists local_auth;
create table if not exists local_auth.credentials (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  password_hash text not null
);
create table if not exists local_auth.sessions (
  token_hash text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null
);
-- Enlaces de un solo uso para elegir contraseña: uno por persona, y solo se guarda su huella.
create table if not exists local_auth.invitations (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null
);
create table if not exists local_auth.applied_files (
  name       text primary key,
  applied_at timestamptz not null default now()
);
grant usage on schema local_auth to authenticator;
grant select, insert, update on local_auth.credentials to authenticator;
grant select, insert, delete on local_auth.sessions to authenticator;
grant select, insert, update, delete on local_auth.invitations to authenticator;
