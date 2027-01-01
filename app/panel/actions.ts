'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireOrganizer } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { CATEGORIES, fromMadrid, LEVELS, type EventValues, type FormState } from '@/lib/event-options';
import { findClashes, isUuid } from '@/lib/events';
import { mailSoon } from '@/lib/mail';
import { findTarget, readPlace } from '@/lib/maps';

const text = (n: number) => `$${n}`;
const optional = (type: string) => (n: number) => `nullif($${n}::text, '')::${type}`;
const date = (n: number) => `nullif($${n}::text, '')::timestamp at time zone 'Europe/Madrid'`;

/** Columna de cada campo del formulario y cómo se escribe su valor en SQL. */
const COLUMNS: Record<keyof EventValues, [column: string, sql: (n: number) => string]> = {
  name: ['name', text], description: ['description', text], category: ['category', text], centerId: ['center_id', text],
  location: ['location', text], contact: ['contact', text], capacity: ['capacity', text],
  startsAt: ['starts_at', date], endsAt: ['ends_at', date],
  registrationOpensAt: ['registration_opens_at', date], registrationDeadline: ['registration_deadline', date],
  sportId: ['sport_id', optional('uuid')], level: ['level', optional('text')], whatToBring: ['what_to_bring', text], rules: ['rules', text],
  photoId: ['photo_id', optional('uuid')], photoAlt: ['photo_alt', optional('text')], photoX: ['photo_x', text], photoY: ['photo_y', text],
  mapPlace: ['map_place', text], mapTarget: ['map_target', optional('text')],
  sendReminder: ['send_reminder', (n) => `$${n}::text = '1'`],
  askReview: ['ask_review', (n) => `$${n}::text = '1'`],
};
const FIELDS = Object.keys(COLUMNS) as (keyof EventValues)[];
const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const NOT_A_MAP = 'Pega un enlace de Google Maps o escribe la dirección.';

function validate(v: EventValues): FormState['errors'] {
  const errors: NonNullable<FormState['errors']> = {};
  const required = (field: 'name' | 'location' | 'contact', max: number, empty: string) => {
    if (!v[field]) errors[field] = empty;
    else if (v[field].length > max) errors[field] = `Usa como máximo ${max} caracteres.`;
  };
  required('name', 150, 'Escribe el nombre del evento.');
  required('location', 200, 'Indica dónde se celebra.');
  required('contact', 200, 'Indica un contacto para los participantes.');
  if (v.description.length > 4000) errors.description = 'Usa como máximo 4000 caracteres.';
  if (!Object.hasOwn(CATEGORIES, v.category)) errors.category = 'Elige una categoría.';
  if (!isUuid(v.centerId)) errors.centerId = 'Elige un centro.';
  for (const field of ['startsAt', 'endsAt', 'registrationDeadline'] as const) {
    if (!DATE.test(v[field])) errors[field] = 'Indica la fecha y la hora.';
  }
  if (v.registrationOpensAt && !DATE.test(v.registrationOpensAt)) errors.registrationOpensAt = 'Indica la fecha y la hora, o déjalo vacío.';
  if (v.sportId && !isUuid(v.sportId)) errors.sportId = 'Elige un deporte de la lista.';
  if (v.level && !Object.hasOwn(LEVELS, v.level)) errors.level = 'Elige un nivel de la lista.';
  for (const field of ['whatToBring', 'rules'] as const) {
    if (v[field].length > 2500) errors[field] = 'Usa como máximo 2500 caracteres.';
  }
  if (v.mapPlace.length > 1000) errors.mapPlace = 'Es demasiado largo. En Google Maps usa Compartir → Copiar enlace.';
  else if (readPlace(v.mapPlace) === 'invalid') errors.mapPlace = NOT_A_MAP;
  if (v.photoId) {
    if (!isUuid(v.photoId) || ![v.photoX, v.photoY].every((n) => /^\d{1,3}$/.test(n) && Number(n) <= 100)) errors.photoId = 'Vuelve a elegir la foto.';
    if (!v.photoAlt) errors.photoAlt = 'Describe la foto en una frase.';
    else if (v.photoAlt.length > 300) errors.photoAlt = 'Usa como máximo 300 caracteres.';
  }
  if (!/^\d{1,5}$/.test(v.capacity) || Number(v.capacity) < 1) errors.capacity = 'Escribe un número entre 1 y 99999.';
  return Object.keys(errors).length ? errors : undefined;
}

