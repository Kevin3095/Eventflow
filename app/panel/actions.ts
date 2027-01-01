'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireOrganizer } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { CATEGORIES, formatMoment, fromMadrid, LEVELS, type EventValues, type FormState } from '@/lib/event-options';
import { findClashes, getEvent, isUuid, LATER } from '@/lib/events';
import { mailSoon } from '@/lib/mail';
import { findTarget, readPlace } from '@/lib/maps';
import { CLOSES_HOURS, countDates, isFrequency, minutesBetween, OPENINGS, repeatDays, shiftLocal, type Rule } from '@/lib/repeat';
import { logSeries, together, updateLater } from '@/lib/series';

const text = (n: number) => `$${n}`;
const optional = (type: string) => (n: number) => `nullif($${n}::text, '')::${type}`;
const date = (n: number) => `nullif($${n}::text, '')::timestamp at time zone 'Europe/Madrid'`;

/** Columna de cada campo del formulario y cómo se escribe su valor en SQL. */
const COLUMNS: Record<keyof EventValues, [column: string, sql: (n: number) => string]> = {
  name: ['name', text], description: ['description', text], category: ['category', text], centerId: ['center_id', text],
  placeId: ['place_id', optional('uuid')], location: ['location', text], contact: ['contact', text], capacity: ['capacity', text],
  startsAt: ['starts_at', date], endsAt: ['ends_at', date],
  registrationOpensAt: ['registration_opens_at', date], registrationDeadline: ['registration_deadline', date],
  sportId: ['sport_id', optional('uuid')], level: ['level', optional('text')], whatToBring: ['what_to_bring', text], rules: ['rules', text],
  photoId: ['photo_id', optional('uuid')], photoAlt: ['photo_alt', optional('text')], photoX: ['photo_x', text], photoY: ['photo_y', text],
  mapPlace: ['map_place', text], mapTarget: ['map_target', optional('text')],
  sendReminder: ['send_reminder', (n) => `$${n}::text = '1'`],
  askReview: ['ask_review', (n) => `$${n}::text = '1'`],
};
const FIELDS = Object.keys(COLUMNS) as (keyof EventValues)[];
/** Seis meses a diario. Con más, la regla está mal. */
const MOST_DATES = 190;
const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const NOT_A_MAP = 'Pega un enlace de Google Maps o escribe la dirección.';

function validate(v: EventValues): FormState['errors'] {
  const errors: NonNullable<FormState['errors']> = {};
  const required = (field: 'name' | 'location' | 'contact', max: number, empty: string) => {
    if (!v[field]) errors[field] = empty;
    else if (v[field].length > max) errors[field] = `Usa como máximo ${max} caracteres.`;
  };
  required('name', 150, 'Escribe el nombre del evento.');
  if (v.placeId && !isUuid(v.placeId)) errors.placeId = 'Elige una instalación de la lista.';
  if (!v.placeId) required('location', 200, 'Indica dónde se celebra.');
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

const TAKEN: Record<string, string> = {
  PLACE_BUSY: 'La instalación ya está ocupada', PLACE_CLOSED: 'La instalación está cerrada', PLACE_RESERVED: 'La instalación está reservada',
};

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
  const at = fromMadrid((error as { detail?: string }).detail ?? '');
  if (Object.hasOwn(TAKEN, message)) return { message: `${TAKEN[message]}${at ? ` el ${formatMoment(at)}` : ' a esa hora'}. Elige otra hora u otro lugar, o déjala en borrador.` };
  if (message === 'INVALID_PLACE') return { errors: { placeId: 'Esta instalación está desactivada o es de otro centro. Elige otra.' } };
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

/** Días elegidos en el formulario, siempre que los dé su propia regla. */
function readRepeat(formData: FormData, startsAt: string): { rule: Rule; days: string[]; opensBefore: number } | string {
  const frequency = formData.get('frequency');
  const weekdays = formData.getAll('weekdays').map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7);
  const until = String(formData.get('until') ?? '');
  const opensBefore = Number(formData.get('opens'));
  if (!isFrequency(frequency) || !weekdays.length || !DATE.test(startsAt) || !DATE.test(`${until}T00:00`) || !Object.hasOwn(OPENINGS, opensBefore)) return 'Revisa cada cuánto se repite, qué días y hasta cuándo.';
  const rule = { frequency, weekdays };
  const chosen = new Set(formData.getAll('days').map(String));
  const days = repeatDays(rule, startsAt.slice(0, 10), until).filter((day) => chosen.has(day));
  return !days.length || days.length > MOST_DATES ? 'Deja marcada al menos una fecha.' : { rule, days, opensBefore };
}

