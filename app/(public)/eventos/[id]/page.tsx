import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActivityForm, HowWaiting, Soon } from '@/components/activity-form';
import { AvailabilityBadge } from '@/components/availability-badge';
import { EventCard } from '@/components/event-card';
import { EventLinks } from '@/components/event-links';
import { EventPhoto } from '@/components/event-photo';
import { Court, Icon } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { activityMetadata, getActivity } from '@/lib/activity';
import { getPublicEvent, listPublicEvents, othersThan } from '@/lib/public-events';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ otra?: string | string[] }> };

/** Una casilla por plaza; con aforos grandes, una barra. */
function Seats({ taken, capacity }: { taken: number; capacity: number }) {
  if (capacity > 40) return <Occupancy taken={taken} capacity={capacity} />;
  return (
    <span className="seats" aria-hidden="true">
      {Array.from({ length: capacity }, (_, i) => <i key={i} className={i < taken ? 'taken' : undefined} />)}
    </span>
  );
}

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  return await activityMetadata((await params).id) ?? { title: 'Página no encontrada' };
}

export default async function PublicEventPage({ params, searchParams }: Props) {
  const [{ id }, { otra }] = await Promise.all([params, searchParams]);
  const activity = await getActivity(id, otra === '1');
  if (!activity) notFound();
  const others = othersThan((await getPublicEvent(id))!, await listPublicEvents());
  const { availability, waitlist, dates, mine, photo, taken, capacity } = activity;
  const waiting = activity.waiting === 1 ? '1 persona espera' : `${activity.waiting} personas esperan`;
  const facts = [['Centro organizador', activity.centerName], [activity.sportName ? 'Deporte' : 'Categoría', activity.sportName ?? activity.category], ...activity.facts];

  return (
    <>
      <section className={photo ? 'hero event with-photo' : 'hero event'}>
        {!photo && <Court />}
        <div className="wrap hero-text">
          <Link className="back" href="/?vista=lista">← Todas las actividades</Link>
          <h1>{activity.name}</h1>
          <p className="when">{activity.when}</p>
          {activity.notice && <p className="notice">{activity.notice}</p>}
          {dates && <a className="button jump" href="#inscripcion">Elegir fechas</a>}
          {!dates && availability === 'open' && !mine && <a className="button jump" href="#inscripcion">Ir a la inscripción</a>}
          {!dates && waitlist && !mine && <a className="button jump" href="#inscripcion">Ir a la lista de espera</a>}
        </div>
        {photo && <div className="hero-media"><EventPhoto photo={photo} sizes="(min-width: 56rem) 55vw, 100vw" priority /></div>}
      </section>
      <div className="wrap event-layout">
        <div className="event-info">
          {activity.description && <p className="prose lead">{activity.description}</p>}
          {activity.links && <EventLinks data={activity.links} />}
          <dl className="facts">
            <div><dt>Ubicación</dt><dd>{activity.location}{activity.address && <span className="address">{activity.address}</span>}</dd></div>
            {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          {activity.lists.length > 0 && (
            <div className="checklists">
              {activity.lists.map(([title, items]) => (
                <section key={title}>
                  <h2>{title}</h2>
                  <ul className="ticks">{items.map((text, i) => <li key={i}><Icon name="check" />{text}</li>)}</ul>
                </section>
              ))}
            </div>
          )}
          {waitlist && <section className="how-waiting"><h2>Cómo funciona la lista de espera</h2><HowWaiting mail={activity.form.mail} /></section>}
        </div>
        <div className="signup" id="inscripcion">
          {activity.opens ? <Soon activity={activity} /> : (
            <>
              {!dates && (
                <div className={`signup-head ${waitlist ? 'waitlist' : availability}`}>
                  <p><AvailabilityBadge availability={availability} spots={activity.spots} />
                    {availability !== 'cancelled' && <span>{taken} de {capacity}{waitlist && activity.waiting > 0 && ` · ${waiting}`}</span>}</p>
                  {availability !== 'cancelled' && <Seats taken={taken} capacity={capacity} />}
                </div>
              )}
              <ActivityForm activity={activity} other={{ href: '?otra=1#inscripcion' }} />
            </>
          )}
        </div>
      </div>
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