// Las reglas de fechas, capacidad y estados viven en la base de datos; aquí solo se traducen.
function explain(error: unknown): FormState {
  const { message = '', constraint = '', code = '' } = error as { message?: string; constraint?: string; code?: string };
  if (constraint === 'events_end_after_start') return { errors: { endsAt: 'El fin debe ser posterior al inicio.' } };
  if (constraint === 'events_deadline_before_start') {
    return { errors: { registrationDeadline: 'La inscripción no puede cerrarse después del inicio.' } };
  }
  if (constraint === 'events_opens_before_deadline') {
    return { errors: { registrationOpensAt: 'La inscripción debe abrirse antes de cerrarse.' } };
  }
  if (message === 'INVALID_SPORT') return { errors: { sportId: 'Este deporte está desactivado. Elige otro.' } };
  if (message === 'INVALID_PHOTO') return { errors: { photoId: 'Esta foto ya no está disponible. Elige otra.' } };
  if (message === 'EVENT_HAS_REGISTRATIONS') return { message: 'No se puede: ya se ha apuntado alguien.' };
  if (message === 'EVENT_NOT_FINISHED') return { message: 'Solo se archivan los eventos pasados o cancelados.' };
  if (message === 'EVENT_NOT_UPCOMING') return { message: 'Solo se destacan actividades publicadas que no han empezado.' };
  if (message === 'EVENT_NOT_FOUND') return { message: 'El evento no existe.' };
  if (message === 'NOT_AUTHORIZED') return { message: 'Solo la administración general puede hacerlo.' };
  if (message === 'EVENT_ARCHIVED') return { message: 'Este evento está archivado. Recupéralo para cambiarlo.' };
  if (constraint === 'events_center_id_fkey') return { errors: { centerId: 'Elige un centro de la lista.' } };
  if (message === 'INVALID_CENTER') return { errors: { centerId: 'Este centro está desactivado. Elige otro.' } };
  if (code === '42501') return { message: 'No tienes permiso para gestionar eventos en ese centro.' };
  if (message === 'CAPACITY_BELOW_REGISTRATIONS') {
    return { errors: { capacity: 'Ya hay más personas inscritas que esa capacidad.' } };
  }
  if (message === 'INVALID_STATUS_TRANSITION') return { message: 'El estado del evento ha cambiado. Recarga la página.' };
  console.error('Error al guardar un evento:', message, code);
  return { message: 'No se ha podido guardar. Inténtalo de nuevo.' };
}

/** Destino de «Cómo llegar». Si el lugar no ha cambiado no se vuelve a preguntar: un fallo de red no debe perderlo. */
async function targetFor(userId: string, id: string | null, place: string) {
  if (!place) return '';
  const saved = id && (await asUser(userId, (c) =>
    c.query('select map_target from public.events where id = $1 and map_place = $2', [id, place]))).rows[0]?.map_target;
  return saved || (await findTarget(place)) || '';
}

/** Comprueba lo que se pega en «Cómo llegar» antes de guardar. */
export async function checkPlace(place: string): Promise<{ error: string } | { target: string | null }> {
  await requireOrganizer();
  if (typeof place !== 'string' || place.length > 1000 || readPlace(place) === 'invalid') return { error: NOT_A_MAP };
  return { target: await findTarget(place) };
}

