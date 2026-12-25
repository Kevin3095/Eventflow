// Acceso al panel: contraseñas, sesiones y enlaces para elegir contraseña.
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { asAccounts, asUser, getPool } from './db';
import type { GrantableRole, Role } from './event-options';
import { hashPassword, verifyPassword } from './password.mjs';
import { digest, newToken } from './token';

const COOKIE = 'eventflow_session';
const SESSION_SECONDS = 12 * 60 * 60;
const LINK_DAYS = 7;

export type Organizer = { id: string; fullName: string; role: Role };

async function findOrganizer(id: string): Promise<Organizer | null> {
  const { rows } = await asUser(id, (c) =>
    c.query('select id, full_name as "fullName", role from public.organizers where id = $1 and active', [id]));
  return rows[0] ?? null;
}

export async function login(email: string, password: string): Promise<boolean> {
  const { rows } = await getPool().query(
    `select u.id, c.password_hash from accounts.users u
     join accounts.credentials c on c.user_id = u.id where u.email = $1`, [email.trim().toLowerCase()]);
  if (!rows[0]) {
    await hashPassword(password); // Mismo tiempo de respuesta: no revela si el correo existe.
    return false;
  }
  if (!(await verifyPassword(password, rows[0].password_hash)) || !(await findOrganizer(rows[0].id))) return false;

  await startSession(rows[0].id);
  return true;
}

async function startSession(userId: string) {
  const token = newToken();
  await getPool().query('delete from accounts.sessions where expires_at < now()');
  await getPool().query(
    `insert into accounts.sessions values ($1, $2, now() + make_interval(secs => $3))`,
    [digest(token), userId, SESSION_SECONDS]);
  await getPool().query('update accounts.users set last_sign_in_at = now() where id = $1', [userId]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', path: '/', maxAge: SESSION_SECONDS, secure: process.env.NODE_ENV === 'production',
  });
}

export async function logout() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await getPool().query('delete from accounts.sessions where token_hash = $1', [digest(token)]);
  store.delete(COOKIE);
}

export const getOrganizer = cache(async (): Promise<Organizer | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const { rows } = await getPool().query(
    'select user_id from accounts.sessions where token_hash = $1 and expires_at > now()', [digest(token)]);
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
  insert into accounts.invitations (user_id, token_hash, expires_at) values ($1, $2, now() + make_interval(days => ${LINK_DAYS}))`;

export type Access = { fullName: string; role: GrantableRole; centerIds: string[] };

/** Crea la cuenta sin contraseña, deja su correo por enviar y devuelve el código de su enlace, o null si el correo ya tiene cuenta. */
export async function createAccess(adminId: string, email: string, access: Access): Promise<string | null> {
  const token = newToken();
  return asAccounts(adminId, async (c) => {
    const { rows } = await c.query('insert into accounts.users (email) values ($1) on conflict (email) do nothing returning id', [email]);
    if (!rows[0]) return null;
    await c.query('set local role authenticated');
    await c.query('select public.save_access($1, $2, $3, $4)', [rows[0].id, access.fullName, access.role, access.centerIds]);
    await c.query('set local role eventflow_app');
    await c.query(LINK_SQL, [rows[0].id, digest(token)]);
    await c.query("insert into private.emails (kind, user_id) values ('access', $1)", [rows[0].id]);
    return token;
  });
}

/** Sustituye los enlaces anteriores. La contraseña actual sigue sirviendo hasta que se use el nuevo. */
export async function createAccessLink(adminId: string, personId: string): Promise<string> {
  const token = newToken();
  await asAccounts(adminId, async (c) => {
    await c.query('set local role authenticated');
    await c.query('select public.authorize_access_link($1)', [personId]);
    await c.query('set local role eventflow_app');
    await c.query('delete from accounts.invitations where user_id = $1', [personId]);
    await c.query(LINK_SQL, [personId, digest(token)]);
  });
  return token;
}

/** Al quitar el acceso se cierran sus sesiones y se anula su enlace. */
export const setAccessActive = (adminId: string, personId: string, active: boolean) => asAccounts(adminId, async (c) => {
  await c.query('set local role authenticated');
  await c.query('select public.set_access_active($1, $2)', [personId, active]);
  await c.query('set local role eventflow_app');
  await c.query('delete from accounts.sessions where user_id = $1', [personId]);
  await c.query('delete from accounts.invitations where user_id = $1', [personId]);
});

export const getLinkExpiries = async (personIds: string[]): Promise<Map<string, Date>> =>
  new Map((await getPool().query('select user_id, max(expires_at) as expires_at from accounts.invitations where user_id = any($1) and not reset group by user_id', [personIds])).rows
    .map((r) => [r.user_id, r.expires_at]));

export const getLinkExpiry = async (personId: string): Promise<Date | null> =>
  (await getPool().query('select max(expires_at) as expires_at from accounts.invitations where user_id = $1 and not reset', [personId])).rows[0]?.expires_at ?? null;

/** Pide un enlace para cambiar la contraseña, que llega por correo. Nunca dice si la cuenta existe. */
export const requestPasswordReset = (email: string) => getPool().query('select private.request_password_reset($1)', [email]);

export type Invitation = {
  fullName: string; email: string; role: Role; centers: string[];
  /** Ya tenía acceso y quiere cambiar la contraseña. */
  reset: boolean;
};

/** Consulta un enlace sin gastarlo: WhatsApp y otras aplicaciones lo abren para mostrar la vista previa. */
export async function getInvitation(token: string): Promise<Invitation | null> {
  const { rows } = await getPool().query(
    `select u.id, u.email, i.reset from accounts.invitations i join accounts.users u on u.id = i.user_id
     where i.token_hash = $1 and i.expires_at > now()`, [digest(token)]);
  if (!rows[0]) return null;
  return asUser(rows[0].id, async (c) => (await c.query(
    `select o.full_name as "fullName", $2::text as email, $3::boolean as reset, o.role,
            array(select c.name from public.organizer_centers oc join public.centers c on c.id = oc.center_id
                  where oc.organizer_id = o.id order by c.name) as centers
     from public.organizers o where o.id = $1 and o.active`, [rows[0].id, rows[0].email, rows[0].reset])).rows[0] ?? null);
}

/** Gasta el enlace, guarda la contraseña, cierra las sesiones anteriores e inicia una nueva. */
export async function acceptInvitation(token: string, password: string): Promise<boolean> {
  const hash = await hashPassword(password);
  const userId = await asAccounts('', async (c): Promise<string | null> => {
    const { rows } = await c.query(
      'delete from accounts.invitations where token_hash = $1 and expires_at > now() returning user_id', [digest(token)]);
    if (!rows[0]) return null;
    await c.query(`insert into accounts.credentials (user_id, password_hash) values ($1, $2)
      on conflict (user_id) do update set password_hash = excluded.password_hash`, [rows[0].user_id, hash]);
    await c.query('delete from accounts.sessions where user_id = $1', [rows[0].user_id]);
    await c.query('delete from accounts.invitations where user_id = $1', [rows[0].user_id]);
    return rows[0].user_id;
  });
  if (!userId) return false;
  await startSession(userId);
  return true;
}
