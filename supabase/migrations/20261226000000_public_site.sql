-- Web pública completa: actividad destacada en la portada y cómo llegar.
--
-- No borra ni cambia datos: lo nuevo es opcional y los eventos existentes quedan igual.

alter table public.events
  -- Lo que escribe quien organiza: un enlace de Google Maps o una dirección.
  add column map_place  text not null default '' check (char_length(map_place) <= 1000),
  -- Destino que entienden todas las aplicaciones: «40.54,-3.62» o una dirección. Nulo si del enlace no se pudo sacar.
  add column map_target text check (char_length(map_target) between 1 and 300),
  add constraint events_map_target check (map_target is null or map_place <> '');

-- Una sola columna: así no puede haber dos destacadas.
alter table public.organizations
  add column featured_event_id uuid references public.events (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Actividad destacada: solo la administración general
-- ---------------------------------------------------------------------------

create function public.set_featured_event(p_event_id uuid, p_featured boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_org   uuid := private.require_admin();
  v_event public.events%rowtype;
begin
  select e.* into v_event from public.events e join public.centers c on c.id = e.center_id
  where e.id = p_event_id and c.organization_id = v_org;
  if not found then
    raise exception 'EVENT_NOT_FOUND';
  end if;
  if p_featured then
    if v_event.status <> 'published' or v_event.archived_at is not null or v_event.starts_at <= now() then
      raise exception 'EVENT_NOT_UPCOMING';
    end if;
    update public.organizations set featured_event_id = p_event_id
    where id = v_org and featured_event_id is distinct from p_event_id;
  else
    update public.organizations set featured_event_id = null where id = v_org and featured_event_id = p_event_id;
  end if;
  if found then
    perform private.log(case when p_featured then 'event_featured' else 'event_unfeatured' end, v_event.name, p_event_id);
  end if;
end;
$$;

-- La que ocupa ahora la portada. Deja de contar en cuanto empieza, se cancela o se archiva.
create function public.get_featured_event() returns table (id uuid, name text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_org uuid := private.require_admin();
begin
  return query select e.id, e.name from public.organizations o join public.events e on e.id = o.featured_event_id
    where o.id = v_org and e.status = 'published' and e.archived_at is null and e.starts_at > now();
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
  registration_opens_at timestamptz, photo json, map_place text, map_target text, featured boolean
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
         o.featured_event_id is not null and e.status = 'published' and e.starts_at > now()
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

grant insert (map_place, map_target), update (map_place, map_target) on public.events to authenticated;

revoke all on function public.get_public_events(), public.set_featured_event(uuid, boolean), public.get_featured_event()
  from public, anon, authenticated;
grant execute on function public.get_public_events() to anon, authenticated, service_role;
grant execute on function public.set_featured_event(uuid, boolean), public.get_featured_event() to authenticated;
