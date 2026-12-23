// Límite básico de intentos, en memoria para no guardar direcciones IP.
import { headers } from 'next/headers';

const WINDOW_MS = 10 * 60 * 1000;

const store = globalThis as unknown as { eventflowAttempts?: Map<string, { count: number; resetAt: number }> };

/** Cuenta un intento y devuelve false si se superan `limit` en 10 minutos. */
export function allowAttempt(key: string, limit: number): boolean {
  const attempts = (store.eventflowAttempts ??= new Map());
  const now = Date.now();
  for (const [k, entry] of attempts) if (entry.resetAt <= now) attempts.delete(k);
  const entry = attempts.get(key) ?? { count: 0, resetAt: now + WINDOW_MS };
  entry.count += 1;
  attempts.set(key, entry);
  return entry.count <= limit;
}

export const clearAttempts = (key: string) => store.eventflowAttempts?.delete(key);

export const clientAddress = async () => (await headers()).get('x-forwarded-for') ?? 'desconocida';
