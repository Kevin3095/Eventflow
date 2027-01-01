// La inscripción de una persona, vista desde su enlace privado. Tener el enlace es la única autorización.
import { connection } from 'next/server';
import { asService } from './db';
import type { RegistrationStatus } from './event-options';
import { isUuid } from './events';
import { sessionHash } from './participant';
import { digest, newToken } from './token';

export const ownPath = (token: string) => `/mi-inscripcion/${token}`;
export const ownUrl = (site: string, token: string) => `${site}${ownPath(token)}`;
export const reviewPath = (token: string) => `${ownPath(token)}/opinion`;
export const reviewUrl = (site: string, token: string) => `${site}${reviewPath(token)}`;

/**
 * Lo que identifica una inscripción: el código de su enlace privado o, si la persona ha entrado en «Mis actividades»,
 * el número de la inscripción. En ese caso la base de datos comprueba que es suya.
 */
const keyOf = async (token: string) => (isUuid(token) ? `${await sessionHash() ?? ''}:${token}` : digest(token));

export type OwnRegistration = {
  eventId: string; fullName: string; email: string; status: RegistrationStatus;
  /** Está en la lista de espera, o salió de ella sin haber tenido plaza. */
  wasWaiting: boolean;
  /** Consiguió la plaza desde la lista de espera. */
  promoted: boolean;
  /** La dejó la propia persona, no quien organiza. */
  selfCancelled: boolean;
  /** Personas delante, y total de la lista. */
  ahead: number; waiting: number;
  /** Lo que lleva su QR. Solo con plaza y hasta que termina la actividad. */
  entryCode: string | null;
  /** Consta que vino y está a tiempo de opinar, hasta `reviewUntil` (ese instante ya no entra). */
  canReview: boolean; reviewUntil: Date;
  /** Su opinión, si la ha dado. */
  rating: number | null; comment: string | null; commentRemoved: boolean;
};

/** Solo consulta: abrir el enlace, o que lo abra una vista previa, no cambia nada. */
export async function getOwnRegistration(token: string): Promise<OwnRegistration | null> {
  await connection();
  const key = await keyOf(token);
  return asService(async (c) => (await c.query(
    `select event_id as "eventId", full_name as "fullName", email, status, was_waiting as "wasWaiting", promoted,
            self_cancelled as "selfCancelled", ahead, waiting, v.*
     from public.get_own_registration($1), public.get_own_visit($1) v`, [key])).rows[0] ?? null);
}

/** Inscribe a una persona y devuelve el código de su enlace privado, que no se puede volver a consultar. */
export async function register(
  person: { eventId: string; fullName: string; email: string; workCenterId: string }, waitlist: boolean,
): Promise<string> {
  const token = newToken();
  await asService((c) => c.query('select public.register_for_event($1, $2, $3, $4, $5, $6)',
    [person.eventId, person.fullName, person.email, person.workCenterId, digest(token), waitlist]));
  return token;
}

/** Apunta a varias fechas de una serie, todas o ninguna. Devuelve el código de cada una. */
export async function registerForDates(
  person: { fullName: string; email: string; workCenterId: string }, eventIds: string[], waitlist: string[],
): Promise<string[]> {
  const tokens = eventIds.map(() => newToken());
  await asService((c) => c.query('select public.register_for_dates($1, $2, $3, $4, $5, $6)',
    [eventIds, tokens.map(digest), waitlist, person.fullName, person.email, person.workCenterId]));
  return tokens;
}

export type Expected = 'active' | 'waiting';
export const isExpected = (value: string): value is Expected => value === 'active' || value === 'waiting';

/** `expected` es lo que la persona estaba viendo: si ha cambiado, no se hace nada. */
export const release = async (token: string, expected: Expected) => {
  const key = await keyOf(token);
  return asService((c) => c.query('select public.release_own_registration($1, $2)', [key, expected]));
};
export const saveOwnReview = async (token: string, rating: number, comment: string) => {
  const key = await keyOf(token);
  return asService((c) => c.query('select public.save_own_review($1, $2, $3)', [key, rating, comment]));
};
