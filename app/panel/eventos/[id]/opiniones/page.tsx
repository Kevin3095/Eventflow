import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EventHeading, EventTabs } from '@/components/event-heading';
import { ReviewComments } from '@/components/event-reviews';
import { Occupancy } from '@/components/occupancy';
import { requireManager } from '@/lib/auth';
import { formatDay } from '@/lib/event-options';
import { coverOf } from '@/lib/event-cover';
import { getEvent, isUuid } from '@/lib/events';
import { formatRating, getEventReviews } from '@/lib/reviews';
import { total } from '@/lib/stats';

export const metadata: Metadata = { title: 'Opiniones' };

export default async function ReviewsPage({ params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireManager();
  const { id } = await params;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event || event.status !== 'published') notFound();
  const r = await getEventReviews(organizer.id, id);
  const open = r.asking && event.past && r.until.getTime() > Date.now();
  const list = <Link href={`/panel/eventos/${id}/inscritos`}>Pasar lista</Link>;
  return (
    <>
      <EventHeading id={id} cover={coverOf(event)} name={event.name} when={`${formatDay.format(event.start)}${event.past ? ' · Celebrada' : ''}`} />
      <EventTabs id={id} current="opiniones" status={event.status} past={event.past} />
      {r.counts ? (
        <>
          <section className="card review-summary" aria-label="Valoración">
            <div>
              <p className="review-score"><b>{formatRating(total(r.counts.map((n, i) => n * (i + 1)), (n) => n) / r.total)}</b> de 5</p>
              <p><b>{r.total} opiniones</b> de {r.attended} personas que vinieron</p>
            </div>
            <dl>{[5, 4, 3, 2, 1].map((n) => (
              <div key={n}><dt>{n === 1 ? '1 estrella' : `${n} estrellas`}</dt><dd><Occupancy taken={r.counts![n - 1]} capacity={r.total} /><b>{r.counts![n - 1]}</b></dd></div>
            ))}</dl>
          </section>
          <ReviewComments eventId={id} comments={r.comments ?? []} />
        </>
      ) : (
        <section className="card stack">
          <h2>{r.total === 0 ? 'Todavía no hay opiniones' : r.total === 1 ? 'Hay 1 opinión' : `Hay ${r.total} opiniones`}</h2>
          <p>{r.total > 0 ? 'Se ven a partir de tres. Con menos sería fácil adivinar de quién es cada una.'
            : !event.past ? 'Se piden por correo el día después de la actividad, a quienes estén marcados como «Asistió».'
              : !r.asking ? 'En esta actividad no se piden.'
                : r.attended === 0 ? <>Solo se piden a quienes estén marcados como «Asistió», y no hay nadie. {list}</>
                  : open ? 'Quienes vinieron reciben un correo el día después para dar la suya.' : 'El plazo para opinar terminó sin ninguna respuesta.'}</p>
        </section>
      )}
      {open && <p className="hint">Se puede opinar hasta el {formatDay.format(new Date(r.until.getTime() - 1))}.</p>}
    </>
  );
}
