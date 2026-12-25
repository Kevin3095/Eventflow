import { requireOrganizer } from '@/lib/auth';
import { isUuid } from '@/lib/events';
import { canSeeOriginal, readOriginal } from '@/lib/photos';

/** Descarga del original, tal como se subió. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireOrganizer();
  const { id } = await params;
  const photo = isUuid(id) && await canSeeOriginal(organizer.id, id) ? await readOriginal(id) : null;
  if (!photo) return new Response('La foto no existe.', { status: 404 });
  return new Response(new Uint8Array(photo.data), {
    headers: {
      'Content-Type': photo.type, 'Content-Disposition': `attachment; filename="${photo.name}"`,
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    },
  });
}
