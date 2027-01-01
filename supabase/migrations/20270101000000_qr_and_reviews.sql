-- Bloque 11: QR para entrar, hora de llegada y opiniones. No modifica ninguna inscripción anterior.

-- ---------------------------------------------------------------------------
-- Datos
-- ---------------------------------------------------------------------------

alter table public.registrations
  -- Lo que lleva el QR. Al azar y sin relación con el enlace privado: con él no se puede ver ni liberar la plaza.
  add column entry_code text not null unique default replace(gen_random_uuid()::text, '-', '') check (entry_code ~ '^[0-9a-f]{32}$'),
  -- Solo al escanear: quien pasa lista a mano puede hacerlo otro día.
  add column arrived_at timestamptz;

create function public.clear_arrival() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.arrived_at := null;
  return new;
end;
$$;
create trigger registrations_arrival before update of attendance on public.registrations
  for each row when (new.attendance <> 'attended') execute function public.clear_arrival();

alter table public.organizations
  add column reviews       boolean not null default true,
  -- Hora de Madrid, el día después de cada actividad.
  add column review_time   time not null default '10:00',
  -- No se pide opinión de lo que terminó antes de activarlo.
  add column reviews_since timestamptz not null default now();
alter table public.events add column ask_review boolean not null default true;
grant insert (ask_review), update (ask_review) on public.events to authenticated;

-- Nadie del panel lee esta tabla: las funciones de abajo dan las opiniones sin decir de quién son.
create table private.reviews (
  registration_id uuid primary key references public.registrations (id) on delete cascade,
  -- El que se usa fuera. El de la inscripción diría quién la escribió.
  id              uuid not null unique default gen_random_uuid(),
  rating          smallint not null check (rating between 1 and 5),
  comment         text not null default '' check (char_length(comment) <= 500),
  comment_removed boolean not null default false,
  created_at      timestamptz not null default now(),
  check (not comment_removed or comment = '')
);
revoke all on private.reviews from public, anon, authenticated, service_role;

alter table private.mail_texts drop constraint mail_texts_kind_check,
  add constraint mail_texts_kind_check
    check (kind in ('confirmed', 'waiting', 'promoted', 'released', 'changed', 'reminder', 'cancelled', 'review'));
alter table private.emails drop constraint emails_kind_check,
  add constraint emails_kind_check check (kind in ('confirmed', 'waiting', 'promoted', 'released', 'changed', 'reminder',
    'cancelled', 'review', 'message', 'new', 'places', 'subscribe', 'access', 'reset'));

-- ---------------------------------------------------------------------------
-- Pasar lista
-- ---------------------------------------------------------------------------

-- Pasar lista son muchas marcas seguidas: se anota una vez cada 12 horas por persona y evento.
create function private.log_attendance(p_event_id uuid) returns void
language sql security definer set search_path = ''
as $$
  select private.log('attendance', e.name, e.id) from public.events e
  where e.id = p_event_id and not exists (
    select 1 from public.activity_log l
    where l.action = 'attendance' and l.event_id = e.id and l.actor_id = auth.uid() and l.created_at > now() - interval '12 hours');
$$;

-- La gente llega antes de empezar: se puede marcar desde una hora antes.
create function private.require_attendance_open(p_event_id uuid) returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_event public.events%rowtype;
begin
  if not coalesce(private.can_take_attendance(p_event_id), false) then
    raise exception 'NOT_AUTHORIZED';
  end if;
  select * into v_event from public.events e where e.id = p_event_id;
  if v_event.status <> 'published' then
    raise exception 'EVENT_CANCELLED';
  elsif now() < v_event.starts_at - interval '1 hour' then
    raise exception 'EVENT_NOT_STARTED';
  end if;
end;
$$;

