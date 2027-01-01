import Link from 'next/link';
import { EventPhoto } from '@/components/event-photo';
import { Icon } from '@/components/icon';
import { SportBadge } from '@/components/sport-icon';
import { mapUrl } from '@/lib/finder';
import type { MapPlace } from '@/lib/public-places';

/** Lo mismo que enseña el mapa, para quien prefiere leerlo o no puede usarlo. */
export function PlaceRows({ places }: { places: MapPlace[] }) {
  return (
    <ul className="place-rows">
      {places.map((p) => (
        <li key={p.id}>
          <SportBadge look={p} />
          <div>
            <h3>{p.name}</h3>
            <p>{[p.sportName, p.centerName].filter(Boolean).join(' · ')}</p>
            {p.hours && <p>{p.hours}</p>}
            {p.closed && <p><b>{p.closed}</b></p>}
            {p.description && <p>{p.description}</p>}
            {p.events[0] ? <p>Próxima: <Link href={`/eventos/${p.events[0].id}`}>{p.events[0].name}</Link>. {p.events[0].when}</p> : <p>Sin actividades programadas.</p>}
            {p.photos.length > 0 && <div className="place-photos">{p.photos.map((photo) => <EventPhoto key={photo.id} photo={photo} sizes="12rem" />)}</div>}
            <p className="place-links">
              <Link href={mapUrl({ place: p.id })} prefetch={false}>Ver en el mapa<span className="sr-only">: {p.name}</span></Link>
              {p.directions && <a href={p.directions} target="_blank" rel="noreferrer"><Icon name="route" />Cómo llegar<span className="sr-only"> a {p.name}</span></a>}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
