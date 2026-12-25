import { connection } from 'next/server';
import { cache } from 'react';
import { asAnon } from './db';
import type { Category, Level } from './event-options';
import type { Photo } from './photo-options';

export type PublicEvent = {
  id: string; name: string; description: string; category: Category; centerName: string;
  location: string; contact: string; startsAt: Date; endsAt: Date; registrationDeadline: Date;
  capacity: number; spots: number; availability: Availability;
  sportName: string | null; level: Level | null; whatToBring: string; rules: string; registrationOpensAt: Date | null; photo: Photo | null;
};
export type Availability = 'open' | 'soon' | 'full' | 'closed' | 'past' | 'cancelled';

const SELECT = `
  select id, name, description, category, center_name as "centerName", location, contact,
         starts_at as "startsAt", ends_at as "endsAt", registration_deadline as "registrationDeadline",
         capacity, available_spots as spots, sport_name as "sportName", level, what_to_bring as "whatToBring", rules,
         registration_opens_at as "registrationOpensAt", photo,
         case when status = 'cancelled' then 'cancelled'
              when ends_at < now() then 'past'
              when registration_deadline < now() then 'closed'
              when available_spots <= 0 then 'full'
              when registration_opens_at > now() then 'soon'
              else 'open' end as availability
  from public.get_public_events()`;

export async function listActiveCenters(): Promise<{ id: string; name: string }[]> {
  await connection();
  return asAnon(async (c) => (await c.query('select id, name from public.centers where active order by name')).rows);
}

/** Actividades que aún no han terminado, incluidas las canceladas. */
export async function listPublicEvents(centerId?: string): Promise<PublicEvent[]> {
  await connection();
  return asAnon(async (c) => (await c.query(
    `${SELECT} where ends_at >= now() and ($1::uuid is null or center_id = $1) order by starts_at, name`,
    [centerId ?? null])).rows);
}

export const getPublicEvent = cache(async (id: string): Promise<PublicEvent | null> => {
  await connection(); // Las plazas y los plazos cambian: nunca se sirve una copia guardada.
  return asAnon(async (c) => (await c.query(`${SELECT} where id = $1`, [id])).rows[0] ?? null);
});
