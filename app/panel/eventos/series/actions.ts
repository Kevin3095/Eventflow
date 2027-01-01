'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireOrganizer } from '@/lib/auth';
import { formatMoment, fromMadrid } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { CLOSES_HOURS, isFrequency, minutesBetween, repeatDays, shiftLocal } from '@/lib/repeat';
import { getSeries, logSeries, together } from '@/lib/series';

const TAKEN: Record<string, string> = { PLACE_BUSY: 'ocupada', PLACE_CLOSED: 'cerrada', PLACE_RESERVED: 'reservada' };
const GONE = 'Estas actividades ya no existen o no las gestionas.';

function explain(error: unknown): string {
  const { message = '', detail = '' } = error as { message?: string; detail?: string };
  const at = fromMadrid(detail);
  if (Object.hasOwn(TAKEN, message)) return `No se ha cambiado nada: la instalación está ${TAKEN[message]}${at ? ` el ${formatMoment(at)}` : ''}.`;
  if (message === 'INVALID_PLACE') return 'Su instalación está desactivada. Elige otra en la última fecha y vuelve a probar.';
  if (message === 'INVALID_CENTER') return 'Su centro está desactivado.';
  console.error('Error al cambiar una serie:', message);
  return 'No se ha podido guardar. Inténtalo de nuevo.';
}

/** Añade fechas iguales a la última, con sus mismas horas. Devuelve el mensaje de error, si lo hay. */
export async function addDates(id: string, formData: FormData): Promise<string | null> {
  const organizer = await requireOrganizer();
  const series = isUuid(id) ? await getSeries(organizer.id, id) : null;
  if (!series) return GONE;
  const last = series.dates.at(-1)!;
  const frequency = formData.get('frequency');
  const weekdays = formData.getAll('weekdays').map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7);
  const from = String(formData.get('from') ?? ''), until = String(formData.get('until') ?? '');
  const valid = (day: string) => /^20\d\d-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day));
  if (!isFrequency(frequency) || !weekdays.length || !valid(from) || !valid(until)) return 'Revisa qué días y hasta cuándo.';
  const chosen = new Set(formData.getAll('days').map(String)), taken = new Set(series.dates.map((d) => d.startsAt.slice(0, 10)));
  const days = repeatDays({ frequency, weekdays }, from, until).filter((day) => chosen.has(day) && !taken.has(day));
  if (!days.length) return 'Deja marcada al menos una fecha.';
  const publish = formData.get('intent') === 'publish';
  const length = minutesBetween(last.startsAt, last.endsAt);
  try {
    await together(organizer.id, async (c) => {
      for (const day of days) {
        const startsAt = `${day}${last.startsAt.slice(10)}`;
        const { rowCount } = await c.query(
          `insert into public.events (name, description, category, center_id, location, contact, capacity, level, what_to_bring, rules, photo_id, photo_alt, photo_x, photo_y,
             map_place, map_target, send_reminder, ask_review, place_id, sport_id, series_id, starts_at, ends_at, registration_deadline, registration_opens_at, status)
           select e.name, e.description, e.category, e.center_id, e.location, e.contact, e.capacity, e.level, e.what_to_bring, e.rules, e.photo_id, e.photo_alt, e.photo_x, e.photo_y,
             e.map_place, e.map_target, e.send_reminder, e.ask_review, e.place_id, (select s.id from public.sports s where s.id = e.sport_id and s.active), e.series_id,
             $2::timestamp at time zone 'Europe/Madrid', $3::timestamp at time zone 'Europe/Madrid', $4::timestamp at time zone 'Europe/Madrid', nullif($5, '')::timestamp at time zone 'Europe/Madrid', $6
           from public.events e where e.id = $1 and private.can_manage_event(e.id)`,
          [last.id, startsAt, shiftLocal(startsAt, length), shiftLocal(startsAt, -60 * CLOSES_HOURS),
            series.opensBefore ? shiftLocal(startsAt, -1440 * series.opensBefore) : '', publish ? 'published' : 'draft']);
        if (!rowCount) throw new Error('NOT_FOUND');
      }
      await logSeries(c, last.id, 'dates_added', days.length);
    });
  } catch (error) {
    return explain(error);
  }
  revalidatePath('/', 'layout');
  redirect(`/panel/eventos/series/${id}?aviso=anadidas`);
}

/** Publica o elimina los borradores que queden por celebrar en la serie. */
export async function manageDrafts(id: string, action: 'publish' | 'delete'): Promise<string | null> {
  const organizer = await requireOrganizer();
  const series = isUuid(id) ? await getSeries(organizer.id, id) : null;
  if (!series) return GONE;
  const drafts = series.dates.filter((d) => d.status === 'draft' && (action === 'delete' || !d.past));
  if (!drafts.length) return 'Ya no quedan borradores. Recarga la página.';
  const ids = drafts.map((d) => d.id);
  try {
    await together(organizer.id, async (c) => {
      // Se anota antes: después de borrar ya no habría actividad a la que referirse.
      await logSeries(c, ids[0], action === 'publish' ? 'published' : 'drafts_deleted', ids.length);
      await c.query(action === 'publish' ? `update public.events set status = 'published' where id = any($1) and status = 'draft'`
        : `delete from public.events where id = any($1) and status = 'draft'`, [ids]);
    });
  } catch (error) {
    return explain(error);
  }
  revalidatePath('/', 'layout');
  if (action === 'delete' && drafts.length === series.dates.length) redirect('/panel/eventos?aviso=eliminados');
  return null;
}
