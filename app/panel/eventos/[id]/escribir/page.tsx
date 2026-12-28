import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MailOff } from '@/components/mail-off';
import { MessageForm } from '@/components/write-notice';
import { requireManager } from '@/lib/auth';
import { formatLong } from '@/lib/event-options';
import { getEvent, isUuid } from '@/lib/events';
import { mailLeft, writesMail } from '@/lib/mail';
import { getAudience } from '@/lib/notices';

export const metadata: Metadata = { title: 'Escribir a los apuntados' };

export default async function WritePage({ params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireManager();
  const { id } = await params;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event || event.status === 'draft') notFound();
  const [audience, left] = await Promise.all([getAudience(organizer.id, id), mailLeft(organizer.id)]);
  const reason = event.status === 'cancelled' ? 'La actividad está cancelada: ya no se puede escribir a quienes se apuntaron.'
    : event.started ? 'La actividad ya ha empezado: solo se puede escribir antes.'
      : !audience.active && !audience.waiting ? 'Todavía no hay nadie a quien escribir.' : null;
  return (
    <>
      <Link className="back" href={`/panel/eventos/${id}/inscritos`}>← Inscritos</Link>
      <div>
        <h1>Escribir a los apuntados</h1>
        <p className="subtitle">{event.name} · {formatLong(event.start)}</p>
      </div>
      <MailOff />
      {reason ? <p className="card">{reason}</p> : writesMail() && (
        <MessageForm eventId={id} audience={audience} left={left}
          event={{ eventName: event.name, startsAt: event.start, endsAt: event.end, location: event.location, contact: event.contact }} />
      )}
    </>
  );
}
