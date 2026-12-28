-- Bloque 10: avisos. Recordatorio, actividad cancelada, mensajes a los apuntados, textos propios y
-- avisos de actividades nuevas a quien los ha pedido. No modifica ninguna inscripción.

-- ---------------------------------------------------------------------------
-- Datos
-- ---------------------------------------------------------------------------

alter table public.organizations
  add column reminders     boolean not null default true,
  -- Hora de Madrid, el día antes de cada actividad.
  add column reminder_time time not null default '10:00';

alter table public.events
  add column send_reminder boolean not null default true,
  add column cancel_reason text not null default '' check (char_length(cancel_reason) <= 500),
  add constraint events_reason_when_cancelled check (cancel_reason = '' or status = 'cancelled');
grant insert (send_reminder), update (send_reminder, cancel_reason) on public.events to authenticated;

-- Recordatorios ya preparados. Uno por actividad y día: si se mueve a otro día, toca otro.
create table private.reminders (
  event_id uuid not null references public.events (id) on delete cascade,
  day      date not null,
  primary key (event_id, day)
);

-- Textos cambiados por la administración. Lo que no está aquí usa el original.
create table private.mail_texts (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind    text not null check (kind in ('confirmed', 'waiting', 'promoted', 'released', 'changed', 'reminder', 'cancelled')),
  subject text not null check (char_length(subject) <= 150),
  title   text not null check (char_length(title) <= 80),
  body    text not null check (char_length(btrim(body)) between 1 and 1000),
  primary key (organization_id, kind)
);

-- Lo que escribe quien organiza: a los apuntados («message») o a quien pide avisos («new», «places»).
create table private.messages (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events (id) on delete cascade,
  kind       text not null check (kind in ('message', 'new', 'places')),
  subject    text not null default '' check (char_length(subject) <= 150),
  body       text not null default '' check (char_length(body) <= 1000),
  created_at timestamptz not null default now()
);
create index messages_event_idx on private.messages (event_id);
-- Cada anuncio, una sola vez por actividad.
create unique index messages_announce_once on private.messages (event_id, kind) where kind <> 'message';

