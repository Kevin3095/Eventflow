-- Roles, accesos por centro y registro de actividad.
--
--   admin        -> administración general: una sola persona por organización. Todos los centros.
--   manager      -> responsable de centro: todo lo de sus centros.
--   organizer    -> solo los eventos que crea, en sus centros.
--   collaborator -> ve los eventos de sus centros y pasa lista. Nunca ve correos.
--
-- No borra datos. La cuenta activa más antigua pasa a ser la administración general; si hubiera
-- otras, quedan como responsables de todos los centros existentes, que es lo que ya podían hacer.

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

create table public.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);
insert into public.organizations (id, name) values ('00000000-0000-4000-8000-00000000000a', 'Organización principal');

alter table public.centers add column organization_id uuid references public.organizations (id);
update public.centers set organization_id = '00000000-0000-4000-8000-00000000000a';
alter table public.centers alter column organization_id set not null;
alter table public.centers drop constraint centers_name_key;
create unique index centers_name_key on public.centers (organization_id, lower(name));

alter table public.organizers
  add column organization_id uuid references public.organizations (id),
  add column role text check (role in ('admin', 'manager', 'organizer', 'collaborator'));
update public.organizers set organization_id = '00000000-0000-4000-8000-00000000000a', role = 'manager';
update public.organizers set role = 'admin'
where id = (select id from public.organizers order by active desc, created_at, id limit 1);
alter table public.organizers alter column organization_id set not null, alter column role set not null;
create unique index organizers_one_admin on public.organizers (organization_id) where role = 'admin';

create table public.organizer_centers (
  organizer_id uuid not null references public.organizers (id) on delete cascade,
  center_id    uuid not null references public.centers (id),
  primary key (organizer_id, center_id)
);
create index organizer_centers_center_idx on public.organizer_centers (center_id);
insert into public.organizer_centers
select o.id, c.id from public.organizers o cross join public.centers c where o.role <> 'admin';

-- Sin datos de participantes: solo quién hizo qué y en qué evento o centro.
create table public.activity_log (
  id              bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id),
  created_at      timestamptz not null default now(),
  actor_id        uuid not null references public.organizers (id) on delete cascade,
  action          text not null,
  event_id        uuid, -- Sin clave externa: el registro sobrevive a un borrador eliminado.
  target          text, -- Persona a la que se da o quita acceso.
  place           text not null
);
create index activity_log_recent_idx on public.activity_log (organization_id, id desc);
create index activity_log_actor_idx on public.activity_log (actor_id);
create index activity_log_event_idx on public.activity_log (event_id, actor_id) where action = 'attendance';

-- ---------------------------------------------------------------------------
-- Quién es y qué puede hacer la persona conectada. Sin acceso activo: nada.
-- ---------------------------------------------------------------------------

create function private.my_role() returns text
language sql stable security definer set search_path = ''
as $$ select o.role from public.organizers o where o.id = auth.uid() and o.active $$;

create function private.my_organization() returns uuid
language sql stable security definer set search_path = ''
as $$ select o.organization_id from public.organizers o where o.id = auth.uid() and o.active $$;

create function private.my_centers() returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select c.id from public.organizers o
  join public.centers c on c.organization_id = o.organization_id
  where o.id = auth.uid() and o.active
    and (o.role = 'admin' or exists (
      select 1 from public.organizer_centers oc where oc.organizer_id = o.id and oc.center_id = c.id));
$$;

create function private.can_manage_event(p_event_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.events e
    where e.id = p_event_id and e.center_id in (select private.my_centers())
      and (private.my_role() in ('admin', 'manager')
           or (private.my_role() = 'organizer' and e.created_by = auth.uid())));
$$;