/** Una actividad por fecha, todas o ninguna. Devuelve la serie. */
async function createSeries(userId: string, values: EventValues, { rule, days, opensBefore }: Exclude<ReturnType<typeof readRepeat>, string>, publish: boolean) {
  const fields = FIELDS.filter((f) => f !== 'registrationOpensAt' && f !== 'registrationDeadline');
  const length = minutesBetween(values.startsAt, values.endsAt);
  return together(userId, async (c) => {
    const { rows: [series] } = await c.query('insert into public.series (center_id, frequency, weekdays, opens_before) values ($1, $2, $3, $4) returning id',
      [values.centerId, rule.frequency, rule.weekdays, opensBefore || null]);
    let first = '';
    for (const day of days) {
      const startsAt = `${day}${values.startsAt.slice(10)}`;
      const row: EventValues = {
        ...values, startsAt, endsAt: shiftLocal(startsAt, length), registrationDeadline: shiftLocal(startsAt, -60 * CLOSES_HOURS),
        registrationOpensAt: opensBefore ? shiftLocal(startsAt, -1440 * opensBefore) : '',
      };
      const { rows } = await c.query(
        `insert into public.events (${[...fields, 'registrationDeadline' as const, 'registrationOpensAt' as const].map((f) => COLUMNS[f][0]).join(', ')}, series_id, status)
         values (${[...fields.map((f, i) => COLUMNS[f][1](i + 1)), date(fields.length + 1), date(fields.length + 2)].join(', ')}, $${fields.length + 3}, $${fields.length + 4}) returning id`,
        [...fields.map((f) => row[f]), row.registrationDeadline, row.registrationOpensAt, series.id, publish ? 'published' : 'draft']);
      first ||= rows[0].id;
    }
    await logSeries(c, first, publish ? 'published' : 'created', days.length);
    return series.id as string;
  });
}

