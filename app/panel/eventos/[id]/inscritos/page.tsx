import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { RegistrationManager } from '@/components/registration-manager';
import { StatusBadge } from '@/components/status-badge';
import { requireOrganizer } from '@/lib/auth';
import { ATTENDANCE, formatDate, type Person } from '@/lib/event-options';
import { getEvent, isUuid, listAttendance, listCenters, listRegistrations, type Registration } from '@/lib/events';

export const metadata: Metadata = { title: 'Inscritos' };

const otherState = (o: Registration['others'][number]) =>
  o.status === 'cancelled' ? 'Cancelada' : o.upcoming ? 'Próxima' : ATTENDANCE[o.attendance];

export default async function RegistrationsPage({ params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireOrganizer();
  const { id } = await params;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event) notFound();
  // Quien colabora recibe solo nombre, centro y asistencia: el resto ni siquiera sale de la base de datos.
  const limited = organizer.role === 'collaborator';
  const [people, centers] = await Promise.all([
    limited
      ? listAttendance(organizer.id, id).then((rows) => rows.map((p): Person => ({ ...p, email: '', createdAt: '', cancelledAt: null, others: [] })))
      : listRegistrations(organizer.id, id).then((rows) => rows.map(({ createdAt, cancelledAt, others, ...person }): Person => ({
        ...person,
        createdAt: formatDate.format(createdAt),
        cancelledAt: cancelledAt && formatDate.format(cancelledAt),
        others: others.map((o) => ({ id: o.id, name: o.name, state: otherState(o) })),
      }))),
    listCenters(organizer.id),
  ]);

  return (
    <>
      {limited ? <Link className="back" href="/panel/eventos">← Eventos</Link>
        : <Link className="back" href={`/panel/eventos/${id}`}>← Volver al evento</Link>}
      <RegistrationManager key={id} eventId={id} eventName={event.name} capacity={Number(event.capacity)}
        limited={limited} started={event.started} editable={event.status === 'published'}
        badge={<StatusBadge status={event.status} past={event.past} full={event.registrations >= Number(event.capacity)} />}
        centers={centers.filter((c) => c.active)}
        people={people} />
    </>
  );
}
