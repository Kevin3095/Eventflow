'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireOrganizer } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { CATEGORIES, type EventValues, type FormState } from '@/lib/event-options';
import { isUuid } from '@/lib/events';

const FIELDS: (keyof EventValues)[] = [
  'name', 'description', 'category', 'centerId', 'location', 'contact',
  'startsAt', 'endsAt', 'registrationDeadline', 'capacity',
];

function validate(v: EventValues): FormState['errors'] {
  const errors: NonNullable<FormState['errors']> = {};
  const text = (field: 'name' | 'location' | 'contact', max: number, empty: string) => {
    if (!v[field]) errors[field] = empty;
    else if (v[field].length > max) errors[field] = `Usa como máximo ${max} caracteres.`;
  };
  text('name', 150, 'Escribe el nombre del evento.');
  text('location', 200, 'Indica dónde se celebra.');
  text('contact', 200, 'Indica un contacto para los participantes.');
  if (v.description.length > 4000) errors.description = 'Usa como máximo 4000 caracteres.';
  if (!Object.hasOwn(CATEGORIES, v.category)) errors.category = 'Elige una categoría.';
  if (!isUuid(v.centerId)) errors.centerId = 'Elige un centro.';
  for (const field of ['startsAt', 'endsAt', 'registrationDeadline'] as const) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v[field])) errors[field] = 'Indica la fecha y la hora.';
  }
  if (!/^\d{1,5}$/.test(v.capacity) || Number(v.capacity) < 1) errors.capacity = 'Escribe un número entre 1 y 99999.';
  return Object.keys(errors).length ? errors : undefined;
}

// Las reglas de fechas, capacidad y estados viven en la base de datos; aquí solo se traducen.
function explain(error: unknown): FormState {
  const { message = '', constraint = '', code = '' } = error as { message?: string; constraint?: string; code?: string };
  if (constraint === 'events_end_after_start') return { errors: { endsAt: 'El fin debe ser posterior al inicio.' } };
  if (constraint === 'events_deadline_before_start') {
    return { errors: { registrationDeadline: 'El límite de inscripción no puede ser posterior al inicio.' } };
  }
  if (constraint === 'events_center_id_fkey') return { errors: { centerId: 'Elige un centro de la lista.' } };
  if (message === 'INVALID_CENTER') return { errors: { centerId: 'Este centro está desactivado. Elige otro.' } };
  if (code === '42501') return { message: 'No tienes permiso para gestionar eventos en ese centro.' };
  if (message === 'CAPACITY_BELOW_REGISTRATIONS') {
    return { errors: { capacity: 'Ya hay más personas inscritas que esa capacidad.' } };
  }
  if (message === 'INVALID_STATUS_TRANSITION') return { message: 'El estado del evento ha cambiado. Recarga la página.' };
  console.error(error);
  return { message: 'No se ha podido guardar. Inténtalo de nuevo.' };
}

export async function saveEvent(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const organizer = await requireOrganizer();
  const values = Object.fromEntries(FIELDS.map((f) =>
    [f, String(formData.get(f) ?? '').replace(/\r\n/g, '\n').trim()])) as EventValues;
  const publish = formData.get('intent') === 'publish';
  const errors = validate(values);
  if (errors) return { errors };
  if (id !== null && !isUuid(id)) return { message: 'El evento no existe.' };

  const params = [...FIELDS.map((f) => values[f]), publish];
  let newId: string | undefined;
  try {
    const { rows } = await asUser(organizer.id, (c) => id === null
      ? c.query(
        `insert into public.events (name, description, category, center_id, location, contact,
           starts_at, ends_at, registration_deadline, capacity, status)
         values ($1, $2, $3, $4, $5, $6, $7::timestamp at time zone 'Europe/Madrid',
           $8::timestamp at time zone 'Europe/Madrid', $9::timestamp at time zone 'Europe/Madrid', $10,
           case when $11::boolean then 'published' else 'draft' end)
         returning id`, params)
      : c.query(
        `update public.events set name = $1, description = $2, category = $3, center_id = $4, location = $5,
           contact = $6, starts_at = $7::timestamp at time zone 'Europe/Madrid',
           ends_at = $8::timestamp at time zone 'Europe/Madrid',
           registration_deadline = $9::timestamp at time zone 'Europe/Madrid', capacity = $10,
           status = case when $11::boolean and status = 'draft' then 'published' else status end
         where id = $12 and status <> 'cancelled' returning id`, [...params, id]));
    if (!rows[0]) return { message: 'El evento ya no existe o está cancelado. Recarga la página.' };
    newId = rows[0].id;
  } catch (error) {
    return explain(error);
  }
  revalidatePath('/panel', 'layout');
  if (id === null) redirect(`/panel/eventos/${newId}?aviso=creado`);
  return { ok: true, message: publish ? 'Evento publicado.' : 'Cambios guardados.' };
}

export async function cancelEvent(id: string): Promise<FormState> {
  const organizer = await requireOrganizer();
  if (!isUuid(id)) return { message: 'El evento no existe.' };
  try {
    const { rowCount } = await asUser(organizer.id, (c) =>
      c.query(`update public.events set status = 'cancelled' where id = $1`, [id]));
    if (!rowCount) return { message: 'El evento no existe.' };
  } catch (error) {
    return explain(error);
  }
  revalidatePath('/panel', 'layout');
  return { ok: true };
}

export async function deleteDraft(id: string): Promise<FormState> {
  const organizer = await requireOrganizer();
  if (!isUuid(id)) return { message: 'El evento no existe.' };
  const { rowCount } = await asUser(organizer.id, (c) => c.query('delete from public.events where id = $1', [id]));
  if (!rowCount) return { message: 'Solo se pueden eliminar borradores. Recarga la página.' };
  revalidatePath('/panel', 'layout');
  redirect('/panel/eventos?aviso=eliminado');
}
