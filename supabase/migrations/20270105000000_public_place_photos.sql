-- Experiencia inmersiva: las fotos de las instalaciones se ven en la web pública.
--
-- Solo amplía lectura. Una foto es pública mientras la use una actividad visible o una instalación que se ve en el mapa.
-- Al desactivar la instalación, quitarla de la foto del complejo o desactivar su centro, deja de serlo.

create or replace function public.is_public_photo(p_photo_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.events e
      where e.photo_id = p_photo_id and e.status in ('published', 'cancelled') and e.archived_at is null)
    or exists (select 1 from public.place_photos f
      join public.places p on p.id = f.place_id
      join public.centers c on c.id = p.center_id
      where f.photo_id = p_photo_id and p.active and c.active and p.map_x is not null);
$$;

-- Igual que antes, con las fotos en su orden.
drop function public.get_public_places();
create function public.get_public_places()
returns table (
  id uuid, name text, center_id uuid, center_name text, sport_id uuid, sport_name text, icon text, color text, description text,
  map_x real, map_y real, frame_x real, frame_y real, frame_size real, hours json, map_place text, map_target text, closed_until timestamptz,
  photos json
)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.name, p.center_id, c.name, s.id, s.name, s.icon, s.color, p.description,
         p.map_x, p.map_y, p.frame_x, p.frame_y, p.frame_size,
         coalesce((select json_agg(json_build_object('weekday', h.weekday, 'opens', left(h.opens::text, 5), 'closes', left(h.closes::text, 5)) order by h.weekday)
                   from public.place_hours h where h.place_id = p.id), '[]'::json),
         p.map_place, p.map_target,
         (select max(b.ends_at) from public.place_blocks b
          where b.place_id = p.id and b.kind = 'closed' and b.starts_at <= now() and b.ends_at > now()),
         coalesce((select json_agg(json_build_object('id', o.id, 'width', o.width, 'height', o.height, 'alt', f.alt, 'x', f.x, 'y', f.y) order by f.position)
                   from public.place_photos f join public.photos o on o.id = f.photo_id where f.place_id = p.id), '[]'::json)
  from public.places p
  join public.centers c on c.id = p.center_id
  left join public.sports s on s.id = p.sport_id
  where p.active and c.active and p.map_x is not null;
$$;

revoke all on function public.get_public_places() from public, anon, authenticated, service_role, eventflow_app;
grant execute on function public.get_public_places() to anon, authenticated, service_role;
