import type { Metadata } from 'next';
import Link from 'next/link';
import { DateTile } from '@/components/date-tile';
import { Occupancy } from '@/components/occupancy';
import { StatusBadge } from '@/components/status-badge';
import { requireOrganizer } from '@/lib/auth';
import { formatDate, list, plain } from '@/lib/event-options';
import { isUuid, listCenters, listEvents, type EventRow } from '@/lib/events';

export const metadata: Metadata = { title: 'Eventos' };

const VIEWS = {
  proximos: { label: 'Próximos', empty: 'No hay eventos próximos.', match: (e: EventRow) => e.status === 'published' && !e.past },
  borradores: { label: 'Borradores', empty: 'No hay borradores.', match: (e: EventRow) => e.status === 'draft' },
  pasados: { label: 'Pasados', empty: 'No hay eventos pasados.', match: (e: EventRow) => e.status === 'published' && e.past },
  cancelados: { label: 'Cancelados', empty: 'No hay eventos cancelados.', match: (e: EventRow) => e.status === 'cancelled' },
};
type View = keyof typeof VIEWS;
type Search = { centro?: string | string[]; estado?: string | string[]; buscar?: string | string[]; aviso?: string | string[] };

export default async function EventsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const organizer = await requireOrganizer();
  const { centro, estado, buscar, aviso } = await searchParams;
  const centerId = isUuid(centro) ? centro : undefined;
  // Quien colabora no ve borradores.
  const views = Object.entries(VIEWS).filter(([key]) => key !== 'borradores' || organizer.role !== 'collaborator');
  const view: View = typeof estado === 'string' && Object.hasOwn(VIEWS, estado) ? estado as View : 'proximos';
  const search = typeof buscar === 'string' ? buscar.trim() : '';
  const [allCenters, all] = await Promise.all([listCenters(organizer.id), listEvents(organizer.id, centerId)]);
  const centers = allCenters.filter((c) => c.mine);
  const canManage = organizer.role !== 'collaborator';
  const found = all.filter((e) => plain(e.name).includes(plain(search)));
  const events = found.filter(VIEWS[view].match);
  const filtered = Boolean(centerId || search);

  const viewUrl = (key: string) => `/panel/eventos?${new URLSearchParams({
    estado: key, ...(centerId && { centro: centerId }), ...(search && { buscar: search }),
  })}`;

  return (
    <>
      <div className="heading">
        <div>
          <h1>Eventos</h1>
          {organizer.role !== 'admin' && (
            <p className="subtitle">{list(centers.map((c) => c.name))}{organizer.role === 'organizer' && '. Solo los que has creado.'}</p>
          )}
        </div>
        {canManage && <Link className="button" href="/panel/eventos/nuevo">Crear evento</Link>}
      </div>
      {aviso === 'eliminado' && <p className="notice ok" role="status">Borrador eliminado.</p>}
      <nav className="tabs" aria-label="Estado de los eventos">
        {views.map(([key, v]) => (
          <Link key={key} href={viewUrl(key)} aria-current={key === view ? 'page' : undefined}>
            {v.label} <span>{found.filter(v.match).length}</span>
          </Link>
        ))}
      </nav>
      <form className="filter" key={`${view}|${centerId}|${search}`}>
        <input type="hidden" name="estado" value={view} />
        <div className="field">
          <label htmlFor="buscar">Buscar evento</label>
          <input id="buscar" name="buscar" type="search" defaultValue={search} maxLength={150} />
        </div>
        {centers.length > 1 && <div className="field">
          <label htmlFor="centro">Centro</label>
          <select id="centro" name="centro" defaultValue={centerId ?? ''}>
            <option value="">Todos los centros</option>
            {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>}
        <button className="button secondary">Filtrar</button>
        {filtered && <Link href={`/panel/eventos?estado=${view}`}>Quitar filtros</Link>}
      </form>
      {events.length === 0 ? (
        <p className="card">{all.length === 0 && !filtered ? canManage ? 'Todavía no hay eventos. Crea el primero.' : 'Todavía no hay eventos.'
          : filtered ? 'Ningún evento coincide con estos filtros.' : VIEWS[view].empty}</p>
      ) : (
        <table className="events">
          <thead>
            <tr><th scope="col">Evento</th><th scope="col">Fecha</th><th scope="col">Ocupación</th><th scope="col">Estado</th>
              <th scope="col"><span className="sr-only">Acciones</span></th></tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id}>
                <td>
                  <div className="with-tile">
                    <DateTile date={e.startsAt} category={e.category} />
                    <div><Link href={canManage ? `/panel/eventos/${e.id}` : `/panel/eventos/${e.id}/inscritos`}>{e.name}</Link><span className="email">{e.centerName}</span></div>
                  </div>
                </td>
                <td>{formatDate.format(e.startsAt)}</td>
                <td className="occupancy">{e.status === 'draft' ? <>{e.capacity} plazas</> : (
                  <><p><b>{e.registrations} de {e.capacity}</b><span>{Math.round((e.registrations / e.capacity) * 100)} %</span></p>
                    <Occupancy taken={e.registrations} capacity={e.capacity} /></>
                )}</td>
                <td><StatusBadge status={e.status} past={e.past} full={e.registrations >= e.capacity} /></td>
                <td>
                  <div className="row-actions">
                    {e.status !== 'draft' && (
                      <Link className="button secondary" href={`/panel/eventos/${e.id}/inscritos`}>{canManage ? 'Inscritos' : 'Pasar lista'}<span className="sr-only"> en {e.name}</span></Link>
                    )}
                    {canManage && e.status !== 'cancelled' && (
                      <Link className="button secondary" href={`/panel/eventos/${e.id}`}>Editar<span className="sr-only"> {e.name}</span></Link>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