export async function saveEvent(id: string | null, _: FormState, formData: FormData): Promise<FormState> {
  const organizer = await requireOrganizer();
  const values = Object.fromEntries(FIELDS.map((f) =>
    [f, String(formData.get(f) ?? '').replace(/\r\n/g, '\n').trim()])) as EventValues;
  if (values.category !== 'deporte') values.sportId = '';
  if (!values.photoId) Object.assign(values, { photoAlt: '', photoX: '50', photoY: '50' });
  const publish = formData.get('intent') === 'publish';
  if (values.placeId) Object.assign(values, { location: '', mapPlace: '' }); // Los pone la instalación.
  const repeats = id === null && formData.has('frequency') && formData.get('frequency') !== '';
  if (repeats) values.registrationDeadline = values.startsAt; // Cada fecha tendrá el suyo.
  const repeat = repeats ? readRepeat(formData, values.startsAt) : null;
  const errors = validate(values) ?? (typeof repeat === 'string' ? { repeat } : undefined);
  if (errors) {
    if (repeats) delete errors.registrationDeadline;
    if (formData.get('choosePlace') === '' && !values.location) { delete errors.location; errors.placeId = 'Elige dónde se celebra.'; }
    return { errors };
  }
  if (id !== null && !isUuid(id)) return { message: 'El evento no existe.' };

  values.mapTarget = values.placeId ? '' : await targetFor(organizer.id, id, values.mapPlace);
  if (repeat && typeof repeat !== 'string') {
    let seriesId;
    try {
      seriesId = await createSeries(organizer.id, values, repeat, publish);
    } catch (error) {
      return explain(error);
    }
    revalidatePath('/panel', 'layout');
    redirect(`/panel/eventos/series/${seriesId}?aviso=${publish ? 'publicadas' : 'creadas'}`);
  }
  const later = id !== null && formData.get('scope') === 'later';
  const before = later ? await getEvent(organizer.id, id) : null;
  let changed = 0;
  const params = [...FIELDS.map((f) => values[f]), publish];
  const columns = FIELDS.map((f) => COLUMNS[f][0]);
  const sql = FIELDS.map((f, i) => COLUMNS[f][1](i + 1));
  const publishing = `$${params.length}::boolean`;
  let newId: string | undefined;
  try {
    const { rows } = await (before?.seriesId ? together : asUser)(organizer.id, async (c) => {
      const result = id === null ? await c.query(
        `insert into public.events (${columns.join(', ')}, status)
         values (${sql.join(', ')}, case when ${publishing} then 'published' else 'draft' end) returning id`, params)
        : await c.query(
        `update public.events set ${columns.map((column, i) => `${column} = ${sql[i]}`).join(', ')},
           status = case when ${publishing} and status = 'draft' then 'published' else status end
         where id = $${params.length + 1} and status <> 'cancelled' returning id`, [...params, id]);
      if (before?.seriesId && result.rows[0]) {
        changed = 1 + await updateLater(c, before, values, COLUMNS, publish);
        await logSeries(c, before.id, 'updated', changed);
      }
      return result;
    });
    if (!rows[0]) return { message: 'El evento ya no existe o está cancelado. Recarga la página.' };
    newId = rows[0].id;
    mailSoon(); // Con más plazas o más plazo, la lista de espera avanza.
  } catch (error) {
    return explain(error);
  }
  revalidatePath('/panel', 'layout');
  if (id === null) redirect(`/panel/eventos/${newId}?aviso=${publish ? 'publicado' : 'creado'}`);
  return { ok: true, published: publish, message: changed > 1 ? `${publish ? 'Publicadas' : 'Cambiadas'} ${countDates(changed)}.` : publish ? 'Evento publicado.' : 'Cambios guardados.' };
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

/** Cancela la actividad y avisa a quien tiene plaza o espera. El motivo sale en el correo tal como se escribe. `later`: también las fechas siguientes de su serie. */
export async function cancelEvent(id: string, reason: string, later = false): Promise<FormState> {
  const text = typeof reason === 'string' ? reason.replace(/\s+/g, ' ').trim() : '';
  if (text.length > 500) return { message: 'Usa como máximo 500 letras en el motivo.' };
  if (later === true) {
    const organizer = await requireOrganizer();
    if (!isUuid(id)) return { message: 'El evento no existe.' };
    try {
      await together(organizer.id, async (c) => {
        const { rowCount } = await c.query(
          `update public.events l set status = 'cancelled', cancel_reason = $2 from public.events e
           where e.id = $1 and l.status = 'published' and (l.id = e.id or (${LATER}))`, [id, text]);
        if (!rowCount) throw new Error('INVALID_STATUS_TRANSITION');
        await logSeries(c, id, 'cancelled', rowCount);
      });
    } catch (error) {
      return explain(error);
    }
    revalidatePath('/', 'layout');
    mailSoon();
    return { ok: true };
  }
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
         photo_id, photo_alt, photo_x, photo_y, map_place, map_target, send_reminder, ask_review, place_id, sport_id, starts_at, ends_at, registration_opens_at, registration_deadline, status)
       select e.name, e.description, e.category, e.center_id, e.location, e.contact, e.capacity, e.level, e.what_to_bring, e.rules,
         e.photo_id, e.photo_alt, e.photo_x, e.photo_y, e.map_place, e.map_target, e.send_reminder, e.ask_review, (select p.id from public.places p where p.id = e.place_id and p.active), (select s.id from public.sports s where s.id = e.sport_id and s.active),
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
