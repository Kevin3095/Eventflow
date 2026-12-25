import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AvailabilityBadge } from '@/components/availability-badge';
import { EventPhoto } from '@/components/event-photo';
import { Court, Icon } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { RegistrationForm } from '@/components/registration-form';
import { CATEGORIES, formatLong, formatMoment, formatWhen, LEVELS, lines } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { getPublicEvent, listActiveCenters } from '@/lib/public-events';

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
  return { title: event?.name ?? 'Página no encontrada' };
}

export default async function PublicEventPage({ params }: Props) {
  const { id } = await params;
  const event = isUuid(id) ? await getPublicEvent(id) : null;
  if (!event) notFound();
  const centers = await listActiveCenters();

  const when = formatWhen(event.startsAt, event.endsAt);
  const taken = event.capacity - event.spots;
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
        </div>
        {event.photo && <div className="hero-media"><EventPhoto photo={event.photo} sizes="(min-width: 56rem) 55vw, 100vw" priority /></div>}
      </section>
      <div className="wrap event-layout">
        <div className="event-info">
          {event.description && <p className="prose lead">{event.description}</p>}
          <dl className="facts">
            <div><dt>Ubicación</dt><dd>{event.location}</dd></div>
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
        </div>
        <div className="signup" id="inscripcion">
          {event.availability === 'soon' ? (
            <div className="signup-soon" role="status">
              <h2>Aún no está abierta</h2>
              <p>Podrás apuntarte desde el {formatMoment(event.registrationOpensAt!)}. Hay {event.spots === 1 ? '1 plaza' : `${event.spots} plazas`}.</p>
            </div>
          ) : <>
          <div className={`signup-head ${event.availability}`}>
            <p><AvailabilityBadge availability={event.availability} spots={event.spots} />
              {event.availability !== 'cancelled' && <span>{taken} de {event.capacity}</span>}</p>
            {event.availability !== 'cancelled' && <Seats taken={taken} capacity={event.capacity} />}
          </div>
          <RegistrationForm key={event.id} eventId={event.id} eventName={event.name} when={when} location={event.location}
            contact={event.contact} centers={centers} unavailable={UNAVAILABLE[event.availability]} />
          </>}
        </div>
      </div>
    </>
  );
}
