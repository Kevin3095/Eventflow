import { hasPoster } from '@/components/event-heading';
import { requireManager } from '@/lib/auth';
import { fileResponse, fileSlug, notFoundResponse } from '@/lib/download';
import { formatMoment, formatWhen } from '@/lib/event-options';
import { getEvent, isUuid } from '@/lib/events';
import { readShareImage } from '@/lib/photos';
import { siteUrl } from '@/lib/site';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireManager();
  const { id } = await params;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event || !hasPoster(event)) return notFoundResponse('El cartel no existe.');
  const photo = event.photoId ? await readShareImage({
    id: event.photoId, width: event.photoWidth!, height: event.photoHeight!, alt: event.photoAlt, x: Number(event.photoX), y: Number(event.photoY),
  }) : null;
  const { posterPdf } = await import('@/lib/pdf');
  return fileResponse(await posterPdf({
    name: event.name, when: formatWhen(event.start, event.end), place: event.location, spots: event.capacity === '1' ? '1 plaza' : `${event.capacity} plazas`,
    until: `Hasta el ${formatMoment(event.deadline)}`, url: `${await siteUrl()}/eventos/${id}`,
  }, photo), `cartel-${fileSlug(event.name)}.pdf`);
}
