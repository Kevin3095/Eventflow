import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AvailabilityBadge } from '@/components/availability-badge';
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

  return (
    <>
      <Link className="back" href="/">← Próximas actividades</Link>
      <div className="heading">
        <h1>{event.name}</h1>
        <AvailabilityBadge availability={event.availability} spots={event.spots} />
      </div>
      {event.description && <p className="prose">{event.description}</p>}
      <dl className="card facts">
        <div><dt>Fecha</dt><dd>{formatDate.formatRange(event.startsAt, event.endsAt)}</dd></div>
        <div><dt>Ubicación</dt><dd>{event.location}</dd></div>
        <div><dt>Centro organizador</dt><dd>{event.centerName}</dd></div>
        <div><dt>Categoría</dt><dd>{CATEGORIES[event.category]}</dd></div>
        <div><dt>Límite de inscripción</dt><dd>{formatDate.format(event.registrationDeadline)}</dd></div>
        <div><dt>Contacto</dt><dd>{event.contact}</dd></div>
      </dl>
      <RegistrationForm key={event.id} eventId={event.id} eventName={event.name} contact={event.contact}
        centers={centers} unavailable={UNAVAILABLE[event.availability]} />
    </>
  );
}
