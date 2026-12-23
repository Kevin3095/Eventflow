-- EventFlow · Fase 1 · Esquema inicial (PRD v0.3, secciones 4, 5, 6 y 8)
--
-- Modelo de permisos:
--   anon           -> solo centros activos y get_public_events(). Nunca ve inscripciones.
--   authenticated  -> solo si figura como organizador activo en public.organizers.
--   service_role   -> solo desde el servidor de Next.js; único que puede inscribir.

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

create table public.organizers (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null check (char_length(btrim(full_name)) between 1 and 120),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.centers (
  id     uuid primary key default gen_random_uuid(),
  name   text not null unique check (char_length(btrim(name)) between 1 and 120),
  active boolean not null default true
);

create table public.events (
  id                    uuid primary key default gen_random_uuid(),
  center_id             uuid not null references public.centers (id),
  created_by            uuid default auth.uid() references public.organizers (id) on delete set null,
  name                  text not null check (char_length(btrim(name)) between 1 and 150),
  description           text not null default '' check (char_length(description) <= 4000),
  category              text not null check (category in ('deporte', 'bienestar', 'formacion', 'social', 'otro')),
  location              text not null check (char_length(btrim(location)) between 1 and 200),
  contact               text not null check (char_length(btrim(contact)) between 1 and 200),
  starts_at             timestamptz not null,
  ends_at               timestamptz not null,
  registration_deadline timestamptz not null,
  capacity              integer not null check (capacity > 0),
  status                text not null default 'draft' check (status in ('draft', 'published', 'cancelled')),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint events_end_after_start check (ends_at > starts_at),
  constraint events_deadline_before_start check (registration_deadline <= starts_at)
);

create index events_center_idx on public.events (center_id);
create index events_starts_at_idx on public.events (starts_at);

create table public.registrations (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references public.events (id),
  work_center_id uuid not null references public.centers (id),
  full_name      text not null check (char_length(btrim(full_name)) between 1 and 120),
  -- Siempre normalizado: sin espacios y en minúsculas.
  email          text not null check (
    email = lower(email)
    and char_length(email) <= 254
    and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
  ),
  status         text not null default 'active' check (status in ('active', 'cancelled')),
  attendance     text not null default 'pending' check (attendance in ('pending', 'attended', 'absent')),
  created_at     timestamptz not null default now(),
  cancelled_at   timestamptz,
  constraint registrations_cancelled_at check ((status = 'cancelled') = (cancelled_at is not null)),
  constraint registrations_cancelled_no_attendance check (status = 'active' or attendance = 'pending')
);

-- Un correo solo puede tener una inscripción ACTIVA por evento.
-- Las canceladas no cuentan, así que es posible volver a inscribirse.
create unique index registrations_one_active_per_email
  on public.registrations (event_id, email) where status = 'active';

create index registrations_event_idx on public.registrations (event_id);
create index registrations_work_center_idx on public.registrations (work_center_id);

-- ---------------------------------------------------------------------------
-- Reglas de los eventos
-- ---------------------------------------------------------------------------

create function public.enforce_event_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'cancelled' then
      raise exception 'INVALID_STATUS_TRANSITION';
    end if;
    return new;
  end if;

  -- Únicas transiciones válidas: borrador -> publicado -> cancelado.
  if new.status <> old.status
     and (old.status, new.status) not in (('draft', 'published'), ('published', 'cancelled')) then
    raise exception 'INVALID_STATUS_TRANSITION';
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

create trigger events_enforce_rules
  before insert or update on public.events
  for each row execute function public.enforce_event_rules();

-- ---------------------------------------------------------------------------
-- Funciones
-- ---------------------------------------------------------------------------

-- Esquema no expuesto por la API de Supabase.
create schema if not exists private;

create function private.is_organizer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organizers o where o.id = auth.uid() and o.active
  );
$$;

