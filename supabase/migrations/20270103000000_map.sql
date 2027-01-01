-- Experiencia inmersiva: cómo se ve cada deporte y qué hay, cuándo abre y dónde está cada instalación en la foto del complejo.
--
-- Solo añade. Los deportes e instalaciones que ya existían siguen igual: reciben un icono y un color, y no están colocadas.
-- Hay una sola foto, común a todos los centros. Si algún día hay varias, cada instalación indicará la suya.

-- ---------------------------------------------------------------------------
-- Datos
-- ---------------------------------------------------------------------------

alter table public.sports
  add column description text not null default '' check (char_length(description) <= 500),
  -- Nombre en el catálogo de lib/sport-options.ts.
  add column icon        text not null default 'trofeo' check (icon ~ '^[a-z]{1,30}$'),
  add column color       text not null default '#9fb4c8' check (color ~ '^#[0-9a-f]{6}$'),
  -- Tipo que se propone al crear una instalación de este deporte.
  add column place_kind  text not null default 'pista' check (place_kind in ('pista', 'campo', 'pabellon', 'sala', 'otro')),
  add column photo_id    uuid references public.photos (id),
  add column photo_alt   text check (char_length(photo_alt) <= 300),
  add column photo_x     smallint not null default 50 check (photo_x between 0 and 100),
  add column photo_y     smallint not null default 50 check (photo_y between 0 and 100),
  add constraint sports_photo_alt check (photo_id is null or coalesce(btrim(photo_alt), '') <> '');
create index sports_photo_idx on public.sports (photo_id) where photo_id is not null;

insert into public.sports (organization_id, name)
select o.id, 'Vóley playa' from public.organizations o
on conflict do nothing;
update public.sports s set icon = v.icon, color = v.color, place_kind = v.kind
from (values
  ('bádminton',   'badminton',   '#5fd4c4', 'pista'),
  ('baloncesto',  'baloncesto',  '#ff8a5c', 'pista'),
  ('bicicleta',   'bicicleta',   '#ffe45c', 'otro'),
  ('fútbol',      'futbol',      '#7be26b', 'campo'),
  ('pádel',       'padel',       '#4da3ff', 'pista'),
  ('senderismo',  'senderismo',  '#d9b38c', 'otro'),
  ('voleibol',    'voleibol',    '#c9a2ff', 'pista'),
  ('vóley playa', 'voleibol',    '#ffc56b', 'pista')
) as v (name, icon, color, kind)
where lower(s.name) = v.name;

alter table public.places
  add column sport_id    uuid references public.sports (id),
  add column description text not null default '' check (char_length(description) <= 1000),
  -- Sitio en la foto, de 0 a 1 desde la esquina superior izquierda. Así no depende del tamaño con que se vea.
  add column map_x       real check (map_x between 0 and 1),
  add column map_y       real check (map_y between 0 and 1),
  -- Lo que enfoca la cámara al visitarla: centro y ancho, en la misma medida. El alto va en proporción.
  add column frame_x     real check (frame_x between 0 and 1),
  add column frame_y     real check (frame_y between 0 and 1),
  add column frame_size  real check (frame_size between 0.1 and 1),
  add constraint places_position check (num_nulls(map_x, map_y, frame_x, frame_y, frame_size) in (0, 5));
create index places_sport_idx on public.places (sport_id) where sport_id is not null;

-- Horario habitual. Solo informa: una actividad fuera de él avisa, pero se puede crear. Un día sin fila está cerrado;
-- una instalación sin ninguna fila no lo ha indicado.
create table public.place_hours (
  place_id uuid not null references public.places (id) on delete cascade,
  weekday  smallint not null check (weekday between 1 and 7), -- 1 es lunes.
  opens    time not null,
  closes   time not null check (closes > opens), -- '24:00' si cierra a medianoche.
  primary key (place_id, weekday)
);

