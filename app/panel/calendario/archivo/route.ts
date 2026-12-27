import { redirect } from 'next/navigation';
import { requireOrganizer } from '@/lib/auth';
import { calendarOf } from '@/lib/calendar';
import { filterQuery, passes, readCalendarFilter } from '@/lib/calendar-filter';
import { eventUrl } from '@/lib/event-links';
import { listUpcomingDetails } from '@/lib/events';
import { placeAddress } from '@/lib/maps';
import { siteUrl } from '@/lib/site';

/** Próximas actividades publicadas, con los filtros elegidos, para importarlas en otro calendario. */
export async function GET(request: Request) {
  const organizer = await requireOrganizer();
  const search = new URL(request.url).searchParams;
  const filter = readCalendarFilter((key) => search.get(key));
  const events = (await listUpcomingDetails(organizer.id)).filter((e) => passes(filter, e));
  if (!events.length) redirect(`/panel/calendario?${new URLSearchParams({ ...filterQuery(filter), aviso: 'nada' })}`);
  const site = await siteUrl();
  return new Response(calendarOf(events.map((e) => ({
    ...e, place: [e.location, placeAddress(e.mapPlace)].filter(Boolean).join(', '), url: eventUrl(site, e.id),
  }))), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="calendario-eventflow.ics"',
      'Cache-Control': 'private, no-store',
    },
  });
}
