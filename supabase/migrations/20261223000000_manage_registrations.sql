-- Gestión de inscritos desde el panel: alta manual y corrección de datos.
-- No borra ni modifica datos. register_for_event() conserva su comportamiento y sus permisos:
-- solo se traslada su contenido a private.insert_registration() para compartirlo con el alta manual.

-- Para mostrar en la ficha las demás actividades de la misma persona.
create index registrations_email_idx on public.registrations (email);

-- El bloqueo de la fila del evento pone en cola las peticiones simultáneas,
-- de modo que nunca se supera la capacidad.
create function private.insert_registration(
  p_event_id uuid, p_full_name text, p_email text, p_work_center_id uuid, p_ignore_deadline boolean
)
returns uuid
language plpgsql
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
  elsif not p_ignore_deadline and clock_timestamp() > v_event.registration_deadline then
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

-- Inscripción pública: respeta el plazo.
create or replace function public.register_for_event(
  p_event_id uuid, p_full_name text, p_email text, p_work_center_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  return private.insert_registration(p_event_id, p_full_name, p_email, p_work_center_id, false);
end;
$$;

-- Alta manual: el organizador puede añadir personas fuera de plazo, pero no superar
-- la capacidad ni repetir un correo.
create function public.add_registration(
  p_event_id uuid, p_full_name text, p_email text, p_work_center_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_organizer() then
    raise exception 'NOT_AUTHORIZED';
  end if;
  return private.insert_registration(p_event_id, p_full_name, p_email, p_work_center_id, true);
end;
$$;

-- Corrige el nombre y el centro. El correo no se cambia: identifica a la persona.
create function public.update_registration(p_registration_id uuid, p_full_name text, p_work_center_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name   text := regexp_replace(coalesce(p_full_name, ''), '^\s+|\s+$', '', 'g');
  v_center uuid;
begin
  if not private.is_organizer() then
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
end;
$$;

revoke all on function
  private.insert_registration(uuid, text, text, uuid, boolean),
  public.add_registration(uuid, text, text, uuid),
  public.update_registration(uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.add_registration(uuid, text, text, uuid) to authenticated;
grant execute on function public.update_registration(uuid, text, uuid) to authenticated;