create table public.place_photos (
  place_id uuid not null references public.places (id) on delete cascade,
  position smallint not null check (position between 1 and 6),
  photo_id uuid not null references public.photos (id),
  alt      text not null check (char_length(btrim(alt)) between 1 and 300),
  x        smallint not null check (x between 0 and 100),
  y        smallint not null check (y between 0 and 100),
  primary key (place_id, position),
  unique (place_id, photo_id)
);
create index place_photos_photo_idx on public.place_photos (photo_id);

-- ---------------------------------------------------------------------------
-- Gestión
-- ---------------------------------------------------------------------------

-- Las dos funciones de antes, que ahora devuelven cuál se ha guardado para completarla en la misma orden.
drop function public.save_sport(uuid, text);
create function public.save_sport(p_sport_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_org  uuid := private.require_admin();
  v_name text := regexp_replace(coalesce(p_name, ''), '^\s+|\s+$', '', 'g');
  v_id   uuid := p_sport_id;
begin
  if char_length(v_name) not between 1 and 60 then
    raise exception 'INVALID_DATA';
  end if;
  if p_sport_id is null then
    insert into public.sports (organization_id, name) values (v_org, v_name) returning id into v_id;
    perform private.log('sport_created', v_name);
  else
    update public.sports set name = v_name where id = p_sport_id and organization_id = v_org;
    if not found then
      raise exception 'INVALID_SPORT';
    end if;
    perform private.log('sport_renamed', v_name);
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'SPORT_EXISTS';
end;
$$;

drop function public.save_place(uuid, uuid, text, text, integer, text, text, boolean);
create function public.save_place(p_place_id uuid, p_center_id uuid, p_name text, p_kind text, p_capacity integer,
  p_map_place text, p_map_target text, p_shared boolean)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_place public.places%rowtype;
  v_name  text := regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g');
  v_id    uuid := p_place_id;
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
    values (p_center_id, v_name, p_kind, p_capacity, coalesce(p_map_place, ''), nullif(p_map_target, ''), p_shared)
    returning id into v_id;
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
  return v_id;
exception when unique_violation then
  raise exception 'PLACE_EXISTS';
end;
$$;

-- Una foto de la misma organización que ha subido quien guarda. Las que ya estaban puestas se conservan.
create function private.is_own_photo(p_photo_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.photos p
    where p.id = p_photo_id and p.created_by = auth.uid() and p.organization_id = private.my_organization());
$$;

create function public.save_sport_details(p_sport_id uuid, p_description text, p_icon text, p_color text, p_place_kind text,
  p_photo_id uuid, p_photo_alt text, p_photo_x integer, p_photo_y integer)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_org   uuid := private.require_admin();
  v_sport public.sports%rowtype;
begin
  select * into v_sport from public.sports s where s.id = p_sport_id and s.organization_id = v_org for no key update;
  if not found then
    raise exception 'INVALID_SPORT';
  elsif p_photo_id is not null and p_photo_id is distinct from v_sport.photo_id and not private.is_own_photo(p_photo_id) then
    raise exception 'INVALID_PHOTO';
  end if;
  update public.sports set description = btrim(coalesce(p_description, '')), icon = p_icon, color = p_color, place_kind = p_place_kind,
    photo_id = p_photo_id, photo_alt = case when p_photo_id is not null then btrim(p_photo_alt) end,
    photo_x = coalesce(p_photo_x, 50), photo_y = coalesce(p_photo_y, 50)
  where id = p_sport_id;
  return p_sport_id;
exception when check_violation or not_null_violation then
  raise exception 'INVALID_DATA';
end;
$$;

-- `p_hours`: [{ "weekday": 1, "opens": "09:00", "closes": "21:00" }]. `p_photos`: [{ "id", "alt", "x", "y" }], en orden.
create function public.save_place_details(p_place_id uuid, p_sport_id uuid, p_description text,
  p_map_x real, p_map_y real, p_frame_x real, p_frame_y real, p_frame_size real, p_hours jsonb, p_photos jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_place public.places%rowtype := private.lock_place(p_place_id);
begin
  -- Un deporte desactivado solo lo conserva quien ya lo tenía.
  if p_sport_id is not null and p_sport_id is distinct from v_place.sport_id and not exists (
       select 1 from public.sports s where s.id = p_sport_id and s.active and s.organization_id = private.my_organization()) then
    raise exception 'INVALID_SPORT';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_photos) as n (id uuid)
             where not coalesce(private.is_own_photo(n.id), false)
               and not exists (select 1 from public.place_photos f where f.place_id = p_place_id and f.photo_id = n.id)) then
    raise exception 'INVALID_PHOTO';
  end if;
  update public.places set sport_id = p_sport_id, description = btrim(coalesce(p_description, '')),
    map_x = p_map_x, map_y = p_map_y, frame_x = p_frame_x, frame_y = p_frame_y, frame_size = p_frame_size
  where id = p_place_id;
  delete from public.place_hours where place_id = p_place_id;
  insert into public.place_hours (place_id, weekday, opens, closes)
  select p_place_id, h.weekday, h.opens, h.closes from jsonb_to_recordset(p_hours) as h (weekday smallint, opens time, closes time);
  delete from public.place_photos where place_id = p_place_id;
  insert into public.place_photos (place_id, position, photo_id, alt, x, y)
  select p_place_id, f.n, (f.item->>'id')::uuid, btrim(f.item->>'alt'), (f.item->>'x')::smallint, (f.item->>'y')::smallint
  from jsonb_array_elements(p_photos) with ordinality as f (item, n);
  return p_place_id;
