import { asUser } from './db';
import type { Attendance, Category, Center, EventStatus, EventValues, LocalDates, RegistrationStatus } from './event-options';
import type { CalendarItem } from './calendar-view';
import { formatWhen } from './event-options';
import type { Photo } from './photo-options';
import type { Position } from './scene';
import type { SportLook, SportRow } from './sport-options';

export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export type EventRow = {
  id: string; name: string; category: Category; centerName: string; startsAt: Date; status: EventStatus;
  capacity: number; registrations: number; past: boolean; registrationDeadline: Date; archived: boolean;
  sportId: string | null; sportName: string | null; look: SportLook | null; photo: Photo | null; local: LocalDates;
  location: string; placeId: string | null;
  /** Personas inscritas sin marcar en la lista de asistencia. */
  pending: number;
  /** Personas en la lista de espera. Quien colabora no la ve: siempre 0. */
  waiting: number;
  seriesId: string | null;
};

// Las fechas del formulario son siempre hora de Madrid, sea cual sea la zona del equipo.
const local = (column: string) => `coalesce(to_char(e.${column} at time zone 'Europe/Madrid', 'YYYY-MM-DD"T"HH24:MI'), '')`;
const PENDING = `(select count(*)::int from public.registrations r
  where r.event_id = e.id and r.status = 'active' and r.attendance = 'pending')`;
const WAITING = `(select count(*)::int from public.registrations r where r.event_id = e.id and r.status = 'waiting')`;

export const listCenters = (userId: string): Promise<Center[]> => asUser(userId, async (c) =>
  (await c.query('select id, name, active, id in (select private.my_centers()) as mine from public.centers order by name')).rows);

export const listSports = (userId: string): Promise<SportRow[]> => asUser(userId, async (c) => (await c.query(
  `select s.id, s.name, s.active, s.description, s.icon, s.color, s.place_kind as "placeKind",
          case when p.id is not null then json_build_object('id', p.id, 'width', p.width, 'height', p.height, 'alt', s.photo_alt, 'x', s.photo_x, 'y', s.photo_y) end as photo,
          (select count(*)::int from public.events e where e.sport_id = s.id) as events
   from public.sports s left join public.photos p on p.id = s.photo_id`)).rows
  // PostgreSQL ordena «Bádminton» detrás de «Bicicleta».
  .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'es')));

