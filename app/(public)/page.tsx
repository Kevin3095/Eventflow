import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import pista from '@/app/images/pista.jpg';
import { AvailabilityBadge } from '@/components/availability-badge';
import { Court, Icon } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { CATEGORIES, dateParts } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { listActiveCenters, listPublicEvents, type PublicEvent } from '@/lib/public-events';

export const metadata: Metadata = { title: 'Próximas actividades' };

const STEPS = [
  ['Elige', 'Filtra por centro y mira cuántas plazas quedan.'],
  ['Apúntate', 'Escribe tu nombre, tu correo y tu centro. Verás la confirmación al momento.'],
  ['Juega', 'Anota la fecha. Si no puedes venir, avisa al contacto de la actividad para liberar tu plaza.'],
];

function EventCard({ event }: { event: PublicEvent }) {
  const { day, month, when } = dateParts(event.startsAt);
  const taken = event.capacity - event.spots;
  return (
    <li className={`event-card ${event.availability}`}>
      <div className={`event-band ${event.category}`}>
        <Court />
        <p className="big-date"><b>{day}</b> {month}</p>
      </div>
      <div className="event-body">
        <p className="kicker">{CATEGORIES[event.category]} · {when}</p>
        <h3><Link href={`/eventos/${event.id}`}>{event.name}</Link></h3>
        <p className="place"><Icon name="pin" />{event.centerName}</p>
        <div className="event-spots">
          <p><AvailabilityBadge availability={event.availability} spots={event.spots} />
            {event.availability !== 'cancelled' && <span>{taken} de {event.capacity}</span>}</p>
          {event.availability !== 'cancelled' && <Occupancy taken={taken} capacity={event.capacity} />}
        </div>
        {/* El enlace del título ocupa toda la tarjeta; esto solo lo hace visible. */}
        <span className={`button ${event.availability === 'open' ? '' : 'secondary'}`} aria-hidden="true">
          {event.availability === 'open' ? 'Ver y apuntarme' : 'Ver detalles'}
        </span>
      </div>
    </li>
  );
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ centro?: string }> }) {
  const { centro } = await searchParams;
  const centerId = isUuid(centro) ? centro : undefined;
  const [centers, events] = await Promise.all([listActiveCenters(), listPublicEvents(centerId)]);

  return (
    <>
      <section className="hero home">
        <div className="hero-text">
          <h1>Sal del trabajo. <br />Entra en juego.</h1>
          <p>Actividades cerca de tu centro. Apúntate con tu correo, sin crear una cuenta.</p>
        </div>
        <div className="hero-media">
          <Image src={pista} alt="" fill sizes="(min-width: 56rem) 55vw, 100vw" loading="eager" fetchPriority="high" />
        </div>
      </section>
      <div className="wrap">
        <form className="finder" action="/#actividades">
          <div className="field">
            <label htmlFor="centro">Centro</label>
            <select id="centro" name="centro" defaultValue={centerId ?? ''} key={centerId ?? ''}>
              <option value="">Todos los centros</option>
              {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <button className="button">Filtrar</button>
        </form>
      </div>
      <section className="wrap section" id="actividades">
        <h2>Próximas actividades</h2>
        {events.length === 0 ? (
          <p className="card">{centerId ? 'Este centro no tiene próximas actividades.' : 'No hay próximas actividades por ahora.'}</p>
        ) : (
          <ul className="event-cards">{events.map((e) => <EventCard key={e.id} event={e} />)}</ul>
        )}
      </section>
      <section className="steps" id="como-funciona">
        <div className="wrap section">
          <h2>Cómo funciona</h2>
          <ol>
            {STEPS.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}
          </ol>
        </div>
      </section>
    </>
  );
}