exception when check_violation or not_null_violation or unique_violation then
  raise exception 'INVALID_DATA';
end;
$$;

-- Las fotos de deportes e instalaciones también se usan.
create or replace function public.delete_unused_photos() returns setof uuid
language sql security definer set search_path = ''
as $$
  delete from public.photos p
  where p.organization_id = private.my_organization() and p.created_at < now() - interval '1 day'
    and not exists (select 1 from public.events e where e.photo_id = p.id)
    and not exists (select 1 from public.sports s where s.photo_id = p.id)
    and not exists (select 1 from public.place_photos f where f.photo_id = p.id)
  returning p.id;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

revoke all on public.place_hours, public.place_photos from public, anon, authenticated, service_role;
alter table public.place_hours enable row level security;
alter table public.place_photos enable row level security;
grant select on public.place_hours, public.place_photos to authenticated;
-- La consulta a places aplica sus propias políticas.
create policy "Horario de las instalaciones que se ven" on public.place_hours
  for select to authenticated using (place_id in (select p.id from public.places p));
create policy "Fotos de las instalaciones que se ven" on public.place_photos
  for select to authenticated using (place_id in (select p.id from public.places p));
-- Siguen sin ser públicas: la web aún no las enseña.
create policy "Fotos de los deportes y de las instalaciones que se ven" on public.photos
  for select to authenticated using (organization_id = (select private.my_organization())
    and (exists (select 1 from public.sports s where s.photo_id = photos.id)
      or exists (select 1 from public.place_photos f where f.photo_id = photos.id)));

revoke all on function public.save_sport(uuid, text), public.save_place(uuid, uuid, text, text, integer, text, text, boolean),
  public.save_sport_details(uuid, text, text, text, text, uuid, text, integer, integer),
  public.save_place_details(uuid, uuid, text, real, real, real, real, real, jsonb, jsonb), private.is_own_photo(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.save_sport(uuid, text), public.save_place(uuid, uuid, text, text, integer, text, text, boolean),
  public.save_sport_details(uuid, text, text, text, text, uuid, text, integer, integer),
  public.save_place_details(uuid, uuid, text, real, real, real, real, real, jsonb, jsonb) to authenticated;
