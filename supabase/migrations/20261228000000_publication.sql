-- Preparar la publicación: cuentas propias, correos, privacidad, borrado de datos y copias.
--
-- Las cuentas pasan de las tablas que imitaban a Supabase a un esquema propio, con sus contraseñas
-- y sesiones: nadie tiene que volver a entrar. Las inscripciones existentes no cambian.

-- ---------------------------------------------------------------------------
-- Usuario con el que se conecta la aplicación. Por sí mismo solo ve cuentas y correos pendientes;
-- para lo demás cambia al rol que toque. Su contraseña se fija fuera de las migraciones.
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select from pg_roles where rolname = 'eventflow_app') then
    create role eventflow_app login noinherit;
  end if;
end;
$$;
grant anon, authenticated, service_role to eventflow_app;

-- ---------------------------------------------------------------------------
-- Cuentas del panel
-- ---------------------------------------------------------------------------

create schema accounts;
revoke all on schema accounts from public;

create table accounts.users (
  id              uuid primary key default gen_random_uuid(),
  email           text unique,
  last_sign_in_at timestamptz
);
create table accounts.credentials (
  user_id       uuid primary key references accounts.users (id) on delete cascade,
  password_hash text not null
);
create table accounts.sessions (
  token_hash text primary key,
  user_id    uuid not null references accounts.users (id) on delete cascade,
  expires_at timestamptz not null
);
create index sessions_user_idx on accounts.sessions (user_id);
-- Enlaces de un solo uso para elegir contraseña. Solo se guarda su huella. Puede haber varios a la
-- vez: el que se copia desde el panel y el que va en el correo.
create table accounts.invitations (
  token_hash text primary key,
  user_id    uuid not null references accounts.users (id) on delete cascade,
  expires_at timestamptz not null,
  reset      boolean not null default false
);
create index invitations_user_idx on accounts.invitations (user_id);
-- Límite de intentos. La clave es una huella que no permite averiguar la dirección ni el correo.
create table accounts.attempts (
  key_hash text primary key,
  count    integer not null,
  reset_at timestamptz not null
);

insert into accounts.users (id, email, last_sign_in_at)
select u.id, u.email, u.last_sign_in_at from auth.users u join public.organizers o on o.id = u.id;
alter table public.organizers
  drop constraint organizers_id_fkey,
  add constraint organizers_id_fkey foreign key (id) references accounts.users (id) on delete cascade;

-- Solo existen en el entorno local.
do $$
begin
  if to_regclass('local_auth.credentials') is not null then
    insert into accounts.credentials
      select c.user_id, c.password_hash from local_auth.credentials c join accounts.users u on u.id = c.user_id;
    insert into accounts.sessions
      select s.token_hash, s.user_id, s.expires_at from local_auth.sessions s join accounts.users u on u.id = s.user_id;
    insert into accounts.invitations
      select i.token_hash, i.user_id, i.expires_at from local_auth.invitations i join accounts.users u on u.id = i.user_id;
    drop table local_auth.credentials, local_auth.sessions, local_auth.invitations;
  end if;
end;
$$;

grant usage on schema accounts, private to eventflow_app;
grant select, insert (email), update (last_sign_in_at) on accounts.users to eventflow_app;
grant select, insert, update on accounts.credentials to eventflow_app;
grant select, insert, delete on accounts.sessions to eventflow_app;
grant select, insert, delete on accounts.invitations to eventflow_app;
grant select, insert, update, delete on accounts.attempts to eventflow_app;

create or replace function public.list_people()
returns table (id uuid, full_name text, email text, role text, active boolean, last_access timestamptz,
               center_ids uuid[], center_names text[])
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_org uuid := private.require_admin();
begin
  return query
    select o.id, o.full_name, u.email, o.role, o.active, u.last_sign_in_at,
           coalesce(array_agg(c.id order by c.name) filter (where c.id is not null), '{}'),
           coalesce(array_agg(c.name order by c.name) filter (where c.id is not null), '{}')
    from public.organizers o
    join accounts.users u on u.id = o.id
    left join public.organizer_centers oc on oc.organizer_id = o.id
    left join public.centers c on c.id = oc.center_id
    where o.organization_id = v_org
    group by o.id, u.id
    order by o.role <> 'admin', not o.active, lower(o.full_name);
end;
$$;

-- ---------------------------------------------------------------------------
-- Privacidad, fotos y copias
-- ---------------------------------------------------------------------------

