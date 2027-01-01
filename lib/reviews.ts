// Opiniones. La base de datos las da sin decir de quién son, y solo cuando hay suficientes.
import { asService, asUser } from './db';
import type { ReminderSettings } from './notices';
import { digest } from './token';

export const MAX_COMMENT = 500;

export type EventReviews = {
  total: number; attended: number; endsAt: Date;
  /** Hasta cuándo se puede opinar; ese instante ya no entra. */
  until: Date;
  /** Se pide opinión en esta actividad. */
  asking: boolean;
  /** Cuántas personas han dado 1, 2, 3, 4 y 5 estrellas. Nulo si aún hay pocas. */
  counts: number[] | null;
  comments: { id: string; rating: number; comment: string }[] | null;
};
export const getEventReviews = (userId: string, eventId: string): Promise<EventReviews> => asUser(userId, async (c) =>
  (await c.query('select * from public.get_event_reviews($1)', [eventId])).rows[0]);

/** Opiniones por actividad. `points` es la suma de estrellas: nulo si aún hay pocas. */
export const listReviewTotals = (userId: string): Promise<Map<string, { total: number; points: number | null }>> => asUser(userId, async (c) =>
  new Map((await c.query('select * from public.get_review_totals()')).rows.map(({ eventId, ...r }) => [eventId, r])));

export const getReviewSettings = (userId: string): Promise<ReminderSettings> => asUser(userId, async (c) =>
  (await c.query('select enabled, "time" from public.get_review_settings()')).rows[0]);

/** «4,5», siempre con un decimal. */
export const formatRating = (value: number) => value.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Lo guarda quien tiene el enlace privado de la inscripción. */
export const saveOwnReview = (token: string, rating: number, comment: string) =>
  asService((c) => c.query('select public.save_own_review($1, $2, $3)', [digest(token), rating, comment]));
