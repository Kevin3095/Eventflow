// Una actividad tal como la cuenta la web pública, ya escrita: la usan su página y su ficha en el mapa.
import type { Metadata } from 'next';
import type { EventLinksData } from '@/components/event-links';
import { eventLinks, eventUrl } from './event-links';
import { CATEGORIES, formatDay, formatLong, formatMoment, formatWhen, LEVELS, lines } from './event-options';
import { isUuid } from './events';
import { sendsMail, writesMail } from './mail';
import { placeAddress } from './maps';
import { ownPath } from './own-registration';
import { getPerson, listOwnActivities } from './participant';
import { SHARE_SIZE } from './photos';
import type { Photo } from './photo-options';
import { getPrivacy, type Privacy } from './privacy';
import { canWait, datesToChoose, dayAndTime, dayOf, getPublicEvent, listActiveCenters, listPublicEvents, seriesParts, seriesWhen, type Availability, type DateChoice, type PublicEvent } from './public-events';
import { siteUrl } from './site';

/** Todo es texto o números: viaja tal cual al navegador. */
export type Activity = {
  id: string; name: string; description: string; photo: Photo | null; placeId: string | null;
  when: string;
  /** Lo mismo que `when`, en dos partes: el día y la hora. */
  day: string; time: string;
  location: string;
  /** Dirección, si dice algo más que el lugar. */
  address: string | null;
  centerName: string; sportId: string | null; sportName: string | null; category: string;
  /** Nivel, plazas o fechas, hasta cuándo apuntarse y contacto. */
  facts: [label: string, value: string][];
  lists: [title: string, items: string[]][];
  availability: Availability; capacity: number; spots: number; taken: number; waiting: number;
  /** Con alguna fecha completa en la que se puede esperar. */
  waitlist: boolean;
  /** Desde cuándo se puede apuntar, si aún no está abierta. */
  opens: string | null;
  /** Se repite: las fechas que faltan, y qué pasa con la del enlace si ya no cuenta. */
  dates: DateChoice[] | null; chosen: string[]; seriesId: string | null; notice: string | null;
  /** Lo que tiene en ella quien ha entrado en «Mis actividades». */
  mine: { active: boolean; place: number; href: string } | null;
  links: EventLinksData | null;
  form: {
    contact: string; centers: { id: string; name: string }[]; mail: boolean; announcements: boolean; privacy: Privacy;
    person: { fullName: string; email: string; centerId: string; centerName: string } | null;
    /** Hasta cuándo avanza la lista de espera. */
    until: string;
  };
};

/** Las fechas que faltan de su serie, o nulo si se enseña sola: no se repite o solo queda esta. */
function seriesOf(event: PublicEvent, upcoming: PublicEvent[]) {
  const dates = event.seriesId ? upcoming.filter((e) => e.seriesId === event.seriesId) : [];
  const alive = dates.filter((e) => e.availability !== 'cancelled' && e.startsAt.getTime() > Date.now());
  return alive.length > 1 || (alive.length === 1 && alive[0].id !== event.id) ? dates.filter((e) => e.startsAt.getTime() > Date.now()) : null;
}

/** `someoneElse`: quien ha entrado quiere apuntar a otra persona. */
export async function getActivity(id: string, someoneElse = false): Promise<Activity | null> {
  const event = isUuid(id) ? await getPublicEvent(id) : null;
  if (!event) return null;
  const [centers, upcoming, site, privacy, signedIn, own] = await Promise.all([listActiveCenters(), listPublicEvents(), siteUrl(), getPrivacy(), getPerson(), listOwnActivities()]);
  const series = seriesOf(event, upcoming);
  // Con la cuenta abierta y los datos completos no hay que volver a escribirlos.
  const person = signedIn?.fullName && signedIn.centerId && centers.some((c) => c.id === signedIn.centerId) && !someoneElse
    ? { fullName: signedIn.fullName, email: signedIn.email, centerId: signedIn.centerId, centerName: signedIn.centerName! } : null;
  const finished = !series && (event.availability === 'past' || event.availability === 'cancelled');
  const mine = person && !series && !finished ? own.find((a) => a.eventId === event.id) : undefined;
  const mail = sendsMail();
  const address = placeAddress(event.mapPlace);
  const alive = series?.filter((e) => e.availability !== 'cancelled') ?? [];
  const dates = series && datesToChoose(series, new Map(person ? own.map((a) => [a.eventId, a.status === 'active' ? 'Ya tienes plaza' : `Ya estás en la lista, puesto ${a.place}`]) : []));
  const day = dayOf(event.startsAt).toLowerCase();
  return {
    id: event.id, name: event.name, description: event.description, photo: event.photo, placeId: event.placeId,
    when: series ? seriesWhen(series) : formatWhen(event.startsAt, event.endsAt),
    ...(series ? seriesParts(series) : dayAndTime(event)),
    location: event.location, address: address !== event.location ? address : null,
    centerName: event.centerName, sportId: event.sportId, sportName: event.sportName, category: CATEGORIES[event.category],
    facts: [
      ...(event.level ? [['Nivel', LEVELS[event.level]] as [string, string]] : []),
      ...(series ? [['Plazas', `${event.capacity} cada fecha`], ['Fechas', `${alive.length}, hasta el ${formatDay.format(alive.at(-1)!.startsAt)}`]] as [string, string][]
        : [['Apúntate antes del', formatLong(event.registrationDeadline)]] as [string, string][]),
      ['Contacto', event.contact],
    ],
    lists: ([['Qué llevar', lines(event.whatToBring)], ['Normas', lines(event.rules)]] as [string, string[]][]).filter(([, items]) => items.length),
    availability: event.availability, capacity: event.capacity, spots: event.spots, taken: event.capacity - event.spots, waiting: event.waiting,
    waitlist: series ? series.some(canWait) : canWait(event),
    opens: !series && event.availability === 'soon' ? formatMoment(event.registrationOpensAt!) : null,
    dates, chosen: dates?.filter((d) => d.id === event.id && d.open && !d.full).map((d) => d.id) ?? [], seriesId: event.seriesId,
    notice: !series ? null : event.availability === 'cancelled' ? `El ${day} se ha cancelado. Estas son las fechas que faltan.`
      : series.some((e) => e.id === event.id) ? null : `El ${day} ya pasó. Estas son las fechas que faltan.`,
    mine: mine ? { active: mine.status === 'active', place: mine.place ?? 0, href: ownPath(mine.id) } : null,
    links: finished ? null : eventLinks(series?.[0] ?? event, site, series ? seriesWhen(series) : undefined),
    form: { contact: event.contact, centers, mail, announcements: writesMail(), privacy, person, until: formatMoment(event.registrationDeadline) },
  };
}

/** Lo que enseñan WhatsApp y las redes al compartir el enlace. */
export async function activityMetadata(id: string): Promise<Metadata | null> {
  const event = isUuid(id) ? await getPublicEvent(id) : null;
  if (!event) return null;
  const url = eventUrl(await siteUrl(), event.id);
  const series = event.seriesId ? seriesOf(event, await listPublicEvents()) : null;
  const description = `${series ? seriesWhen(series) : formatWhen(event.startsAt, event.endsAt)} · ${event.centerName}`;
  return {
    title: event.name, description,
    openGraph: {
      title: event.name, description, url, siteName: 'EventFlow', locale: 'es_ES', type: 'website',
      images: event.photo ? [{ url: `${url}/imagen`, ...SHARE_SIZE, alt: event.photo.alt, type: 'image/jpeg' }] : undefined,
    },
  };
}
