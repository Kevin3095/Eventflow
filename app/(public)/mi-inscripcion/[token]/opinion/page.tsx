import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Tick } from '@/components/registration-form';
import { ReviewForm } from '@/components/review-form';
import { Stars } from '@/components/stars';
import { formatDay, formatLong } from '@/lib/event-options';
import { getOwnRegistration, ownPath, reviewPath } from '@/lib/own-registration';
import { isUuid } from '@/lib/events';
import { getPerson } from '@/lib/participant';
import { ACCOUNT } from '@/lib/participant-links';
import { getPublicEvent } from '@/lib/public-events';

// Como «Mi inscripción»: el enlace es secreto.
export const metadata: Metadata = { title: 'Mi opinión', referrer: 'same-origin', robots: { index: false, follow: false } };

export default async function ReviewPage({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ cambiar?: string | string[] }>;
}) {
  const { token } = await params;
  const account = isUuid(token);
  if (account && !await getPerson()) redirect(ACCOUNT);
  const own = await getOwnRegistration(token);
  const event = own && await getPublicEvent(own.eventId);
  const others = account ? <Link className="button dark" href={`${ACCOUNT}?ver=historial`}>Volver a mis actividades</Link> : <Link className="button dark" href="/#actividades">Ver otras actividades</Link>;
  if (!own || !event) {
    return (
      <section className="wrap section own-out">
        <h1>Este enlace ya no sirve</h1>
        <p>Puede estar incompleto o haberse sustituido por otro más reciente.</p>
        {others}
      </section>
    );
  }
  // El plazo termina a medianoche: el último día es el anterior.
  const until = formatDay.format(new Date(own.reviewUntil.getTime() - 1));
  if (own.rating && !(own.canReview && (await searchParams).cambiar === '1')) {
    return (
      <div className="thanks">
        <section className="wrap section">
          <Tick />
          <h1>Gracias</h1>
          <p>Tu opinión ayuda a preparar mejor las próximas actividades.</p>
          <div className="own-box">
            <p><b>{event.name}</b></p>
            <Stars rating={own.rating} />
            {own.comment && <p>{own.comment}</p>}
            {own.commentRemoved && <p className="muted">La organización borró tu comentario. Tu nota se conserva.</p>}
            <p className="muted">{own.canReview ? `Puedes cambiarla hasta el ${until}.` : 'Ya no se puede cambiar.'}</p>
          </div>
          {own.canReview && <Link className="button secondary neutral" href={`${reviewPath(token)}?cambiar=1`}>Cambiar mi opinión</Link>}
          {others}
        </section>
      </div>
    );
  }
  if (!own.canReview) {
    const ended = event.endsAt.getTime() < Date.now();
    return (
      <section className="wrap section own-out">
        <h1>{ended ? 'No se puede opinar' : 'Aún no ha terminado'}</h1>
        <p>{!ended ? 'Podrás dar tu opinión cuando termine la actividad.'
          : own.reviewUntil.getTime() <= Date.now() ? 'El plazo para dar tu opinión ha terminado.'
            : `Solo puede opinar quien consta que vino a ${event.name}. Si viniste, avisa a la organización: ${event.contact}.`}</p>
        <Link className="button" href={ownPath(token)}>Ver mi inscripción</Link>
      </section>
    );
  }
  return (
    <section className="wrap section review">
      <h1>¿Qué tal fue?</h1>
      <p><b>{event.name}</b><br /><span className="muted">{formatLong(event.startsAt)}</span></p>
      <ReviewForm token={token} rating={own.rating} comment={own.comment ?? ''} removed={own.commentRemoved} />
    </section>
  );
}
