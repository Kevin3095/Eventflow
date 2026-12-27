// Límite básico de intentos. Está en la base de datos para que no se pierda al reiniciar. La clave se
// guarda cifrada: con la tabla en la mano no se puede saber de qué dirección o correo se trata.
import { createHmac } from 'node:crypto';
import { headers } from 'next/headers';
import { getPool } from './db';

const digestKey = (key: string) => createHmac('sha256', process.env.DATABASE_URL ?? '').update(key).digest('hex');

/** Cuenta un intento y devuelve false si se superan `limit` en 10 minutos. */
export async function allowAttempt(key: string, limit: number): Promise<boolean> {
  const { rows } = await getPool().query(
    `insert into accounts.attempts as a (key_hash, count, reset_at) values ($1, 1, now() + interval '10 minutes')
     on conflict (key_hash) do update set count = case when a.reset_at <= now() then 1 else a.count + 1 end,
       reset_at = case when a.reset_at <= now() then excluded.reset_at else a.reset_at end
     returning count`, [digestKey(key)]);
  return rows[0].count <= limit;
}

export const clearAttempts = (key: string) => getPool().query('delete from accounts.attempts where key_hash = $1', [digestKey(key)]);

/**
 * Dirección de quien visita. Cualquiera puede inventarse el principio de esta cabecera; solo son de fiar
 * las que añaden los servidores intermedios, que van al final. PROXY_HOPS dice cuántos hay.
 */
export async function clientAddress() {
  const chain = (await headers()).get('x-forwarded-for') ?? 'desconocida';
  const hops = Number(process.env.PROXY_HOPS ?? 0);
  // Para saber qué valor poner al publicar. Solo la cantidad: ninguna dirección.
  if (!hops && process.env.NODE_ENV === 'production') console.warn(`Falta PROXY_HOPS. Direcciones recibidas: ${chain.split(',').length}`);
  return hops > 0 ? chain.split(',').at(-hops)?.trim() ?? chain : chain;
}
