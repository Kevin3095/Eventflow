-- Bloque 9: calendario del panel. Aviso a quien está apuntado cuando cambia una actividad y
-- coincidencias de lugar y hora. No modifica ni borra ninguna inscripción.

-- ---------------------------------------------------------------------------
-- Correo «ha cambiado la actividad»
-- ---------------------------------------------------------------------------

alter table private.emails drop constraint emails_kind_check;
alter table private.emails
  add constraint emails_kind_check check (kind in ('confirmed', 'waiting', 'promoted', 'released', 'changed', 'access', 'reset')),
  -- Lo que la persona sabía hasta ahora: fechas, lugar y centro.
  add column before jsonb,
  add constraint emails_before check ((kind = 'changed') = (before is not null));

create function private.event_facts(e public.events) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('startsAt', e.starts_at, 'endsAt', e.ends_at, 'location', e.location,
    'centerId', e.center_id, 'centerName', (select c.name from public.centers c where c.id = e.center_id));
$$;

-- Espera cinco minutos: si se corrige antes, sale un solo correo con el dato final; si todo vuelve a
-- como estaba, ninguno.
create function public.queue_event_change_email() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := private.event_facts(old);
  v_new jsonb := private.event_facts(new);
begin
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
create trigger events_change_email after update of starts_at, ends_at, location, center_id on public.events
  for each row execute function public.queue_event_change_email();

-- Igual que antes, con los datos del cambio.
drop function private.claim_emails(integer);
create function private.claim_emails(p_daily_limit integer)
returns table (id bigint, kind text, recipient text, full_name text, event_name text, starts_at timestamptz,
               ends_at timestamptz, location text, contact text, place integer, user_id uuid, role text, centers text[],
               before jsonb, now_facts jsonb)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_left integer;
begin
  delete from private.emails m using public.registrations r, public.events e
  where m.registration_id = r.id and e.id = r.event_id and m.sent_at is null
    and (r.erased_at is not null or e.status <> 'published' or e.starts_at <= now()
         or case m.kind when 'waiting' then r.status <> 'waiting' when 'released' then r.status <> 'cancelled'
                        when 'changed' then r.status = 'cancelled' else r.status <> 'active' end);
  delete from private.emails m using public.organizers o
  where m.user_id = o.id and m.sent_at is null and not o.active;

  select p_daily_limit - count(*) into v_left from private.emails m
  where m.sent_at >= date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';

  return query
    with picked as (
      select m.id from private.emails m
      where m.sent_at is null and m.attempts < 3 and m.next_attempt_at <= now()
      order by m.id limit greatest(least(v_left, 10), 0) for update skip locked
    ), taken as (
      update private.emails m set attempts = m.attempts + 1,
        next_attempt_at = now() + case m.attempts when 1 then interval '10 minutes' else interval '1 minute' end
      from picked p where m.id = p.id returning m.*
    )
    select t.id, t.kind, coalesce(r.email, u.email), coalesce(r.full_name, o.full_name),
           e.name, e.starts_at, e.ends_at, e.location, e.contact,
           case when r.status = 'waiting' then (
             select count(*)::integer + 1 from public.registrations w
             where w.event_id = r.event_id and w.status = 'waiting' and (w.created_at, w.id) < (r.created_at, r.id)) end,
           t.user_id, o.role,
           array(select c.name from public.organizer_centers oc join public.centers c on c.id = oc.center_id
                 where oc.organizer_id = o.id order by c.name),
           t.before, case when t.kind = 'changed' then private.event_facts(e) end
    from taken t
    left join public.registrations r on r.id = t.registration_id
    left join public.events e on e.id = r.event_id
    left join accounts.users u on u.id = t.user_id
    left join public.organizers o on o.id = t.user_id
    order by t.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Coincidencias: mismo centro, mismo lugar y a la vez. Solo avisan, no impiden guardar.
-- ---------------------------------------------------------------------------

create function private.same_place(p_text text) returns text
language sql immutable set search_path = ''
as $$ select translate(lower(regexp_replace(btrim(p_text), '\s+', ' ', 'g')), 'áéíóúü', 'aeiouu') $$;

-- Un borrador ajeno no se descubre: solo se cuentan los propios y lo que ya es público.
create function public.find_clashes(p_center_id uuid, p_location text, p_starts_at timestamptz, p_ends_at timestamptz, p_except uuid)
returns table (id uuid, name text, status text, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.name, e.status, e.starts_at, e.ends_at from public.events e
  where private.my_role() in ('admin', 'manager', 'organizer')
    and p_center_id in (select private.my_centers()) and e.center_id = p_center_id
    and e.id is distinct from p_except and e.archived_at is null
    and e.starts_at < p_ends_at and e.ends_at > p_starts_at and e.ends_at > now()
    and private.same_place(e.location) = private.same_place(p_location)
    and (e.status = 'published' or (e.status = 'draft' and private.can_manage_event(e.id)))
  order by e.starts_at, e.name;
$$;

revoke all on function private.event_facts(public.events), public.queue_event_change_email(), private.claim_emails(integer),
  private.same_place(text), public.find_clashes(uuid, text, timestamptz, timestamptz, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.find_clashes(uuid, text, timestamptz, timestamptz, uuid) to authenticated;
grant execute on function private.claim_emails(integer) to eventflow_app;
