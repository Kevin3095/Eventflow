// Consultas exclusivas de la administración general. Las políticas y funciones de PostgreSQL lo comprueban.
import { asUser } from './db';
import type { Role } from './event-options';

export type Member = {
  id: string; fullName: string; email: string; role: Role; active: boolean; lastAccess: Date | null;
  centerIds: string[]; centerNames: string[];
};

export const listPeople = (adminId: string): Promise<Member[]> => asUser(adminId, async (c) => (await c.query(
  `select id, full_name as "fullName", email, role, active, last_access as "lastAccess",
          center_ids as "centerIds", center_names as "centerNames"
   from public.list_people()`)).rows);

export type CenterCard = { id: string; name: string; active: boolean; managers: string[]; people: number; upcoming: number };

export const listCenterCards = (adminId: string): Promise<CenterCard[]> => asUser(adminId, async (c) => (await c.query(
  `select c.id, c.name, c.active,
          coalesce(array_agg(o.full_name order by o.full_name) filter (where o.role = 'manager'), '{}') as managers,
          count(o.id)::int as people,
          (select count(*)::int from public.events e
           where e.center_id = c.id and e.status = 'published' and e.ends_at >= now()) as upcoming
   from public.centers c
   left join public.organizer_centers oc on oc.center_id = c.id
   left join public.organizers o on o.id = oc.organizer_id and o.active
   group by c.id order by not c.active, c.name`)).rows);

export type Activity = { id: string; createdAt: Date; actor: string; action: string; target: string | null; place: string };
export const ACTIVITY_LIMIT = 200;

export const listActivity = (adminId: string, actorId?: string): Promise<Activity[]> => asUser(adminId, async (c) => (await c.query(
  `select l.id, l.created_at as "createdAt", o.full_name as actor, l.action, l.target, l.place
   from public.activity_log l join public.organizers o on o.id = l.actor_id
   where $1::uuid is null or l.actor_id = $1 order by l.id desc limit ${ACTIVITY_LIMIT}`, [actorId ?? null])).rows);
