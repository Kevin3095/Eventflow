import type { EventLinksData } from '@/components/event-links';
import { googleCalendarUrl, type CalendarEvent } from './calendar';
import { formatLong, formatWhen } from './event-options';
import { mapLinks, placeAddress } from './maps';
import type { PublicEvent } from './public-events';

export const eventUrl = (site: string, id: string) => `${site}/eventos/${id}`;

export function calendarEvent(e: PublicEvent, site: string): CalendarEvent {
  const place = [e.location, placeAddress(e.mapPlace)].filter(Boolean).join(', ');
  return { id: e.id, name: e.name, description: e.description, place, contact: e.contact, startsAt: e.startsAt, endsAt: e.endsAt, url: eventUrl(site, e.id) };
}

/** Datos de los botones de una actividad. Solo lo que ya es público. */
export function eventLinks(e: PublicEvent, site: string): EventLinksData {
  const url = eventUrl(site, e.id);
  const when = formatWhen(e.startsAt, e.endsAt);
  return {
    name: e.name, when, brief: formatLong(e.startsAt), centerName: e.centerName, location: e.location,
    address: placeAddress(e.mapPlace), photo: e.photo, url,
    whatsapp: `https://wa.me/?text=${encodeURIComponent(`${e.name}\n${when}\n${e.centerName}\n${url}`)}`,
    calendarFile: `/eventos/${e.id}/calendario`, googleCalendar: googleCalendarUrl(calendarEvent(e, site)),
    map: mapLinks(e.mapPlace, e.mapTarget),
  };
}
