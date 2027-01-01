// Inicio, Estadísticas y Participantes. Las políticas RLS limitan cada consulta a los eventos que la
// persona gestiona. No cuentan borradores, eventos cancelados ni plazas canceladas.
import { getLinkExpiries, type Organizer } from './auth';
import { listPeople } from './access';
import { asUser } from './db';
import { formatDay, type Attendance, type Participant } from './event-options';
import { listPromoted, type EventRow } from './events';
import { sendsMail } from './mail';
import type { SportLook } from './sport-options';

export type PastEvent = {
  id: string; name: string; day: string; startsAt: Date; centerId: string; centerName: string; capacity: number;
  registrations: number; attended: number; absent: number; pending: number; archived: boolean;
  sportId: string | null; sportName: string | null; look: SportLook | null;
  /** Cuándo empezó en Madrid: de 1 (lunes) a 7, y la hora de 0 a 23. */
  weekday: number; hour: number;
  /** Inscripciones según el centro de trabajo de cada persona. */
  origins: Record<string, number>;
};

/** Actividades ya terminadas, de la más reciente a la más antigua. */
export const listPastEvents = (userId: string, centerId?: string): Promise<PastEvent[]> => asUser(userId, async (c) => (await c.query(
  `select e.id, e.name, to_char(e.starts_at at time zone 'Europe/Madrid', 'YYYY-MM-DD') as day, e.starts_at as "startsAt",
          c.id as "centerId", c.name as "centerName", s.capacity, s.registrations, s.attended, s.absent, s.pending, e.archived_at is not null as archived,
          e.sport_id as "sportId", d.name as "sportName", case when d.id is not null then json_build_object('icon', d.icon, 'color', d.color) end as look,
          extract(isodow from e.starts_at at time zone 'Europe/Madrid')::int as weekday, extract(hour from e.starts_at at time zone 'Europe/Madrid')::int as hour,
          (select coalesce(json_object_agg(o.name, o.total), '{}') from (
             select w.name, count(*)::int as total from public.registrations r join public.centers w on w.id = r.work_center_id
             where r.event_id = e.id and r.status = 'active' group by w.name) o) as origins
   from public.event_stats s join public.events e on e.id = s.event_id join public.centers c on c.id = e.center_id
   left join public.sports d on d.id = e.sport_id
   where e.ends_at < now() and ($1::uuid is null or e.center_id = $1)
   order by e.starts_at desc`, [centerId ?? null])).rows);

export const total = <T>(items: T[], value: (item: T) => number) => items.reduce((sum, item) => sum + value(item), 0);

/** Porcentaje redondeado, o null si no hay nada que contar: no es lo mismo que un 0 %. */
export const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
export const showPercent = (value: number | null) => (value === null ? '—' : `${value} %`);

export const summarize = (events: PastEvent[]) => {
  const attended = total(events, (e) => e.attended);
  const registrations = total(events, (e) => e.registrations);
  return {
    events: events.length, registrations, attended,
    attendance: percent(attended, attended + total(events, (e) => e.absent)),
    occupancy: percent(registrations, total(events, (e) => e.capacity)),
  };
};

/** Inscripciones de cada uno de los últimos 14 días, hoy incluido. */
export const listDailyRegistrations = (userId: string): Promise<{ day: Date; total: number }[]> => asUser(userId, async (c) => (await c.query(
  `select d.day at time zone 'Europe/Madrid' as day, count(r.id)::int as total
   from generate_series(date_trunc('day', now() at time zone 'Europe/Madrid') - interval '13 days',
                        date_trunc('day', now() at time zone 'Europe/Madrid'), interval '1 day') as d(day)
   left join (public.registrations r join public.events e on e.id = r.event_id and e.status = 'published')
     on r.status = 'active' and coalesce(r.promoted_at, r.created_at) >= d.day at time zone 'Europe/Madrid'
     and coalesce(r.promoted_at, r.created_at) < (d.day + interval '1 day') at time zone 'Europe/Madrid'
   group by d.day order by d.day`)).rows);

export type Alert = { id: string; kind: 'promoted' | 'free' | 'attendance' | 'low' | 'draft' | 'access'; title: string; text: string; href: string; link: string };

