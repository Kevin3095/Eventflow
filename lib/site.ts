import { headers } from 'next/headers';

/** La que se fija al publicar. Render define la suya. */
export const publishedUrl = () => (process.env.SITE_URL ?? process.env.RENDER_EXTERNAL_URL)?.replace(/\/+$/, '');

/** Dirección pública de la web, sin barra final. Al publicarla se fija con SITE_URL. */
export async function siteUrl() {
  const published = publishedUrl();
  if (published) return published;
  const h = await headers();
  return `${h.get('x-forwarded-proto')?.split(',')[0] ?? 'http'}://${h.get('host')}`;
}
