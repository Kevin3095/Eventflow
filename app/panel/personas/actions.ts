'use server';

import { revalidatePath } from 'next/cache';
import { createAccess, createAccessLink, requireOrganizer, setAccessActive, type Access } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { GRANTABLE_ROLES, isEmail, type AccessState, type GrantableRole } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { mailSoon, sendsMail } from '@/lib/mail';

// La base de datos comprueba en cada operación que la pide la administración general.
const ERRORS: Record<string, AccessState> = {
  NOT_AUTHORIZED: { message: 'No tienes permiso para hacer este cambio.' },
  INVALID_DATA: { message: 'Revisa los datos.' },
  INVALID_CENTER: { errors: { centers: 'Elige al menos un centro de la lista.' } },
  ACCESS_NOT_FOUND: { message: 'Este acceso ha cambiado. Recarga la página.' },
};

async function run(work: (adminId: string) => Promise<AccessState | void>): Promise<AccessState> {
  const admin = await requireOrganizer();
  let state: AccessState;
  try {
    state = (await work(admin.id)) ?? { ok: true };
  } catch (error) {
    const { message = '' } = error as { message?: string };
    if (!Object.hasOwn(ERRORS, message)) {
      console.error('Error al gestionar accesos:', message);
      return { message: 'No se ha podido guardar. Inténtalo de nuevo.' };
    }
    state = ERRORS[message];
  }
  revalidatePath('/panel', 'layout');
  return state;
}

function readAccess(formData: FormData) {
  const access: Access = {
    fullName: String(formData.get('fullName') ?? '').trim(),
    role: String(formData.get('role') ?? '') as GrantableRole,
    centerIds: formData.getAll('centers').map(String),
  };
  const errors: NonNullable<AccessState['errors']> = {};
  if (!access.fullName) errors.fullName = 'Escribe el nombre y los apellidos.';
  else if (access.fullName.length > 120) errors.fullName = 'Usa como máximo 120 caracteres.';
  if (!Object.hasOwn(GRANTABLE_ROLES, access.role)) errors.role = 'Elige qué podrá hacer.';
  if (!access.centerIds.length || !access.centerIds.every(isUuid)) errors.centers = 'Elige al menos un centro.';
  return { access, errors };
}

export async function grantAccess(formData: FormData): Promise<AccessState> {
  const { access, errors } = readAccess(formData);
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  if (!isEmail(email)) errors.email = 'Escribe un correo válido, como nombre@ejemplo.com.';
  if (Object.keys(errors).length) return { errors };
  return run(async (adminId) => {
    const token = await createAccess(adminId, email, access);
    if (!token) return { errors: { email: 'Este correo ya tiene una cuenta. Búscala en la lista.' } };
    mailSoon();
    return { ok: true, token, mailed: sendsMail() };
  });
}

export async function changeAccess(personId: string, formData: FormData): Promise<AccessState> {
  const { access, errors } = readAccess(formData);
  if (Object.keys(errors).length) return { errors };
  if (!isUuid(personId)) return ERRORS.ACCESS_NOT_FOUND;
  return run(async (adminId) => {
    const { rowCount } = await asUser(adminId, (c) => c.query('select public.save_access(id, $2, $3, $4) from public.organizers where id = $1',
      [personId, access.fullName, access.role, access.centerIds]));
    if (!rowCount) return ERRORS.ACCESS_NOT_FOUND;
  });
}

export async function newAccessLink(personId: string): Promise<AccessState> {
  if (!isUuid(personId)) return ERRORS.ACCESS_NOT_FOUND;
  return run(async (adminId) => ({ ok: true, token: await createAccessLink(adminId, personId) }));
}

export async function toggleAccess(personId: string, active: boolean): Promise<AccessState> {
  if (!isUuid(personId) || typeof active !== 'boolean') return ERRORS.ACCESS_NOT_FOUND;
  return run((adminId) => setAccessActive(adminId, personId, active));
}
