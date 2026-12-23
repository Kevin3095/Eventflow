import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { RegistrationManager } from '@/components/registration-manager';
import { StatusBadge } from '@/components/status-badge';
import { requireOrganizer } from '@/lib/auth';
import { ATTENDANCE, formatDate } from '@/lib/event-options';
import { getEvent, isUuid, listCenters, listRegistrations, type Registration } from '@/lib/events';

export const metadata: Metadata = { title: 'Inscritos' };

const otherState = (o: Registration['others'][number]) =>
  o.status === 'cancelled' ? 'Cancelada' : o.upcoming ? 'Próxima' : ATTENDANCE[o.attendance];

export default async function RegistrationsPage({ params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireOrganizer();
  const { id } = await params;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event) notFound();
  const [registrations, centers] = await Promise.all([listRegistrations(organizer.id, id), listCenters(organizer.id)]);

  return (
    <>
      <Link className="back" href={`/panel/eventos/${id}`}>← Volver al evento</Link>
      <RegistrationManager key={id} eventId={id} eventName={event.name} capacity={Number(event.capacity)}
        started={event.started} editable={event.status === 'published'}
        badge={<StatusBadge status={event.status} past={event.past} full={event.registrations >= Number(event.capacity)} />}
        centers={centers.filter((c) => c.active)}
        people={registrations.map(({ createdAt, cancelledAt, others, ...person }) => ({
          ...person,
          createdAt: formatDate.format(createdAt),
          cancelledAt: cancelledAt && formatDate.format(cancelledAt),
          others: others.map((o) => ({ id: o.id, name: o.name, state: otherState(o) })),
        }))} />
    </>
  );
}
