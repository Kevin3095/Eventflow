import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AvailabilityBadge } from '@/components/availability-badge';
import { Court } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { RegistrationForm } from '@/components/registration-form';
import { CATEGORIES, formatDate } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { getPublicEvent, listActiveCenters } from '@/lib/public-events';

type Props = { params: Promise<{ id: string }> };

const UNAVAILABLE = {
  open: undefined,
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

  const when = formatDate.formatRange(event.startsAt, event.endsAt);
  const taken = event.capacity - event.spots;

  return (
    <>
      <section className="hero event">
        <Court />
        <div className="wrap hero-text">
          <Link className="back" href="/#actividades">← Todas las actividades</Link>
          <h1>{event.name}</h1>
          <p className="when">{when}</p>
          {event.availability === 'open' && <a className="button jump" href="#inscripcion">Ir a la inscripción</a>}
        </div>
      </section>
      <div className="wrap event-layout">
        <div className="event-info">
          {event.description && <p className="prose lead">{event.description}</p>}
          <dl className="facts">
            <div><dt>Ubicación</dt><dd>{event.location}</dd></div>
            <div><dt>Centro organizador</dt><dd>{event.centerName}</dd></div>
            <div><dt>Apúntate antes del</dt><dd>{formatDate.format(event.registrationDeadline)}</dd></div>
            <div><dt>Contacto</dt><dd>{event.contact}</dd></div>
            <div><dt>Categoría</dt><dd>{CATEGORIES[event.category]}</dd></div>
          </dl>
        </div>
        <div className="signup" id="inscripcion">
          <div className={`signup-head ${event.availability}`}>
            <p><AvailabilityBadge availability={event.availability} spots={event.spots} />
              {event.availability !== 'cancelled' && <span>{taken} de {event.capacity}</span>}</p>
            {event.availability !== 'cancelled' && <Seats taken={taken} capacity={event.capacity} />}
          </div>
          <RegistrationForm key={event.id} eventId={event.id} eventName={event.name} when={when} location={event.location}
            contact={event.contact} centers={centers} unavailable={UNAVAILABLE[event.availability]} />
        </div>
      </div>
    </>
  );
}
