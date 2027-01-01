import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EventForm } from '@/components/event-form';
import { StatusBadge } from '@/components/status-badge';
import { requireOrganizer } from '@/lib/auth';
import { sendsMail } from '@/lib/mail';
import { getReminderSettings } from '@/lib/notices';
import { getReviewSettings } from '@/lib/reviews';
import { getEvent, getFeatured, isUuid, listCenters, listSports } from '@/lib/events';

export const metadata: Metadata = { title: 'Editar evento' };

export default async function EventPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ aviso?: string }>;
}) {
  const organizer = await requireOrganizer();
  if (organizer.role === 'collaborator') notFound();
  const { id } = await params;
  const { aviso } = await searchParams;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event) notFound();
  const isAdmin = organizer.role === 'admin';
  const [centers, sports, reminders, reviews, featured] = await Promise.all([
    listCenters(organizer.id), listSports(organizer.id), getReminderSettings(organizer.id), getReviewSettings(organizer.id), isAdmin ? getFeatured(organizer.id) : null]);

  return (
    <>
      <Link className="back" href="/panel/eventos">← Eventos</Link>
      <div className="heading">
        <h1>{event.name}</h1>
        {event.status !== 'draft' && (
          <div className="row-actions">
            {!event.archived && <Link className="button secondary" href={`/eventos/${event.id}`}>Ver página pública</Link>}
            <Link className="button" href={`/panel/eventos/${event.id}/inscritos`}>Ver inscritos ({event.registrations})</Link>
          </div>
        )}
      </div>
      <StatusBadge status={event.status} past={event.past} full={event.registrations >= Number(event.capacity)} archived={event.archived} />
      {aviso === 'creado' && <p className="notice ok" role="status">Evento creado.</p>}
      {aviso === 'publicado' && <p className="notice ok" role="status"><span>Evento creado.</span> Ya se ve en la web. {event.status === 'published' && !event.started && <Link href={`/panel/eventos/${event.id}/anunciar`}>Anunciar la actividad</Link>}</p>}
      {aviso === 'duplicado' && <p className="notice ok" role="status">Borrador creado. Revísalo y publícalo cuando quieras.</p>}
      {event.archived ? <p className="notice">Este evento está archivado: no se ve en la web. Recupéralo si quieres cambiarlo.</p> : event.status === 'cancelled' && <p className="notice">Este evento está cancelado y ya no se puede modificar.{event.cancelReason && ` Motivo: ${event.cancelReason}`}</p>}
      <EventForm key={event.id} event={event} mails={sendsMail()} reminders={reminders} reviews={reviews} canFeature={isAdmin} featured={featured} centers={centers.filter((c) => (c.active && c.mine) || c.id === event.centerId)}
        sports={sports.filter((s) => s.active || s.id === event.sportId)} />
    </>
  );
}
