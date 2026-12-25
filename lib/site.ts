import { headers } from 'next/headers';

/** Dirección pública de la web, sin barra final. Al publicarla se fija con SITE_URL. */
export async function siteUrl() {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  const h = await headers();
  return `${h.get('x-forwarded-proto')?.split(',')[0] ?? 'http'}://${h.get('host')}`;
}
