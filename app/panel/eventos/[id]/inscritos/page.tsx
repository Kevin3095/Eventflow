import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Occupancy } from '@/components/occupancy';
import { RegistrationList } from '@/components/registration-list';
import { StatusBadge } from '@/components/status-badge';
import { requireOrganizer } from '@/lib/auth';
import { formatDate } from '@/lib/event-options';
import { getEvent, isUuid, listRegistrations } from '@/lib/events';

export const metadata: Metadata = { title: 'Inscritos' };

export default async function RegistrationsPage({ params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireOrganizer();
  const { id } = await params;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event) notFound();
  const registrations = await listRegistrations(organizer.id, id);

  return (
    <>
      <Link className="back" href={`/panel/eventos/${id}`}>← Volver al evento</Link>
      <div className="heading">
        <h1>Inscritos en {event.name}</h1>
        <StatusBadge status={event.status} past={event.past} />
      </div>
      <div className="occupancy wide">
        <p><b>{event.registrations} de {event.capacity} plazas ocupadas</b></p>
        <Occupancy taken={event.registrations} capacity={Number(event.capacity)} />
      </div>
      {registrations.length === 0
        ? <p className="card">Todavía no se ha inscrito nadie.</p>
        : <RegistrationList people={registrations.map(({ createdAt, cancelledAt, ...person }) => ({
          ...person,
          createdAt: formatDate.format(createdAt),
          cancelledAt: cancelledAt && formatDate.format(cancelledAt),
        }))} />}
    </>
  );
}
