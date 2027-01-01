import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { EventCard } from '@/components/event-card';
import { EventLinks } from '@/components/event-links';
import { EventPhoto } from '@/components/event-photo';
import { Qr } from '@/components/qr';
import { PrivateLink } from '@/components/private-link';
import { Place, Tick, Waiting } from '@/components/registration-form';
import { Release, StatusTitle } from '@/components/release';
import { eventLinks } from '@/lib/event-links';
import { formatDay, formatMoment, formatWhen } from '@/lib/event-options';
import { sendsMail } from '@/lib/mail';
import { getOwnRegistration, ownPath, ownUrl, reviewPath, type OwnRegistration } from '@/lib/own-registration';
import { isUuid } from '@/lib/events';
import { getPerson } from '@/lib/participant';
import { ACCOUNT } from '@/lib/participant-links';
import { canWait, getPublicEvent, groupSeries, listPublicEvents, type PublicEvent } from '@/lib/public-events';
import { entryUrl } from '@/lib/qr';
import { siteUrl } from '@/lib/site';

// El enlace es secreto: ni buscadores ni otras webs deben conocerlo. El título no lleva datos personales
// porque aparece en las vistas previas. Con «no-referrer», el formulario fallaría sin JavaScript.
export const metadata: Metadata = { title: 'Mi inscripción', referrer: 'same-origin', robots: { index: false, follow: false } };

type Status = { title: string; text?: ReactNode; tone: 'in' | 'waiting' | 'out' };

function describe(own: OwnRegistration, event: PublicEvent): Status {
  const now = Date.now();
  if (own.status === 'cancelled') {
    const name = <b>{event.name}</b>;
    if (own.wasWaiting) {
      return own.selfCancelled ? { tone: 'out', title: 'Has salido de la lista', text: <>Ya no esperas plaza en {name}.</> }
        : { tone: 'out', title: 'Ya no estás en la lista', text: <>La organización te ha quitado de la lista de {name}. Si crees que es un error, contacta con {event.contact}.</> };
    }
    return own.selfCancelled ? { tone: 'out', title: 'Plaza liberada', text: <>Gracias por avisar. Ya no estás en {name}.</> }
      : { tone: 'out', title: 'Tu plaza se ha cancelado', text: <>La organización ha cancelado tu plaza en {name}. Si crees que es un error, contacta con {event.contact}.</> };
  }
  if (event.availability === 'cancelled') return { tone: 'waiting', title: 'Actividad cancelada', text: 'No se va a celebrar. No tienes que hacer nada.' };
  if (own.status === 'waiting') {
    return event.startsAt.getTime() <= now
      ? { tone: 'waiting', title: 'No has conseguido plaza', text: 'La actividad ya ha empezado y no se liberó ninguna plaza para ti.' }
      : { tone: 'waiting', title: 'Tu puesto en la lista' };
  }
  if (event.endsAt.getTime() < now) return { tone: 'in', title: 'Ya se ha celebrado', text: 'Tenías plaza en esta actividad.' };
  return own.promoted ? { tone: 'in', title: 'Ya tienes plaza', text: 'Se ha liberado una y te tocaba a ti.' } : { tone: 'in', title: 'Tienes plaza' };
}

function Gone({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="wrap section own-out">
      <StatusTitle>{title}</StatusTitle>
      {children}
    </section>
  );
}

