-- Bloque 12: instalaciones. Dos actividades publicadas no pueden coincidir en la misma, salvo que se comparta.
-- Las actividades que ya existían conservan el lugar escrito a mano.

-- ---------------------------------------------------------------------------
-- Datos
-- ---------------------------------------------------------------------------

create table public.places (
  id         uuid primary key default gen_random_uuid(),
  center_id  uuid not null references public.centers (id),
  name       text not null check (char_length(btrim(name)) between 1 and 120),
  kind       text not null check (kind in ('pista', 'campo', 'pabellon', 'sala', 'otro')),
  -- Personas que caben. Solo sirve para avisar.
  capacity   integer check (capacity between 1 and 99999),
  map_place  text not null default '' check (char_length(map_place) <= 1000),
  map_target text check (char_length(map_target) between 1 and 300),
  -- Caben varias actividades a la vez: coincidir solo avisa.
  shared     boolean not null default false,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  check (map_target is null or map_place <> '')
);
create unique index places_name_key on public.places (center_id, lower(name));

-- Ratos en los que no se puede usar («closed») o la usan otras personas («reserved»).
create table public.place_blocks (
  id         uuid primary key default gen_random_uuid(),
  place_id   uuid not null references public.places (id) on delete cascade,
  kind       text not null check (kind in ('closed', 'reserved')),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null check (ends_at > starts_at),
  reason     text not null default '' check (char_length(reason) <= 200),
  created_at timestamptz not null default now()
);
create index place_blocks_place_idx on public.place_blocks (place_id, ends_at);

alter table public.events add column place_id uuid references public.places (id);
create index events_place_idx on public.events (place_id, starts_at) where place_id is not null;
grant insert (place_id), update (place_id) on public.events to authenticated;

-- ---------------------------------------------------------------------------
-- El lugar de una actividad
-- ---------------------------------------------------------------------------

-- El nombre y cómo llegar salen de la instalación.
create function public.fill_event_place() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_place public.places%rowtype;
begin
  if new.place_id is null then
    return new;
  end if;
  select * into v_place from public.places p where p.id = new.place_id;
  if v_place.center_id is distinct from new.center_id then
    raise exception 'INVALID_PLACE';
  elsif not v_place.active and (tg_op = 'INSERT' or new.place_id is distinct from old.place_id
                                or (new.status = 'published' and old.status <> 'published')) then
    raise exception 'INVALID_PLACE';
  end if;
  new.location := v_place.name;
  new.map_place := v_place.map_place;
  new.map_target := v_place.map_target;
  return new;
end;
$$;
create trigger events_place before insert or update on public.events
  for each row execute function public.fill_event_place();