create or replace function public.set_attendance(p_registration_id uuid, p_attendance text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := (select r.event_id from public.registrations r where r.id = p_registration_id);
begin
  if not coalesce(private.can_take_attendance(v_event), false) then
    raise exception 'NOT_AUTHORIZED';
  elsif p_attendance is null or p_attendance not in ('pending', 'attended', 'absent') then
    raise exception 'INVALID_DATA';
  end if;
  perform 1 from public.registrations r where r.id = p_registration_id and r.status = 'active' for update;
  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  end if;
  perform private.require_attendance_open(v_event);
  update public.registrations set attendance = p_attendance where id = p_registration_id;
  perform private.log_attendance(v_event);
end;
$$;

-- Marca a quien enseña su QR. Lo que no cuadra se explica y no cambia nada.
create function public.check_in(p_event_id uuid, p_code text)
returns table (result text, id uuid, name text, "arrivedAt" timestamptz, "otherEvent" text, attended integer, people integer)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_reg    public.registrations%rowtype;
  v_result text;
  v_other  text;
begin
  perform private.require_attendance_open(p_event_id);
  select r.* into v_reg from public.registrations r where r.entry_code = p_code and r.erased_at is null for update;
  if not found then
    v_result := 'unknown';
  elsif v_reg.event_id <> p_event_id then
    -- De una actividad ajena no se dice ni el nombre de la persona ni, si no se gestiona, cuál es.
    v_result := 'other';
    if private.can_take_attendance(v_reg.event_id) then
      select e.name into v_other from public.events e where e.id = v_reg.event_id;
    end if;
    v_reg := null;
  elsif v_reg.status <> 'active' then
    v_result := v_reg.status;
  elsif v_reg.attendance = 'attended' then
    v_result := 'already';
  else
    v_result := 'ok';
    update public.registrations r set attendance = 'attended', arrived_at = now() where r.id = v_reg.id returning r.* into v_reg;
    perform private.log_attendance(p_event_id);
  end if;
  return query
    select v_result, v_reg.id, v_reg.full_name, v_reg.arrived_at, v_other,
           (select count(*)::integer from public.registrations r where r.event_id = p_event_id and r.status = 'active' and r.attendance = 'attended'),
           private.active_registrations(p_event_id);
end;
$$;

-- Lo que se ve al leer un QR con la cámara normal del móvil. Nada, si no se puede pasar lista en esa actividad.
create function public.get_entry(p_code text)
returns table (id uuid, "eventId" uuid, "eventName" text, "startsAt" timestamptz, "fullName" text, "centerName" text, status text,
               attendance text, "arrivedAt" timestamptz, open boolean, "eventStatus" text)
language sql stable security definer set search_path = ''
as $$
  select r.id, e.id, e.name, e.starts_at, r.full_name, c.name, r.status, r.attendance, r.arrived_at,
         now() >= e.starts_at - interval '1 hour', e.status
  from public.registrations r join public.events e on e.id = r.event_id join public.centers c on c.id = r.work_center_id
  where r.entry_code = p_code and r.erased_at is null and private.can_take_attendance(e.id);
$$;

-- `p_expected`: las que se dijo que se marcarían. Si han cambiado, hay que volver a preguntar.
create function public.mark_rest_absent(p_event_id uuid, p_expected integer) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.require_attendance_open(p_event_id);
  if exists (select 1 from public.events e where e.id = p_event_id and e.starts_at > now()) then
    raise exception 'EVENT_NOT_STARTED';
  end if;
  update public.registrations set attendance = 'absent' where event_id = p_event_id and status = 'active' and attendance = 'pending';
  get diagnostics v_count = row_count;
  if v_count <> p_expected then
    raise exception 'AUDIENCE_CHANGED';
  end if;
  perform private.log_attendance(p_event_id);
end;
$$;

drop function public.get_attendance_list(uuid);
create function public.get_attendance_list(p_event_id uuid)
returns table (id uuid, full_name text, center_id uuid, center_name text, attendance text, arrived_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.can_take_attendance(p_event_id) then
    raise exception 'NOT_AUTHORIZED';
  end if;
  return query
    select r.id, r.full_name, c.id, c.name, r.attendance, r.arrived_at
    from public.registrations r join public.centers c on c.id = r.work_center_id
    where r.event_id = p_event_id and r.status = 'active'
    order by r.created_at, r.full_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- Opiniones: quien vino, desde su enlace
-- ---------------------------------------------------------------------------

create function private.review_at(p_ends_at timestamptz, p_time time) returns timestamptz
language sql stable set search_path = ''
as $$ select (private.madrid_day(p_ends_at) + 1 + p_time) at time zone 'Europe/Madrid' $$;

-- Dos semanas desde el día del correo, incluido el último.
create function private.review_until(p_ends_at timestamptz) returns timestamptz
language sql stable set search_path = ''
as $$ select (private.madrid_day(p_ends_at) + 16)::timestamp at time zone 'Europe/Madrid' $$;

create function private.can_review(p_registration_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.registrations r join public.events e on e.id = r.event_id
    join public.centers c on c.id = e.center_id join public.organizations o on o.id = c.organization_id
    where r.id = p_registration_id and r.status = 'active' and r.attendance = 'attended' and r.erased_at is null
      and e.status = 'published' and e.archived_at is null and e.ask_review and o.reviews
      and e.ends_at <= now() and now() < private.review_until(e.ends_at));
$$;

-- El QR, mientras sirva, y la opinión de la persona. La autorización es su enlace.
create function public.get_own_visit(p_link_hash text)
returns table ("entryCode" text, "canReview" boolean, "reviewUntil" timestamptz, rating integer, comment text, "commentRemoved" boolean)
language sql stable security definer set search_path = ''
as $$
  select case when r.status = 'active' and e.status = 'published' and e.ends_at > now() then r.entry_code end,
         private.can_review(r.id), private.review_until(e.ends_at), v.rating::integer, v.comment, coalesce(v.comment_removed, false)
  from public.registrations r join public.events e on e.id = r.event_id
  left join private.reviews v on v.registration_id = r.id
  where r.id = private.registration_by_link(p_link_hash);
$$;

create function public.save_own_review(p_link_hash text, p_rating integer, p_comment text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := private.registration_by_link(p_link_hash);
begin
  if v_id is null then
    raise exception 'REGISTRATION_NOT_FOUND';
  elsif p_rating is null or p_rating not between 1 and 5 or char_length(btrim(coalesce(p_comment, ''))) > 500 then
    raise exception 'INVALID_DATA';
  elsif not private.can_review(v_id) then
    raise exception 'REVIEW_CLOSED';
  end if;
  -- Un comentario borrado por la organización no vuelve.
  insert into private.reviews as v (registration_id, rating, comment) values (v_id, p_rating, btrim(coalesce(p_comment, '')))
  on conflict (registration_id) do update set rating = excluded.rating,
    comment = case when v.comment_removed then '' else excluded.comment end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Opiniones: quien organiza
-- ---------------------------------------------------------------------------

-- Con menos respuestas sería fácil adivinar de quién es cada una.
create function private.min_reviews() returns integer
language sql immutable set search_path = ''
as $$ select 3 $$;

-- Las de quien sigue constando como asistente: si se corrige la lista, dejan de contar.
create function private.event_reviews(p_event_id uuid) returns setof private.reviews
language sql stable security definer set search_path = ''
as $$
  select v.* from private.reviews v join public.registrations r on r.id = v.registration_id
  where r.event_id = p_event_id and r.status = 'active' and r.attendance = 'attended';
$$;

create function public.get_event_reviews(p_event_id uuid)
returns table (total integer, attended integer, "endsAt" timestamptz, until timestamptz, asking boolean, counts integer[], comments json)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_total integer;
begin
  if not coalesce(private.can_manage_event(p_event_id), false) then
    raise exception 'NOT_AUTHORIZED';
  end if;
  select count(*) into v_total from private.event_reviews(p_event_id);
  return query
    select v_total, (select count(*)::integer from public.registrations r where r.event_id = e.id and r.status = 'active' and r.attendance = 'attended'),
           e.ends_at, private.review_until(e.ends_at), e.ask_review and o.reviews,
           case when v_total >= private.min_reviews() then array(
             select (select count(*)::integer from private.event_reviews(e.id) v where v.rating = n) from generate_series(1, 5) n order by n) end,
           -- Sin fecha y en un orden que no dice cuándo llegó cada una.
           case when v_total >= private.min_reviews() then (
             select coalesce(json_agg(json_build_object('id', v.id, 'rating', v.rating, 'comment', v.comment) order by v.rating desc, v.id), '[]')
             from private.event_reviews(e.id) v where v.comment <> '') end
    from public.events e join public.centers c on c.id = e.center_id join public.organizations o on o.id = c.organization_id
    where e.id = p_event_id;
end;
$$;

create function public.remove_review_comment(p_event_id uuid, p_review_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(private.can_manage_event(p_event_id), false) then
    raise exception 'NOT_AUTHORIZED';
  end if;
  update private.reviews set comment = '', comment_removed = true
  where id = p_review_id and comment <> '' and id in (select v.id from private.event_reviews(p_event_id) v);
  if not found then
    raise exception 'COMMENT_NOT_FOUND';
  end if;
  perform private.log('comment_removed', e.name, e.id) from public.events e where e.id = p_event_id;
end;
$$;

-- Para Estadísticas. `points` es la suma de estrellas, solo si hay respuestas suficientes.
create function public.get_review_totals() returns table ("eventId" uuid, total integer, points integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_manager();
  return query
    select r.event_id, count(*)::integer, case when count(*) >= private.min_reviews() then sum(v.rating)::integer end
    from private.reviews v join public.registrations r on r.id = v.registration_id
    where r.status = 'active' and r.attendance = 'attended' and private.can_manage_event(r.event_id)
    group by r.event_id;
end;
$$;

create function public.get_review_settings() returns table (enabled boolean, "time" text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_manager();
  return query select o.reviews, to_char(o.review_time, 'HH24:MI') from public.organizations o where o.id = private.my_organization();
end;
$$;

create function public.save_review_settings(p_enabled boolean, p_time time) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid := private.require_admin();
begin
  if p_enabled is null or p_time is null then
    raise exception 'INVALID_DATA';
  end if;
  update public.organizations set reviews_since = case when reviews or not p_enabled then reviews_since else now() end,
    reviews = p_enabled, review_time = p_time where id = v_org;
  if not p_enabled then
    delete from private.emails m where m.kind = 'review' and m.sent_at is null and m.id in (select x.id from private.my_emails() x);
  end if;
  perform private.log('reviews_saved', 'Toda la organización');
end;
$$;

-- ---------------------------------------------------------------------------
-- Correo que pide la opinión
-- ---------------------------------------------------------------------------

-- Las opiniones esperan, como los anuncios: nadie debe quedarse sin su confirmación por ellas.
create or replace function private.mail_priority(p_kind text) returns integer
language sql immutable set search_path = ''
as $$
  select case when p_kind in ('new', 'places', 'review') then 3 when p_kind = 'reminder' then 2
              when p_kind in ('changed', 'cancelled', 'message') then 1 else 0 end;
$$;

-- Uno por persona y actividad. Si se pasa lista más tarde sale entonces, con diez minutos para corregir un error.
create function private.queue_reviews() returns void
language sql security definer set search_path = ''
as $$
  insert into private.emails (kind, registration_id, next_attempt_at)
  select 'review', r.id, now() + case when private.review_at(e.ends_at, o.review_time) < now() - interval '1 hour' then interval '10 minutes' else interval '0' end
  from public.events e
  join public.centers c on c.id = e.center_id
  join public.organizations o on o.id = c.organization_id
  join public.registrations r on r.event_id = e.id
  where o.reviews and e.ask_review and e.status = 'published' and e.ends_at > greatest(o.reviews_since, now() - interval '17 days')
    and private.review_at(e.ends_at, o.review_time) <= now() and private.can_review(r.id)
    and not exists (select 1 from private.emails m where m.registration_id = r.id and m.kind = 'review')
    and not exists (select 1 from private.reviews v where v.registration_id = r.id)
  order by r.created_at, r.id;
$$;

-- Igual que antes, más las opiniones: se descartan si ya la ha dado o si ya no consta que viniera.
create or replace function private.claim_emails(p_daily_limit integer)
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
  where m.registration_id = r.id and e.id = r.event_id and m.sent_at is null and m.kind <> 'review'
    and (r.erased_at is not null or e.starts_at <= now()
         or e.status <> case m.kind when 'cancelled' then 'cancelled' else 'published' end
         or case when m.kind = 'waiting' then r.status <> 'waiting' when m.kind = 'released' then r.status <> 'cancelled'
                 when m.kind in ('changed', 'cancelled', 'message') then r.status = 'cancelled' else r.status <> 'active' end
         or (m.kind = 'reminder' and (not e.send_reminder or private.madrid_day(e.starts_at) > private.madrid_day(now()) + 1)));
  delete from private.emails m
  where m.kind = 'review' and m.sent_at is null and (not private.can_review(m.registration_id)
    or exists (select 1 from private.reviews v where v.registration_id = m.registration_id));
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

-- ---------------------------------------------------------------------------
-- Borrado de datos
-- ---------------------------------------------------------------------------

-- Al vencer el plazo queda la nota, sin el comentario, igual que queda la inscripción sin nombre.
create or replace function private.erase_registration(p_id uuid, p_alias uuid) returns void
language sql security definer set search_path = ''
as $$
  delete from private.registration_links where registration_id = p_id;
  delete from private.emails where registration_id = p_id;
  update private.reviews set comment = '' where registration_id = p_id;
  update public.registrations
  set full_name = 'Datos borrados', email = p_alias || '@borrado.invalid', link_hash = null, erased_at = now(),
      entry_code = replace(gen_random_uuid()::text, '-', '') where id = p_id;
$$;

-- Si lo pide la persona, se borra también su opinión.
create or replace function public.erase_person(p_email text) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid := private.require_admin();
begin
  delete from private.subscribers where organization_id = v_org and email = lower(btrim(p_email));
  delete from private.reviews v using public.registrations r, public.events e, public.centers c
  where r.id = v.registration_id and e.id = r.event_id and c.id = e.center_id and c.organization_id = v_org and r.email = lower(btrim(p_email));
  return private.erase_person_registrations(p_email);
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

revoke all on function public.clear_arrival(), private.log_attendance(uuid), private.require_attendance_open(uuid),
  public.check_in(uuid, text), public.get_entry(text), public.mark_rest_absent(uuid, integer), public.get_attendance_list(uuid),
  private.review_at(timestamptz, time), private.review_until(timestamptz), private.can_review(uuid), public.get_own_visit(text),
  public.save_own_review(text, integer, text), private.min_reviews(), private.event_reviews(uuid), public.get_event_reviews(uuid),
  public.remove_review_comment(uuid, uuid), public.get_review_totals(), public.get_review_settings(),
  public.save_review_settings(boolean, time), private.queue_reviews()
  from public, anon, authenticated, service_role, eventflow_app;
grant execute on function public.check_in(uuid, text), public.get_entry(text), public.mark_rest_absent(uuid, integer),
  public.get_attendance_list(uuid), public.get_event_reviews(uuid), public.remove_review_comment(uuid, uuid), public.get_review_totals(),
  public.get_review_settings(), public.save_review_settings(boolean, time) to authenticated;
grant execute on function public.get_own_visit(text), public.save_own_review(text, integer, text) to service_role;
grant execute on function private.queue_reviews() to eventflow_app;
