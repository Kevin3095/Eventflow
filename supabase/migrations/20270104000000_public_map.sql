-- Experiencia inmersiva: el mapa de la web pública.
--
-- Solo añade lectura. La web puede ver las instalaciones activas que están colocadas en la foto, de centros activos.
-- No se dice por qué está cerrada una instalación, qué aforo interno tiene ni quién la reserva.

create function public.get_public_places()
returns table (
  id uuid, name text, center_id uuid, center_name text, sport_id uuid, sport_name text, icon text, color text, description text,
  map_x real, map_y real, frame_x real, frame_y real, frame_size real, hours json, map_place text, map_target text, closed_until timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.name, p.center_id, c.name, s.id, s.name, s.icon, s.color, p.description,
         p.map_x, p.map_y, p.frame_x, p.frame_y, p.frame_size,
         coalesce((select json_agg(json_build_object('weekday', h.weekday, 'opens', left(h.opens::text, 5), 'closes', left(h.closes::text, 5)) order by h.weekday)
                   from public.place_hours h where h.place_id = p.id), '[]'::json),
         p.map_place, p.map_target,
         (select max(b.ends_at) from public.place_blocks b
          where b.place_id = p.id and b.kind = 'closed' and b.starts_at <= now() and b.ends_at > now())
  from public.places p
  join public.centers c on c.id = p.center_id
  left join public.sports s on s.id = p.sport_id
  where p.active and c.active and p.map_x is not null;
$$;

-- Igual que antes, con la instalación en la que se hace.
drop function public.get_public_events();
create function public.get_public_events()
returns table (
  id uuid, name text, description text, category text, center_id uuid, center_name text,
  location text, contact text, starts_at timestamptz, ends_at timestamptz,
  registration_deadline timestamptz, capacity integer, available_spots integer, status text,
  sport_id uuid, sport_name text, level text, what_to_bring text, rules text,
  registration_opens_at timestamptz, photo json, map_place text, map_target text, featured boolean, waiting integer,
  series_id uuid, series_frequency text, series_weekdays smallint[], place_id uuid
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
         private.waiting_registrations(e.id), r.id, r.frequency, r.weekdays, e.place_id
  from public.events e
  join public.centers c on c.id = e.center_id
  left join public.organizations o on o.id = c.organization_id and o.featured_event_id = e.id
  left join public.sports s on s.id = e.sport_id
  left join public.photos p on p.id = e.photo_id
  left join public.series r on r.id = e.series_id
  where e.status in ('published', 'cancelled') and e.archived_at is null;
$$;

revoke all on function public.get_public_places(), public.get_public_events() from public, anon, authenticated, service_role, eventflow_app;
grant execute on function public.get_public_places(), public.get_public_events() to anon, authenticated, service_role;
