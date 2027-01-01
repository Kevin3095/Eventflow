-- Bloque 12: actividades que se repiten. Cada fecha es una actividad normal, con sus plazas, su lista de
-- espera y su asistencia; la serie solo las une. Un cambio en varias fechas a la vez envía un correo por persona.

-- ---------------------------------------------------------------------------
-- Datos
-- ---------------------------------------------------------------------------

create table public.series (
  id           uuid primary key default gen_random_uuid(),
  center_id    uuid not null references public.centers (id),
  created_by   uuid default auth.uid() references public.organizers (id) on delete set null,
  frequency    text not null check (frequency in ('weekly', 'biweekly', 'monthly')),
  -- Del 1 (lunes) al 7 (domingo).
  weekdays     smallint[] not null check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  -- Días antes de cada fecha en que se abre la inscripción. Nulo: al publicar.
  opens_before smallint check (opens_before in (7, 14)),
  created_at   timestamptz not null default now()
);
create index series_center_idx on public.series (center_id);
alter table public.events add column series_id uuid references public.series (id) on delete set null;
create index events_series_idx on public.events (series_id, starts_at) where series_id is not null;
grant insert (series_id) on public.events to authenticated;

revoke all on public.series from public, anon, authenticated, service_role;
alter table public.series enable row level security;
grant select, insert (center_id, frequency, weekdays, opens_before), update (center_id, weekdays) on public.series to authenticated;

create function private.can_manage_series(p_series_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.series s
    where s.id = p_series_id and s.center_id in (select private.my_centers())
      and (private.my_role() in ('admin', 'manager') or (private.my_role() = 'organizer' and s.created_by = auth.uid())));
$$;
-- La fila nueva aún no se puede buscar en la tabla: por eso la lectura no usa la función.
create policy "Series que se gestionan" on public.series for select to authenticated
  using (center_id in (select private.my_centers())
    and ((select private.my_role()) in ('admin', 'manager') or ((select private.my_role()) = 'organizer' and created_by = (select auth.uid()))));
create policy "Crear series en los centros propios" on public.series for insert to authenticated
  with check (center_id in (select private.my_centers()) and created_by = (select auth.uid())
    and (select private.my_role()) in ('admin', 'manager', 'organizer'));
create policy "Cambiar las series que se gestionan" on public.series for update to authenticated
  using (private.can_manage_series(id)) with check (center_id in (select private.my_centers()));

-- Solo se une a una serie quien la gestiona.
create function public.enforce_series() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_manage_series(new.series_id) then
    raise exception 'NOT_AUTHORIZED';
  end if;
  return new;
end;
$$;
create trigger events_series before insert on public.events
  for each row when (new.series_id is not null) execute function public.enforce_series();

-- Anota una sola vez lo que se hace con varias fechas. `p_count`: cuántas. Las fechas que añade otra persona
-- siguen siendo de quien creó la serie, para que no deje de verlas.
create function public.log_series(p_event_id uuid, p_action text, p_count integer) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(private.can_manage_event(p_event_id), false) then
    raise exception 'NOT_AUTHORIZED';
  elsif p_action is null or p_action not in ('created', 'published', 'updated', 'cancelled', 'dates_added', 'drafts_deleted') then
    raise exception 'INVALID_DATA';
  end if;
  if p_action = 'dates_added' then
    update public.events e set created_by = s.created_by from public.series s, public.events x
    where x.id = p_event_id and s.id = x.series_id and e.series_id = s.id and s.created_by is not null and e.created_by is distinct from s.created_by;
  end if;
  perform private.log('series_' || p_action, e.name, e.id, p_count::text) from public.events e where e.id = p_event_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Un correo por persona
-- ---------------------------------------------------------------------------

-- Los correos del mismo lote y de la misma persona salen juntos. `merged`: ya iba dentro de otro, así que no cuenta en el límite diario.
alter table private.emails add column batch uuid, add column merged boolean not null default false;
create index emails_batch_idx on private.emails (batch) where batch is not null;

create function private.batch() returns uuid
language sql stable set search_path = ''
as $$ select nullif(current_setting('eventflow.batch', true), '')::uuid $$;

create function private.sent_today() returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from private.emails m
  where not m.merged and m.sent_at >= date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';
$$;

-- El resto de correos pendientes de esa persona en el mismo lote, con el propio.
create function private.email_group(p_email_id bigint) returns setof bigint
language sql stable security definer set search_path = ''
as $$
  select o.id from private.emails m
  join public.registrations r on r.id = m.registration_id
  join private.emails o on o.batch = m.batch and o.sent_at is null
  join public.registrations x on x.id = o.registration_id and x.email = r.email
  where m.id = p_email_id;
$$;

create or replace function public.queue_registration_email() returns trigger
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
    insert into private.emails (kind, registration_id, batch)
    values (v_kind, new.id, case when v_kind in ('confirmed', 'waiting') then private.batch() end);
  end if;
  return null;
end;
$$;

