import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EventActions } from '@/components/event-actions';
import { EventForm } from '@/components/event-form';
import { StatusBadge } from '@/components/status-badge';
import { requireOrganizer } from '@/lib/auth';
import { getEvent, isUuid, listCenters } from '@/lib/events';

export const metadata: Metadata = { title: 'Editar evento' };

export default async function EventPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ aviso?: string }>;
}) {
  const organizer = await requireOrganizer();
  const { id } = await params;
  const { aviso } = await searchParams;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event) notFound();
  const centers = await listCenters(organizer.id);

  return (
    <>
      <Link className="back" href="/panel">← Eventos</Link>
      <div className="heading">
        <h1>{event.name}</h1>
        <StatusBadge status={event.status} past={event.past} />
      </div>
      {aviso === 'creado' && <p className="notice ok" role="status">Evento creado.</p>}
      {event.status === 'cancelled' && <p className="notice">Este evento está cancelado y ya no se puede modificar.</p>}
      {event.status !== 'draft' && (
        <p className="prose">
          <Link href={`/panel/eventos/${event.id}/inscritos`}>Ver inscritos ({event.registrations})</Link>
          {' · '}
          <Link href={`/eventos/${event.id}`}>Ver página pública</Link>
        </p>
      )}
      <EventForm event={event} centers={centers.filter((c) => c.active || c.id === event.centerId)} />
      <EventActions id={event.id} status={event.status} registrations={event.registrations} />
    </>
  );
}
