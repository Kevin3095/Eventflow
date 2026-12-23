import type { Metadata } from 'next';
import Link from 'next/link';
import { AvailabilityBadge } from '@/components/availability-badge';
import { CATEGORIES, formatDate } from '@/lib/event-options';
import { isUuid } from '@/lib/events';
import { listActiveCenters, listPublicEvents } from '@/lib/public-events';

export const metadata: Metadata = { title: 'Próximas actividades' };

export default async function HomePage({ searchParams }: { searchParams: Promise<{ centro?: string }> }) {
  const { centro } = await searchParams;
  const centerId = isUuid(centro) ? centro : undefined;
  const [centers, events] = await Promise.all([listActiveCenters(), listPublicEvents(centerId)]);

  return (
    <>
      <h1>Próximas actividades</h1>
      <form className="filter">
        <label htmlFor="centro">Centro</label>
        <select id="centro" name="centro" defaultValue={centerId ?? ''} key={centerId ?? ''}>
          <option value="">Todos los centros</option>
          {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button className="button secondary">Filtrar</button>
      </form>
      {events.length === 0 ? (
        <p className="card">{centerId ? 'Este centro no tiene próximas actividades.' : 'No hay próximas actividades por ahora.'}</p>
      ) : (
        <ul className="cards">
          {events.map((e) => (
            <li className="card" key={e.id}>
              <h2><Link href={`/eventos/${e.id}`}>{e.name}</Link></h2>
              <AvailabilityBadge availability={e.availability} spots={e.spots} />
              <p>{formatDate.format(e.startsAt)}</p>
              <p className="hint">{CATEGORIES[e.category]} · {e.centerName}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
