import { calendarFile } from '@/lib/calendar';
import { calendarEvent } from '@/lib/event-links';
import { plain } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { getPublicEvent } from '@/lib/public-events';
import { siteUrl } from '@/lib/site';

/** Archivo de calendario de una actividad que aún no ha terminado. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = isUuid(id) ? await getPublicEvent(id) : null;
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (!event || ['cancelled', 'past'].includes(event.availability)) return new Response('La actividad no está disponible.', { status: 404, headers });
  const name = plain(event.name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'actividad';
  return new Response(calendarFile(calendarEvent(event, await siteUrl())), {
    headers: { ...headers, 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}.ics"` },
  });
}
