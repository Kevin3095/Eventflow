-- Mi inscripción con enlace privado, liberar la propia plaza y lista de espera.
--
-- No borra ni cambia datos: las inscripciones existentes quedan igual y sin enlace, que se puede
-- crear después desde su ficha. Quien espera es una inscripción más, con el estado «waiting»: así
-- conserva su enlace cuando consigue plaza.

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

alter table public.registrations
  drop constraint registrations_status_check,
  add constraint registrations_status_check check (status in ('active', 'waiting', 'cancelled')),
  -- Huella del enlace privado. El enlace en sí no se guarda en ninguna parte.
  add column link_hash      text unique check (link_hash ~ '^[0-9a-f]{64}$'),
  -- Entró por la lista de espera; `created_at` es entonces el momento en que se apuntó a ella.
  add column waitlisted     boolean not null default false,
  -- Consiguió plaza desde la lista, y a quién sustituye. Sin `promoted_from`, había una plaza libre.
  add column promoted_at    timestamptz,
  add column promoted_from  uuid references public.registrations (id) on delete set null,
  -- Quien organiza ya se lo ha dicho: EventFlow no envía correos.
  add column notified_at    timestamptz,
  -- La dejó la propia persona desde su enlace, no quien organiza.
  add column self_cancelled boolean not null default false,
  add constraint registrations_waiting check (status <> 'waiting' or (waitlisted and promoted_at is null)),
  add constraint registrations_promoted check (promoted_at is null or waitlisted),
  add constraint registrations_self_cancelled check (not self_cancelled or status = 'cancelled');

-- Un correo solo puede estar una vez por evento: con plaza o esperando.
drop index public.registrations_one_active_per_email;
create unique index registrations_one_per_email
  on public.registrations (event_id, email) where status in ('active', 'waiting');
create index registrations_waiting_idx on public.registrations (event_id, created_at, id) where status = 'waiting';
create index registrations_promoted_from_idx on public.registrations (promoted_from);

-- ---------------------------------------------------------------------------
-- Lista de espera
-- ---------------------------------------------------------------------------

create function private.waiting_registrations(p_event_id uuid) returns integer
language sql stable security definer set search_path = ''
as $$ select count(*)::integer from public.registrations r where r.event_id = p_event_id and r.status = 'waiting' $$;