-- Actividades visibles para el público, con plazas libres y sin datos personales.
create function public.get_public_events()
returns table (
  id uuid, name text, description text, category text, center_id uuid, center_name text,
  location text, contact text, starts_at timestamptz, ends_at timestamptz,
  registration_deadline timestamptz, capacity integer, available_spots integer, status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.name, e.description, e.category, e.center_id, c.name,
         e.location, e.contact, e.starts_at, e.ends_at,
         e.registration_deadline, e.capacity,
         e.capacity - (
           select count(*)::integer from public.registrations r
           where r.event_id = e.id and r.status = 'active'
         ),
         e.status
  from public.events e
  join public.centers c on c.id = e.center_id
  where e.status in ('published', 'cancelled');
$$;

-- Inscripción. El bloqueo de la fila del evento pone en cola las peticiones
-- simultáneas, de modo que nunca se supera la capacidad.
-- Errores: INVALID_DATA, INVALID_CENTER, EVENT_NOT_FOUND, EVENT_CANCELLED,
--          REGISTRATION_CLOSED, ALREADY_REGISTERED, EVENT_FULL
create function public.register_for_event(
  p_event_id uuid, p_full_name text, p_email text, p_work_center_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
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
  elsif clock_timestamp() > v_event.registration_deadline then
    raise exception 'REGISTRATION_CLOSED';
  end if;

  if exists (
    select 1 from public.registrations r
    where r.event_id = p_event_id and r.email = v_email and r.status = 'active'
  ) then
    raise exception 'ALREADY_REGISTERED';
  end if;

  if (
    select count(*) from public.registrations r
    where r.event_id = p_event_id and r.status = 'active'
  ) >= v_event.capacity then
    raise exception 'EVENT_FULL';
  end if;

  insert into public.registrations (event_id, work_center_id, full_name, email)
  values (p_event_id, p_work_center_id, v_name, v_email)
  returning id into v_id;

  return v_id;
end;
$$;

-- Cancelación por el organizador. Libera la plaza.
create function public.cancel_registration(p_registration_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_organizer() then
    raise exception 'NOT_AUTHORIZED';
  end if;

  update public.registrations
  set status = 'cancelled', cancelled_at = now(), attendance = 'pending'
  where id = p_registration_id and status = 'active';

  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  end if;
end;
$$;

-- Registrar o corregir asistencia. 'pending' deshace un registro erróneo.
create function public.set_attendance(p_registration_id uuid, p_attendance text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_status text;
  v_starts_at    timestamptz;
begin
  if not private.is_organizer() then
    raise exception 'NOT_AUTHORIZED';
  end if;

  if p_attendance is null or p_attendance not in ('pending', 'attended', 'absent') then
    raise exception 'INVALID_DATA';
  end if;

  select e.status, e.starts_at into v_event_status, v_starts_at
  from public.registrations r
  join public.events e on e.id = r.event_id
  where r.id = p_registration_id and r.status = 'active'
  for update of r;

  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  elsif v_event_status <> 'published' then
    raise exception 'EVENT_CANCELLED';
  elsif now() < v_starts_at then
    raise exception 'EVENT_NOT_STARTED';
  end if;

  update public.registrations set attendance = p_attendance where id = p_registration_id;
end;
$$;

-- Estadísticas por actividad. Excluye borradores, eventos cancelados e
-- inscripciones canceladas. El porcentaje es NULL si no hay asistencia registrada.
create view public.event_stats
with (security_invoker = true)
as
select e.id as event_id, e.name, e.center_id, e.starts_at, e.capacity,
       count(r.id)::integer as registrations,
       (count(*) filter (where r.attendance = 'attended'))::integer as attended,
       (count(*) filter (where r.attendance = 'absent'))::integer as absent,
       (count(*) filter (where r.attendance = 'pending'))::integer as pending,
       round(
         100.0 * count(*) filter (where r.attendance = 'attended')
         / nullif(count(*) filter (where r.attendance in ('attended', 'absent')), 0), 1
       ) as attendance_pct
from public.events e
left join public.registrations r on r.event_id = e.id and r.status = 'active'
where e.status = 'published'
group by e.id;

-- ---------------------------------------------------------------------------
-- Permisos: se retira todo y se concede solo lo necesario.
-- ---------------------------------------------------------------------------

revoke all on public.organizers, public.centers, public.events, public.registrations, public.event_stats
  from public, anon, authenticated;

revoke all on function
  public.enforce_event_rules(),
  private.is_organizer(),
  public.get_public_events(),
  public.register_for_event(uuid, text, text, uuid),
  public.cancel_registration(uuid),
  public.set_attendance(uuid, text)
  from public, anon, authenticated;

grant usage on schema private to authenticated;
grant execute on function private.is_organizer() to authenticated;
grant execute on function public.get_public_events() to anon, authenticated, service_role;
grant execute on function public.register_for_event(uuid, text, text, uuid) to service_role;
grant execute on function public.cancel_registration(uuid) to authenticated;
grant execute on function public.set_attendance(uuid, text) to authenticated;

grant select on public.centers to anon, authenticated;
grant select on public.organizers, public.events, public.registrations, public.event_stats to authenticated;
grant delete on public.events to authenticated;
-- Por columnas: id, created_by y las marcas de tiempo no se pueden falsear.
grant insert (center_id, name, description, category, location, contact, starts_at, ends_at,
              registration_deadline, capacity, status) on public.events to authenticated;
grant update (center_id, name, description, category, location, contact, starts_at, ends_at,
              registration_deadline, capacity, status) on public.events to authenticated;

alter table public.organizers enable row level security;
alter table public.centers enable row level security;
alter table public.events enable row level security;
alter table public.registrations enable row level security;

create policy "Cada organizador ve su ficha" on public.organizers
  for select to authenticated using (id = (select auth.uid()));

create policy "Centros activos visibles" on public.centers
  for select to anon, authenticated using (active);
create policy "Organizadores ven todos los centros" on public.centers
  for select to authenticated using ((select private.is_organizer()));

create policy "Organizadores ven eventos" on public.events
  for select to authenticated using ((select private.is_organizer()));
create policy "Organizadores crean eventos" on public.events
  for insert to authenticated with check ((select private.is_organizer()));
create policy "Organizadores editan eventos" on public.events
  for update to authenticated
  using ((select private.is_organizer())) with check ((select private.is_organizer()));
create policy "Organizadores eliminan solo borradores" on public.events
  for delete to authenticated using ((select private.is_organizer()) and status = 'draft');

-- Sin políticas de escritura: las inscripciones solo cambian mediante las funciones.
create policy "Organizadores ven inscripciones" on public.registrations
  for select to authenticated using ((select private.is_organizer()));
