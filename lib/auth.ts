// Acceso de organizadores en local. Al pasar a Supabase, este es el archivo que se sustituye.
import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { asUser, getPool } from './db';
import { hashPassword, verifyPassword } from './password.mjs';

const COOKIE = 'eventflow_session';
const SESSION_SECONDS = 12 * 60 * 60;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export type Organizer = { id: string; fullName: string };

async function findOrganizer(id: string): Promise<Organizer | null> {
  const { rows } = await asUser(id, (c) =>
    c.query('select id, full_name as "fullName" from public.organizers where id = $1 and active', [id]));
  return rows[0] ?? null;
}

export async function login(email: string, password: string): Promise<boolean> {
  const { rows } = await getPool().query(
    `select u.id, c.password_hash from auth.users u
     join local_auth.credentials c on c.user_id = u.id where u.email = $1`, [email.trim().toLowerCase()]);
  if (!rows[0]) {
    await hashPassword(password); // Mismo tiempo de respuesta: no revela si el correo existe.
    return false;
  }
  if (!(await verifyPassword(password, rows[0].password_hash)) || !(await findOrganizer(rows[0].id))) return false;

  const token = randomBytes(32).toString('base64url');
  await getPool().query('delete from local_auth.sessions where expires_at < now()');
  await getPool().query(
    `insert into local_auth.sessions values ($1, $2, now() + make_interval(secs => $3))`,
    [digest(token), rows[0].id, SESSION_SECONDS]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', path: '/', maxAge: SESSION_SECONDS, secure: process.env.NODE_ENV === 'production',
  });
  return true;
}

export async function logout() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await getPool().query('delete from local_auth.sessions where token_hash = $1', [digest(token)]);
  store.delete(COOKIE);
}

export const getOrganizer = cache(async (): Promise<Organizer | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const { rows } = await getPool().query(
    'select user_id from local_auth.sessions where token_hash = $1 and expires_at > now()', [digest(token)]);
  return rows[0] ? findOrganizer(rows[0].user_id) : null;
});

/** Obligatorio en cada página y acción del panel. */
export async function requireOrganizer(): Promise<Organizer> {
  return (await getOrganizer()) ?? redirect('/login');
}