-- Da las plazas libres por orden, solo hasta el fin del plazo: después decide quien organiza.
-- Bloquea el evento, igual que la inscripción: dos bajas a la vez no pueden dar la misma plaza.
create function private.advance_waitlist(p_event_id uuid, p_from uuid default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_free  integer;
  v_from  uuid := p_from;
  v_id    uuid;
begin
  select * into v_event from public.events e where e.id = p_event_id for update;
  if not found or v_event.status <> 'published' or clock_timestamp() > v_event.registration_deadline then
    return;
  end if;
  v_free := v_event.capacity - private.active_registrations(p_event_id);
  while v_free > 0 loop
    select r.id into v_id from public.registrations r
    where r.event_id = p_event_id and r.status = 'waiting' order by r.created_at, r.id limit 1;
    exit when not found;
    update public.registrations set status = 'active', promoted_at = clock_timestamp(), promoted_from = v_from where id = v_id;
    v_from := null;
    v_free := v_free - 1;
  end loop;
end;
$$;

-- Más plazas o más plazo: la lista avanza sola.
create function public.advance_waitlist_on_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.advance_waitlist(new.id);
  return null;
end;
$$;
create trigger events_waitlist after update of capacity, registration_deadline on public.events
  for each row when (new.capacity > old.capacity or new.registration_deadline > old.registration_deadline)
  execute function public.advance_waitlist_on_change();

-- ---------------------------------------------------------------------------
-- Inscribirse o ponerse a la espera
-- ---------------------------------------------------------------------------

drop function private.insert_registration(uuid, text, text, uuid, boolean);
create function private.insert_registration(
  p_event_id uuid, p_full_name text, p_email text, p_work_center_id uuid, p_ignore_deadline boolean,
  p_link_hash text default null, p_waitlist boolean default false
)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_event  public.events%rowtype;
  v_name   text := regexp_replace(coalesce(p_full_name, ''), '^\s+|\s+$', '', 'g');
  v_email  text := lower(regexp_replace(coalesce(p_email, ''), '^\s+|\s+$', '', 'g'));
  v_status text;
  v_full   boolean;
  v_id     uuid;
begin
  if char_length(v_name) not between 1 and 120
     or char_length(v_email) > 254
     or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'INVALID_DATA';
  end if;

  if not exists (select 1 from public.centers c where c.id = p_work_center_id and c.active) then
    raise exception 'INVALID_CENTER';
  end if;

  select * into v_event from public.events e where e.id = p_event_id for update;

  if not found or v_event.status = 'draft' then
    raise exception 'EVENT_NOT_FOUND';
  elsif v_event.status = 'cancelled' then
    raise exception 'EVENT_CANCELLED';
  -- clock_timestamp(): la hora real tras esperar el bloqueo, no la del inicio de la transacción.
  elsif not p_ignore_deadline and clock_timestamp() > v_event.registration_deadline then
    raise exception 'REGISTRATION_CLOSED';
  elsif not p_ignore_deadline and clock_timestamp() < v_event.registration_opens_at then
    raise exception 'REGISTRATION_NOT_OPEN';
  end if;

  select r.status into v_status from public.registrations r
  where r.event_id = p_event_id and r.email = v_email and r.status in ('active', 'waiting');
  if v_status = 'active' then
    raise exception 'ALREADY_REGISTERED';
  elsif v_status = 'waiting' then
    raise exception 'ALREADY_WAITING';
  end if;

  -- Nadie se adelanta a quien ya esperaba. Después del plazo no hace nada.
  perform private.advance_waitlist(p_event_id);

  v_full := private.active_registrations(p_event_id) >= v_event.capacity;
  if v_full and not p_waitlist then
    raise exception 'EVENT_FULL';
  end if;

  insert into public.registrations (event_id, work_center_id, full_name, email, link_hash, status, waitlisted, created_at)
  values (p_event_id, p_work_center_id, v_name, v_email, p_link_hash,
          case when v_full then 'waiting' else 'active' end, v_full, clock_timestamp())
  returning id into v_id;

  return v_id;
end;
$$;

-- Con p_waitlist, si no quedan plazas entra en la lista de espera; si queda alguna, la ocupa.
drop function public.register_for_event(uuid, text, text, uuid);
create function public.register_for_event(
  p_event_id uuid, p_full_name text, p_email text, p_work_center_id uuid,
  p_link_hash text default null, p_waitlist boolean default false
)
returns uuid
language sql security definer set search_path = ''
as $$ select private.insert_registration(p_event_id, p_full_name, p_email, p_work_center_id, false, p_link_hash, p_waitlist) $$;

-- ---------------------------------------------------------------------------
-- Enlace privado: solo se llega con su huella. Consultarlo no cambia nada.
-- ---------------------------------------------------------------------------

create function public.get_own_registration(p_link_hash text)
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
  from public.registrations r where r.link_hash = p_link_hash;
$$;

-- p_expected es lo que la persona estaba viendo («active» o «waiting»): si mientras tanto ha
-- conseguido plaza, no se la quitamos por pulsar «Salir de la lista».
create function public.release_own_registration(p_link_hash text, p_expected text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_reg   public.registrations%rowtype;
begin
  select e.* into v_event from public.events e
  where e.id = (select r.event_id from public.registrations r where r.link_hash = p_link_hash) for update;
  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  end if;
  select * into v_reg from public.registrations r where r.link_hash = p_link_hash for update;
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

-- ---------------------------------------------------------------------------
-- Panel: quien gestiona el evento
-- ---------------------------------------------------------------------------

-- Comprueba el permiso y bloquea el evento antes de tocar la inscripción.
create function private.lock_managed_event(p_registration_id uuid) returns public.events
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events%rowtype;
begin
  select e.* into v_event from public.events e
  where e.id = (select r.event_id from public.registrations r where r.id = p_registration_id);
  if not private.can_manage_event(v_event.id) then
    raise exception 'NOT_AUTHORIZED';
  end if;
  select e.* into v_event from public.events e where e.id = v_event.id for update;
  return v_event;
end;
$$;

create or replace function public.cancel_registration(p_registration_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events%rowtype := private.lock_managed_event(p_registration_id);
begin
  update public.registrations
  set status = 'cancelled', cancelled_at = now(), attendance = 'pending'
  where id = p_registration_id and status = 'active';

  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  end if;
  perform private.log('registration_cancelled', v_event.name, v_event.id);
  perform private.advance_waitlist(v_event.id, p_registration_id);
end;
$$;

create function public.remove_from_waitlist(p_registration_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events%rowtype := private.lock_managed_event(p_registration_id);
begin
  update public.registrations set status = 'cancelled', cancelled_at = now()
  where id = p_registration_id and status = 'waiting';
  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  end if;
  perform private.log('waiting_removed', v_event.name, v_event.id);
end;
$$;

-- «Dar plaza», a cualquiera de la lista. Quien lo hace ya ha hablado con la persona.
create function public.give_place(p_registration_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events%rowtype := private.lock_managed_event(p_registration_id);
begin
  if v_event.status <> 'published' then
    raise exception 'EVENT_CANCELLED';
  elsif private.active_registrations(v_event.id) >= v_event.capacity then
    raise exception 'EVENT_FULL';
  end if;
  update public.registrations set status = 'active', promoted_at = clock_timestamp(), notified_at = clock_timestamp()
  where id = p_registration_id and status = 'waiting';
  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  end if;
  perform private.log('place_given', v_event.name, v_event.id);
end;
$$;

create function public.mark_notified(p_registration_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.lock_managed_event(p_registration_id);
  update public.registrations set notified_at = coalesce(notified_at, now())
  where id = p_registration_id and status = 'active' and promoted_at is not null;
  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  end if;
end;
$$;

-- Sustituye el enlace privado: el anterior deja de servir.
create function public.renew_registration_link(p_registration_id uuid, p_link_hash text)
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
  where id = p_registration_id and status in ('active', 'waiting');
  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  end if;
  perform private.log('registration_link', v_event.name, v_event.id);
end;
$$;

-- Igual que antes, también para quien espera.
create or replace function public.update_registration(p_registration_id uuid, p_full_name text, p_work_center_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_name   text := regexp_replace(coalesce(p_full_name, ''), '^\s+|\s+$', '', 'g');
  v_center uuid;
  v_event  uuid := (select r.event_id from public.registrations r where r.id = p_registration_id);
begin
  if not private.can_manage_event(v_event) then
    raise exception 'NOT_AUTHORIZED';
  end if;

  if char_length(v_name) not between 1 and 120 then
    raise exception 'INVALID_DATA';
  end if;

  select r.work_center_id into v_center from public.registrations r
  where r.id = p_registration_id and r.status in ('active', 'waiting') for update;
  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  end if;

  -- Se admite conservar un centro que ya no está activo.
  if p_work_center_id is distinct from v_center
     and not exists (select 1 from public.centers c where c.id = p_work_center_id and c.active) then
    raise exception 'INVALID_CENTER';
  end if;

  update public.registrations set full_name = v_name, work_center_id = p_work_center_id
  where id = p_registration_id;
  perform private.log('registration_updated', e.name, e.id) from public.events e where e.id = v_event;
end;
$$;

-- ---------------------------------------------------------------------------
-- Zona pública: cuántas personas esperan, nunca quiénes
-- ---------------------------------------------------------------------------

-- Devuelve una columna nueva: hay que crearla de nuevo.
drop function public.get_public_events();
create function public.get_public_events()
returns table (
  id uuid, name text, description text, category text, center_id uuid, center_name text,
  location text, contact text, starts_at timestamptz, ends_at timestamptz,
  registration_deadline timestamptz, capacity integer, available_spots integer, status text,
  sport_id uuid, sport_name text, level text, what_to_bring text, rules text,
  registration_opens_at timestamptz, photo json, map_place text, map_target text, featured boolean, waiting integer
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
         private.waiting_registrations(e.id)
  from public.events e
  join public.centers c on c.id = e.center_id
  left join public.organizations o on o.id = c.organization_id and o.featured_event_id = e.id
  left join public.sports s on s.id = e.sport_id
  left join public.photos p on p.id = e.photo_id
  where e.status in ('published', 'cancelled') and e.archived_at is null;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

revoke all on function
  private.waiting_registrations(uuid), private.advance_waitlist(uuid, uuid), private.lock_managed_event(uuid),
  private.insert_registration(uuid, text, text, uuid, boolean, text, boolean),
  public.advance_waitlist_on_change(), public.get_public_events(),
  public.register_for_event(uuid, text, text, uuid, text, boolean),
  public.get_own_registration(text), public.release_own_registration(text, text),
  public.remove_from_waitlist(uuid), public.give_place(uuid), public.mark_notified(uuid),
  public.renew_registration_link(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_public_events() to anon, authenticated, service_role;
grant execute on function public.register_for_event(uuid, text, text, uuid, text, boolean),
  public.get_own_registration(text), public.release_own_registration(text, text) to service_role;
grant execute on function public.remove_from_waitlist(uuid), public.give_place(uuid), public.mark_notified(uuid),
  public.renew_registration_link(uuid, text) to authenticated;