create or replace function public.queue_event_change_email() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := private.event_facts(old);
  v_new jsonb := private.event_facts(new);
begin
  if old.place_id = new.place_id then
    v_old := v_old || jsonb_build_object('location', new.location);
  end if;
  if v_old = v_new or old.status <> 'published' or new.status <> 'published' or new.starts_at <= now() then
    return null;
  end if;
  update private.emails m set next_attempt_at = now() + interval '5 minutes', batch = coalesce(private.batch(), m.batch)
  from public.registrations r
  where r.id = m.registration_id and r.event_id = new.id and m.kind = 'changed' and m.sent_at is null and m.attempts = 0;
  -- Los que agotaron sus intentos se sustituyen por el nuevo.
  delete from private.emails m using public.registrations r
  where r.id = m.registration_id and r.event_id = new.id and m.kind = 'changed' and m.sent_at is null and m.attempts >= 3;
  insert into private.emails (kind, registration_id, before, next_attempt_at, batch)
  select 'changed', r.id, v_old, now() + interval '5 minutes', private.batch() from public.registrations r
  where r.event_id = new.id and r.status in ('active', 'waiting') and r.erased_at is null
    and not exists (select 1 from private.emails m
                    where m.registration_id = r.id and m.kind = 'changed' and m.sent_at is null and m.attempts = 0)
  order by r.created_at, r.id;
  delete from private.emails m using public.registrations r
  where r.id = m.registration_id and r.event_id = new.id and m.kind = 'changed' and m.sent_at is null and m.attempts = 0
    and m.before = v_new;
  return null;
end;
$$;

create or replace function public.queue_event_cancel_email() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.starts_at > now() then
    insert into private.emails (kind, registration_id, batch)
    select 'cancelled', r.id, private.batch() from public.registrations r
    where r.event_id = new.id and r.status in ('active', 'waiting') and r.erased_at is null
    order by r.created_at, r.id;
  end if;
  return null;
end;
$$;

-- Cada fecha de un correo agrupado lleva su propio enlace.
create or replace function private.finish_email(p_email_id bigint, p_sent boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_sent then
    update private.emails set sent_at = now(), merged = true
    where id <> p_email_id and id in (select g from private.email_group(p_email_id) g);
    update private.emails set sent_at = now() where id = p_email_id;
    update public.registrations r set notified_at = coalesce(r.notified_at, now())
    from private.emails m where m.id = p_email_id and m.kind = 'promoted' and r.id = m.registration_id;
  else
    update private.emails set next_attempt_at = now() where id = p_email_id and attempts >= 3;
  end if;
end;
$$;

-- Igual que antes, más los lotes: de cada persona sale el primero y los demás van dentro.
drop function private.claim_emails(integer);
create function private.claim_emails(p_daily_limit integer)
returns table (id bigint, kind text, recipient text, full_name text, event_id uuid, event_name text, starts_at timestamptz,
               ends_at timestamptz, location text, contact text, center_name text, what_to_bring text, place integer,
               user_id uuid, role text, centers text[], before jsonb, now_facts jsonb,
               subject text, body text, spots integer, opens_at timestamptz, today boolean, custom jsonb, items jsonb)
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

  v_left := p_daily_limit - private.sent_today();

  return query
    with picked as (
      select m.id from private.emails m
      where m.sent_at is null and m.attempts < 3 and m.next_attempt_at <= now()
        and (private.mail_priority(m.kind) < 3 or v_left > p_daily_limit / 5)
        and (m.batch is null or m.id = (select min(g) from private.email_group(m.id) g))
      order by private.mail_priority(m.kind), m.id limit greatest(least(v_left, 10), 0) for update skip locked
    ), taken as (
      update private.emails m set attempts = m.attempts + 1,
        next_attempt_at = now() + case m.attempts when 1 then interval '10 minutes' else interval '1 minute' end
      from picked p where m.id = p.id returning m.*
    )
    select t.id, t.kind, coalesce(r.email, u.email, s.email), coalesce(r.full_name, o.full_name, ''),
           e.id, e.name, e.starts_at, e.ends_at, e.location, e.contact, c.name, coalesce(e.what_to_bring, ''),
           private.waiting_place(r.id),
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
            from private.mail_texts x where x.organization_id = c.organization_id and x.kind = t.kind),
           case when t.batch is not null then (
             select jsonb_agg(jsonb_build_object('emailId', m.id, 'place', private.waiting_place(y.id), 'before', m.before,
               'facts', private.event_facts(d)) order by d.starts_at)
             from private.email_group(t.id) n join private.emails m on m.id = n
             join public.registrations y on y.id = m.registration_id join public.events d on d.id = y.event_id) end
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

