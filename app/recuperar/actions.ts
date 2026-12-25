'use server';

import { requestPasswordReset } from '@/lib/auth';
import { isEmail } from '@/lib/event-options';
import { mailMode, mailSoon } from '@/lib/mail';
import { allowAttempt, clientAddress } from '@/lib/rate-limit';

export type ResetState = { error?: string; email?: string };

/** La respuesta es la misma exista o no la cuenta: así nadie averigua quién tiene acceso. */
export async function requestReset(_: ResetState, formData: FormData): Promise<ResetState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  if (!isEmail(email)) return { error: 'Escribe un correo válido, como nombre@ejemplo.com.' };
  if (mailMode() === 'off') return { error: 'Ahora no se pueden enviar correos. Pide un enlace a la administración.' };
  if (!await allowAttempt(`recuperar:ip:${await clientAddress()}`, 20)) return { error: 'Demasiados intentos. Espera 10 minutos y vuelve a probar.' };
  // Por cuenta, en silencio: nadie puede llenar de correos a otra persona.
  if (await allowAttempt(`recuperar:cuenta:${email}`, 3)) {
    await requestPasswordReset(email);
    mailSoon();
  }
  return { email };
}