/** Primero los próximos, por fecha; después los pasados, del más reciente al más antiguo. */
export const listEvents = (userId: string, centerId?: string): Promise<EventRow[]> => asUser(userId, async (c) =>
  (await c.query(
    `select e.id, e.name, e.category, c.name as "centerName", e.starts_at as "startsAt", e.status, e.capacity,
            e.ends_at < now() as past, e.registration_deadline as "registrationDeadline",
            private.active_registrations(e.id) as registrations, e.archived_at is not null as archived,
            e.sport_id as "sportId", s.name as "sportName", case when s.id is not null then json_build_object('icon', s.icon, 'color', s.color) end as look, e.location, e.place_id as "placeId", ${PENDING} as pending, ${WAITING} as waiting, e.series_id as "seriesId",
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

/**
 * Eventos que ocupan algún día desde `from` hasta el anterior a `to`, sin los archivados. Sin `to`, todos los siguientes.
 * Quien colabora no ve borradores ni coincidencias: lo decide la base de datos.
 */
export const listCalendar = (userId: string, from: string, to: string | null): Promise<CalendarItem[]> => asUser(userId, async (c) =>
  (await c.query(
    `select e.id, e.name, e.category, e.sport_id as "sportId", e.center_id as "centerId", c.name as "centerName", e.location, e.place_id as "placeId", e.series_id as "seriesId", e.status, e.capacity,
            ${local('starts_at')} as "startsAt", ${local('ends_at')} as "endsAt",
            ${local('registration_opens_at')} as "registrationOpensAt", ${local('registration_deadline')} as "registrationDeadline",
            e.starts_at as start, e.ends_at as "end", e.ends_at < now() as past, e.starts_at <= now() as started, e.created_by as "createdBy",
            private.active_registrations(e.id) as registrations, ${WAITING} as waiting,
            case when p.id is not null then json_build_object('id', p.id, 'width', p.width, 'height', p.height,
              'alt', e.photo_alt, 'x', e.photo_x, 'y', e.photo_y) end as photo, case when s.id is not null then json_build_object('icon', s.icon, 'color', s.color) end as look,
            case when sp.id is not null then json_build_object('id', sp.id, 'width', sp.width, 'height', sp.height, 'alt', s.photo_alt, 'x', s.photo_x, 'y', s.photo_y) end as "sportPhoto",
            case when e.status = 'cancelled' or e.ends_at < now() then '[]'::json else (
              select coalesce(json_agg(x), '[]') from public.find_clashes(e.center_id, e.location, e.starts_at, e.ends_at, e.id) x) end as clashes
     from public.events e join public.centers c on c.id = e.center_id left join public.photos p on p.id = e.photo_id
     left join public.sports s on s.id = e.sport_id left join public.photos sp on sp.id = s.photo_id
     where e.archived_at is null and e.ends_at > $1::date::timestamp at time zone 'Europe/Madrid'
       and ($2::date is null or e.starts_at < $2::date::timestamp at time zone 'Europe/Madrid')
     order by e.starts_at, e.name`, [from, to])).rows.map(({ start, end, clashes, ...e }) => ({
    ...e, when: formatWhen(start, end), clashes: clashes.map(asClash),
  })));

const asClash = (x: { id: string; name: string; status: EventStatus; starts_at: string; ends_at: string }) =>
  ({ id: x.id, name: x.name, status: x.status, when: formatWhen(new Date(x.starts_at), new Date(x.ends_at)) });

/** Eventos del mismo centro en ese lugar y a esas horas. */
export const findClashes = (userId: string, centerId: string, location: string, startsAt: Date, endsAt: Date, except: string | null) =>
  asUser(userId, async (c) => (await c.query('select * from public.find_clashes($1, $2, $3, $4, $5)', [centerId, location, startsAt, endsAt, except]))
    .rows.map(asClash) as CalendarItem['clashes']);

/** Actividades publicadas que no han terminado, para llevarlas a otro calendario. */
export const listUpcomingDetails = (userId: string): Promise<(Pick<EventRow, 'id' | 'name' | 'category' | 'sportId'> & {
  centerId: string; createdBy: string | null; description: string; location: string; contact: string; mapPlace: string; startsAt: Date; endsAt: Date;
})[]> => asUser(userId, async (c) => (await c.query(
  `select e.id, e.name, e.category, e.sport_id as "sportId", e.center_id as "centerId", e.created_by as "createdBy", e.description,
          e.location, e.contact, e.map_place as "mapPlace", e.starts_at as "startsAt", e.ends_at as "endsAt"
   from public.events e where e.status = 'published' and e.ends_at > now() and e.archived_at is null order by e.starts_at, e.name`)).rows);

/** Quienes han creado eventos, para filtrar. Solo la administración general ve los nombres de los demás. */
export const listCreators = (userId: string): Promise<{ id: string; name: string }[]> => asUser(userId, async (c) => (await c.query(
  `select o.id, o.full_name as name from public.organizers o
   where exists (select 1 from public.events e where e.created_by = o.id) order by o.full_name`)).rows);

export type Registration = {
  id: string; fullName: string; email: string; centerId: string; centerName: string; attendance: Attendance;
  status: RegistrationStatus; createdAt: Date; cancelledAt: Date | null; promotedAt: Date | null; selfCancelled: boolean;
  /** Hora a la que se escaneó su QR. */
  arrivedAt: Date | null;
  /** Puesto en la lista de espera, si aún espera. */
  position?: number;
  /** Otras inscripciones activas con el mismo correo. */
  others: { id: string; name: string; status: EventStatus; upcoming: boolean; attendance: Attendance }[];
};

/**
 * Las inscripciones de un evento: primero las activas y después la lista de espera, por orden de llegada.
 * No incluye a quien salió de la lista sin haber tenido plaza.
 */
export const listRegistrations = (userId: string, eventId: string): Promise<Registration[]> => asUser(userId, async (c) =>
  (await c.query(
    `select r.id, r.full_name as "fullName", case when r.erased_at is null then r.email else '' end as email, c.id as "centerId", c.name as "centerName", r.attendance, r.status,
            r.created_at as "createdAt", r.cancelled_at as "cancelledAt", r.promoted_at as "promotedAt", r.self_cancelled as "selfCancelled", r.arrived_at as "arrivedAt",
            case when r.status = 'waiting' then (row_number() over (partition by r.status order by r.created_at, r.id))::int end as position,
            (select coalesce(json_agg(json_build_object('id', o.id, 'name', e.name, 'status', e.status,
                      'upcoming', e.starts_at > now(), 'attendance', o.attendance) order by e.starts_at desc), '[]')
             from public.registrations o join public.events e on e.id = o.event_id
             where r.erased_at is null and o.email = r.email and o.event_id <> r.event_id and o.status = 'active') as others
     from public.registrations r join public.centers c on c.id = r.work_center_id
     where r.event_id = $1 and not (r.status = 'cancelled' and r.waitlisted and r.promoted_at is null)
     order by array_position(array['active', 'waiting', 'cancelled'], r.status), r.created_at, case when r.status = 'waiting' then r.id::text else r.full_name end`, [eventId])).rows);

export type Promoted = {
  id: string; eventId: string; eventName: string; fullName: string; email: string; promotedAt: Date;
  /** Quién dejó la plaza, y si lo hizo por su cuenta. Nulo si había una libre. */
  fromName: string | null; fromSelf: boolean | null;
};

/** Personas que han conseguido plaza desde la lista de espera y a las que nadie ha avisado todavía. */
export const listPromoted = (userId: string, eventId?: string): Promise<Promoted[]> => asUser(userId, async (c) => (await c.query(
  `select r.id, e.id as "eventId", e.name as "eventName", r.full_name as "fullName", r.email, r.promoted_at as "promotedAt",
          f.full_name as "fromName", f.self_cancelled as "fromSelf"
   from public.registrations r join public.events e on e.id = r.event_id
   left join public.registrations f on f.id = r.promoted_from
   where r.status = 'active' and r.promoted_at is not null and r.notified_at is null
     and e.status = 'published' and e.ends_at > now() and ($1::uuid is null or e.id = $1)
   order by r.promoted_at, r.id`, [eventId ?? null])).rows);

/** Lista para quien colabora: solo nombre, centro, asistencia y llegada. */
export const listAttendance = (userId: string, eventId: string): Promise<Pick<Registration, 'id' | 'fullName' | 'centerId' | 'centerName' | 'attendance' | 'arrivedAt'>[]> =>
  asUser(userId, async (c) => (await c.query(
    `select id, full_name as "fullName", center_id as "centerId", center_name as "centerName", attendance, arrived_at as "arrivedAt"
     from public.get_attendance_list($1)`, [eventId])).rows);

/** La persona de un QR, o null si no es de una actividad en la que se pueda pasar lista. */
export const getEntry = (userId: string, code: string): Promise<{
  id: string; eventId: string; eventName: string; startsAt: Date; fullName: string; centerName: string; status: RegistrationStatus;
  attendance: Attendance; arrivedAt: Date | null; open: boolean; eventStatus: EventStatus;
} | null> => asUser(userId, async (c) => (await c.query('select * from public.get_entry($1)', [code])).rows[0] ?? null);

/** Las fechas siguientes a `e` de su misma serie que aún se pueden cambiar. */
export const LATER = `l.series_id = e.series_id and l.id <> e.id and l.starts_at > e.starts_at and l.starts_at > now() and l.status <> 'cancelled' and l.archived_at is null`;

export type EventDetail = EventValues & {
  id: string; status: EventStatus; past: boolean; started: boolean; registrations: number; pending: number; waiting: number; archived: boolean;
  start: Date; end: Date; deadline: Date;
  /** Falta menos de una hora, o ya ha empezado: se puede pasar lista. */
  attendanceOpen: boolean;
  /** El plazo de inscripción ha terminado. */
  closed: boolean;
  /** Alguien se ha apuntado alguna vez, aunque después se cancelara su plaza. */
  everRegistered: boolean;
  photoWidth: number | null; photoHeight: number | null;
  look: SportLook | null;
  /** Lo que se ve de la foto del complejo donde está su instalación. Quien colabora no la recibe. */
  frame: Position | null;
  cancelReason: string;
  seriesId: string | null;
  /** Fechas siguientes de la serie que aún se pueden cambiar, y las personas apuntadas o en espera contando esta, cada una una vez. */
  later: number; laterPublished: number; laterPeople: number;
};

/** Actividad que ocupa ahora la portada. Solo para la administración general. */
export const getFeatured = (userId: string): Promise<{ id: string; name: string } | null> => asUser(userId, async (c) =>
  (await c.query('select id, name from public.get_featured_event()')).rows[0] ?? null);

export const getEvent = (userId: string, id: string): Promise<EventDetail | null> => asUser(userId, async (c) =>
  (await c.query(
    `select e.id, e.name, e.description, e.category, e.center_id as "centerId", e.location, e.contact, e.status,
            ${local('starts_at')} as "startsAt", ${local('ends_at')} as "endsAt",
            ${local('registration_opens_at')} as "registrationOpensAt", ${local('registration_deadline')} as "registrationDeadline",
            e.capacity::text, e.ends_at < now() as past, e.starts_at <= now() as started, e.starts_at <= now() + interval '1 hour' as "attendanceOpen", e.archived_at is not null as archived,
            private.active_registrations(e.id) as registrations, ${PENDING} as pending, ${WAITING} as waiting,
            e.starts_at as start, e.ends_at as "end", e.registration_deadline as deadline, e.registration_deadline < now() as closed,
            exists (select 1 from public.registrations r where r.event_id = e.id) as "everRegistered",
            coalesce(e.sport_id::text, '') as "sportId", coalesce(e.level, '') as level,
            e.what_to_bring as "whatToBring", e.rules, coalesce(e.photo_id::text, '') as "photoId",
            coalesce(e.photo_alt, '') as "photoAlt", e.photo_x::text as "photoX", e.photo_y::text as "photoY",
            e.map_place as "mapPlace", coalesce(e.map_target, '') as "mapTarget",
            case when e.send_reminder then '1' else '' end as "sendReminder", case when e.ask_review then '1' else '' end as "askReview", e.cancel_reason as "cancelReason",
            coalesce(e.place_id::text, '') as "placeId", e.series_id as "seriesId", (select count(*)::int from public.events l where ${LATER}) as later,
            (select count(*)::int from public.events l where l.status = 'published' and ${LATER}) as "laterPublished",
            (select count(distinct r.email)::int from public.registrations r join public.events l on l.id = r.event_id
             where r.status in ('active', 'waiting') and (l.id = e.id or (${LATER}))) as "laterPeople",
            p.width as "photoWidth", p.height as "photoHeight", case when s.id is not null then json_build_object('icon', s.icon, 'color', s.color) end as look,
            case when i.map_x is not null then json_build_object('x', i.map_x, 'y', i.map_y, 'frameX', i.frame_x, 'frameY', i.frame_y, 'frameSize', i.frame_size) end as frame
     from public.events e left join public.photos p on p.id = e.photo_id left join public.sports s on s.id = e.sport_id
     left join public.places i on i.id = e.place_id where e.id = $1`, [id])).rows[0] ?? null);