export default async function OwnRegistrationPage({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ liberar?: string | string[] }>;
}) {
  const { token } = await params;
  // Con la cuenta abierta se llega por el número de la inscripción, que sin ella no sirve de nada.
  const account = isUuid(token);
  if (account && !await getPerson()) redirect(ACCOUNT);
  const own = await getOwnRegistration(token);
  const event = own && await getPublicEvent(own.eventId);
  if (!own) {
    return (
      <Gone title="Este enlace ya no sirve">
        <p>Puede estar incompleto o haberse sustituido por otro. Pide uno nuevo al contacto de la actividad.</p>
        {account ? <Link className="button" href={ACCOUNT}>Mis actividades</Link> : <Link className="button" href="/#actividades">Ver actividades</Link>}
      </Gone>
    );
  }
  if (!event) {
    return (
      <Gone title="Actividad archivada">
        <p>Esta actividad ya no se muestra en la web.</p>
        <Link className="button" href="/#actividades">Ver actividades</Link>
      </Gone>
    );
  }

  const { title, text, tone } = describe(own, event);
  if (tone === 'out') {
    const upcoming = await listPublicEvents();
    const others = groupSeries(upcoming.filter((e) => e.id !== event.id && e.availability === 'open'), upcoming).slice(0, 3);
    const again = event.availability === 'open' ? 'Volver a apuntarme' : canWait(event) ? 'Entrar en la lista de espera' : null;
    return (
      <>
        <Gone title={title}>
          <p>{text}</p>
          {again && <Link className="button" href={`/eventos/${event.id}#inscripcion`}>{again}</Link>}
          {account && <Link href={ACCOUNT}>Mis actividades</Link>}
        </Gone>
        {others.length > 0 && (
          <section className="others">
            <div className="wrap section">
              <h2>Otras actividades</h2>
              <ul className="event-cards">{others.map((e) => (
                <li key={e.id} className="event-card open"><EventCard {...e} href={`/eventos/${e.id}`} /></li>
              ))}</ul>
            </div>
          </section>
        )}
      </>
    );
  }

  const site = await siteUrl();
  const mail = sendsMail();
  const upcoming = event.availability !== 'cancelled' && event.startsAt.getTime() > Date.now();
  const waiting = own.status === 'waiting';
  const deadline = event.registrationDeadline.getTime() > Date.now();
  const people = own.waiting === 1 ? 'Hay 1 persona esperando' : `Hay ${own.waiting} personas esperando`;
  const consequence = waiting ? 'Si vuelves a entrar, será en el último lugar.'
    : own.waiting > 0 ? (deadline ? `${people}: la plaza será de la primera y no podrás recuperarla.` : `${people} y quien organiza dará tu plaza. No podrás recuperarla.`)
      : deadline ? 'Podrás volver a apuntarte mientras queden plazas y no termine el plazo.' : 'El plazo ha terminado: no podrás volver a apuntarte.';
  const release = upcoming && own.status !== 'cancelled' && (
    <Release key={own.status} token={token} expected={own.status} path={ownPath(token)} eventName={event.name}
      consequence={consequence} asking={(await searchParams).liberar === '1'} />
  );

  return (
    <div className={`own ${tone}`}>
      <section className="own-head">
        <div className="wrap">
          {account && <Link className="back" href={ACCOUNT}>← Mis actividades</Link>}
          {waiting && upcoming ? <Place number={own.ahead + 1}><StatusTitle>{title}</StatusTitle></Place> : (
            <>{tone === 'in' && <Tick />}<StatusTitle>{title}</StatusTitle></>
          )}
          <div className="own-who">
            {waiting && upcoming && <span className="sr-only">Puesto {own.ahead + 1}. </span>}
            {text && <p><b>{text}</b></p>}
            <p>{own.fullName} · {own.email}</p>
          </div>
        </div>
      </section>
      <div className="wrap own-layout">
        <article className="own-event">
          {event.photo && <EventPhoto photo={event.photo} sizes="(min-width: 56rem) 42rem, 100vw" priority />}
          <div>
            <h2>{event.name}</h2>
            <p className="when">{formatWhen(event.startsAt, event.endsAt)}</p>
            {upcoming && !waiting && <EventLinks data={eventLinks(event, site)} />}
            <dl className="facts">
              <div><dt>Ubicación</dt><dd>{event.location}</dd></div>
              <div><dt>Centro organizador</dt><dd>{event.centerName}</dd></div>
              <div><dt>Contacto</dt><dd>{event.contact}</dd></div>
            </dl>
            <Link href={`/eventos/${event.id}`}>Ver la página de la actividad</Link>
          </div>
        </article>
        <div className="own-aside">
          {own.entryCode && (
            <section className="own-box own-qr" id="qr">
              <Qr text={entryUrl(site, own.entryCode)} label="Código QR de tu plaza" />
              <h2>Enséñalo al llegar</h2>
              <p>{own.fullName}</p>
              <p className="muted">¿Sin batería o sin internet? Di tu nombre y te buscan en la lista. También puedes hacer una captura del QR.</p>
            </section>
          )}
          {own.canReview && (
            <section className="own-box">
              <h2>{own.rating ? 'Gracias por tu opinión' : '¿Qué te ha parecido?'}</h2>
              <p>{own.rating ? 'Puedes verla o cambiarla' : 'Cuéntanoslo en menos de un minuto. Tienes'} hasta el {formatDay.format(new Date(own.reviewUntil.getTime() - 1))}.</p>
              <Link className="button" href={reviewPath(token)}>{own.rating ? 'Ver mi opinión' : 'Dar mi opinión'}</Link>
            </section>
          )}
          {waiting && upcoming && (
            <section className="own-box" id="liberar">
              {deadline ? <Waiting ahead={own.ahead} until={formatMoment(event.registrationDeadline)} mail={mail} />
                : <p><b>Aún no tienes plaza.</b> El plazo ha terminado: si queda alguna libre, quien organiza decide a quién se la da.</p>}
              {release}
            </section>
          )}
          {!waiting && upcoming && (
            <section className="own-box">
              <h2>{own.promoted ? '¿Ya no puedes venir?' : '¿No puedes venir?'}</h2>
              <p>{own.promoted ? 'Libérala para la siguiente persona.' : 'Libera tu plaza y otra persona podrá venir.'} Puedes hacerlo hasta que empiece la actividad.</p>
              {release}
            </section>
          )}
          {upcoming && !account && <PrivateLink here url={ownUrl(site, token)} title="Guarda este enlace"
            text={waiting ? `${mail ? 'También lo tienes en el correo que te enviamos.' : 'Entra de vez en cuando para ver si ya tienes plaza. No se envían correos.'} No lo compartas: quien lo tenga puede sacarte de la lista.`
              : `${mail ? 'También lo tienes en el correo que te enviamos.' : 'Es la única forma de volver aquí.'} No lo compartas: quien lo tenga puede liberar tu plaza.`} />}
        </div>
      </div>
    </div>
  );
}
