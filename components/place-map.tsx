import Link from 'next/link';
import { SceneMap } from '@/components/scene-map';
import { SportBadge } from '@/components/sport-icon';
import type { PlaceRow } from '@/lib/places';
import { hoursText } from '@/lib/place-view';
import { placeMarks } from '@/lib/scene';
import { NO_SPORT, type SportRow } from '@/lib/sport-options';

/** La foto con todas las instalaciones colocadas y, al lado, la misma información en una lista. */
export function PlaceMap({ places, centers, sports, canManage }: { places: PlaceRow[]; centers: { id: string; name: string }[]; sports: SportRow[]; canManage: boolean }) {
  const active = places.filter((p) => p.active);
  const href = (id: string) => `/panel/instalaciones/${id}`;
  const group = (title: string, items: PlaceRow[]) => items.length > 0 && (
    <section>
      <h2>{title}</h2>
      <ul>
        {items.map((p) => {
          const sport = sports.find((s) => s.id === p.sportId);
          return (
            <li key={p.id}>
              <SportBadge look={sport ?? NO_SPORT} />
              <span><b>{p.name}</b><small>{[centers.find((c) => c.id === p.centerId)?.name, hoursText(p.hours)].filter(Boolean).join(' · ')}</small></span>
              {canManage && <Link href={href(p.id)}>{p.position ? 'Editar' : 'Colocar'}<span className="sr-only"> {p.name}</span></Link>}
            </li>
          );
        })}
      </ul>
    </section>
  );
  return (
    <>
      <div className="place-map">
        <SceneMap marks={placeMarks(active, sports).map((m) => ({ ...m, href: canManage ? href(m.id) : undefined }))} />
        <div className="card place-map-list">
          {active.length === 0 && <p>{canManage ? 'Todavía no hay instalaciones. Añade la primera y colócala en la foto.' : 'Todavía no hay instalaciones en tus centros.'}</p>}
          {group('En la foto', active.filter((p) => p.position))}
          {group('Sin colocar', active.filter((p) => !p.position))}
        </div>
      </div>
      <p className="hint">La foto es una recreación. Las instalaciones activas que coloques en ella se ven en el mapa de la web pública, con su deporte, su descripción, su horario y sus próximas actividades.</p>
    </>
  );
}