export async function saveEvent(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const organizer = await requireOrganizer();
  const values = Object.fromEntries(FIELDS.map((f) =>
    [f, String(formData.get(f) ?? '').replace(/\r\n/g, '\n').trim()])) as EventValues;
  if (values.category !== 'deporte') values.sportId = '';
  if (!values.photoId) Object.assign(values, { photoAlt: '', photoX: '50', photoY: '50' });
  const publish = formData.get('intent') === 'publish';
  const errors = validate(values);
  if (errors) return { errors };
  if (id !== null && !isUuid(id)) return { message: 'El evento no existe.' };

  values.mapTarget = await targetFor(organizer.id, id, values.mapPlace);
  const params = [...FIELDS.map((f) => values[f]), publish];
  const columns = FIELDS.map((f) => COLUMNS[f][0]);
  const sql = FIELDS.map((f, i) => COLUMNS[f][1](i + 1));
  const publishing = `$${params.length}::boolean`;
  let newId: string | undefined;
  try {
    const { rows } = await asUser(organizer.id, (c) => id === null
      ? c.query(
        `insert into public.events (${columns.join(', ')}, status)
         values (${sql.join(', ')}, case when ${publishing} then 'published' else 'draft' end) returning id`, params)
      : c.query(
        `update public.events set ${columns.map((column, i) => `${column} = ${sql[i]}`).join(', ')},
           status = case when ${publishing} and status = 'draft' then 'published' else status end
         where id = $${params.length + 1} and status <> 'cancelled' returning id`, [...params, id]));
    if (!rows[0]) return { message: 'El evento ya no existe o está cancelado. Recarga la página.' };
    newId = rows[0].id;
    mailSoon(); // Con más plazas o más plazo, la lista de espera avanza.
  } catch (error) {
    return explain(error);
  }
  revalidatePath('/panel', 'layout');
  if (id === null) redirect(`/panel/eventos/${newId}?aviso=${publish ? 'publicado' : 'creado'}`);
  return { ok: true, published: publish, message: publish ? 'Evento publicado.' : 'Cambios guardados.' };
}

/** Cambia el estado de un evento. La base de datos comprueba el permiso y si el cambio es posible. */
async function change(id: string, set: string, values: string[] = []): Promise<FormState> {
  const organizer = await requireOrganizer();
  if (!isUuid(id)) return { message: 'El evento no existe.' };
  try {
    const { rowCount } = await asUser(organizer.id, (c) => c.query(`update public.events set ${set} where id = $1`, [id, ...values]));
    if (!rowCount) return { message: 'El evento no existe.' };
  } catch (error) {
    return explain(error);
  }
  revalidatePath('/', 'layout'); // También cambia lo que se ve en la web pública.
  return { ok: true };
}

