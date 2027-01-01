import Link from 'next/link';
import { AvailabilityBadge } from '@/components/availability-badge';
import { EventPhoto } from '@/components/event-photo';
import { Court, Icon } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { CATEGORIES, dateParts, type Category } from '@/lib/event-options';
import type { Photo } from '@/lib/photo-options';
import type { Availability, SeriesSummary } from '@/lib/public-events';

type Props = {
  name: string; category: Category; sportName: string | null; centerName: string; startsAt: Date | null;
  capacity: number; spots: number; availability: Availability; photo: Photo | null;
  /** Sin dirección es solo una muestra, como en el formulario del panel. */
  href?: string;
  /** Se repite: la tarjeta es de todas sus fechas. */
  series?: SeriesSummary;
};

/** Contenido de la tarjeta de una actividad. Quien la usa pone el elemento exterior, con la clase `event-card`. */
export function EventCard({ name, category, sportName, centerName, startsAt, capacity, spots, availability, photo, href, series }: Props) {
  const date = startsAt && dateParts(startsAt);
  const taken = capacity - spots;
  return (
    <>
      <div className={`event-band ${category}`}>
        {photo ? <EventPhoto photo={photo} sizes="(min-width: 80rem) 25rem, (min-width: 44rem) 50vw, 100vw" /> : <Court />}
        {date && <p className={photo ? 'date-chip' : 'big-date'}><b>{date.day}</b> {date.month}</p>}
      </div>
      <div className="event-body">
        {series ? <p className="kicker repeats"><Icon name="repeat" /><span>{series.label}</span></p> : <p className="kicker">{sportName ?? CATEGORIES[category]}{date && ` · ${date.when}`}</p>}
        <h3>{href ? <Link href={href}>{name}</Link> : name}</h3>
        <p className="place"><Icon name="pin" />{centerName}</p>
        {series ? <p className="event-dates"><b>{series.next ? <>Próxima con plaza: <span className="together">{series.next}</span></> : 'Ahora no hay plazas libres'}</b><span>{series.count} fechas</span></p> : capacity > 0 && <div className="event-spots">
          <p><AvailabilityBadge availability={availability} spots={spots} />
            {availability !== 'cancelled' && <span>{taken} de {capacity}</span>}</p>
          {availability !== 'cancelled' && <Occupancy taken={taken} capacity={capacity} />}
        </div>}
        {/* El enlace del título ocupa toda la tarjeta; esto solo lo hace visible. */}
        {href && <span className={`button ${availability === 'open' ? '' : 'secondary'}`} aria-hidden="true">
          {series ? 'Ver las fechas' : availability === 'open' ? 'Ver y apuntarme' : 'Ver detalles'}
        </span>}
      </div>
    </>
  );
}
