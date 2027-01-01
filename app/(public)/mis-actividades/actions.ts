'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isEmail } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { mailSoon, writesMail } from '@/lib/mail';
import { enter, leave, removeAccount, requestLogin, saveDetails, setAnnouncements } from '@/lib/participant';
import { ACCOUNT } from '@/lib/participant-links';
import { allowAttempt, clientAddress } from '@/lib/rate-limit';

const TOO_MANY = 'Demasiados intentos. Espera unos minutos y vuelve a probar.';
const FAILED = 'No se ha podido completar. Inténtalo de nuevo.';
export type LoginState = { email?: string; error?: string };

/** Envía un enlace para entrar. La respuesta es la misma tenga o no actividades. */
export async function requestLink(_: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  if (!isEmail(email)) return { error: 'Escribe un correo válido, como nombre@ejemplo.com.' };
  if (!writesMail()) return { error: 'EventFlow aún no puede enviar correos.' };
  // También por correo: nadie debe poder llenar el buzón de otra persona.
  if (!await allowAttempt(`cuenta:ip:${await clientAddress()}`, 20) || !await allowAttempt(`cuenta:correo:${email}`, 3)) return { error: TOO_MANY };
  try {
    await requestLogin(email);
  } catch (error) {
    console.error('Error al pedir un enlace para entrar:', (error as Error).message);
    return { error: FAILED };
  }
  mailSoon();
  return { email };
}

/** Entra con el enlace del correo. Hace falta pulsar un botón: hay programas que abren los enlaces por su cuenta. */
export async function enterAccount(formData: FormData): Promise<void> {
  const token = String(formData.get('token') ?? '');
  const ok = token && await allowAttempt(`cuenta:entrar:${await clientAddress()}`, 30) && await enter(token);
  redirect(ok ? ACCOUNT : `${ACCOUNT}?aviso=caducado`);
}

export async function leaveAccount(): Promise<void> {
  await leave();
  redirect(ACCOUNT);
}

export type DetailsState = { ok?: boolean; message?: string; errors?: { fullName?: string; centerId?: string } };
const explain = (error: unknown) => {
  const { message = '' } = error as { message?: string };
  if (message === 'NOT_SIGNED_IN') redirect(ACCOUNT);
  if (message === 'INVALID_CENTER') return 'Elige un centro de la lista y guárdalo.';
  console.error('Error en la cuenta de una persona:', message);
  return FAILED;
};

export async function saveOwnDetails(_: DetailsState, formData: FormData): Promise<DetailsState> {
  const fullName = String(formData.get('fullName') ?? '').trim();
  const centerId = String(formData.get('centerId') ?? '');
  const errors: DetailsState['errors'] = {};
  if (!fullName) errors.fullName = 'Escribe tu nombre y apellidos.';
  else if (fullName.length > 120) errors.fullName = 'Usa como máximo 120 caracteres.';
  if (!isUuid(centerId)) errors.centerId = 'Elige tu centro de trabajo.';
  if (Object.keys(errors).length) return { errors };
  try {
    await saveDetails(fullName, centerId);
  } catch (error) {
    return { message: explain(error) };
  }
  revalidatePath(ACCOUNT);
  return { ok: true, message: 'Datos guardados.' };
}

/** Devuelve el mensaje de error, si lo hay. */
export async function changeAnnouncements(enabled: boolean): Promise<string | null> {
  try {
    await setAnnouncements(enabled === true);
  } catch (error) {
    return explain(error);
  }
  revalidatePath(ACCOUNT);
  return null;
}

/** Borra la cuenta. Las plazas siguen siendo suyas: valen los enlaces de cada una. */
export async function deleteAccount(): Promise<string | null> {
  try {
    await removeAccount();
  } catch (error) {
    return explain(error);
  }
  redirect(`${ACCOUNT}?aviso=borrada`);
}