-- Qué impide usar una instalación a esas horas. Los borradores no ocupan.
create function private.place_conflict(p_place_id uuid, p_starts_at timestamptz, p_ends_at timestamptz, p_except uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select x.what from (
    select case b.kind when 'closed' then 'PLACE_CLOSED' else 'PLACE_RESERVED' end as what, 1 as rank
    from public.place_blocks b join public.places p on p.id = b.place_id
    where b.place_id = p_place_id and b.starts_at < p_ends_at and b.ends_at > p_starts_at and (b.kind = 'closed' or not p.shared)
    union all
    select 'PLACE_BUSY', 2 from public.events e join public.places p on p.id = e.place_id
    where e.place_id = p_place_id and not p.shared and e.status = 'published' and e.id is distinct from p_except
      and e.starts_at < p_ends_at and e.ends_at > p_starts_at
  ) x order by x.rank limit 1;
$$;

-- Se comprueba al final de cada orden, cuando ya se han movido todas las fechas que se cambian a la vez.
-- Bloquear la instalación evita que dos personas publiquen a la vez en el mismo hueco; con «no key», la clave
-- externa de la otra actividad no espera y no se bloquean entre sí.
create function public.enforce_free_place() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_event    public.events%rowtype;
  v_conflict text;
begin
  select * into v_event from public.events e where e.id = new.id;
  if not found or v_event.place_id is null or v_event.status <> 'published' or v_event.ends_at <= now() then
    return null;
  elsif tg_op = 'UPDATE' and old.status = 'published' and old.place_id is not distinct from v_event.place_id
        and old.starts_at = v_event.starts_at and old.ends_at = v_event.ends_at then
    return null;
  end if;
  perform 1 from public.places p where p.id = v_event.place_id for no key update;
  v_conflict := private.place_conflict(v_event.place_id, v_event.starts_at, v_event.ends_at, v_event.id);
  if v_conflict is not null then
    raise exception '%', v_conflict using detail = to_char(v_event.starts_at at time zone 'Europe/Madrid', 'YYYY-MM-DD"T"HH24:MI');
  end if;
  return null;
end;
$$;
create constraint trigger events_place_free after insert or update on public.events
  deferrable initially immediate for each row execute function public.enforce_free_place();

-- Cambiar el nombre de una instalación no cambia de sitio a nadie: no se avisa.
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
  update private.emails m set next_attempt_at = now() + interval '5 minutes'
  from public.registrations r
  where r.id = m.registration_id and r.event_id = new.id and m.kind = 'changed' and m.sent_at is null and m.attempts = 0;
  -- Los que agotaron sus intentos se sustituyen por el nuevo.
  delete from private.emails m using public.registrations r
  where r.id = m.registration_id and r.event_id = new.id and m.kind = 'changed' and m.sent_at is null and m.attempts >= 3;
  insert into private.emails (kind, registration_id, before, next_attempt_at)
  select 'changed', r.id, v_old, now() + interval '5 minutes' from public.registrations r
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
drop trigger events_change_email on public.events;
create trigger events_change_email after update of starts_at, ends_at, location, center_id, place_id on public.events
  for each row execute function public.queue_event_change_email();

-- Los cambios que nacen de otro se anotan una sola vez, donde se hacen.
create function private.quiet() returns boolean
language sql stable set search_path = ''
as $$ select coalesce(current_setting('eventflow.quiet', true), '') = '1' $$;

create or replace function public.log_event_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if private.quiet() then
    return null;
  elsif tg_op = 'DELETE' then
    perform private.log('event_deleted', old.name, old.id);
  elsif tg_op = 'INSERT' then
    perform private.log(case new.status when 'published' then 'event_published' else 'event_created' end, new.name, new.id);
  elsif new.status <> old.status then
    perform private.log('event_' || new.status, new.name, new.id);
  elsif (new.archived_at is null) <> (old.archived_at is null) then
    perform private.log(case when new.archived_at is null then 'event_restored' else 'event_archived' end, new.name, new.id);
  elsif to_jsonb(new) - 'updated_at' <> to_jsonb(old) - 'updated_at' then
    perform private.log('event_updated', new.name, new.id);
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Gestión: administración general y responsables de cada centro
-- ---------------------------------------------------------------------------

create function private.require_center_manager(p_center_id uuid) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if coalesce(private.my_role(), '') not in ('admin', 'manager') or p_center_id is null
     or p_center_id not in (select private.my_centers()) then
    raise exception 'NOT_AUTHORIZED';
  end if;
end;
$$;

create function private.lock_place(p_place_id uuid) returns public.places
language plpgsql security definer set search_path = ''
as $$
declare
  v_place public.places%rowtype;
begin
  select * into v_place from public.places p where p.id = p_place_id for no key update;
  perform private.require_center_manager(v_place.center_id);
  return v_place;
end;
$$;

-- El centro se elige al crearla y no cambia: sus actividades son de ese centro.
create function public.save_place(p_place_id uuid, p_center_id uuid, p_name text, p_kind text, p_capacity integer,
  p_map_place text, p_map_target text, p_shared boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_place public.places%rowtype;
  v_name  text := regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g');
begin
  v_name := btrim(v_name);
  if char_length(v_name) not between 1 and 120 or p_kind is null or p_shared is null then
    raise exception 'INVALID_DATA';
  end if;
  if p_place_id is null then
    perform private.require_center_manager(p_center_id);
    if not exists (select 1 from public.centers c where c.id = p_center_id and c.active) then
      raise exception 'INVALID_CENTER';
    end if;
    insert into public.places (center_id, name, kind, capacity, map_place, map_target, shared)
    values (p_center_id, v_name, p_kind, p_capacity, coalesce(p_map_place, ''), nullif(p_map_target, ''), p_shared);
    perform private.log('place_created', v_name);
  else
    v_place := private.lock_place(p_place_id);
    update public.places set name = v_name, kind = p_kind, capacity = p_capacity, map_place = coalesce(p_map_place, ''),
      map_target = nullif(p_map_target, ''), shared = p_shared where id = p_place_id;
    -- Lo que aún no se ha celebrado enseña el nombre y el mapa nuevos.
    perform set_config('eventflow.quiet', '1', true);
    update public.events set place_id = place_id
    where place_id = p_place_id and ends_at > now() and status <> 'cancelled' and archived_at is null;
    perform set_config('eventflow.quiet', '', true);
    perform private.log('place_updated', v_name);
  end if;
exception when unique_violation then
  raise exception 'PLACE_EXISTS';
end;
$$;

-- Las actividades que ya tiene siguen donde están; solo deja de poder elegirse.
create function public.set_place_active(p_place_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_place public.places%rowtype := private.lock_place(p_place_id);
begin
  update public.places set active = p_active where id = p_place_id;
  perform private.log(case when p_active then 'place_activated' else 'place_deactivated' end, v_place.name);
end;
$$;

-- Cuenta también lo que no ve quien pregunta, como los borradores ajenos.
create function private.place_used(p_place_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.events e where e.place_id = p_place_id) $$;

create function public.delete_place(p_place_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_place public.places%rowtype := private.lock_place(p_place_id);
begin
  if private.place_used(p_place_id) then
    raise exception 'PLACE_IN_USE';
  end if;
  delete from public.places where id = p_place_id;
  perform private.log('place_deleted', v_place.name);
end;
$$;

-- No cancela ni mueve ninguna actividad.
create function public.add_place_block(p_place_id uuid, p_kind text, p_starts_at timestamptz, p_ends_at timestamptz, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_place public.places%rowtype := private.lock_place(p_place_id);
begin
  if p_kind is null or p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at or p_ends_at <= now() then
    raise exception 'INVALID_DATA';
  end if;
  insert into public.place_blocks (place_id, kind, starts_at, ends_at, reason)
  values (p_place_id, p_kind, p_starts_at, p_ends_at, btrim(coalesce(p_reason, '')));
  perform private.log(case p_kind when 'closed' then 'place_closed' else 'place_reserved' end, v_place.name);
end;
$$;

create function public.remove_place_block(p_block_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_place public.places%rowtype := private.lock_place((select b.place_id from public.place_blocks b where b.id = p_block_id));
begin
  delete from public.place_blocks where id = p_block_id;
  perform private.log('place_opened', v_place.name);
end;
$$;

-- Lo que ocupa las instalaciones de un centro. De las actividades solo cuenta lo que ya es público.
create function public.list_occupancy(p_center_id uuid, p_from timestamptz, p_to timestamptz)
returns table (kind text, id uuid, "placeId" uuid, name text, category text, "startsAt" timestamptz, "endsAt" timestamptz, mine boolean)
language sql stable security definer set search_path = ''
as $$
  select 'event', e.id, e.place_id, e.name, e.category, e.starts_at, e.ends_at, private.can_manage_event(e.id)
  from public.events e
  where e.place_id is not null and e.center_id = p_center_id and e.status = 'published' and e.starts_at < p_to and e.ends_at > p_from
    and private.my_role() in ('admin', 'manager', 'organizer') and p_center_id in (select private.my_centers())
  union all
  select b.kind, b.id, b.place_id, b.reason, null, b.starts_at, b.ends_at, private.my_role() in ('admin', 'manager')
  from public.place_blocks b join public.places p on p.id = b.place_id
  where p.center_id = p_center_id and b.starts_at < p_to and b.ends_at > p_from
    and private.my_role() in ('admin', 'manager', 'organizer') and p_center_id in (select private.my_centers())
  order by 6, 4;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

revoke all on public.places, public.place_blocks from public, anon, authenticated, service_role;
alter table public.places enable row level security;
alter table public.place_blocks enable row level security;
grant select on public.places, public.place_blocks to authenticated;
create policy "Instalaciones de los centros propios" on public.places
  for select to authenticated using (center_id in (select private.my_centers())
    and (select private.my_role()) in ('admin', 'manager', 'organizer'));
create policy "Cierres y reservas de esas instalaciones" on public.place_blocks
  for select to authenticated using (place_id in (select p.id from public.places p));

revoke all on function public.fill_event_place(), private.place_conflict(uuid, timestamptz, timestamptz, uuid), public.enforce_free_place(),
  private.quiet(), private.place_used(uuid), private.require_center_manager(uuid), private.lock_place(uuid),
  public.save_place(uuid, uuid, text, text, integer, text, text, boolean), public.set_place_active(uuid, boolean), public.delete_place(uuid),
  public.add_place_block(uuid, text, timestamptz, timestamptz, text), public.remove_place_block(uuid),
  public.list_occupancy(uuid, timestamptz, timestamptz)
  from public, anon, authenticated, service_role, eventflow_app;
grant execute on function private.place_used(uuid), public.save_place(uuid, uuid, text, text, integer, text, text, boolean), public.set_place_active(uuid, boolean),
  public.delete_place(uuid), public.add_place_block(uuid, text, timestamptz, timestamptz, text), public.remove_place_block(uuid),
  public.list_occupancy(uuid, timestamptz, timestamptz) to authenticated;
