// Acceso al panel en local: contraseñas, sesiones y enlaces para elegir contraseña. Al pasar a Supabase, este es el archivo que se sustituye.
import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { asAccounts, asUser, getPool } from './db';
import type { GrantableRole, Role } from './event-options';
import { hashPassword, verifyPassword } from './password.mjs';

const COOKIE = 'eventflow_session';
const SESSION_SECONDS = 12 * 60 * 60;
const LINK_DAYS = 7;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export type Organizer = { id: string; fullName: string; role: Role };

async function findOrganizer(id: string): Promise<Organizer | null> {
  const { rows } = await asUser(id, (c) =>
    c.query('select id, full_name as "fullName", role from public.organizers where id = $1 and active', [id]));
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

  await startSession(rows[0].id);
  return true;
}

async function startSession(userId: string) {
  const token = randomBytes(32).toString('base64url');
  await getPool().query('delete from local_auth.sessions where expires_at < now()');
  await getPool().query(
    `insert into local_auth.sessions values ($1, $2, now() + make_interval(secs => $3))`,
    [digest(token), userId, SESSION_SECONDS]);
  await getPool().query('update auth.users set last_sign_in_at = now() where id = $1', [userId]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', path: '/', maxAge: SESSION_SECONDS, secure: process.env.NODE_ENV === 'production',
  });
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

/** Pantallas con datos de participantes: todos los roles salvo quien colabora. */
export async function requireManager(): Promise<Organizer> {
  const organizer = await requireOrganizer();
  return organizer.role === 'collaborator' ? notFound() : organizer;
}

/** Pantallas exclusivas de la administración general. Los datos los protege además la base de datos. */
export async function requireAdmin(): Promise<Organizer> {
  const organizer = await requireOrganizer();
  return organizer.role === 'admin' ? organizer : notFound();
}

// Accesos de otras personas. Cada operación es una sola transacción: la función de PostgreSQL
// comprueba que la pide la administración general y, si falla, no queda nada a medias.

const LINK_SQL = `
  insert into local_auth.invitations (user_id, token_hash, expires_at)
  values ($1, $2, now() + make_interval(days => ${LINK_DAYS}))
  on conflict (user_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at`;

export type Access = { fullName: string; role: GrantableRole; centerIds: string[] };

/** Crea la cuenta sin contraseña y devuelve el código de su enlace, o null si el correo ya tiene cuenta. */
export async function createAccess(adminId: string, email: string, access: Access): Promise<string | null> {
  const token = randomBytes(32).toString('base64url');
  return asAccounts(adminId, async (c) => {
    const { rows } = await c.query('insert into auth.users (email) values ($1) on conflict (email) do nothing returning id', [email]);
    if (!rows[0]) return null;
    await c.query('set local role authenticated');
    await c.query('select public.save_access($1, $2, $3, $4)', [rows[0].id, access.fullName, access.role, access.centerIds]);
    await c.query('set local role authenticator');
    await c.query(LINK_SQL, [rows[0].id, digest(token)]);
    return token;
  });
}

/** Sustituye el enlace anterior. La contraseña actual sigue sirviendo hasta que se use el nuevo. */
export async function createAccessLink(adminId: string, personId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await asAccounts(adminId, async (c) => {
    await c.query('set local role authenticated');
    await c.query('select public.authorize_access_link($1)', [personId]);
    await c.query('set local role authenticator');
    await c.query(LINK_SQL, [personId, digest(token)]);
  });
  return token;
}

/** Al quitar el acceso se cierran sus sesiones y se anula su enlace. */
export const setAccessActive = (adminId: string, personId: string, active: boolean) => asAccounts(adminId, async (c) => {
  await c.query('set local role authenticated');
  await c.query('select public.set_access_active($1, $2)', [personId, active]);
  await c.query('set local role authenticator');
  await c.query('delete from local_auth.sessions where user_id = $1', [personId]);
  await c.query('delete from local_auth.invitations where user_id = $1', [personId]);
});

export const getLinkExpiries = async (personIds: string[]): Promise<Map<string, Date>> =>
  new Map((await getPool().query('select user_id, expires_at from local_auth.invitations where user_id = any($1)', [personIds])).rows
    .map((r) => [r.user_id, r.expires_at]));

export const getLinkExpiry = async (personId: string): Promise<Date | null> =>
  (await getPool().query('select expires_at from local_auth.invitations where user_id = $1', [personId])).rows[0]?.expires_at ?? null;

export type Invitation = { fullName: string; email: string; role: Role; centers: string[] };

/** Consulta un enlace sin gastarlo: WhatsApp y otras aplicaciones lo abren para mostrar la vista previa. */
export async function getInvitation(token: string): Promise<Invitation | null> {
  const { rows } = await getPool().query(
    `select u.id, u.email from local_auth.invitations i join auth.users u on u.id = i.user_id
     where i.token_hash = $1 and i.expires_at > now()`, [digest(token)]);
  if (!rows[0]) return null;
  return asUser(rows[0].id, async (c) => (await c.query(
    `select o.full_name as "fullName", $2::text as email, o.role,
            array(select c.name from public.organizer_centers oc join public.centers c on c.id = oc.center_id
                  where oc.organizer_id = o.id order by c.name) as centers
     from public.organizers o where o.id = $1 and o.active`, [rows[0].id, rows[0].email])).rows[0] ?? null);
}

/** Gasta el enlace, guarda la contraseña, cierra las sesiones anteriores e inicia una nueva. */
export async function acceptInvitation(token: string, password: string): Promise<boolean> {
  const hash = await hashPassword(password);
  const userId = await asAccounts('', async (c): Promise<string | null> => {
    const { rows } = await c.query(
      'delete from local_auth.invitations where token_hash = $1 and expires_at > now() returning user_id', [digest(token)]);
    if (!rows[0]) return null;
    await c.query(`insert into local_auth.credentials (user_id, password_hash) values ($1, $2)
      on conflict (user_id) do update set password_hash = excluded.password_hash`, [rows[0].user_id, hash]);
    await c.query('delete from local_auth.sessions where user_id = $1', [rows[0].user_id]);
    return rows[0].user_id;
  });
  if (!userId) return false;
  await startSession(userId);
  return true;
}
