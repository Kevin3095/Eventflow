// Avisos de actividades nuevas para quien los pide, sin cuenta. El enlace que llega al correo es la única autorización.
import { connection } from 'next/server';
import { asService } from './db';
import { digest } from './token';

export type Subscription = { email: string; centers: { id: string; name: string; state: 'none' | 'pending' | 'confirmed' }[] };

/** Solo consulta: abrir el enlace, o que lo abra un programa de correo, no cambia nada. */
export async function getSubscription(token: string): Promise<Subscription | null> {
  await connection();
  return asService(async (c) => (await c.query('select email, centers from public.get_subscription($1)', [digest(token)])).rows[0] ?? null);
}

/** Deja el correo de confirmación por enviar. Hasta que se confirma, no se avisa de nada. */
export const requestSubscription = (email: string, centers: string[]) =>
  asService((c) => c.query('select public.request_subscription($1, $2)', [email, centers]));
export const confirmSubscription = (token: string) =>
  asService((c) => c.query('select public.confirm_subscription($1)', [digest(token)]));
export const saveSubscription = (token: string, centers: string[]) =>
  asService((c) => c.query('select public.save_subscription($1, $2)', [digest(token), centers]));
export const deleteSubscription = (token: string) =>
  asService((c) => c.query('select public.delete_subscription($1)', [digest(token)]));
