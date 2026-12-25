import { getPool } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** Para que el alojamiento sepa si la web y la base de datos funcionan. No da ningún detalle. */
export async function GET() {
  const ok = await getPool().query('select 1').then(() => true, () => false);
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
