import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EventHeading, EventTabs, hasPoster } from '@/components/event-heading';
import { EventPhoto } from '@/components/event-photo';
import { Court, Icon } from '@/components/icon';
import { Qr } from '@/components/qr';
import { QrShare } from '@/components/qr-share';
import { requireManager } from '@/lib/auth';
import { fileSlug } from '@/lib/download';
import { formatLong, formatWhen } from '@/lib/event-options';
import { coverOf } from '@/lib/event-cover';
import { getEvent, isUuid } from '@/lib/events';
import { publishedUrl, siteUrl } from '@/lib/site';

export const metadata: Metadata = { title: 'Cartel' };

export default async function PosterPage({ params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireManager();
  const { id } = await params;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event || !hasPoster(event)) notFound();
  const url = `${await siteUrl()}/eventos/${id}`;
  return (
    <>
      <EventHeading id={id} cover={coverOf(event)} name={event.name} when={`${formatLong(event.start)} · ${event.registrations} de ${event.capacity} plazas`} />
      <EventTabs id={id} current="cartel" status={event.status} past={event.past} />
      {!publishedUrl() && <p className="notice warning">EventFlow aún no está en internet: este QR solo se abre desde este ordenador o su misma red. Para repartir el cartel, espera a publicarlo.</p>}
      {event.closed && <p className="notice warning">El plazo de inscripción ha terminado: quien escanee el QR verá la actividad, pero no podrá apuntarse.</p>}
      <div className="poster-layout">
        <div>
          <section className="card stack">
            <div><h2>Cartel para imprimir</h2><p className="hint">Una hoja A4 con la foto, la fecha, el lugar y el QR.</p></div>
            <a className="button" href={`/panel/eventos/${id}/cartel/pdf`} download><Icon name="download" />Descargar cartel (PDF)</a>
            <p className="muted">Si cambias la fecha o el lugar, descárgalo otra vez: el papel no se actualiza solo. El QR sigue valiendo.</p>
          </section>
          <section className="card stack">
            <div><h2>Solo el QR</h2><p className="hint">Para ponerlo en una pantalla, un folleto o el grupo del centro.</p></div>
            <div className="qr-share"><Qr text={url} label={`Código QR de la página de ${event.name}`} /><QrShare url={url} file={`qr-${fileSlug(event.name)}.png`} /></div>
          </section>
        </div>
        <section className="card stack">
          <h2>Así queda</h2>
          <div className="poster">
            <div className="poster-photo">{event.photoId ? <EventPhoto sizes="22rem" photo={{
              id: event.photoId, width: event.photoWidth!, height: event.photoHeight!, alt: event.photoAlt, x: Number(event.photoX), y: Number(event.photoY),
            }} /> : <Court />}</div>
            <div>
              <h3>{event.name}</h3>
              <p><b>{formatWhen(event.start, event.end)}</b></p>
              <p>{event.location}</p>
              <p className="poster-call"><Qr text={url} label="Código QR" /><b>Escanéalo y apúntate</b></p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
