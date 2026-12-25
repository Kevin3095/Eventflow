import { asUser } from './db';
import type { Attendance, Category, Center, EventStatus, EventValues, LocalDates, Sport } from './event-options';
import type { Photo } from './photo-options';

export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export type EventRow = {
  id: string; name: string; category: Category; centerName: string; startsAt: Date; status: EventStatus;
  capacity: number; registrations: number; past: boolean; registrationDeadline: Date; archived: boolean;
  sportId: string | null; sportName: string | null; photo: Photo | null; local: LocalDates;
  /** Personas inscritas sin marcar en la lista de asistencia. */
  pending: number;
};

// Las fechas del formulario son siempre hora de Madrid, sea cual sea la zona del equipo.
const local = (column: string) => `coalesce(to_char(e.${column} at time zone 'Europe/Madrid', 'YYYY-MM-DD"T"HH24:MI'), '')`;
const PENDING = `(select count(*)::int from public.registrations r
  where r.event_id = e.id and r.status = 'active' and r.attendance = 'pending')`;

export const listCenters = (userId: string): Promise<Center[]> => asUser(userId, async (c) =>
  (await c.query('select id, name, active, id in (select private.my_centers()) as mine from public.centers order by name')).rows);

export const listSports = (userId: string): Promise<(Sport & { events: number })[]> => asUser(userId, async (c) => (await c.query(
  `select s.id, s.name, s.active, (select count(*)::int from public.events e where e.sport_id = s.id) as events
   from public.sports s order by not s.active`)).rows
  // PostgreSQL ordena «Bádminton» detrás de «Bicicleta».
  .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'es')));

/** Primero los próximos, por fecha; después los pasados, del más reciente al más antiguo. */
export const listEvents = (userId: string, centerId?: string): Promise<EventRow[]> => asUser(userId, async (c) =>
  (await c.query(
    `select e.id, e.name, e.category, c.name as "centerName", e.starts_at as "startsAt", e.status, e.capacity,
            e.ends_at < now() as past, e.registration_deadline as "registrationDeadline",
            private.active_registrations(e.id) as registrations, e.archived_at is not null as archived,
            e.sport_id as "sportId", s.name as "sportName", ${PENDING} as pending,
            json_build_object('startsAt', ${local('starts_at')}, 'endsAt', ${local('ends_at')},
              'registrationOpensAt', ${local('registration_opens_at')},
              'registrationDeadline', ${local('registration_deadline')}) as local,
            case when p.id is not null then json_build_object('id', p.id, 'width', p.width, 'height', p.height,
              'alt', e.photo_alt, 'x', e.photo_x, 'y', e.photo_y) end as photo
     from public.events e join public.centers c on c.id = e.center_id
     left join public.sports s on s.id = e.sport_id left join public.photos p on p.id = e.photo_id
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

export type EventDetail = EventValues & {
  id: string; status: EventStatus; past: boolean; started: boolean; registrations: number; pending: number; archived: boolean;
  /** Alguien se ha apuntado alguna vez, aunque después se cancelara su plaza. */
  everRegistered: boolean;
  photoWidth: number | null; photoHeight: number | null;
};

/** Actividad que ocupa ahora la portada. Solo para la administración general. */
export const getFeatured = (userId: string): Promise<{ id: string; name: string } | null> => asUser(userId, async (c) =>
  (await c.query('select id, name from public.get_featured_event()')).rows[0] ?? null);

export const getEvent = (userId: string, id: string): Promise<EventDetail | null> => asUser(userId, async (c) =>
  (await c.query(
    `select e.id, e.name, e.description, e.category, e.center_id as "centerId", e.location, e.contact, e.status,
            ${local('starts_at')} as "startsAt", ${local('ends_at')} as "endsAt",
            ${local('registration_opens_at')} as "registrationOpensAt", ${local('registration_deadline')} as "registrationDeadline",
            e.capacity::text, e.ends_at < now() as past, e.starts_at <= now() as started, e.archived_at is not null as archived,
            private.active_registrations(e.id) as registrations, ${PENDING} as pending,
            exists (select 1 from public.registrations r where r.event_id = e.id) as "everRegistered",
            coalesce(e.sport_id::text, '') as "sportId", coalesce(e.level, '') as level,
            e.what_to_bring as "whatToBring", e.rules, coalesce(e.photo_id::text, '') as "photoId",
            coalesce(e.photo_alt, '') as "photoAlt", e.photo_x::text as "photoX", e.photo_y::text as "photoY",
            e.map_place as "mapPlace", coalesce(e.map_target, '') as "mapTarget",
            p.width as "photoWidth", p.height as "photoHeight"
     from public.events e left join public.photos p on p.id = e.photo_id where e.id = $1`, [id])).rows[0] ?? null);