export async function listAlerts(organizer: Organizer, events: EventRow[]): Promise<Alert[]> {
  const now = Date.now();
  const within = (date: Date, days: number) => date.getTime() >= now && date.getTime() <= now + days * 864e5;
  const alerts: Alert[] = [];

  // Lo primero, lo que alguien está esperando saber.
  const promoted = Map.groupBy(await listPromoted(organizer.id), (p) => p.eventId);
  for (const [id, people] of promoted) {
    alerts.push({
      id, kind: 'promoted', href: `/panel/eventos/${id}/inscritos`, link: people.length === 1 ? 'Avisar' : 'Avisarles',
      title: people.length === 1 ? `${people[0].fullName} tiene plaza y aún no lo sabe` : `${people.length} personas tienen plaza y aún no lo saben`,
      text: `${people[0].eventName}. ${sendsMail() ? 'El correo aún no ha salido.' : 'EventFlow no envía correos.'}`,
    });
  }
  for (const e of events) {
    const free = e.capacity - e.registrations;
    if (e.status === 'published' && e.waiting && free > 0 && e.startsAt.getTime() > now) {
      alerts.push({
        id: e.id, kind: 'free', href: `/panel/eventos/${e.id}/inscritos`, link: 'Dar plaza',
        title: `${e.name}: ${free === 1 ? 'hay 1 plaza libre' : `hay ${free} plazas libres`}`,
        text: `${e.waiting === 1 ? '1 persona espera' : `${e.waiting} personas esperan`}. El plazo ha terminado y la lista ya no avanza sola.`,
      });
    }
  }

  for (const e of await listPastEvents(organizer.id)) {
    if (e.pending && !e.archived) {
      alerts.push({
        id: e.id, kind: 'attendance', href: `/panel/eventos/${e.id}/inscritos`, link: 'Pasar lista',
        title: `${e.name}: ${e.pending === 1 ? 'falta 1 persona' : `faltan ${e.pending} personas`} por marcar`, text: `Se celebró el ${formatDay.format(e.startsAt)}.`,
      });
    }
  }
  for (const e of events) {
    if (e.status === 'published' && within(e.registrationDeadline, 14) && e.registrations * 2 < e.capacity) {
      alerts.push({
        id: e.id, kind: 'low', href: `/panel/eventos/${e.id}`, link: 'Ver evento',
        title: `${e.name} tiene ${e.registrations === 1 ? '1 persona' : `${e.registrations} personas`} de ${e.capacity}`,
        text: `El plazo termina el ${formatDay.format(e.registrationDeadline)}.`,
      });
    }
    if (e.status === 'draft' && within(e.startsAt, 30)) {
      alerts.push({
        id: e.id, kind: 'draft', href: `/panel/eventos/${e.id}`, link: 'Revisar y publicar',
        title: `${e.name} sigue en borrador`, text: `La fecha prevista es el ${formatDay.format(e.startsAt)}.`,
      });
    }
  }
  if (organizer.role === 'admin') {
    const waiting = (await listPeople(organizer.id)).filter((p) => p.active && !p.lastAccess && p.role !== 'admin');
    const expiries = await getLinkExpiries(waiting.map((p) => p.id));
    for (const p of waiting) {
      const expiry = expiries.get(p.id);
      alerts.push({
        id: p.id, kind: 'access', href: `/panel/personas/${p.id}`, link: 'Ver su acceso', title: `${p.fullName} aún no ha entrado`,
        text: expiry && expiry.getTime() > now ? `Su enlace caduca el ${formatDay.format(expiry)}.` : 'Su enlace ya no sirve: crea otro.',
      });
    }
  }
  return alerts;
}

type ParticipantRow = Omit<Participant, 'activities'> & {
  activities: { id: string; name: string; startsAt: string; upcoming: boolean; attendance: Attendance }[];
};

/** Una fila por correo. El nombre y el centro son los de su inscripción más reciente. */
export const listParticipants = (userId: string): Promise<ParticipantRow[]> => asUser(userId, async (c) => (await c.query(
  `select r.email, (array_agg(r.full_name order by r.created_at desc))[1] as "fullName",
          (array_agg(w.name order by r.created_at desc))[1] as "centerName",
          json_agg(json_build_object('id', e.id, 'name', e.name, 'startsAt', e.starts_at, 'upcoming', e.starts_at > now(),
                                     'attendance', r.attendance) order by e.starts_at desc) as activities
   from public.registrations r
   join public.events e on e.id = r.event_id and e.status = 'published'
   join public.centers w on w.id = r.work_center_id
   where r.status = 'active' and r.erased_at is null group by r.email`)).rows);