create function private.can_take_attendance(p_event_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.can_manage_event(p_event_id) or exists (
    select 1 from public.events e
    where e.id = p_event_id and e.status <> 'draft'
      and private.my_role() = 'collaborator' and e.center_id in (select private.my_centers()));
$$;

-- Las plazas ocupadas ya son públicas; quien colabora no puede leer las inscripciones para contarlas.
create function private.active_registrations(p_event_id uuid) returns integer
language sql stable security definer set search_path = ''
as $$ select count(*)::integer from public.registrations r where r.event_id = p_event_id and r.status = 'active' $$;

create function private.log(p_action text, p_place text, p_event_id uuid default null, p_target text default null)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.activity_log (organization_id, actor_id, action, event_id, target, place)
  select o.organization_id, o.id, p_action, p_event_id, p_target, p_place
  from public.organizers o where o.id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Políticas
-- ---------------------------------------------------------------------------

drop policy "Cada organizador ve su ficha" on public.organizers;
drop policy "Organizadores ven todos los centros" on public.centers;
drop policy "Organizadores ven eventos" on public.events;
drop policy "Organizadores crean eventos" on public.events;
drop policy "Organizadores editan eventos" on public.events;
drop policy "Organizadores eliminan solo borradores" on public.events;
drop policy "Organizadores ven inscripciones" on public.registrations;

revoke all on public.organizations, public.organizer_centers, public.activity_log from public, anon, authenticated;
alter table public.organizations enable row level security;
alter table public.organizer_centers enable row level security;
alter table public.activity_log enable row level security;
grant select on public.organizer_centers, public.activity_log to authenticated;

create policy "Cada persona ve su ficha y la administración, todas" on public.organizers
  for select to authenticated using (
    id = (select auth.uid())
    or ((select private.my_role()) = 'admin' and organization_id = (select private.my_organization())));
create policy "Cada persona ve sus centros y la administración, todos" on public.organizer_centers
  for select to authenticated using (
    organizer_id = (select auth.uid())
    or ((select private.my_role()) = 'admin' and center_id in (select private.my_centers())));
create policy "Solo la administración ve la actividad" on public.activity_log
  for select to authenticated using (
    (select private.my_role()) = 'admin' and organization_id = (select private.my_organization()));
create policy "Centros de la organización, también inactivos" on public.centers
  for select to authenticated using (organization_id = (select private.my_organization()));

create policy "Eventos visibles según el rol" on public.events
  for select to authenticated using (
    center_id in (select private.my_centers())
    and case (select private.my_role())
      when 'organizer' then created_by = (select auth.uid())
      when 'collaborator' then status <> 'draft'
      else true end);
create policy "Crear eventos en los centros propios" on public.events
  for insert to authenticated with check (
    center_id in (select private.my_centers()) and created_by = (select auth.uid())
    and (select private.my_role()) in ('admin', 'manager', 'organizer'));
create policy "Editar los eventos que se gestionan" on public.events
  for update to authenticated
  using (center_id in (select private.my_centers())
    and ((select private.my_role()) in ('admin', 'manager')
         or ((select private.my_role()) = 'organizer' and created_by = (select auth.uid()))))
  with check (center_id in (select private.my_centers())
    and ((select private.my_role()) in ('admin', 'manager')
         or ((select private.my_role()) = 'organizer' and created_by = (select auth.uid()))));
create policy "Eliminar solo borradores que se gestionan" on public.events
  for delete to authenticated using (status = 'draft' and private.can_manage_event(id));

-- Quien colabora no lee esta tabla, que contiene correos: usa get_attendance_list().
create policy "Inscripciones de los eventos que se gestionan" on public.registrations
  for select to authenticated using (event_id in (
    select e.id from public.events e where (select private.my_role()) in ('admin', 'manager', 'organizer')));

-- ---------------------------------------------------------------------------
-- Eventos: centro activo y registro de actividad
-- ---------------------------------------------------------------------------

create function public.enforce_active_center() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or new.center_id <> old.center_id)
     and not exists (select 1 from public.centers c where c.id = new.center_id and c.active) then
    raise exception 'INVALID_CENTER';
  end if;
  return new;
end;
$$;
create trigger events_active_center before insert or update of center_id on public.events
  for each row execute function public.enforce_active_center();

create function public.log_event_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.log('event_deleted', old.name, old.id);
  elsif tg_op = 'INSERT' then
    perform private.log(case new.status when 'published' then 'event_published' else 'event_created' end, new.name, new.id);
  elsif new.status <> old.status then
    perform private.log('event_' || new.status, new.name, new.id);
  elsif to_jsonb(new) - 'updated_at' <> to_jsonb(old) - 'updated_at' then
    perform private.log('event_updated', new.name, new.id);
  end if;
  return null;
end;
$$;
create trigger events_log after insert or update or delete on public.events
  for each row execute function public.log_event_change();

-- ---------------------------------------------------------------------------
-- Inscritos: mismas reglas que antes, ahora según el evento
-- ---------------------------------------------------------------------------

