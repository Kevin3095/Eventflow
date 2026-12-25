import { getOrganizer } from '@/lib/auth';
import { isUuid } from '@/lib/events';
import { canSeePhoto, isPublicPhoto, readCopy } from '@/lib/photos';

/** Copias WebP: públicas si las usa un evento visible en la web; si no, solo para quien ve el evento en el panel. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; ancho: string }> }) {
  const { id, ancho } = await params;
  const notFound = new Response('La foto no existe.', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (!isUuid(id) || !/^\d{1,4}$/.test(ancho)) return notFound;
  const isPublic = await isPublicPhoto(id);
  if (!isPublic) {
    const organizer = await getOrganizer();
    if (!organizer || !(await canSeePhoto(organizer.id, id))) return notFound;
  }
  const data = await readCopy(id.toLowerCase(), ancho);
  if (!data) return notFound;
  return new Response(new Uint8Array(data), {
    headers: {
      // El contenido de una dirección nunca cambia. Un día, y no más, porque el evento se puede archivar.
      'Content-Type': 'image/webp', 'Cache-Control': `${isPublic ? 'public' : 'private'}, max-age=86400`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