/** Pone una actividad en el espacio grande de la portada, o la quita. Solo la administración general. */
export async function featureEvent(id: string, featured: boolean): Promise<FormState> {
  const organizer = await requireOrganizer();
  if (!isUuid(id) || typeof featured !== 'boolean') return { message: 'El evento no existe.' };
  try {
    await asUser(organizer.id, (c) => c.query('select public.set_featured_event($1, $2)', [id, featured]));
  } catch (error) {
    return explain(error);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** Cancela la actividad y avisa a quien tiene plaza o espera. El motivo sale en el correo tal como se escribe. */
export async function cancelEvent(id: string, reason: string): Promise<FormState> {
  const text = typeof reason === 'string' ? reason.replace(/\s+/g, ' ').trim() : '';
  if (text.length > 500) return { message: 'Usa como máximo 500 letras en el motivo.' };
  const state = await change(id, "status = 'cancelled', cancel_reason = $2", [text]);
  if (state.ok) mailSoon();
  return state;
}
export async function unpublishEvent(id: string) { return change(id, `status = 'draft'`); }
export async function archiveEvent(id: string) { return change(id, 'archived_at = now()'); }
export async function restoreEvent(id: string) { return change(id, 'archived_at = null'); }

/** Crea un borrador igual, sin inscritos. Las demás fechas se mueven lo mismo que el inicio, en hora de Madrid. */
export async function duplicateEvent(id: string, startsAt: string): Promise<FormState> {
  const organizer = await requireOrganizer();
  if (!isUuid(id)) return { message: 'El evento no existe.' };
  if (typeof startsAt !== 'string' || !DATE.test(startsAt)) return { message: 'Indica la fecha y la hora de inicio.' };
  const madrid = (column: string) => `e.${column} at time zone 'Europe/Madrid'`;
  const moved = (column: string) => `(${madrid(column)} + ($2::timestamp - ${madrid('starts_at')})) at time zone 'Europe/Madrid'`;
  let newId: string;
  try {
    const { rows } = await asUser(organizer.id, (c) => c.query(
      `insert into public.events (name, description, category, center_id, location, contact, capacity, level, what_to_bring, rules,
         photo_id, photo_alt, photo_x, photo_y, map_place, map_target, send_reminder, ask_review, sport_id, starts_at, ends_at, registration_opens_at, registration_deadline, status)
       select e.name, e.description, e.category, e.center_id, e.location, e.contact, e.capacity, e.level, e.what_to_bring, e.rules,
         e.photo_id, e.photo_alt, e.photo_x, e.photo_y, e.map_place, e.map_target, e.send_reminder, e.ask_review, (select s.id from public.sports s where s.id = e.sport_id and s.active),
         ${moved('starts_at')}, ${moved('ends_at')}, ${moved('registration_opens_at')}, ${moved('registration_deadline')}, 'draft'
       from public.events e where e.id = $1 and private.can_manage_event(e.id) returning id`, [id, startsAt]));
    if (!rows[0]) return { message: 'El evento no existe.' };
    newId = rows[0].id;
  } catch (error) {
    const { errors, message } = explain(error);
    return { message: message ?? Object.values(errors ?? {})[0] };
  }
  revalidatePath('/panel', 'layout');
  redirect(`/panel/eventos/${newId}?aviso=duplicado`);
}

/**
 * Cambia el inicio y mueve lo mismo el fin y las fechas de inscripción, en hora de Madrid. Nadie pierde su plaza:
 * la base de datos deja un correo por cada persona apuntada o en espera.
 */
export async function moveEvent(id: string, startsAt: string): Promise<FormState> {
  const organizer = await requireOrganizer();
  if (!isUuid(id)) return { message: 'El evento no existe.' };
  const start = typeof startsAt === 'string' && DATE.test(startsAt) ? fromMadrid(startsAt) : null;
  if (!start) return { message: 'Indica el día y la hora.' };
  if (start.getTime() <= Date.now()) return { message: 'Elige un momento que no haya pasado.' };
  const moved = (column: string) => `((${column} at time zone 'Europe/Madrid') + ($2::timestamp - (starts_at at time zone 'Europe/Madrid'))) at time zone 'Europe/Madrid'`;
  try {
    const { rowCount } = await asUser(organizer.id, (c) => c.query(
      `update public.events set ${['starts_at', 'ends_at', 'registration_opens_at', 'registration_deadline'].map((column) => `${column} = ${moved(column)}`).join(', ')}
       where id = $1 and archived_at is null and (status = 'draft' or (status = 'published' and starts_at > now()))`, [id, startsAt]));
    if (!rowCount) return { message: 'Este evento ya no se puede mover. Recarga la página.' };
  } catch (error) {
    const { errors, message } = explain(error);
    return { message: message ?? Object.values(errors ?? {})[0] };
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** Otros eventos del centro en el mismo lugar y a la vez. Solo sirve para avisar. */
export async function checkClashes(centerId: string, location: string, startsAt: string, endsAt: string, except: string | null) {
  const organizer = await requireOrganizer();
  const [start, end] = [startsAt, endsAt].map((d) => (typeof d === 'string' && DATE.test(d) ? fromMadrid(d) : null));
  if (!isUuid(centerId) || typeof location !== 'string' || !location.trim() || location.length > 200 || !start || !end || end <= start) return [];
  return findClashes(organizer.id, centerId, location, start, end, isUuid(except) ? except : null);
}

export async function deleteDraft(id: string): Promise<FormState> {
  const organizer = await requireOrganizer();
  if (!isUuid(id)) return { message: 'El evento no existe.' };
  const { rowCount } = await asUser(organizer.id, (c) => c.query('delete from public.events where id = $1', [id]));
  if (!rowCount) return { message: 'Solo se pueden eliminar borradores. Recarga la página.' };
  revalidatePath('/panel', 'layout');
  redirect('/panel/eventos?aviso=eliminado');
}