alter table public.organizations
  add column privacy_name  text check (char_length(btrim(privacy_name)) between 1 and 200),
  add column privacy_email text check (char_length(privacy_email) <= 254 and privacy_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  -- Meses que se guardan. Sin plazo no se borra nada solo.
  add column keep_registrations integer check (keep_registrations in (6, 12, 24)),
  add column keep_log           integer check (keep_log in (6, 12, 24));

alter table public.registrations add column erased_at timestamptz;
alter table public.photos add column bytes bigint not null default 0 check (bytes >= 0);
grant insert (bytes) on public.photos to authenticated;

create table private.backups (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  photos     integer not null,
  bytes      bigint not null
);

create function private.photo_bytes() returns bigint
language sql stable security definer set search_path = ''
as $$ select coalesce(sum(p.bytes), 0)::bigint from public.photos p $$;

-- Lo que enseña la página de privacidad. Hoy solo hay una organización.
create function public.get_privacy()
returns table (name text, email text, months integer)
language sql stable security definer set search_path = ''
as $$ select o.privacy_name, o.privacy_email, o.keep_registrations from public.organizations o order by o.created_at, o.id limit 1 $$;

-- ---------------------------------------------------------------------------
-- Correos pendientes. No guardan ni el texto ni el enlace: se escriben en el momento de enviarlos,
-- con los datos de entonces.
-- ---------------------------------------------------------------------------

create table private.emails (
  id              bigint generated always as identity primary key,
  kind            text not null check (kind in ('confirmed', 'waiting', 'promoted', 'released', 'access', 'reset')),
  registration_id uuid references public.registrations (id) on delete cascade,
  user_id         uuid references accounts.users (id) on delete cascade,
  created_at      timestamptz not null default now(),
  attempts        integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  sent_at         timestamptz,
  constraint emails_target check ((kind in ('access', 'reset')) = (user_id is not null)
                                  and (user_id is null) = (registration_id is not null))
);
create index emails_pending_idx on private.emails (next_attempt_at) where sent_at is null;
create index emails_sent_idx on private.emails (sent_at);
create index emails_registration_idx on private.emails (registration_id);
create index emails_user_idx on private.emails (user_id);
grant insert (kind, user_id) on private.emails to eventflow_app;

-- Cada correo lleva su propio enlace privado, que convive con el que se vio en pantalla.
create table private.registration_links (
  link_hash       text primary key check (link_hash ~ '^[0-9a-f]{64}$'),
  registration_id uuid not null references public.registrations (id) on delete cascade
);
create index registration_links_idx on private.registration_links (registration_id);

create function private.registration_by_link(p_link_hash text) returns uuid
language sql stable security definer set search_path = ''
as $$
  select r.id from public.registrations r where r.link_hash = p_link_hash
  union all
  select l.registration_id from private.registration_links l where l.link_hash = p_link_hash
  limit 1;
$$;

-- Da igual de dónde venga el cambio: la web, el panel o el avance de la lista. Que la organización
-- cancele una plaza no envía nada: el panel lo dice.
create function public.queue_registration_email() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_kind text;
begin
  if tg_op = 'INSERT' then
    v_kind := case new.status when 'active' then 'confirmed' when 'waiting' then 'waiting' end;
  elsif old.status = 'waiting' and new.status = 'active' then
    v_kind := 'promoted';
  elsif old.status = 'active' and new.status = 'cancelled' and new.self_cancelled then
    v_kind := 'released';
  end if;
  if v_kind is not null and exists (
    select 1 from public.events e where e.id = new.event_id and e.status = 'published' and e.starts_at > now()
  ) then
    insert into private.emails (kind, registration_id) values (v_kind, new.id);
  end if;
  return null;
end;
$$;
create trigger registrations_email after insert or update of status on public.registrations
  for each row execute function public.queue_registration_email();

-- Reserva los correos que tocan. Descarta los que ya no tienen sentido. Tres intentos: al momento,
-- al cabo de un minuto y diez minutos después.
create function private.claim_emails(p_daily_limit integer)
returns table (id bigint, kind text, recipient text, full_name text, event_name text, starts_at timestamptz,
               ends_at timestamptz, location text, contact text, place integer, user_id uuid, role text, centers text[])
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_left integer;
begin
  delete from private.emails m using public.registrations r, public.events e
  where m.registration_id = r.id and e.id = r.event_id and m.sent_at is null
    and (r.erased_at is not null or e.status <> 'published' or e.starts_at <= now()
         or r.status <> case m.kind when 'waiting' then 'waiting' when 'released' then 'cancelled' else 'active' end);
  delete from private.emails m using public.organizers o
  where m.user_id = o.id and m.sent_at is null and not o.active;

  select p_daily_limit - count(*) into v_left from private.emails m
  where m.sent_at >= date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';

  return query
    with picked as (
      select m.id from private.emails m
      where m.sent_at is null and m.attempts < 3 and m.next_attempt_at <= now()
      order by m.id limit greatest(least(v_left, 10), 0) for update skip locked
    ), taken as (
      update private.emails m set attempts = m.attempts + 1,
        next_attempt_at = now() + case m.attempts when 1 then interval '10 minutes' else interval '1 minute' end
      from picked p where m.id = p.id returning m.*
    )
    select t.id, t.kind, coalesce(r.email, u.email), coalesce(r.full_name, o.full_name),
           e.name, e.starts_at, e.ends_at, e.location, e.contact,
           case when r.status = 'waiting' then (
             select count(*)::integer + 1 from public.registrations w
             where w.event_id = r.event_id and w.status = 'waiting' and (w.created_at, w.id) < (r.created_at, r.id)) end,
           t.user_id, o.role,
           array(select c.name from public.organizer_centers oc join public.centers c on c.id = oc.center_id
                 where oc.organizer_id = o.id order by c.name)
    from taken t
    left join public.registrations r on r.id = t.registration_id
    left join public.events e on e.id = r.event_id
    left join accounts.users u on u.id = t.user_id
    left join public.organizers o on o.id = t.user_id
    order by t.id;
end;
$$;

create function private.add_email_link(p_email_id bigint, p_link_hash text) returns void
language sql security definer set search_path = ''
as $$
  insert into private.registration_links (link_hash, registration_id)
  select p_link_hash, m.registration_id from private.emails m where m.id = p_email_id and m.registration_id is not null;
$$;

-- Con el correo enviado, quien organiza ya no tiene que avisar de que hay plaza.
create function private.finish_email(p_email_id bigint, p_sent boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_sent then
    update private.emails set sent_at = now() where id = p_email_id;
    update public.registrations r set notified_at = coalesce(r.notified_at, now())
    from private.emails m where m.id = p_email_id and m.kind = 'promoted' and r.id = m.registration_id;
  else
    update private.emails set next_attempt_at = now() where id = p_email_id and attempts >= 3;
  end if;
end;
$$;

-- No dice si la cuenta existe. Si ya hay uno por salir, no añade otro.
create function private.request_password_reset(p_email text) returns void
language sql security definer set search_path = ''
as $$
  insert into private.emails (kind, user_id)
  select 'reset', u.id from accounts.users u join public.organizers o on o.id = u.id and o.active
  where u.email = lower(btrim(p_email))
    and not exists (select 1 from private.emails m where m.user_id = u.id and m.kind = 'reset' and m.sent_at is null and m.attempts < 3);
$$;

-- ---------------------------------------------------------------------------
-- Enlace privado: también sirven los que van en los correos
-- ---------------------------------------------------------------------------

create or replace function public.get_own_registration(p_link_hash text)
returns table (event_id uuid, full_name text, email text, status text, was_waiting boolean, promoted boolean,
               self_cancelled boolean, ahead integer, waiting integer)
language sql stable security definer set search_path = ''
as $$
  select r.event_id, r.full_name, r.email, r.status, r.waitlisted and r.promoted_at is null, r.promoted_at is not null,
         r.self_cancelled,
         (select count(*)::integer from public.registrations o
          where r.status = 'waiting' and o.event_id = r.event_id and o.status = 'waiting'
            and (o.created_at, o.id) < (r.created_at, r.id)),
         private.waiting_registrations(r.event_id)
  from public.registrations r where r.id = private.registration_by_link(p_link_hash);
$$;

create or replace function public.release_own_registration(p_link_hash text, p_expected text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_reg   public.registrations%rowtype;
begin
  select e.* into v_event from public.events e
  where e.id = (select r.event_id from public.registrations r where r.id = private.registration_by_link(p_link_hash)) for update;
  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  end if;
  select * into v_reg from public.registrations r where r.id = private.registration_by_link(p_link_hash) for update;
  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  elsif v_reg.status is distinct from p_expected or v_reg.status = 'cancelled' then
    raise exception 'REGISTRATION_CHANGED';
  elsif v_event.status <> 'published' then
    raise exception 'EVENT_CANCELLED';
  elsif clock_timestamp() >= v_event.starts_at then
    raise exception 'EVENT_STARTED';
  end if;

  update public.registrations
  set status = 'cancelled', cancelled_at = clock_timestamp(), self_cancelled = true where id = v_reg.id;
  if v_reg.status = 'active' then
    perform private.advance_waitlist(v_event.id, v_reg.id);
  end if;
end;
$$;

-- Sustituye todos los enlaces de la persona, también los de sus correos.
create or replace function public.renew_registration_link(p_registration_id uuid, p_link_hash text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events%rowtype := private.lock_managed_event(p_registration_id);
begin
  if p_link_hash is null then
    raise exception 'INVALID_DATA';
  end if;
  update public.registrations set link_hash = p_link_hash
  where id = p_registration_id and status in ('active', 'waiting') and erased_at is null;
  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  end if;
  delete from private.registration_links where registration_id = p_registration_id;
  perform private.log('registration_link', v_event.name, v_event.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Borrar datos personales. La inscripción queda, sin nombre ni correo, para que no cambien las cifras.
-- ---------------------------------------------------------------------------

-- `p_alias` sustituye al correo: el mismo para todas las de una persona, así se la sigue contando una vez.
create function private.erase_registration(p_id uuid, p_alias uuid) returns void
language sql security definer set search_path = ''
as $$
  delete from private.registration_links where registration_id = p_id;
  delete from private.emails where registration_id = p_id;
  update public.registrations
  set full_name = 'Datos borrados', email = p_alias || '@borrado.invalid', link_hash = null, erased_at = now() where id = p_id;
$$;

create function public.erase_person(p_email text) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_org   uuid := private.require_admin();
  v_email text := lower(btrim(p_email));
  v_alias uuid := gen_random_uuid();
  v_count integer := 0;
  v_event record;
  v_reg   record;
  v_freed uuid;
begin
  -- Por orden, para que dos borrados a la vez no se bloqueen entre sí.
  for v_event in
    select e.id, e.status, e.starts_at from public.events e join public.centers c on c.id = e.center_id and c.organization_id = v_org
    where e.id in (select r.event_id from public.registrations r where r.email = v_email and r.erased_at is null)
    order by e.id for update of e
  loop
    v_freed := null;
    for v_reg in select r.id, r.status from public.registrations r
      where r.event_id = v_event.id and r.email = v_email and r.erased_at is null for update
    loop
      if v_reg.status in ('active', 'waiting') and v_event.starts_at > now() then
        update public.registrations set status = 'cancelled', cancelled_at = now(), attendance = 'pending' where id = v_reg.id;
        if v_reg.status = 'active' then v_freed := v_reg.id; end if;
      end if;
      perform private.erase_registration(v_reg.id, v_alias);
      v_count := v_count + 1;
    end loop;
    if v_freed is not null then
      perform private.advance_waitlist(v_event.id, v_freed);
    end if;
  end loop;
  if v_count = 0 then
    raise exception 'PERSON_NOT_FOUND';
  end if;
  perform private.log('person_erased', 'Todos los centros');
  return v_count;
end;
$$;

create function public.correct_person(p_email text, p_full_name text, p_work_center_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org  uuid := private.require_admin();
  v_name text := regexp_replace(coalesce(p_full_name, ''), '^\s+|\s+$', '', 'g');
begin
  if char_length(v_name) not between 1 and 120 then
    raise exception 'INVALID_DATA';
  elsif not exists (select 1 from public.centers c where c.id = p_work_center_id and c.organization_id = v_org) then
    raise exception 'INVALID_CENTER';
  end if;
  update public.registrations r set full_name = v_name, work_center_id = p_work_center_id
  where r.email = lower(btrim(p_email)) and r.erased_at is null
    and r.event_id in (select e.id from public.events e join public.centers c on c.id = e.center_id where c.organization_id = v_org);
  if not found then
    raise exception 'PERSON_NOT_FOUND';
  end if;
  perform private.log('person_corrected', 'Todos los centros');
end;
$$;

create function private.expired_registrations(p_org uuid, p_months integer) returns table (id uuid, email text)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.email from public.registrations r
  join public.events e on e.id = r.event_id
  join public.centers c on c.id = e.center_id
  where c.organization_id = p_org and r.erased_at is null and e.ends_at < now() - make_interval(months => p_months);
$$;

create function public.count_expired_people(p_months integer) returns integer
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_org uuid := private.require_admin();
begin
  return (select count(distinct x.email)::integer from private.expired_registrations(v_org, p_months) x);
end;
$$;

-- Mantenimiento periódico. Solo borra datos personales si la organización ha fijado un plazo.
create function private.purge_old_data() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org record;
begin
  for v_org in select o.id, o.keep_registrations, o.keep_log from public.organizations o loop
    if v_org.keep_registrations is not null then
      perform private.erase_registration(x.id, a.alias)
      from private.expired_registrations(v_org.id, v_org.keep_registrations) x
      join (select y.email, gen_random_uuid() as alias
            from private.expired_registrations(v_org.id, v_org.keep_registrations) y group by y.email) a on a.email = x.email;
    end if;
    if v_org.keep_log is not null then
      delete from public.activity_log l
      where l.organization_id = v_org.id and l.created_at < now() - make_interval(months => v_org.keep_log);
    end if;
  end loop;
  delete from private.emails where created_at < now() - interval '30 days';
  delete from accounts.sessions where expires_at < now();
  delete from accounts.invitations where reset and expires_at < now();
  delete from accounts.attempts where reset_at < now();
end;
$$;

-- ---------------------------------------------------------------------------
-- Pantalla «Privacidad y copias»: solo la administración general
-- ---------------------------------------------------------------------------

create function public.save_privacy(p_name text, p_email text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid := private.require_admin();
begin
  update public.organizations set privacy_name = btrim(p_name), privacy_email = lower(btrim(p_email)) where id = v_org;
  perform private.log('privacy_saved', 'Toda la organización');
end;
$$;

-- `p_expected` son las personas que se avisó de que se borrarían: si han cambiado, hay que volver a preguntar.
create function public.save_retention(p_registrations integer, p_log integer, p_expected integer) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid := private.require_admin();
begin
  if p_registrations is null or p_log is null then
    raise exception 'INVALID_DATA';
  elsif public.count_expired_people(p_registrations) is distinct from p_expected then
    raise exception 'RETENTION_CHANGED';
  end if;
  update public.organizations set keep_registrations = p_registrations, keep_log = p_log where id = v_org;
  perform private.log('retention_saved', 'Toda la organización');
end;
$$;

create function private.my_emails() returns setof private.emails
language sql stable security definer set search_path = ''
as $$
  select m.* from private.emails m
  left join public.registrations r on r.id = m.registration_id
  left join public.events e on e.id = r.event_id
  left join public.centers c on c.id = e.center_id
  left join public.organizers o on o.id = m.user_id
  where coalesce(c.organization_id, o.organization_id) = private.my_organization();
$$;

create function public.get_data_settings()
returns table (name text, email text, "keepRegistrations" integer, "keepLog" integer, "sentToday" integer, failed json,
               "backupAt" timestamptz, "backupPhotos" integer, "photoBytes" bigint)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_org uuid := private.require_admin();
begin
  return query
    select o.privacy_name, o.privacy_email, o.keep_registrations, o.keep_log,
      (select count(*)::integer from private.emails m
       where m.sent_at >= date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid'),
      (select coalesce(json_agg(json_build_object('id', m.id, 'kind', m.kind, 'to', coalesce(r.email, u.email), 'at', m.created_at) order by m.id), '[]')
       from private.my_emails() m left join public.registrations r on r.id = m.registration_id left join accounts.users u on u.id = m.user_id
       where m.sent_at is null and m.attempts >= 3 and m.next_attempt_at <= now()),
      b.created_at, b.photos,
      private.photo_bytes()
    from public.organizations o
    left join lateral (select x.created_at, x.photos from private.backups x order by x.id desc limit 1) b on true
    where o.id = v_org;
end;
$$;

create function public.retry_email(p_email_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  update private.emails set attempts = 0, next_attempt_at = now()
  where id = p_email_id and sent_at is null and attempts >= 3 and id in (select m.id from private.my_emails() m);
  if not found then
    raise exception 'EMAIL_NOT_FOUND';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

revoke all on private.backups, private.emails, private.registration_links from public, anon, authenticated, service_role;
revoke all on function
  public.get_privacy(), public.queue_registration_email(), public.erase_person(text), public.correct_person(text, text, uuid),
  public.count_expired_people(integer), public.save_privacy(text, text), public.save_retention(integer, integer, integer),
  public.get_data_settings(), public.retry_email(bigint),
  private.registration_by_link(text), private.claim_emails(integer), private.add_email_link(bigint, text),
  private.finish_email(bigint, boolean), private.request_password_reset(text), private.erase_registration(uuid, uuid),
  private.expired_registrations(uuid, integer), private.purge_old_data(), private.my_emails(), private.photo_bytes()
  from public, anon, authenticated, service_role;
grant execute on function public.get_privacy() to anon, authenticated;
grant execute on function public.erase_person(text), public.correct_person(text, text, uuid), public.count_expired_people(integer),
  public.save_privacy(text, text), public.save_retention(integer, integer, integer), public.get_data_settings(), public.retry_email(bigint)
  to authenticated;
grant execute on function private.claim_emails(integer), private.add_email_link(bigint, text), private.finish_email(bigint, boolean),
  private.request_password_reset(text), private.purge_old_data(), private.photo_bytes() to eventflow_app;
