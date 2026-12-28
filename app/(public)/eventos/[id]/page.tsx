import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AvailabilityBadge } from '@/components/availability-badge';
import { EventCard } from '@/components/event-card';
import { EventLinks } from '@/components/event-links';
import { EventPhoto } from '@/components/event-photo';
import { Court, Icon } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { RegistrationForm } from '@/components/registration-form';
import { eventLinks, eventUrl } from '@/lib/event-links';
import { CATEGORIES, formatLong, formatMoment, formatWhen, LEVELS, lines } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { placeAddress } from '@/lib/maps';
import { sendsMail, writesMail } from '@/lib/mail';
import { SHARE_SIZE } from '@/lib/photos';
import { getPrivacy } from '@/lib/privacy';
import { canWait, getPublicEvent, listActiveCenters, listPublicEvents } from '@/lib/public-events';
import { siteUrl } from '@/lib/site';

type Props = { params: Promise<{ id: string }> };

const UNAVAILABLE = {
  open: undefined,
  soon: undefined, // Tiene su propio aviso, con la fecha de apertura.
  full: 'Este evento está completo.',
  closed: 'El plazo de inscripción ha terminado.',
  past: 'Esta actividad ya se ha celebrado.',
  cancelled: 'Este evento se ha cancelado y no admite inscripciones.',
};

