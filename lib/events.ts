import { asUser } from './db';
import type { Attendance, Category, Center, EventStatus, EventValues } from './event-options';

export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export type EventRow = {
  id: string; name: string; category: Category; centerName: string; startsAt: Date; status: EventStatus;
  capacity: number; registrations: number; past: boolean; registrationDeadline: Date;
};

export const listCenters = (userId: string): Promise<Center[]> => asUser(userId, async (c) =>
  (await c.query('select id, name, active, id in (select private.my_centers()) as mine from public.centers order by name')).rows);

/** Primero los próximos, por fecha; después los pasados, del más reciente al más antiguo. */
export const listEvents = (userId: string, centerId?: string): Promise<EventRow[]> => asUser(userId, async (c) =>
  (await c.query(
    `select e.id, e.name, e.category, c.name as "centerName", e.starts_at as "startsAt", e.status, e.capacity,
            e.ends_at < now() as past, e.registration_deadline as "registrationDeadline",
            private.active_registrations(e.id) as registrations
     from public.events e join public.centers c on c.id = e.center_id
     where $1::uuid is null or e.center_id = $1
     order by e.ends_at < now(), case when e.ends_at >= now() then e.starts_at end, e.starts_at desc`,
    [centerId ?? null])).rows);

export type Registration = {
  id: string; fullName: string; email: string; centerId: string; centerName: string; attendance: Attendance;
  createdAt: Date; cancelledAt: Date | null;
  /** Otras inscripciones activas con el mismo correo. */
  others: { id: string; name: string; status: EventStatus; upcoming: boolean; attendance: Attendance }[];
};

/** Todas las inscripciones de un evento: primero las activas, por orden de llegada. */
export const listRegistrations = (userId: string, eventId: string): Promise<Registration[]> => asUser(userId, async (c) =>
  (await c.query(
    `select r.id, r.full_name as "fullName", r.email, c.id as "centerId", c.name as "centerName", r.attendance,
            r.created_at as "createdAt", r.cancelled_at as "cancelledAt",
            (select coalesce(json_agg(json_build_object('id', o.id, 'name', e.name, 'status', e.status,
                      'upcoming', e.starts_at > now(), 'attendance', o.attendance) order by e.starts_at desc), '[]')
             from public.registrations o join public.events e on e.id = o.event_id
             where o.email = r.email and o.event_id <> r.event_id and o.status = 'active') as others
     from public.registrations r join public.centers c on c.id = r.work_center_id
     where r.event_id = $1 order by r.status, r.created_at, r.full_name`, [eventId])).rows);

/** Lista para quien colabora: solo nombre, centro y asistencia. */
export const listAttendance = (userId: string, eventId: string): Promise<Pick<Registration, 'id' | 'fullName' | 'centerId' | 'centerName' | 'attendance'>[]> =>
  asUser(userId, async (c) => (await c.query(
    `select id, full_name as "fullName", center_id as "centerId", center_name as "centerName", attendance
     from public.get_attendance_list($1)`, [eventId])).rows);

export type EventDetail = EventValues & { id: string; status: EventStatus; past: boolean; started: boolean; registrations: number };

// Las fechas del formulario son siempre hora de Madrid, sea cual sea la zona del equipo.
export const getEvent = (userId: string, id: string): Promise<EventDetail | null> => asUser(userId, async (c) =>
  (await c.query(
    `select id, name, description, category, center_id as "centerId", location, contact, status,
            to_char(starts_at at time zone 'Europe/Madrid', 'YYYY-MM-DD"T"HH24:MI') as "startsAt",
            to_char(ends_at at time zone 'Europe/Madrid', 'YYYY-MM-DD"T"HH24:MI') as "endsAt",
            to_char(registration_deadline at time zone 'Europe/Madrid', 'YYYY-MM-DD"T"HH24:MI') as "registrationDeadline",
            capacity::text, ends_at < now() as past, starts_at <= now() as started,
            private.active_registrations(id) as registrations
     from public.events where id = $1`, [id])).rows[0] ?? null);