-- Personas que quieren saber de actividades nuevas. Ninguna recibe nada hasta confirmarlo desde su correo.
create table private.subscribers (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email           text not null check (char_length(email) <= 254 and email = lower(email) and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  created_at      timestamptz not null default now(),
  unique (organization_id, email)
);
create table private.subscriber_centers (
  subscriber_id uuid not null references private.subscribers (id) on delete cascade,
  center_id     uuid not null references public.centers (id) on delete cascade,
  requested_at  timestamptz not null default now(),
  confirmed_at  timestamptz,
  primary key (subscriber_id, center_id)
);
create index subscriber_centers_center_idx on private.subscriber_centers (center_id);
-- Como en las inscripciones: cada correo lleva su propio enlace y aquí solo queda su huella.
create table private.subscriber_links (
  link_hash     text primary key check (link_hash ~ '^[0-9a-f]{64}$'),
  subscriber_id uuid not null references private.subscribers (id) on delete cascade
);
create index subscriber_links_idx on private.subscriber_links (subscriber_id);

alter table private.emails drop constraint emails_kind_check, drop constraint emails_target;
alter table private.emails
  add column subscriber_id uuid references private.subscribers (id) on delete set null,
  add column message_id    uuid references private.messages (id) on delete cascade,
  add constraint emails_kind_check check (kind in ('confirmed', 'waiting', 'promoted', 'released', 'changed', 'reminder',
    'cancelled', 'message', 'new', 'places', 'subscribe', 'access', 'reset')),
  add constraint emails_target check (
    (user_id is not null) = (kind in ('access', 'reset'))
    and (subscriber_id is null or kind in ('new', 'places', 'subscribe'))
    -- Al dejar los avisos, de lo ya enviado queda que salió, pero no a quién.
    and (subscriber_id is not null or sent_at is not null or kind not in ('new', 'places', 'subscribe'))
    and (registration_id is not null) = (kind not in ('access', 'reset', 'new', 'places', 'subscribe'))
    and (message_id is not null) = (kind in ('message', 'new', 'places')));
create function private.drop_pending_emails() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from private.emails where subscriber_id = old.id and sent_at is null;
  return old;
end;
$$;
create trigger subscribers_emails before delete on private.subscribers
  for each row execute function private.drop_pending_emails();
create index emails_subscriber_idx on private.emails (subscriber_id);
create index emails_message_idx on private.emails (message_id);

revoke all on private.reminders, private.mail_texts, private.messages, private.subscribers, private.subscriber_centers,
  private.subscriber_links from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Cola de correos
-- ---------------------------------------------------------------------------

create function private.madrid_day(p_at timestamptz) returns date
language sql stable set search_path = ''
as $$ select (p_at at time zone 'Europe/Madrid')::date $$;

create function private.reminder_at(p_starts_at timestamptz, p_time time) returns timestamptz
language sql stable set search_path = ''
as $$ select (private.madrid_day(p_starts_at) - 1 + p_time) at time zone 'Europe/Madrid' $$;

-- Primero lo que alguien espera; después lo que afecta a su plaza, los recordatorios y, al final, los anuncios.
create function private.mail_priority(p_kind text) returns integer
language sql immutable set search_path = ''
as $$
  select case when p_kind in ('new', 'places') then 3 when p_kind = 'reminder' then 2
              when p_kind in ('changed', 'cancelled', 'message') then 1 else 0 end;
$$;


-- Prepara los recordatorios que ya tocan. Quien consiguió su plaza después de esa hora, o acaba de
-- recibir un cambio, ya lo sabe.
create function private.queue_reminders() returns void
language sql security definer set search_path = ''
as $$
  with due as (
    select e.id, private.madrid_day(e.starts_at) as day, private.reminder_at(e.starts_at, o.reminder_time) as at
    from public.events e
    join public.centers c on c.id = e.center_id
    join public.organizations o on o.id = c.organization_id
    where e.status = 'published' and e.send_reminder and o.reminders and e.starts_at > now()
      and private.reminder_at(e.starts_at, o.reminder_time) <= now()
  ), marked as (
    insert into private.reminders (event_id, day) select d.id, d.day from due d
    on conflict do nothing returning event_id
  )
  insert into private.emails (kind, registration_id)
  select 'reminder', r.id from marked k join due d on d.id = k.event_id join public.registrations r on r.event_id = d.id
  where r.status = 'active' and r.erased_at is null and coalesce(r.promoted_at, r.created_at) < d.at
    and not exists (select 1 from private.emails m
                    where m.registration_id = r.id and m.kind = 'changed' and m.created_at >= d.at)
  order by r.created_at, r.id;
$$;

-- Al cancelar se avisa enseguida a quien tiene plaza y a quien espera.
create function public.queue_event_cancel_email() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.starts_at > now() then
    insert into private.emails (kind, registration_id)
    select 'cancelled', r.id from public.registrations r
    where r.event_id = new.id and r.status in ('active', 'waiting') and r.erased_at is null
    order by r.created_at, r.id;
  end if;
  return null;
end;
$$;
create trigger events_cancel_email after update of status on public.events
  for each row when (old.status = 'published' and new.status = 'cancelled')
  execute function public.queue_event_cancel_email();

create or replace function private.add_email_link(p_email_id bigint, p_link_hash text) returns void
language sql security definer set search_path = ''
as $$
  insert into private.registration_links (link_hash, registration_id)
  select p_link_hash, m.registration_id from private.emails m where m.id = p_email_id and m.registration_id is not null;
  insert into private.subscriber_links (link_hash, subscriber_id)
  select p_link_hash, m.subscriber_id from private.emails m where m.id = p_email_id and m.subscriber_id is not null;
$$;

-- Reserva los correos que tocan y descarta los que ya no tienen sentido. Los anuncios dejan libre una
-- quinta parte del límite diario, para que nadie se quede sin su confirmación.
drop function private.claim_emails(integer);
create function private.claim_emails(p_daily_limit integer)
returns table (id bigint, kind text, recipient text, full_name text, event_id uuid, event_name text, starts_at timestamptz,
               ends_at timestamptz, location text, contact text, center_name text, what_to_bring text, place integer,
               user_id uuid, role text, centers text[], before jsonb, now_facts jsonb,
               subject text, body text, spots integer, opens_at timestamptz, today boolean, custom jsonb)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_left integer;
begin
  delete from private.emails m using public.registrations r, public.events e
  where m.registration_id = r.id and e.id = r.event_id and m.sent_at is null
    and (r.erased_at is not null or e.starts_at <= now()
         or e.status <> case m.kind when 'cancelled' then 'cancelled' else 'published' end
         or case when m.kind = 'waiting' then r.status <> 'waiting' when m.kind = 'released' then r.status <> 'cancelled'
                 when m.kind in ('changed', 'cancelled', 'message') then r.status = 'cancelled' else r.status <> 'active' end
         or (m.kind = 'reminder' and (not e.send_reminder or private.madrid_day(e.starts_at) > private.madrid_day(now()) + 1)));
  delete from private.emails m using private.messages g, public.events e, private.subscribers s
  where m.message_id = g.id and e.id = g.event_id and s.id = m.subscriber_id and m.sent_at is null
    and (e.status <> 'published' or e.registration_deadline <= now() or e.capacity <= private.active_registrations(e.id)
         or exists (select 1 from public.registrations r where r.event_id = e.id and r.email = s.email)
         or not exists (select 1 from private.subscriber_centers sc
                        where sc.subscriber_id = s.id and sc.center_id = e.center_id and sc.confirmed_at is not null));
  delete from private.emails m using public.organizers o
  where m.user_id = o.id and m.sent_at is null and not o.active;

  select p_daily_limit - count(*) into v_left from private.emails m
  where m.sent_at >= date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';

  return query
    with picked as (
      select m.id from private.emails m
      where m.sent_at is null and m.attempts < 3 and m.next_attempt_at <= now()
        and (private.mail_priority(m.kind) < 3 or v_left > p_daily_limit / 5)
      order by private.mail_priority(m.kind), m.id limit greatest(least(v_left, 10), 0) for update skip locked
    ), taken as (
      update private.emails m set attempts = m.attempts + 1,
        next_attempt_at = now() + case m.attempts when 1 then interval '10 minutes' else interval '1 minute' end
      from picked p where m.id = p.id returning m.*
    )
    select t.id, t.kind, coalesce(r.email, u.email, s.email), coalesce(r.full_name, o.full_name, ''),
           e.id, e.name, e.starts_at, e.ends_at, e.location, e.contact, c.name, coalesce(e.what_to_bring, ''),
           case when r.status = 'waiting' then (
             select count(*)::integer + 1 from public.registrations w
             where w.event_id = r.event_id and w.status = 'waiting' and (w.created_at, w.id) < (r.created_at, r.id)) end,
           t.user_id, o.role,
           case when t.kind = 'subscribe' then array(
             -- Los que faltan por confirmar; si no falta ninguno, los que ya recibe.
             select x.name from private.subscriber_centers sc join public.centers x on x.id = sc.center_id
             where sc.subscriber_id = s.id and sc.confirmed_at is null order by x.name)
           else array(select x.name from public.organizer_centers oc join public.centers x on x.id = oc.center_id
                      where oc.organizer_id = o.id order by x.name) end,
           t.before, case when t.kind = 'changed' then private.event_facts(e) end,
           coalesce(g.subject, ''), case when t.kind = 'cancelled' then e.cancel_reason else coalesce(g.body, '') end,
           case when t.kind in ('new', 'places') then e.capacity - private.active_registrations(e.id) end,
           case when e.registration_opens_at > now() then e.registration_opens_at end,
           private.madrid_day(e.starts_at) = private.madrid_day(now()),
           (select jsonb_build_object('subject', x.subject, 'title', x.title, 'body', x.body)
            from private.mail_texts x where x.organization_id = c.organization_id and x.kind = t.kind)
    from taken t
    left join public.registrations r on r.id = t.registration_id
    left join private.messages g on g.id = t.message_id
    left join private.subscribers s on s.id = t.subscriber_id
    left join public.events e on e.id = coalesce(r.event_id, g.event_id)
    left join public.centers c on c.id = e.center_id
    left join accounts.users u on u.id = t.user_id
    left join public.organizers o on o.id = t.user_id
    order by private.mail_priority(t.kind), t.id;
end;
$$;

create or replace function private.my_emails() returns setof private.emails
language sql stable security definer set search_path = ''
as $$
  select m.* from private.emails m
  left join public.registrations r on r.id = m.registration_id
  left join public.events e on e.id = r.event_id
  left join public.centers c on c.id = e.center_id
  left join public.organizers o on o.id = m.user_id
  left join private.subscribers s on s.id = m.subscriber_id
  where coalesce(c.organization_id, o.organization_id, s.organization_id) = private.my_organization();
$$;

-- Correos que ve la persona conectada: la administración, todos; quien gestiona, los de sus actividades.
create function private.visible_emails()
returns table (id bigint, kind text, event_id uuid, event_name text, subject text, recipient text,
               created_at timestamptz, sent_at timestamptz, failed boolean)
language sql stable security definer set search_path = ''
as $$
  with mine as materialized (
    select e.id, e.name from public.events e
    where private.my_role() in ('admin', 'manager', 'organizer') and private.can_manage_event(e.id)
  )
  select m.id, m.kind, e.id, e.name, coalesce(g.subject, ''), coalesce(r.email, s.email, u.email), m.created_at, m.sent_at,
         m.sent_at is null and m.attempts >= 3 and m.next_attempt_at <= now()
  from private.emails m
  left join public.registrations r on r.id = m.registration_id
  left join private.messages g on g.id = m.message_id
  left join private.subscribers s on s.id = m.subscriber_id
  left join accounts.users u on u.id = m.user_id
  left join mine e on e.id = coalesce(r.event_id, g.event_id)
  where e.id is not null or (private.my_role() = 'admin' and coalesce(r.event_id, g.event_id) is null
                             and m.id in (select x.id from private.my_emails() x));
$$;

create or replace function public.get_data_settings()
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
      (select coalesce(json_agg(json_build_object('id', m.id, 'kind', m.kind, 'to', m.recipient, 'at', m.created_at) order by m.id), '[]')
       from private.visible_emails() m where m.failed),
      b.created_at, b.photos,
      private.photo_bytes()
    from public.organizations o
    left join lateral (select x.created_at, x.photos from private.backups x order by x.id desc limit 1) b on true
    where o.id = v_org;
end;
$$;

create or replace function public.retry_email(p_email_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(private.my_role(), 'collaborator') = 'collaborator' then
    raise exception 'NOT_AUTHORIZED';
  end if;
  update private.emails set attempts = 0, next_attempt_at = now()
  where id = p_email_id and id in (select v.id from private.visible_emails() v where v.failed);
  if not found then
    raise exception 'EMAIL_NOT_FOUND';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pantalla «Avisos»
-- ---------------------------------------------------------------------------

create function private.require_manager() returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if coalesce(private.my_role(), 'collaborator') = 'collaborator' then
    raise exception 'NOT_AUTHORIZED';
  end if;
end;
$$;

create function public.get_notice_status()
returns table ("sentToday" integer, queued integer, failed json)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_manager();
  return query
    select (select count(*)::integer from private.emails m
            where m.sent_at >= date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid'),
           count(*) filter (where v.sent_at is null and not v.failed)::integer,
           coalesce(json_agg(json_build_object('id', v.id, 'kind', v.kind, 'to', v.recipient, 'event', v.event_name, 'at', v.created_at)
                             order by v.id) filter (where v.failed), '[]')
    from private.visible_emails() v;
end;
$$;

-- Un envío por fila: los correos que nacen de la misma acción comparten la hora de creación.
create function public.list_notices(p_kind text, p_event_id uuid)
returns table (kind text, "eventId" uuid, "eventName" text, subject text, people integer, sent integer, failed integer, at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_manager();
  return query
    select v.kind, v.event_id, v.event_name, v.subject, count(*)::integer, count(v.sent_at)::integer,
           count(*) filter (where v.failed)::integer, coalesce(max(v.sent_at), v.created_at)
    from private.visible_emails() v
    where v.event_id is not null and (p_kind is null or v.kind = p_kind) and (p_event_id is null or v.event_id = p_event_id)
    group by v.kind, v.event_id, v.event_name, v.subject, v.created_at
    order by 8 desc, v.event_name limit 100;
end;
$$;

create function public.list_notice_events() returns table (id uuid, name text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_manager();
  return query select distinct v.event_id, v.event_name from private.visible_emails() v where v.event_id is not null order by 2, 1;
end;
$$;

create function public.get_reminder_settings() returns table (enabled boolean, "time" text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_manager();
  return query select o.reminders, to_char(o.reminder_time, 'HH24:MI') from public.organizations o where o.id = private.my_organization();
end;
$$;

create function public.save_reminder_settings(p_enabled boolean, p_time time) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid := private.require_admin();
begin
  if p_enabled is null or p_time is null then
    raise exception 'INVALID_DATA';
  end if;
  update public.organizations set reminders = p_enabled, reminder_time = p_time where id = v_org;
  if not p_enabled then
    delete from private.emails m where m.kind = 'reminder' and m.sent_at is null and m.id in (select x.id from private.my_emails() x);
  end if;
  perform private.log('reminders_saved', 'Toda la organización');
end;
$$;

create function public.list_upcoming_reminders()
returns table (id uuid, name text, at timestamptz, people integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_manager();
  return query
    select e.id, e.name, private.reminder_at(e.starts_at, o.reminder_time), private.active_registrations(e.id)
    from public.events e join public.organizations o on o.id = private.my_organization() and o.reminders
    where e.status = 'published' and e.send_reminder and private.reminder_at(e.starts_at, o.reminder_time) > now()
      and private.can_manage_event(e.id) and private.active_registrations(e.id) > 0
    order by 3, e.name limit 5;
end;
$$;

create function public.list_mail_texts() returns table (kind text, subject text, title text, body text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_org uuid := private.require_admin();
begin
  return query select x.kind, x.subject, x.title, x.body from private.mail_texts x where x.organization_id = v_org;
end;
$$;

-- Sin mensaje, vuelve al original.
create function public.save_mail_text(p_kind text, p_subject text, p_title text, p_body text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid := private.require_admin();
begin
  if p_body is null then
    delete from private.mail_texts where organization_id = v_org and kind = p_kind;
  else
    insert into private.mail_texts (organization_id, kind, subject, title, body) values (v_org, p_kind, p_subject, p_title, p_body)
    on conflict (organization_id, kind) do update set subject = excluded.subject, title = excluded.title, body = excluded.body;
  end if;
  perform private.log('mail_text_saved', 'Toda la organización');
end;
$$;

-- ---------------------------------------------------------------------------
-- Escribir a los apuntados y anunciar
-- ---------------------------------------------------------------------------

-- Han confirmado que quieren avisos de ese centro y nunca se han apuntado a esta actividad.
create function private.announce_audience(p_event_id uuid) returns table (id uuid)
language sql stable security definer set search_path = ''
as $$
  select s.id from public.events e
  join private.subscriber_centers sc on sc.center_id = e.center_id and sc.confirmed_at is not null
  join private.subscribers s on s.id = sc.subscriber_id
  where e.id = p_event_id
    and not exists (select 1 from public.registrations r where r.event_id = e.id and r.email = s.email);
$$;

-- Cuántas personas recibirían cada cosa. Nunca dice quiénes.
create function public.get_audience(p_event_id uuid)
returns table (active integer, waiting integer, subscribers integer, announced text[])
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.can_manage_event(p_event_id) then
    raise exception 'NOT_AUTHORIZED';
  end if;
  return query
    select (select count(*)::integer from public.registrations r where r.event_id = p_event_id and r.status = 'active' and r.erased_at is null),
           (select count(*)::integer from public.registrations r where r.event_id = p_event_id and r.status = 'waiting' and r.erased_at is null),
           (select count(*)::integer from private.announce_audience(p_event_id)),
           array(select g.kind from private.messages g where g.event_id = p_event_id and g.kind <> 'message');
end;
$$;

create function private.lock_event_to_write(p_event_id uuid) returns public.events
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events%rowtype;
begin
  if not coalesce(private.can_manage_event(p_event_id), false) then
    raise exception 'NOT_AUTHORIZED';
  end if;
  select * into v_event from public.events e where e.id = p_event_id for update;
  if v_event.status <> 'published' or v_event.starts_at <= now() then
    raise exception 'EVENT_NOT_UPCOMING';
  end if;
  return v_event;
end;
$$;

-- `p_expected`: las personas que se dijo que lo recibirían. Si han cambiado, hay que volver a preguntar.
create function public.send_event_message(p_event_id uuid, p_audience text, p_subject text, p_body text, p_expected integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events%rowtype := private.lock_event_to_write(p_event_id);
  v_id    uuid;
  v_count integer;
begin
  if p_audience is null or p_audience not in ('active', 'waiting') or btrim(coalesce(p_subject, '')) = '' or btrim(coalesce(p_body, '')) = '' then
    raise exception 'INVALID_DATA';
  end if;
  insert into private.messages (event_id, kind, subject, body) values (p_event_id, 'message', btrim(p_subject), btrim(p_body)) returning id into v_id;
  insert into private.emails (kind, registration_id, message_id)
  select 'message', r.id, v_id from public.registrations r
  where r.event_id = p_event_id and r.status = p_audience and r.erased_at is null order by r.created_at, r.id;
  get diagnostics v_count = row_count;
  if v_count = 0 or v_count <> p_expected then
    raise exception 'AUDIENCE_CHANGED';
  end if;
  perform private.log('message_sent', v_event.name, p_event_id, v_count::text);
end;
$$;

create function public.announce_event(p_event_id uuid, p_kind text, p_body text, p_expected integer) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events%rowtype := private.lock_event_to_write(p_event_id);
  v_id    uuid;
  v_count integer;
begin
  if p_kind is null or p_kind not in ('new', 'places') then
    raise exception 'INVALID_DATA';
  elsif v_event.registration_deadline <= now() or v_event.capacity <= private.active_registrations(p_event_id) then
    raise exception 'EVENT_NOT_OPEN';
  end if;
  insert into private.messages (event_id, kind, body) values (p_event_id, p_kind, btrim(coalesce(p_body, '')))
  on conflict do nothing returning id into v_id;
  if v_id is null then
    raise exception 'ALREADY_ANNOUNCED';
  end if;
  insert into private.emails (kind, subscriber_id, message_id) select p_kind, a.id, v_id from private.announce_audience(p_event_id) a;
  get diagnostics v_count = row_count;
  if v_count = 0 or v_count <> p_expected then
    raise exception 'AUDIENCE_CHANGED';
  end if;
  perform private.log('event_announced', v_event.name, p_event_id, v_count::text);
end;
$$;

-- ---------------------------------------------------------------------------
-- Pedir avisos, sin cuenta. La autorización para cambiarlos es el enlace que llega al correo.
-- ---------------------------------------------------------------------------

-- No dice si la dirección ya estaba. Lo que se pide queda sin efecto hasta confirmarlo.
create function public.request_subscription(p_email text, p_centers uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_org   uuid;
  v_id    uuid;
begin
  if char_length(v_email) > 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'INVALID_DATA';
  end if;
  select c.organization_id into v_org from public.centers c where c.id = any(p_centers) and c.active limit 1;
  if v_org is null then
    raise exception 'INVALID_CENTER';
  end if;
  insert into private.subscribers (organization_id, email) values (v_org, v_email)
  on conflict (organization_id, email) do update set email = excluded.email returning id into v_id;
  insert into private.subscriber_centers (subscriber_id, center_id)
  select v_id, c.id from public.centers c where c.id = any(p_centers) and c.active and c.organization_id = v_org
  on conflict do nothing;
  if not exists (select 1 from private.emails m where m.subscriber_id = v_id and m.kind = 'subscribe' and m.sent_at is null and m.attempts < 3) then
    insert into private.emails (kind, subscriber_id) values ('subscribe', v_id);
  end if;
end;
$$;

create function private.subscriber_by_link(p_link_hash text) returns uuid
language sql stable security definer set search_path = ''
as $$ select l.subscriber_id from private.subscriber_links l where l.link_hash = p_link_hash $$;

-- Consultar no cambia nada: algunos programas de correo abren los enlaces por su cuenta.
create function public.get_subscription(p_link_hash text) returns table (email text, centers json)
language sql stable security definer set search_path = ''
as $$
  select s.email, (
    select coalesce(json_agg(json_build_object('id', c.id, 'name', c.name,
      'state', case when sc.confirmed_at is not null then 'confirmed' when sc.center_id is not null then 'pending' else 'none' end) order by c.name), '[]')
    from public.centers c left join private.subscriber_centers sc on sc.center_id = c.id and sc.subscriber_id = s.id
    where c.organization_id = s.organization_id and (c.active or sc.center_id is not null))
  from private.subscribers s where s.id = private.subscriber_by_link(p_link_hash);
$$;

create function public.confirm_subscription(p_link_hash text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := private.subscriber_by_link(p_link_hash);
begin
  if v_id is null then
    raise exception 'SUBSCRIPTION_NOT_FOUND';
  end if;
  update private.subscriber_centers set confirmed_at = now() where subscriber_id = v_id and confirmed_at is null;
end;
$$;

create function public.save_subscription(p_link_hash text, p_centers uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := private.subscriber_by_link(p_link_hash);
begin
  if v_id is null then
    raise exception 'SUBSCRIPTION_NOT_FOUND';
  end if;
  delete from private.subscriber_centers where subscriber_id = v_id and not (center_id = any(p_centers));
  insert into private.subscriber_centers (subscriber_id, center_id, confirmed_at)
  select v_id, c.id, now() from public.centers c join private.subscribers s on s.id = v_id and s.organization_id = c.organization_id
  where c.id = any(p_centers) and c.active
  on conflict (subscriber_id, center_id) do update set confirmed_at = coalesce(private.subscriber_centers.confirmed_at, now());
  if not exists (select 1 from private.subscriber_centers sc where sc.subscriber_id = v_id) then
    raise exception 'INVALID_CENTER';
  end if;
end;
$$;

create function public.delete_subscription(p_link_hash text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from private.subscribers where id = private.subscriber_by_link(p_link_hash);
  if not found then
    raise exception 'SUBSCRIPTION_NOT_FOUND';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Borrado de datos
-- ---------------------------------------------------------------------------

-- Borrar a una persona también la quita de los avisos.
alter function public.erase_person(text) rename to erase_person_registrations;
alter function public.erase_person_registrations(text) set schema private;
create function public.erase_person(p_email text) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid := private.require_admin();
begin
  delete from private.subscribers where organization_id = v_org and email = lower(btrim(p_email));
  return private.erase_person_registrations(p_email);
end;
$$;

alter function private.purge_old_data() rename to purge_expired;
create function private.purge_old_data() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.purge_expired();
  delete from private.messages where kind = 'message' and created_at < now() - interval '30 days';
  -- Del anuncio queda solo que ya se hizo, para no repetirlo.
  update private.messages set body = '' where body <> '' and created_at < now() - interval '30 days';
  -- Quien no confirmó en una semana no quería avisos.
  delete from private.subscriber_centers where confirmed_at is null and requested_at < now() - interval '7 days';
  delete from private.subscribers s where not exists (select 1 from private.subscriber_centers sc where sc.subscriber_id = s.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

revoke all on function private.drop_pending_emails(),
  private.madrid_day(timestamptz), private.reminder_at(timestamptz, time), private.mail_priority(text),
  private.queue_reminders(), public.queue_event_cancel_email(), private.claim_emails(integer), private.visible_emails(),
  private.require_manager(), public.get_notice_status(), public.list_notices(text, uuid), public.list_notice_events(),
  public.get_reminder_settings(), public.save_reminder_settings(boolean, time), public.list_upcoming_reminders(),
  public.list_mail_texts(), public.save_mail_text(text, text, text, text), private.announce_audience(uuid), public.get_audience(uuid),
  private.lock_event_to_write(uuid), public.send_event_message(uuid, text, text, text, integer), public.announce_event(uuid, text, text, integer),
  public.request_subscription(text, uuid[]), private.subscriber_by_link(text), public.get_subscription(text),
  public.confirm_subscription(text), public.save_subscription(text, uuid[]), public.delete_subscription(text),
  private.erase_person_registrations(text), public.erase_person(text), private.purge_expired(), private.purge_old_data()
  from public, anon, authenticated, service_role, eventflow_app;
grant execute on function public.get_notice_status(), public.list_notices(text, uuid), public.list_notice_events(),
  public.get_reminder_settings(), public.save_reminder_settings(boolean, time), public.list_upcoming_reminders(),
  public.list_mail_texts(), public.save_mail_text(text, text, text, text), public.get_audience(uuid),
  public.send_event_message(uuid, text, text, text, integer), public.announce_event(uuid, text, text, integer),
  public.erase_person(text) to authenticated;
grant execute on function public.request_subscription(text, uuid[]), public.get_subscription(text), public.confirm_subscription(text),
  public.save_subscription(text, uuid[]), public.delete_subscription(text) to service_role;
grant execute on function private.queue_reminders(), private.claim_emails(integer), private.purge_old_data() to eventflow_app;
