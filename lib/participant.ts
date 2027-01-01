// Cuenta opcional de participante: se entra con un enlace al correo. No tiene nada que ver con el acceso al panel.
import { cookies } from 'next/headers';
import { cache } from 'react';
import { asService } from './db';
import type { Category, EventStatus, RegistrationStatus, Attendance } from './event-options';
import type { Photo } from './photo-options';
import { digest, newToken } from './token';

const COOKIE = 'eventflow_persona';
const DAYS = 30;

/** Huella de la sesión de este navegador, o nulo. No dice si sigue valiendo. */
export const sessionHash = async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? digest(token) : null;
};

export type Person = { email: string; fullName: string; centerId: string | null; centerName: string | null; announcements: string[] };
export const getPerson = cache(async (): Promise<Person | null> => {
  const session = await sessionHash();
  return session && asService(async (c) => (await c.query('select * from public.get_participant($1)', [session])).rows[0] ?? null);
});

export type OwnActivity = {
  /** Inscripción. */
  id: string; eventId: string; name: string; category: Category; sport: string | null; startsAt: Date; endsAt: Date; location: string; centerName: string;
  photo: Photo | null; eventStatus: EventStatus; visible: boolean; status: Exclude<RegistrationStatus, 'cancelled'>; place: number | null; entryCode: string | null;
  attendance: Attendance; rating: number | null; canReview: boolean;
};
/** Sus inscripciones, por fecha. Vacío sin sesión. */
export const listOwnActivities = cache(async (): Promise<OwnActivity[]> => {
  const session = await sessionHash();
  return session ? asService(async (c) => (await c.query('select * from public.get_own_activities($1)', [session])).rows) : [];
});

export const requestLogin = (email: string) => asService((c) => c.query('select public.request_login($1)', [email]));
/** Correo al que se envió el enlace, si aún sirve. Consultarlo no lo gasta. */
export const getLogin = (token: string): Promise<string | null> => asService(async (c) =>
  (await c.query('select public.get_login($1) as email', [digest(token)])).rows[0].email);

/** Gasta el enlace y abre la sesión en este navegador. */
export async function enter(token: string): Promise<boolean> {
  const session = newToken();
  const { rows } = await asService((c) => c.query('select public.use_login($1, $2) as ok', [digest(token), digest(session)]));
  if (!rows[0].ok) return false;
  (await cookies()).set(COOKIE, session, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: DAYS * 86400, secure: process.env.NODE_ENV === 'production' });
  return true;
}
export async function leave() {
  const session = await sessionHash();
  if (session) await asService((c) => c.query('select public.end_participant_session($1)', [session]));
  (await cookies()).delete(COOKIE);
}
/** Las tres fallan con NOT_SIGNED_IN si la sesión ha terminado. */
export const saveDetails = async (fullName: string, centerId: string) =>
  asService(async (c) => c.query('select public.save_own_details($1, $2, $3)', [await sessionHash(), fullName, centerId]));
export const setAnnouncements = async (enabled: boolean) =>
  asService(async (c) => c.query('select public.set_own_announcements($1, $2)', [await sessionHash(), enabled]));
export async function removeAccount() {
  const session = await sessionHash();
  await asService((c) => c.query('select public.delete_participant($1)', [session]));
  (await cookies()).delete(COOKIE);
}