create or replace function public.cancel_registration(p_registration_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := (select r.event_id from public.registrations r where r.id = p_registration_id);
begin
  if not private.can_manage_event(v_event) then
    raise exception 'NOT_AUTHORIZED';
  end if;

  update public.registrations
  set status = 'cancelled', cancelled_at = now(), attendance = 'pending'
  where id = p_registration_id and status = 'active';

  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  end if;
  perform private.log('registration_cancelled', e.name, e.id) from public.events e where e.id = v_event;
end;
$$;

create or replace function public.set_attendance(p_registration_id uuid, p_attendance text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events%rowtype;
begin
  select e.* into v_event from public.events e
  join public.registrations r on r.event_id = e.id where r.id = p_registration_id;
  if not private.can_take_attendance(v_event.id) then
    raise exception 'NOT_AUTHORIZED';
  end if;

  if p_attendance is null or p_attendance not in ('pending', 'attended', 'absent') then
    raise exception 'INVALID_DATA';
  end if;

  perform 1 from public.registrations r
  where r.id = p_registration_id and r.status = 'active' for update;
  if not found then
    raise exception 'REGISTRATION_NOT_FOUND';
  elsif v_event.status <> 'published' then
    raise exception 'EVENT_CANCELLED';
  elsif now() < v_event.starts_at then
    raise exception 'EVENT_NOT_STARTED';
  end if;

  update public.registrations set attendance = p_attendance where id = p_registration_id;

  -- Pasar lista son muchas marcas seguidas: se anota una vez cada 12 horas por persona y evento.
  if not exists (
    select 1 from public.activity_log l
    where l.action = 'attendance' and l.event_id = v_event.id and l.actor_id = auth.uid()
      and l.created_at > now() - interval '12 hours'
  ) then
    perform private.log('attendance', v_event.name, v_event.id);
  end if;
end;
$$;

create or replace function public.add_registration(
  p_event_id uuid, p_full_name text, p_email text, p_work_center_id uuid
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not private.can_manage_event(p_event_id) then
    raise exception 'NOT_AUTHORIZED';
  end if;
  v_id := private.insert_registration(p_event_id, p_full_name, p_email, p_work_center_id, true);
  perform private.log('registration_added', e.name, e.id) from public.events e where e.id = p_event_id;
  return v_id;
end;
$$;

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
  where r.id = p_registration_id and r.status = 'active' for update;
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

-- Lista para quien colabora: sin correos, fechas ni inscripciones canceladas.
create function public.get_attendance_list(p_event_id uuid)
returns table (id uuid, full_name text, center_id uuid, center_name text, attendance text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.can_take_attendance(p_event_id) then
    raise exception 'NOT_AUTHORIZED';
  end if;
  return query
    select r.id, r.full_name, c.id, c.name, r.attendance
    from public.registrations r join public.centers c on c.id = r.work_center_id
    where r.event_id = p_event_id and r.status = 'active'
    order by r.created_at, r.full_name;
end;
$$;

-- Se llama antes de entregar la lista: sin anotación no hay descarga.
create function public.log_download(p_event_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_manage_event(p_event_id) then
    raise exception 'NOT_AUTHORIZED';
  end if;
  perform private.log('list_downloaded', e.name, e.id) from public.events e where e.id = p_event_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Accesos y centros: solo la administración general
-- ---------------------------------------------------------------------------

create function private.require_admin() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.my_role() is distinct from 'admin' then
    raise exception 'NOT_AUTHORIZED';
  end if;
  return private.my_organization();
end;
$$;

-- «Responsable de centro en Alcobendas y San Sebastián de los Reyes».
create function private.describe_access(p_person_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select case o.role when 'manager' then 'Responsable de centro' when 'organizer' then 'Organizador/a'
                     when 'collaborator' then 'Colaborador/a' else 'Administración general' end
         || coalesce(' en ' || (select string_agg(c.name, ', ' order by c.name)
            from public.organizer_centers oc join public.centers c on c.id = oc.center_id
            where oc.organizer_id = o.id), '')
  from public.organizers o where o.id = p_person_id;
$$;

-- Crea o cambia un acceso. El usuario (auth.users) debe existir. Nunca concede ni toca «admin».
create function public.save_access(p_person_id uuid, p_full_name text, p_role text, p_center_ids uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org  uuid := private.require_admin();
  v_name text := regexp_replace(coalesce(p_full_name, ''), '^\s+|\s+$', '', 'g');
  v_new  boolean;
begin
  if char_length(v_name) not between 1 and 120
     or p_role is null or p_role not in ('manager', 'organizer', 'collaborator') then
    raise exception 'INVALID_DATA';
  end if;
  if coalesce(cardinality(p_center_ids), 0) = 0 or exists (
    select 1 from unnest(p_center_ids) as x(id)
    where not exists (select 1 from public.centers c where c.id = x.id and c.organization_id = v_org)
  ) then
    raise exception 'INVALID_CENTER';
  end if;

  perform 1 from public.organizers o where o.id = p_person_id for update;
  v_new := not found;
  if v_new then
    insert into public.organizers (id, full_name, organization_id, role) values (p_person_id, v_name, v_org, p_role);
  else
    update public.organizers set full_name = v_name, role = p_role
    where id = p_person_id and organization_id = v_org and role <> 'admin';
    if not found then
      raise exception 'NOT_AUTHORIZED';
    end if;
  end if;

  delete from public.organizer_centers where organizer_id = p_person_id;
  insert into public.organizer_centers select distinct p_person_id, x.id from unnest(p_center_ids) as x(id);
  perform private.log(case when v_new then 'access_granted' else 'access_changed' end,
                      private.describe_access(p_person_id), null, v_name);
end;
$$;

create function public.set_access_active(p_person_id uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org  uuid := private.require_admin();
  v_name text;
begin
  update public.organizers set active = p_active
  where id = p_person_id and organization_id = v_org and role <> 'admin' and active <> p_active
  returning full_name into v_name;
  if not found then
    raise exception 'ACCESS_NOT_FOUND';
  end if;
  perform private.log(case when p_active then 'access_restored' else 'access_removed' end,
                      private.describe_access(p_person_id), null, v_name);
end;
$$;

-- Autoriza y anota un enlace nuevo para elegir contraseña.
create function public.authorize_access_link(p_person_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org  uuid := private.require_admin();
  v_name text;
begin
  select o.full_name into v_name from public.organizers o
  where o.id = p_person_id and o.organization_id = v_org and o.role <> 'admin' and o.active;
  if not found then
    raise exception 'ACCESS_NOT_FOUND';
  end if;
  perform private.log('link_created', private.describe_access(p_person_id), null, v_name);
end;
$$;

create function public.list_people()
returns table (id uuid, full_name text, email text, role text, active boolean, last_access timestamptz,
               center_ids uuid[], center_names text[])
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_org uuid := private.require_admin();
begin
  return query
    select o.id, o.full_name, u.email::text, o.role, o.active, u.last_sign_in_at,
           coalesce(array_agg(c.id order by c.name) filter (where c.id is not null), '{}'),
           coalesce(array_agg(c.name order by c.name) filter (where c.id is not null), '{}')
    from public.organizers o
    join auth.users u on u.id = o.id
    left join public.organizer_centers oc on oc.organizer_id = o.id
    left join public.centers c on c.id = oc.center_id
    where o.organization_id = v_org
    group by o.id, u.id
    order by o.role <> 'admin', not o.active, lower(o.full_name);
end;
$$;

create function public.save_center(p_center_id uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org  uuid := private.require_admin();
  v_name text := regexp_replace(coalesce(p_name, ''), '^\s+|\s+$', '', 'g');
begin
  if char_length(v_name) not between 1 and 120 then
    raise exception 'INVALID_DATA';
  end if;
  if p_center_id is null then
    insert into public.centers (organization_id, name) values (v_org, v_name);
    perform private.log('center_created', v_name);
  else
    update public.centers set name = v_name where id = p_center_id and organization_id = v_org;
    if not found then
      raise exception 'INVALID_CENTER';
    end if;
    perform private.log('center_renamed', v_name);
  end if;
exception when unique_violation then
  raise exception 'CENTER_EXISTS';
end;
$$;

create function public.set_center_active(p_center_id uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org  uuid := private.require_admin();
  v_name text;
begin
  update public.centers set active = p_active
  where id = p_center_id and organization_id = v_org returning name into v_name;
  if not found then
    raise exception 'INVALID_CENTER';
  end if;
  perform private.log(case when p_active then 'center_activated' else 'center_deactivated' end, v_name);
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

drop function private.is_organizer();

revoke all on function
  private.my_role(), private.my_organization(), private.my_centers(), private.can_manage_event(uuid),
  private.can_take_attendance(uuid), private.active_registrations(uuid), private.log(text, text, uuid, text),
  private.require_admin(), private.describe_access(uuid),
  public.enforce_active_center(), public.log_event_change(),
  public.get_attendance_list(uuid), public.log_download(uuid),
  public.save_access(uuid, text, text, uuid[]), public.set_access_active(uuid, boolean),
  public.authorize_access_link(uuid), public.list_people(),
  public.save_center(uuid, text), public.set_center_active(uuid, boolean)
  from public, anon, authenticated;
grant execute on function
  private.my_role(), private.my_organization(), private.my_centers(), private.can_manage_event(uuid),
  private.active_registrations(uuid),
  public.get_attendance_list(uuid), public.log_download(uuid),
  public.save_access(uuid, text, text, uuid[]), public.set_access_active(uuid, boolean),
  public.authorize_access_link(uuid), public.list_people(),
  public.save_center(uuid, text), public.set_center_active(uuid, boolean)
  to authenticated;
