// Límite básico de intentos, en memoria para no guardar direcciones IP.
// Es holgado porque en un centro muchas personas comparten la misma dirección.
const LIMIT = 30;
const WINDOW_MS = 10 * 60 * 1000;

const store = globalThis as unknown as { eventflowAttempts?: Map<string, { count: number; resetAt: number }> };

/** Cuenta un intento y devuelve false si se ha superado el límite. */
export function allowAttempt(key: string): boolean {
  const attempts = (store.eventflowAttempts ??= new Map());
  const now = Date.now();
  for (const [k, entry] of attempts) if (entry.resetAt <= now) attempts.delete(k);
  const entry = attempts.get(key) ?? { count: 0, resetAt: now + WINDOW_MS };
  entry.count += 1;
  attempts.set(key, entry);
  return entry.count <= LIMIT;
}
