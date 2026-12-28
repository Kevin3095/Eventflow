import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MailOff } from '@/components/mail-off';
import { AnnounceForm } from '@/components/write-notice';
import { requireManager } from '@/lib/auth';
import { formatLong, fromMadrid } from '@/lib/event-options';
import { getEvent, isUuid, listCenters } from '@/lib/events';
import { mailLeft, writesMail } from '@/lib/mail';
import { getAudience } from '@/lib/notices';
import { siteUrl } from '@/lib/site';

export const metadata: Metadata = { title: 'Anunciar la actividad' };

export default async function AnnouncePage({ params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireManager();
  const { id } = await params;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event || event.status !== 'published' || event.started || event.archived) notFound();
  const [audience, left, centers, site] = await Promise.all([getAudience(organizer.id, id), mailLeft(organizer.id), listCenters(organizer.id), siteUrl()]);
  const spots = Number(event.capacity) - event.registrations;
  const opensAt = fromMadrid(event.registrationOpensAt);
  return (
    <>
      <Link className="back" href={`/panel/eventos/${id}`}>← Volver al evento</Link>
      <div>
        <h1>Anunciar la actividad</h1>
        <p className="subtitle">{event.name} · {formatLong(event.start)}</p>
      </div>
      <MailOff />
      <AnnounceForm eventId={id} audience={audience} left={left} url={`${site}/eventos/${id}`}
        blocked={!writesMail() ? 'Sin el correo configurado no se puede avisar a nadie desde aquí.' : event.closed ? 'El plazo de inscripción ha terminado: ya no se puede anunciar.'
          : spots <= 0 ? 'Está completa: no quedan plazas que anunciar.' : undefined}
        event={{ eventId: id, eventName: event.name, startsAt: event.start, endsAt: event.end, location: event.location, contact: event.contact,
          centerName: centers.find((c) => c.id === event.centerId)?.name ?? '', spots, opensAt: opensAt && opensAt.getTime() > Date.now() ? opensAt : null }} />
    </>
  );
}
