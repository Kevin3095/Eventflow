-- Bloque 12: cuenta opcional de participante. Se entra con un enlace al correo, sin contraseña, y no da acceso
-- al panel. Apuntarse sin cuenta funciona igual que antes.

-- ---------------------------------------------------------------------------
-- Datos. Ningún rol de la aplicación lee estas tablas: solo las funciones de abajo.
-- ---------------------------------------------------------------------------

create table private.participants (
  id           uuid primary key default gen_random_uuid(),
  email        text not null unique check (char_length(email) <= 254 and email = lower(email) and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  full_name    text check (char_length(btrim(full_name)) between 1 and 120),
  center_id    uuid references public.centers (id),
  created_at   timestamptz not null default now(),
  -- Nulo hasta que entra desde su correo.
  confirmed_at timestamptz,
  last_seen_at timestamptz not null default now()
);
create index participants_center_idx on private.participants (center_id);
-- De los enlaces y de las sesiones solo se guarda la huella.
create table private.participant_links (
  link_hash      text primary key check (link_hash ~ '^[0-9a-f]{64}$'),
  participant_id uuid not null references private.participants (id) on delete cascade,
  expires_at     timestamptz not null default now() + interval '1 hour'
);
create index participant_links_idx on private.participant_links (participant_id);
create table private.participant_sessions (
  session_hash   text primary key check (session_hash ~ '^[0-9a-f]{64}$'),
  participant_id uuid not null references private.participants (id) on delete cascade,
  expires_at     timestamptz not null default now() + interval '30 days'
);
create index participant_sessions_idx on private.participant_sessions (participant_id);
revoke all on private.participants, private.participant_links, private.participant_sessions from public, anon, authenticated, service_role;

alter table private.emails drop constraint emails_kind_check, drop constraint emails_target;
alter table private.emails
  add column participant_id uuid references private.participants (id) on delete cascade,
  add constraint emails_kind_check check (kind in ('confirmed', 'waiting', 'promoted', 'released', 'changed', 'reminder',
    'cancelled', 'review', 'message', 'new', 'places', 'subscribe', 'access', 'reset', 'login')),
  add constraint emails_target check (
    (user_id is not null) = (kind in ('access', 'reset'))
    and (participant_id is not null) = (kind = 'login')
    and (subscriber_id is null or kind in ('new', 'places', 'subscribe'))
    and (subscriber_id is not null or sent_at is not null or kind not in ('new', 'places', 'subscribe'))
    and (registration_id is not null) = (kind not in ('access', 'reset', 'new', 'places', 'subscribe', 'login'))
    and (message_id is not null) = (kind in ('message', 'new', 'places')));
create index emails_participant_idx on private.emails (participant_id);

-- ---------------------------------------------------------------------------
-- Entrar y salir
-- ---------------------------------------------------------------------------

-- No dice si la dirección tiene actividades. Si ya hay un correo por salir, no añade otro.
create function public.request_login(p_email text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id    uuid;
begin
  if char_length(v_email) > 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'INVALID_DATA';
  end if;
  insert into private.participants (email) values (v_email)
  on conflict (email) do update set email = excluded.email returning id into v_id;
  if not exists (select 1 from private.emails m where m.participant_id = v_id and m.sent_at is null and m.attempts < 3) then
    insert into private.emails (kind, participant_id) values ('login', v_id);
  end if;
end;
$$;

create function private.add_login_link(p_email_id bigint, p_link_hash text) returns text
language sql security definer set search_path = ''
as $$
  insert into private.participant_links (link_hash, participant_id)
  select p_link_hash, m.participant_id from private.emails m where m.id = p_email_id and m.participant_id is not null
  returning (select p.email from private.participants p where p.id = participant_links.participant_id);
$$;

-- Consultar no gasta el enlace: algunos programas de correo los abren por su cuenta.
create function public.get_login(p_link_hash text) returns text
language sql stable security definer set search_path = ''
as $$
  select p.email from private.participant_links l join private.participants p on p.id = l.participant_id
  where l.link_hash = p_link_hash and l.expires_at > now();
$$;

-- El enlace sirve una vez. La primera vez, el nombre y el centro salen de su última inscripción.
create function public.use_login(p_link_hash text, p_session_hash text) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  delete from private.participant_links where link_hash = p_link_hash and expires_at > now() returning participant_id into v_id;
  if v_id is null then
    return false;
  end if;
  delete from private.participant_links where participant_id = v_id;
  update private.participants p set confirmed_at = coalesce(p.confirmed_at, now()), last_seen_at = now(),
    full_name = coalesce(p.full_name, (select r.full_name from public.registrations r where r.email = p.email and r.erased_at is null order by r.created_at desc, r.id limit 1)),
    center_id = coalesce(p.center_id, (select r.work_center_id from public.registrations r where r.email = p.email and r.erased_at is null order by r.created_at desc, r.id limit 1))
  where p.id = v_id;
  insert into private.participant_sessions (session_hash, participant_id) values (p_session_hash, v_id);
  return true;
end;
$$;

create function public.end_participant_session(p_session_hash text) returns void
language sql security definer set search_path = ''
as $$ delete from private.participant_sessions where session_hash = p_session_hash $$;

create function private.participant_by_session(p_session_hash text) returns uuid
language sql stable security definer set search_path = ''
as $$ select s.participant_id from private.participant_sessions s where s.session_hash = p_session_hash and s.expires_at > now() $$;

create function private.require_participant(p_session_hash text) returns private.participants
language plpgsql security definer set search_path = ''
as $$
declare
  v_person private.participants%rowtype;
begin
  select * into v_person from private.participants p where p.id = private.participant_by_session(p_session_hash) for update;
  if not found then
    raise exception 'NOT_SIGNED_IN';
  end if;
  return v_person;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lo que ve cada persona: solo lo suyo
-- ---------------------------------------------------------------------------

-- `announcements`: los centros de los que recibe avisos.
create function public.get_participant(p_session_hash text)
returns table (email text, "fullName" text, "centerId" uuid, "centerName" text, announcements text[])
language sql stable security definer set search_path = ''
as $$
  select p.email, coalesce(p.full_name, ''), c.id, c.name,
         array(select x.name from private.subscribers s join private.subscriber_centers sc on sc.subscriber_id = s.id and sc.confirmed_at is not null
               join public.centers x on x.id = sc.center_id where s.email = p.email order by x.name)
  from private.participants p left join public.centers c on c.id = p.center_id
  where p.id = private.participant_by_session(p_session_hash);
$$;

create function public.get_own_activities(p_session_hash text)
returns table (id uuid, "eventId" uuid, name text, category text, sport text, "startsAt" timestamptz, "endsAt" timestamptz, location text,
               "centerName" text, photo json, "eventStatus" text, visible boolean, status text, place integer, "entryCode" text,
               attendance text, rating integer, "canReview" boolean)
language sql stable security definer set search_path = ''
as $$
  select r.id, e.id, e.name, e.category, t.name, e.starts_at, e.ends_at, e.location, c.name,
         case when f.id is not null then json_build_object('id', f.id, 'width', f.width, 'height', f.height,
           'alt', e.photo_alt, 'x', e.photo_x, 'y', e.photo_y) end,
         e.status, e.archived_at is null, r.status, private.waiting_place(r.id),
         case when r.status = 'active' and e.status = 'published' and e.ends_at > now() then r.entry_code end,
         r.attendance, v.rating::integer, private.can_review(r.id)
  from private.participants p
  join public.registrations r on r.email = p.email and r.erased_at is null and r.status in ('active', 'waiting')
  join public.events e on e.id = r.event_id
  join public.centers c on c.id = e.center_id
  left join public.sports t on t.id = e.sport_id
  left join public.photos f on f.id = e.photo_id
  left join private.reviews v on v.registration_id = r.id
  where p.id = private.participant_by_session(p_session_hash)
  order by e.starts_at, e.name;
$$;

-- También cambia lo que aún no se ha celebrado. Lo pasado queda como fue.
create function public.save_own_details(p_session_hash text, p_full_name text, p_center_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_person private.participants%rowtype := private.require_participant(p_session_hash);
  v_name   text := regexp_replace(coalesce(p_full_name, ''), '^\s+|\s+$', '', 'g');
begin
  if char_length(v_name) not between 1 and 120 then
    raise exception 'INVALID_DATA';
  elsif p_center_id is distinct from v_person.center_id and not exists (select 1 from public.centers c where c.id = p_center_id and c.active) then
    raise exception 'INVALID_CENTER';
  end if;
  update private.participants set full_name = v_name, center_id = p_center_id where id = v_person.id;
  update public.registrations r set full_name = v_name, work_center_id = p_center_id
  from public.events e where e.id = r.event_id and r.email = v_person.email and r.erased_at is null and r.status in ('active', 'waiting') and e.starts_at > now();
end;
$$;

-- Su correo ya está comprobado: no hace falta confirmarlo otra vez. Al quitarlos se dejan los de todos los centros.
create function public.set_own_announcements(p_session_hash text, p_enabled boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_person private.participants%rowtype := private.require_participant(p_session_hash);
  v_id     uuid;
begin
  if not p_enabled then
    delete from private.subscribers where email = v_person.email;
    return;
  elsif v_person.center_id is null then
    raise exception 'INVALID_CENTER';
  end if;
  insert into private.subscribers (organization_id, email) select c.organization_id, v_person.email from public.centers c where c.id = v_person.center_id
  on conflict (organization_id, email) do update set email = excluded.email returning id into v_id;
  insert into private.subscriber_centers (subscriber_id, center_id, confirmed_at) values (v_id, v_person.center_id, now())
  on conflict (subscriber_id, center_id) do update set confirmed_at = coalesce(private.subscriber_centers.confirmed_at, now());
end;
$$;

-- Sus plazas no cambian: siguen valiendo los enlaces privados.
create function public.delete_participant(p_session_hash text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_person private.participants%rowtype := private.require_participant(p_session_hash);
begin
  delete from private.subscribers where email = v_person.email;
  delete from private.participants where id = v_person.id;
end;
$$;

-- Con la sesión abierta, «huella de la sesión:inscripción» vale como el enlace privado de esa inscripción, si es suya.
create or replace function private.registration_by_link(p_link_hash text) returns uuid
language sql stable security definer set search_path = ''
as $$
  select r.id from public.registrations r where r.link_hash = p_link_hash
  union all
  select l.registration_id from private.registration_links l where l.link_hash = p_link_hash
  union all
  select r.id from private.participants p join public.registrations r on r.email = p.email and r.erased_at is null
  where p_link_hash like '%:%' and p.id = private.participant_by_session(split_part(p_link_hash, ':', 1))
    and r.id::text = split_part(p_link_hash, ':', 2)
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Borrado de datos
-- ---------------------------------------------------------------------------

create or replace function public.erase_person(p_email text) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid := private.require_admin();
begin
  delete from private.participants where email = lower(btrim(p_email));
  delete from private.subscribers where organization_id = v_org and email = lower(btrim(p_email));
  delete from private.reviews v using public.registrations r, public.events e, public.centers c
  where r.id = v.registration_id and e.id = r.event_id and c.id = e.center_id and c.organization_id = v_org and r.email = lower(btrim(p_email));
  return private.erase_person_registrations(p_email);
end;
$$;

create or replace function public.correct_person(p_email text, p_full_name text, p_work_center_id uuid) returns void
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
  update private.participants set full_name = v_name, center_id = p_work_center_id where email = lower(btrim(p_email));
  perform private.log('person_corrected', 'Todos los centros');
end;
$$;

-- Una cuenta que no se usa se borra con el mismo plazo que las inscripciones, cuando ya no le queda ninguna.
create or replace function private.purge_old_data() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_months integer := (select max(o.keep_registrations) from public.organizations o);
begin
  perform private.purge_expired();
  delete from private.messages where kind = 'message' and created_at < now() - interval '30 days';
  -- Del anuncio queda solo que ya se hizo, para no repetirlo.
  update private.messages set body = '' where body <> '' and created_at < now() - interval '30 days';
  -- Quien no confirmó en una semana no quería avisos.
  delete from private.subscriber_centers where confirmed_at is null and requested_at < now() - interval '7 days';
  delete from private.subscribers s where not exists (select 1 from private.subscriber_centers sc where sc.subscriber_id = s.id);
  delete from private.participant_links where expires_at < now();
  delete from private.participant_sessions where expires_at < now();
  delete from private.participants p
  where (p.confirmed_at is null and p.created_at < now() - interval '1 day' and not exists (select 1 from private.participant_links l where l.participant_id = p.id)
         and not exists (select 1 from private.emails m where m.participant_id = p.id and m.sent_at is null and m.attempts < 3))
     or (v_months is not null and p.last_seen_at < now() - make_interval(months => v_months)
         and not exists (select 1 from public.registrations r where r.email = p.email and r.erased_at is null));
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

revoke all on function public.request_login(text), private.add_login_link(bigint, text), public.get_login(text), public.use_login(text, text),
  public.end_participant_session(text), private.participant_by_session(text), private.require_participant(text), public.get_participant(text),
  public.get_own_activities(text), public.save_own_details(text, text, uuid), public.set_own_announcements(text, boolean), public.delete_participant(text)
  from public, anon, authenticated, service_role, eventflow_app;
grant execute on function public.request_login(text), public.get_login(text), public.use_login(text, text), public.end_participant_session(text),
  public.get_participant(text), public.get_own_activities(text), public.save_own_details(text, text, uuid),
  public.set_own_announcements(text, boolean), public.delete_participant(text) to service_role;
grant execute on function private.add_login_link(bigint, text) to eventflow_app;