-- Puesto en la lista de espera, o nulo si no espera.
create function private.waiting_place(p_registration_id uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select (select count(*)::integer + 1 from public.registrations w
          where w.event_id = r.event_id and w.status = 'waiting' and (w.created_at, w.id) < (r.created_at, r.id))
  from public.registrations r where r.id = p_registration_id and r.status = 'waiting';
$$;

-- El límite diario cuenta correos, no fechas.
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
    select o.privacy_name, o.privacy_email, o.keep_registrations, o.keep_log, private.sent_today(),
      (select coalesce(json_agg(json_build_object('id', m.id, 'kind', m.kind, 'to', m.recipient, 'at', m.created_at) order by m.id), '[]')
       from private.visible_emails() m where m.failed),
      b.created_at, b.photos,
      private.photo_bytes()
    from public.organizations o
    left join lateral (select x.created_at, x.photos from private.backups x order by x.id desc limit 1) b on true
    where o.id = v_org;
end;
$$;
create or replace function public.get_notice_status()
returns table ("sentToday" integer, queued integer, failed json)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_manager();
  return query
    select private.sent_today(),
           count(*) filter (where v.sent_at is null and not v.failed)::integer,
           coalesce(json_agg(json_build_object('id', v.id, 'kind', v.kind, 'to', v.recipient, 'event', v.event_name, 'at', v.created_at)
                             order by v.id) filter (where v.failed), '[]')
    from private.visible_emails() v;
end;
$$;

-- ---------------------------------------------------------------------------
-- Zona pública
-- ---------------------------------------------------------------------------

-- Apuntarse a varias fechas a la vez: todas o ninguna. `p_waitlist`: en cuáles se acepta entrar en la lista de espera.
-- Si una falla, el detalle dice cuál.
create function public.register_for_dates(p_events uuid[], p_hashes text[], p_waitlist uuid[], p_full_name text, p_email text, p_center uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_item record;
begin
  if coalesce(cardinality(p_events), 0) not between 1 and 60 or cardinality(p_hashes) is distinct from cardinality(p_events)
     or (select count(distinct x) from unnest(p_events) x) <> cardinality(p_events) then
    raise exception 'INVALID_DATA';
  end if;
  perform set_config('eventflow.batch', gen_random_uuid()::text, true);
  -- Siempre en el mismo orden, para que dos personas a la vez no se bloqueen entre sí.
  for v_item in select * from unnest(p_events, p_hashes) as x(event_id, hash) order by x.event_id loop
    begin
      perform private.insert_registration(v_item.event_id, p_full_name, p_email, p_center, false, v_item.hash,
                                          v_item.event_id = any(coalesce(p_waitlist, '{}')));
    exception when raise_exception then
      raise exception '%', sqlerrm using detail = v_item.event_id::text;
    end;
  end loop;
  perform set_config('eventflow.batch', '', true);
end;
$$;

-- Devuelve columnas nuevas: hay que crearla de nuevo.
drop function public.get_public_events();
create function public.get_public_events()
returns table (
  id uuid, name text, description text, category text, center_id uuid, center_name text,
  location text, contact text, starts_at timestamptz, ends_at timestamptz,
  registration_deadline timestamptz, capacity integer, available_spots integer, status text,
  sport_id uuid, sport_name text, level text, what_to_bring text, rules text,
  registration_opens_at timestamptz, photo json, map_place text, map_target text, featured boolean, waiting integer,
  series_id uuid, series_frequency text, series_weekdays smallint[]
)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.name, e.description, e.category, e.center_id, c.name,
         e.location, e.contact, e.starts_at, e.ends_at,
         e.registration_deadline, e.capacity, e.capacity - private.active_registrations(e.id), e.status,
         e.sport_id, s.name, e.level, e.what_to_bring, e.rules, e.registration_opens_at,
         case when p.id is not null then json_build_object('id', p.id, 'width', p.width, 'height', p.height,
           'alt', e.photo_alt, 'x', e.photo_x, 'y', e.photo_y) end,
         e.map_place, e.map_target,
         o.featured_event_id is not null and e.status = 'published' and e.starts_at > now(),
         private.waiting_registrations(e.id), r.id, r.frequency, r.weekdays
  from public.events e
  join public.centers c on c.id = e.center_id
  left join public.organizations o on o.id = c.organization_id and o.featured_event_id = e.id
  left join public.sports s on s.id = e.sport_id
  left join public.photos p on p.id = e.photo_id
  left join public.series r on r.id = e.series_id
  where e.status in ('published', 'cancelled') and e.archived_at is null;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

revoke all on function private.can_manage_series(uuid), public.enforce_series(), public.log_series(uuid, text, integer), private.batch(),
  private.sent_today(), private.email_group(bigint), private.claim_emails(integer), private.waiting_place(uuid),
  public.register_for_dates(uuid[], text[], uuid[], text, text, uuid), public.get_public_events()
  from public, anon, authenticated, service_role, eventflow_app;
grant execute on function private.can_manage_series(uuid), public.log_series(uuid, text, integer) to authenticated;
grant execute on function private.claim_emails(integer) to eventflow_app;
grant execute on function public.register_for_dates(uuid[], text[], uuid[], text, text, uuid) to service_role;
grant execute on function public.get_public_events() to anon, authenticated, service_role;
