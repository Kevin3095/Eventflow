import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusBadge } from '@/components/status-badge';
import { requireOrganizer } from '@/lib/auth';
import { formatDate } from '@/lib/event-options';
import { isUuid, listCenters, listEvents } from '@/lib/events';

export const metadata: Metadata = { title: 'Eventos' };

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ centro?: string; aviso?: string }> }) {
  const organizer = await requireOrganizer();
  const { centro, aviso } = await searchParams;
  const centerId = isUuid(centro) ? centro : undefined;
  const [centers, events] = await Promise.all([listCenters(organizer.id), listEvents(organizer.id, centerId)]);

  return (
    <>
      <div className="heading">
        <h1>Eventos</h1>
        <Link className="button" href="/panel/eventos/nuevo">Crear evento</Link>
      </div>
      {aviso === 'eliminado' && <p className="notice ok" role="status">Borrador eliminado.</p>}
      <form className="filter">
        <label htmlFor="centro">Centro</label>
        <select id="centro" name="centro" defaultValue={centerId ?? ''} key={centerId ?? ''}>
          <option value="">Todos los centros</option>
          {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button className="button secondary">Filtrar</button>
      </form>
      {events.length === 0 ? (
        <p className="card">{centerId ? 'Este centro no tiene eventos.' : 'Todavía no hay eventos. Crea el primero.'}</p>
      ) : (
        <table className="events">
          <thead>
            <tr><th scope="col">Evento</th><th scope="col">Centro</th><th scope="col">Inicio</th><th scope="col">Inscritos</th><th scope="col">Estado</th></tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id}>
                <td><Link href={`/panel/eventos/${e.id}`}>{e.name}</Link></td>
                <td>{e.centerName}</td>
                <td>{formatDate.format(e.startsAt)}</td>
                <td>{e.status === 'draft' ? '—' : (
                  <Link href={`/panel/eventos/${e.id}/inscritos`}>
                    {e.registrations} de {e.capacity}<span className="mobile-only"> inscritos</span>
                    <span className="sr-only"> en {e.name}</span>
                  </Link>
                )}</td>
                <td><StatusBadge status={e.status} past={e.past} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
