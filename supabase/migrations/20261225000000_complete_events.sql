-- Eventos completos: deportes, fotografías, nivel, qué llevar, normas, apertura de la inscripción,
-- archivar y volver a borrador.
--
-- No borra ni cambia datos: todo lo nuevo es opcional y los eventos existentes quedan igual.

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

create table public.sports (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name            text not null check (char_length(btrim(name)) between 1 and 60),
  active          boolean not null default true
);
create unique index sports_name_key on public.sports (organization_id, lower(name));
insert into public.sports (organization_id, name)
select o.id, s.name from public.organizations o
cross join unnest(array['Bádminton', 'Baloncesto', 'Bicicleta', 'Fútbol', 'Pádel', 'Senderismo', 'Voleibol']) as s(name);

-- Los archivos se guardan aparte (lib/photos.ts). Un evento duplicado comparte la foto del original,
-- por eso la descripción y el encuadre pertenecen al evento.
create table public.photos (
  id              uuid primary key,
  organization_id uuid not null default private.my_organization() references public.organizations (id),
  created_by      uuid default auth.uid() references public.organizers (id) on delete set null,
  width           integer not null check (width > 0),
  height          integer not null check (height > 0),
  created_at      timestamptz not null default now()
);

alter table public.events
  add column sport_id              uuid references public.sports (id),
  add column level                 text check (level in ('todos', 'iniciacion', 'medio', 'avanzado')),
  -- Una cosa por línea.
  add column what_to_bring         text not null default '' check (char_length(what_to_bring) <= 2500),
  add column rules                 text not null default '' check (char_length(rules) <= 2500),
  add column registration_opens_at timestamptz,
  add column archived_at           timestamptz,
  add column photo_id              uuid references public.photos (id),
  add column photo_alt             text check (char_length(photo_alt) <= 300),
  -- Punto más importante de la foto, en porcentaje del ancho y del alto.
  add column photo_x               smallint not null default 50 check (photo_x between 0 and 100),
  add column photo_y               smallint not null default 50 check (photo_y between 0 and 100),
  add constraint events_opens_before_deadline check (registration_opens_at < registration_deadline),
  add constraint events_sport_category check (sport_id is null or category = 'deporte'),
  add constraint events_photo_alt check (photo_id is null or coalesce(btrim(photo_alt), '') <> '');
create index events_sport_idx on public.events (sport_id);
create index events_photo_idx on public.events (photo_id);

-- ---------------------------------------------------------------------------
-- Reglas de los eventos
-- ---------------------------------------------------------------------------

create or replace function public.enforce_event_rules()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Un deporte desactivado se conserva, pero no se puede elegir.
  if new.sport_id is not null and (tg_op = 'INSERT' or new.sport_id is distinct from old.sport_id)
     and not exists (
       select 1 from public.sports s join public.centers c on c.organization_id = s.organization_id
       where s.id = new.sport_id and s.active and c.id = new.center_id) then
    raise exception 'INVALID_SPORT';
  end if;

  -- Solo se usan fotos subidas por la misma persona o de eventos que ya gestiona.
  if new.photo_id is not null and (tg_op = 'INSERT' or new.photo_id is distinct from old.photo_id)
     and not exists (
       select 1 from public.photos p join public.centers c on c.organization_id = p.organization_id
       where p.id = new.photo_id and c.id = new.center_id
         and (auth.uid() is null or p.created_by = auth.uid() or exists (
           select 1 from public.events e where e.photo_id = p.id and private.can_manage_event(e.id)))) then
    raise exception 'INVALID_PHOTO';
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'cancelled' then
      raise exception 'INVALID_STATUS_TRANSITION';
    end if;
    return new;
  end if;

  -- Transiciones válidas: borrador -> publicado -> cancelado, y publicado -> borrador
  -- si nunca se ha apuntado nadie.
  if new.status <> old.status then
    if (old.status, new.status) = ('published', 'draft') then
      if exists (select 1 from public.registrations r where r.event_id = new.id) then
        raise exception 'EVENT_HAS_REGISTRATIONS';
      end if;
    elsif (old.status, new.status) not in (('draft', 'published'), ('published', 'cancelled')) then
      raise exception 'INVALID_STATUS_TRANSITION';
    end if;
  end if;

  -- Un evento archivado no se modifica: antes hay que recuperarlo.
  if old.archived_at is not null and new.archived_at is not null then
    raise exception 'EVENT_ARCHIVED';
  end if;
  if old.archived_at is null and new.archived_at is not null
     and not (new.status = 'cancelled' or (new.status = 'published' and new.ends_at < now())) then
    raise exception 'EVENT_NOT_FINISHED';
  end if;

  if new.capacity < old.capacity and new.capacity < (
    select count(*) from public.registrations r
    where r.event_id = new.id and r.status = 'active'
  ) then
    raise exception 'CAPACITY_BELOW_REGISTRATIONS';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.log_event_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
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
-- Zona pública
-- ---------------------------------------------------------------------------

