import pg from 'pg';
import { connection } from './database-url.mjs';

// Se guarda en globalThis para no abrir conexiones nuevas en cada recarga en desarrollo.
const store = globalThis as unknown as { eventflowPool?: pg.Pool };

export function getPool(): pg.Pool {
  if (!store.eventflowPool) {
    if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL. Arranca la aplicación con "npm run dev".');
    store.eventflowPool = new pg.Pool({
      ...connection(process.env.DATABASE_URL, process.env.DATABASE_CA), max: Number(process.env.DATABASE_POOL ?? 10),
    });
    store.eventflowPool.on('error', (error) => console.error('Conexión con la base de datos perdida:', error.message));
  }
  return store.eventflowPool;
}

type Work<T> = (client: pg.PoolClient) => Promise<T>;

/** Consultas de quien usa el panel: se aplican sus políticas RLS. */
export const asUser = <T>(userId: string, fn: Work<T>) => asRole('authenticated', userId, fn);
/** Consultas de la zona pública: solo centros activos y get_public_events(). */
export const asAnon = <T>(fn: Work<T>) => asRole('anon', '', fn);
/** Solo para inscribir y para el enlace privado de cada persona. Se salta las políticas RLS: no usar para nada más. */
export const asService = <T>(fn: Work<T>) => asRole('service_role', '', fn);

/** Cuentas y contraseñas (lib/auth.ts). Para lo demás, cambiar a `authenticated` dentro de la misma transacción. */
export const asAccounts = <T>(userId: string, fn: Work<T>) => asRole('eventflow_app', userId, fn);

async function asRole<T>(role: 'anon' | 'authenticated' | 'service_role' | 'eventflow_app', userId: string, fn: Work<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('begin');
    await client.query(`set local role ${role}`);
    await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
