import { isUuid } from '@/lib/events';
import { readShareImage } from '@/lib/photos';
import { getPublicEvent } from '@/lib/public-events';

/** Foto que enseñan WhatsApp y las redes al compartir el enlace. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = isUuid(id) ? await getPublicEvent(id) : null;
  const image = event?.photo && await readShareImage(event.photo);
  if (!image) return new Response('No hay imagen.', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return new Response(new Uint8Array(image), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
  });
}