-- Devuelve columnas nuevas: hay que crearla de nuevo.
drop function public.get_public_events();
create function public.get_public_events()
returns table (
  id uuid, name text, description text, category text, center_id uuid, center_name text,
  location text, contact text, starts_at timestamptz, ends_at timestamptz,
  registration_deadline timestamptz, capacity integer, available_spots integer, status text,
  sport_id uuid, sport_name text, level text, what_to_bring text, rules text,
  registration_opens_at timestamptz, photo json
)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.name, e.description, e.category, e.center_id, c.name,
         e.location, e.contact, e.starts_at, e.ends_at,
         e.registration_deadline, e.capacity, e.capacity - private.active_registrations(e.id), e.status,
         e.sport_id, s.name, e.level, e.what_to_bring, e.rules, e.registration_opens_at,
         case when p.id is not null then json_build_object('id', p.id, 'width', p.width, 'height', p.height,
           'alt', e.photo_alt, 'x', e.photo_x, 'y', e.photo_y) end
  from public.events e
  join public.centers c on c.id = e.center_id
  left join public.sports s on s.id = e.sport_id
  left join public.photos p on p.id = e.photo_id
  where e.status in ('published', 'cancelled') and e.archived_at is null;
$$;

-- Una foto es pública solo mientras la use un evento visible en la web.
create function public.is_public_photo(p_photo_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.events e
    where e.photo_id = p_photo_id and e.status in ('published', 'cancelled') and e.archived_at is null);
$$;

-- Igual que antes, con la apertura de la inscripción. El alta manual ignora el plazo completo.
create or replace function private.insert_registration(
  p_event_id uuid, p_full_name text, p_email text, p_work_center_id uuid, p_ignore_deadline boolean
)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_name  text := regexp_replace(coalesce(p_full_name, ''), '^\s+|\s+$', '', 'g');
  v_email text := lower(regexp_replace(coalesce(p_email, ''), '^\s+|\s+$', '', 'g'));
  v_id    uuid;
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

  if exists (
    select 1 from public.registrations r
    where r.event_id = p_event_id and r.email = v_email and r.status = 'active'
  ) then
    raise exception 'ALREADY_REGISTERED';
  end if;

  if private.active_registrations(p_event_id) >= v_event.capacity then
    raise exception 'EVENT_FULL';
  end if;

  insert into public.registrations (event_id, work_center_id, full_name, email)
  values (p_event_id, p_work_center_id, v_name, v_email)
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Deportes: solo la administración general
-- ---------------------------------------------------------------------------

create function public.save_sport(p_sport_id uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org  uuid := private.require_admin();
  v_name text := regexp_replace(coalesce(p_name, ''), '^\s+|\s+$', '', 'g');
begin
  if char_length(v_name) not between 1 and 60 then
    raise exception 'INVALID_DATA';
  end if;
  if p_sport_id is null then
    insert into public.sports (organization_id, name) values (v_org, v_name);
    perform private.log('sport_created', v_name);
  else
    update public.sports set name = v_name where id = p_sport_id and organization_id = v_org;
    if not found then
      raise exception 'INVALID_SPORT';
    end if;
    perform private.log('sport_renamed', v_name);
  end if;
exception when unique_violation then
  raise exception 'SPORT_EXISTS';
end;
$$;

create function public.set_sport_active(p_sport_id uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org  uuid := private.require_admin();
  v_name text;
begin
  update public.sports set active = p_active
  where id = p_sport_id and organization_id = v_org returning name into v_name;
  if not found then
    raise exception 'INVALID_SPORT';
  end if;
  perform private.log(case when p_active then 'sport_activated' else 'sport_deactivated' end, v_name);
end;
$$;

-- Fotos que se subieron hace más de un día y ningún evento usa. Devuelve cuáles para borrar sus archivos.
create function public.delete_unused_photos() returns setof uuid
language sql security definer set search_path = ''
as $$
  delete from public.photos p
  where p.organization_id = private.my_organization() and p.created_at < now() - interval '1 day'
    and not exists (select 1 from public.events e where e.photo_id = p.id)
  returning p.id;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

revoke all on public.sports, public.photos from public, anon, authenticated;
alter table public.sports enable row level security;
alter table public.photos enable row level security;
grant select on public.sports, public.photos to authenticated;
grant insert (id, width, height) on public.photos to authenticated;

create policy "Deportes de la organización" on public.sports
  for select to authenticated using (organization_id = (select private.my_organization()));
-- La consulta a events aplica sus propias políticas: solo cuentan los eventos que la persona ve.
create policy "Fotos propias o de los eventos que se ven" on public.photos
  for select to authenticated using (
    organization_id = (select private.my_organization())
    and (created_by = (select auth.uid()) or exists (select 1 from public.events e where e.photo_id = photos.id)));
create policy "Sube fotos quien puede crear eventos" on public.photos
  for insert to authenticated with check (
    organization_id = (select private.my_organization()) and created_by = (select auth.uid())
    and (select private.my_role()) in ('admin', 'manager', 'organizer'));

grant insert (sport_id, level, what_to_bring, rules, registration_opens_at, photo_id, photo_alt, photo_x, photo_y)
  on public.events to authenticated;
grant update (sport_id, level, what_to_bring, rules, registration_opens_at, photo_id, photo_alt, photo_x, photo_y, archived_at)
  on public.events to authenticated;

revoke all on function
  public.get_public_events(), public.is_public_photo(uuid), public.save_sport(uuid, text),
  public.set_sport_active(uuid, boolean), public.delete_unused_photos()
  from public, anon, authenticated;
grant execute on function public.get_public_events(), public.is_public_photo(uuid) to anon, authenticated, service_role;
grant execute on function public.save_sport(uuid, text), public.set_sport_active(uuid, boolean),
  public.delete_unused_photos() to authenticated;
