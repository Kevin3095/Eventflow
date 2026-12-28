'use server';

import { redirect } from 'next/navigation';
import { isEmail } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { mailSoon, writesMail } from '@/lib/mail';
import { allowAttempt, clientAddress } from '@/lib/rate-limit';
import { confirmSubscription, deleteSubscription, requestSubscription, saveSubscription } from '@/lib/subscriptions';

export type SubscribeState = { errors?: { email?: string; centers?: string }; message?: string; email?: string };

const chosen = (formData: FormData) => formData.getAll('centers').map(String).filter(isUuid);

/** No dice si la dirección ya estaba en la lista. Nada empieza hasta confirmarlo desde el correo. */
export async function subscribe(_: SubscribeState, formData: FormData): Promise<SubscribeState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const centers = chosen(formData);
  const errors: NonNullable<SubscribeState['errors']> = {};
  if (!isEmail(email)) errors.email = 'Escribe un correo válido, como nombre@ejemplo.com.';
  if (!centers.length) errors.centers = 'Elige al menos un centro.';
  if (Object.keys(errors).length) return { errors };
  if (!writesMail()) return { message: 'Ahora mismo no se pueden pedir avisos.' };
  // También por dirección: nadie debe poder llenar el buzón de otra persona.
  if (!await allowAttempt(`avisos:${await clientAddress()}`, 20) || !await allowAttempt(`avisos-correo:${email}`, 3)) {
    return { message: 'Demasiados intentos. Espera unos minutos y vuelve a probar.' };
  }
  try {
    await requestSubscription(email, centers);
  } catch (error) {
    const { message = '' } = error as { message?: string };
    if (message === 'INVALID_CENTER') return { errors: { centers: 'Elige un centro de la lista.' } };
    console.error('Error al pedir avisos:', message);
    return { message: 'No se ha podido completar. Inténtalo de nuevo.' };
  }
  mailSoon();
  return { email };
}

/** Confirmar, cambiar o dejar los avisos. La autorización es el propio enlace; funciona sin JavaScript. */
export async function manageSubscription(formData: FormData) {
  const token = String(formData.get('token') ?? '');
  const intent = String(formData.get('intent') ?? '');
  const centers = chosen(formData);
  const page = `/avisos/${encodeURIComponent(token)}`;
  let next = `${page}?hecho=${intent}`;
  if (!await allowAttempt(`avisos-enlace:${await clientAddress()}`, 40)) redirect(`${page}?hecho=espera`);
  if (intent === 'guardado' && !centers.length) redirect(`${page}?hecho=sin-centro`);
  try {
    if (intent === 'confirmado') await confirmSubscription(token);
    else if (intent === 'guardado') await saveSubscription(token, centers);
    else if (intent === 'baja') {
      await deleteSubscription(token);
      next = '/avisos?hecho=baja';
    }
  } catch (error) {
    const { message = '' } = error as { message?: string };
    // Sin suscripción, la propia página explica que el enlace ya no sirve.
    if (message !== 'SUBSCRIPTION_NOT_FOUND') {
      console.error('Error al cambiar los avisos:', message);
      next = `${page}?hecho=error`;
    }
  }
  redirect(next);
}