/** Una casilla por plaza; con aforos grandes, una barra. */
function Seats({ taken, capacity }: { taken: number; capacity: number }) {
  if (capacity > 40) return <Occupancy taken={taken} capacity={capacity} />;
  return (
    <span className="seats" aria-hidden="true">
      {Array.from({ length: capacity }, (_, i) => <i key={i} className={i < taken ? 'taken' : undefined} />)}
    </span>
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const event = isUuid(id) ? await getPublicEvent(id) : null;
  if (!event) return { title: 'Página no encontrada' };
  // Lo que enseñan WhatsApp y las redes al compartir el enlace.
  const url = eventUrl(await siteUrl(), event.id);
  const description = `${formatWhen(event.startsAt, event.endsAt)} · ${event.centerName}`;
  return {
    title: event.name, description,
    openGraph: {
      title: event.name, description, url, siteName: 'EventFlow', locale: 'es_ES', type: 'website',
      images: event.photo ? [{ url: `${url}/imagen`, ...SHARE_SIZE, alt: event.photo.alt, type: 'image/jpeg' }] : undefined,
    },
  };
}

export default async function PublicEventPage({ params }: Props) {
  const { id } = await params;
  const event = isUuid(id) ? await getPublicEvent(id) : null;
  if (!event) notFound();
  const [centers, upcoming, site, privacy] = await Promise.all([listActiveCenters(), listPublicEvents(), siteUrl(), getPrivacy()]);
  const mail = sendsMail();
  const finished = event.availability === 'past' || event.availability === 'cancelled';
  const links = finished ? null : <EventLinks data={eventLinks(event, site)} />;
  const address = placeAddress(event.mapPlace);
  // Con plazas; primero las del mismo centro. Dentro de cada grupo ya vienen por fecha.
  const others = upcoming.filter((e) => e.id !== event.id && e.availability === 'open')
    .sort((a, b) => Number(b.centerId === event.centerId) - Number(a.centerId === event.centerId)).slice(0, 3);

  const when = formatWhen(event.startsAt, event.endsAt);
  const taken = event.capacity - event.spots;
  const waitlist = canWait(event);
  const waiting = event.waiting === 1 ? '1 persona espera' : `${event.waiting} personas esperan`;
  const lists = ([['Qué llevar', lines(event.whatToBring)], ['Normas', lines(event.rules)]] as const).filter(([, items]) => items.length);

  return (
    <>
      <section className={event.photo ? 'hero event with-photo' : 'hero event'}>
        {!event.photo && <Court />}
        <div className="wrap hero-text">
          <Link className="back" href="/#actividades">← Todas las actividades</Link>
          <h1>{event.name}</h1>
          <p className="when">{when}</p>
          {event.availability === 'open' && <a className="button jump" href="#inscripcion">Ir a la inscripción</a>}
          {waitlist && <a className="button jump" href="#inscripcion">Ir a la lista de espera</a>}
        </div>
        {event.photo && <div className="hero-media"><EventPhoto photo={event.photo} sizes="(min-width: 56rem) 55vw, 100vw" priority /></div>}
      </section>
      <div className="wrap event-layout">
        <div className="event-info">
          {event.description && <p className="prose lead">{event.description}</p>}
          {links}
          <dl className="facts">
            <div><dt>Ubicación</dt><dd>{event.location}{address && address !== event.location && <span className="address">{address}</span>}</dd></div>
            <div><dt>Centro organizador</dt><dd>{event.centerName}</dd></div>
            <div><dt>{event.sportName ? 'Deporte' : 'Categoría'}</dt><dd>{event.sportName ?? CATEGORIES[event.category]}</dd></div>
            {event.level && <div><dt>Nivel</dt><dd>{LEVELS[event.level]}</dd></div>}
            <div><dt>Apúntate antes del</dt><dd>{formatLong(event.registrationDeadline)}</dd></div>
            <div><dt>Contacto</dt><dd>{event.contact}</dd></div>
          </dl>
          {lists.length > 0 && (
            <div className="checklists">
              {lists.map(([title, items]) => (
                <section key={title}>
                  <h2>{title}</h2>
                  <ul className="ticks">{items.map((text, i) => <li key={i}><Icon name="check" />{text}</li>)}</ul>
                </section>
              ))}
            </div>
          )}
          {waitlist && (
            <section className="how-waiting">
              <h2>Cómo funciona la lista de espera</h2>
              <ol>
                <li>Te apuntas y ves qué puesto tienes.</li>
                <li>Si alguien deja su plaza, pasa a ser de la primera persona de la lista.</li>
                <li>{mail ? 'Te escribiremos si te toca. En tu enlace privado puedes ver tu puesto o salir de la lista.' : 'En tu enlace privado puedes mirar cuando quieras si ya tienes plaza, o salir de la lista.'}</li>
              </ol>
            </section>
          )}
        </div>
        <div className="signup" id="inscripcion">
          {event.availability === 'soon' ? (
            <div className="signup-soon" role="status">
              <h2>Aún no está abierta</h2>
              <p>Podrás apuntarte desde el {formatMoment(event.registrationOpensAt!)}. Hay {event.spots === 1 ? '1 plaza' : `${event.spots} plazas`}.</p>
            </div>
          ) : <>
          <div className={`signup-head ${waitlist ? 'waitlist' : event.availability}`}>
            <p><AvailabilityBadge availability={event.availability} spots={event.spots} />
              {event.availability !== 'cancelled' && <span>{taken} de {event.capacity}{waitlist && event.waiting > 0 && ` · ${waiting}`}</span>}</p>
            {event.availability !== 'cancelled' && <Seats taken={taken} capacity={event.capacity} />}
          </div>
          <RegistrationForm key={event.id} eventId={event.id} eventName={event.name} when={when} location={event.location}
            contact={event.contact} centers={centers} unavailable={waitlist ? undefined : UNAVAILABLE[event.availability]}
            waitlist={waitlist ? { waiting: event.waiting, until: formatMoment(event.registrationDeadline) } : undefined}
            photo={event.photo} links={links} mail={mail} announcements={writesMail()} privacy={privacy} />
          </>}
        </div>
      </div>
      {others.length > 0 && (
        <section className="others">
          <div className="wrap section">
            <h2>Otras actividades</h2>
            <ul className="event-cards">{others.map((e) => (
              <li key={e.id} className="event-card open"><EventCard {...e} href={`/eventos/${e.id}`} /></li>
            ))}</ul>
          </div>
        </section>
      )}
    </>
  );
}
