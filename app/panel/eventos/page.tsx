import type { Metadata } from 'next';
import Link from 'next/link';
import { ArchiveButton, DuplicateButton, RestoreButton } from '@/components/event-dialogs';
import { EventPhoto } from '@/components/event-photo';
import { Icon } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { EventMark } from '@/components/sport-icon';
import { StatusBadge } from '@/components/status-badge';
import { requireOrganizer } from '@/lib/auth';
import { formatWeekday, list, plain } from '@/lib/event-options';
import { countDates } from '@/lib/repeat';
import { isUuid, listCenters, listEvents, listSports, type EventRow } from '@/lib/events';

export const metadata: Metadata = { title: 'Eventos' };

const VIEWS = {
  proximos: { label: 'Próximos', empty: 'No hay eventos próximos.', match: (e: EventRow) => e.status === 'published' && !e.past },
  borradores: { label: 'Borradores', empty: 'No hay borradores.', match: (e: EventRow) => e.status === 'draft' },
  pasados: { label: 'Pasados', empty: 'No hay eventos pasados.', match: (e: EventRow) => e.status === 'published' && e.past && !e.archived },
  cancelados: { label: 'Cancelados', empty: 'No hay eventos cancelados.', match: (e: EventRow) => e.status === 'cancelled' && !e.archived },
  archivados: { label: 'Archivados', empty: 'No hay eventos archivados.', match: (e: EventRow) => e.archived },
};
type View = keyof typeof VIEWS;

/** Lo que falta de una serie ocupa una sola fila: la de su próxima fecha. Quien colabora pasa lista en cada una y las ve todas. */
function rowsOf(events: EventRow[], view: View, canManage: boolean): (EventRow & { dates: number })[] {
  const grouped = canManage && (view === 'proximos' || view === 'borradores');
  const rows: (EventRow & { dates: number })[] = [];
  for (const e of events.filter(VIEWS[view].match)) {
    const row = grouped && e.seriesId ? rows.find((r) => r.seriesId === e.seriesId) : undefined;
    if (row) row.dates += 1; else rows.push({ ...e, dates: 1 });
  }
  return rows;
}
type Search = { centro?: string | string[]; deporte?: string | string[]; estado?: string | string[]; buscar?: string | string[]; aviso?: string | string[] };

export default async function EventsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const organizer = await requireOrganizer();
  const { centro, deporte, estado, buscar, aviso } = await searchParams;
  const centerId = isUuid(centro) ? centro : undefined;
  const sportId = isUuid(deporte) ? deporte : undefined;
  const canManage = organizer.role !== 'collaborator';
  // Quien colabora solo pasa lista: no ve borradores ni archivados.
  const views = Object.entries(VIEWS).filter(([key]) => canManage || (key !== 'borradores' && key !== 'archivados'));
  const view: View = typeof estado === 'string' && Object.hasOwn(VIEWS, estado) ? estado as View : 'proximos';
  const search = typeof buscar === 'string' ? buscar.trim() : '';
  const [allCenters, sports, all] = await Promise.all([listCenters(organizer.id), listSports(organizer.id), listEvents(organizer.id, centerId)]);
  const centers = allCenters.filter((c) => c.mine);
  const found = all.filter((e) => plain(e.name).includes(plain(search)) && (!sportId || e.sportId === sportId));
  const events = rowsOf(found, view, canManage);
  const filtered = Boolean(centerId || sportId || search);

  const viewUrl = (key: string) => `/panel/eventos?${new URLSearchParams({
    estado: key, ...(centerId && { centro: centerId }), ...(sportId && { deporte: sportId }), ...(search && { buscar: search }),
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
        {canManage && <Link className="button" href="/panel/eventos/nuevo"><Icon name="plus" />Crear evento</Link>}
      </div>
      {aviso === 'eliminado' && <p className="notice ok" role="status">Borrador eliminado.</p>}
      {aviso === 'eliminados' && <p className="notice ok" role="status">Borradores eliminados.</p>}
      <nav className="tabs" aria-label="Estado de los eventos">
        {views.map(([key, v]) => (
          <Link key={key} href={viewUrl(key)} aria-current={key === view ? 'page' : undefined}>
            {v.label} <span>{rowsOf(found, key as View, canManage).length}</span>
          </Link>
        ))}
      </nav>
      <form className="filter" key={`${view}|${centerId}|${sportId}|${search}`}>
        <input type="hidden" name="estado" value={view} />
        <div className="field">
          <label htmlFor="buscar">Buscar evento</label>
          <input id="buscar" name="buscar" type="search" defaultValue={search} maxLength={150} />
        </div>
        {sports.length > 0 && <div className="field">
          <label htmlFor="deporte">Deporte</label>
          <select id="deporte" name="deporte" defaultValue={sportId ?? ''}>
            <option value="">Todos los deportes</option>
            {sports.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>}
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
            <tr><th scope="col">Evento</th><th scope="col">Cuándo</th><th scope="col">Ocupación</th><th scope="col">Estado</th>
              <th scope="col"><span className="sr-only">Acciones</span></th></tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id}>
                <td>
                  <div className="with-tile">
                    {e.photo ? <span className="thumb"><EventPhoto photo={{ ...e.photo, alt: '' }} sizes="6rem" /></span>
                      : <EventMark look={e.look} category={e.category} />}
                    <div><Link href={e.dates > 1 ? `/panel/eventos/series/${e.seriesId}` : canManage ? `/panel/eventos/${e.id}` : `/panel/eventos/${e.id}/inscritos`}>{e.name}</Link><span className="email">{e.sportName && `${e.sportName} · `}{e.location}{centers.length > 1 && ` · ${e.centerName}`}</span>{canManage && e.seriesId && <span className="email repeats"><Icon name="repeat" />{e.dates > 1 ? countDates(e.dates) : 'Se repite'} · <Link href={`/panel/eventos/series/${e.seriesId}`}>Ver todas<span className="sr-only"> las fechas de {e.name}</span></Link></span>}</div>
                  </div>
                </td>
                <td className="when"><b>{e.local.startsAt.slice(11).replace(/^0/, '')}</b><span>{e.dates > 1 && 'Próxima: '}{formatWeekday(e.startsAt)}</span></td>
                <td className="occupancy">{e.status === 'draft' ? <>{e.capacity} plazas</> : (
                  <><p><b>{e.registrations} de {e.capacity}</b><span>{Math.round((e.registrations / e.capacity) * 100)} %</span></p>
                    <Occupancy taken={e.registrations} capacity={e.capacity} /></>
                )}</td>
                <td><StatusBadge status={e.status} past={e.past} full={e.registrations >= e.capacity} archived={e.archived} /></td>
                <td>
                  <div className="row-actions">
                    {e.status !== 'draft' && (
                      <Link className="button secondary" href={`/panel/eventos/${e.id}/inscritos`}>{canManage ? 'Inscritos' : 'Pasar lista'}<span className="sr-only"> en {e.name}</span></Link>
                    )}
                    {canManage && (e.status === 'draft' || (e.status === 'published' && !e.past)) && (
                      <Link className="button secondary" href={`/panel/eventos/${e.id}`}>Editar<span className="sr-only"> {e.name}</span></Link>
                    )}
                    {canManage && <DuplicateButton event={{ id: e.id, name: e.name }} dates={e.local} />}
                    {canManage && (e.archived ? <RestoreButton event={{ id: e.id, name: e.name }} />
                      : (e.status === 'cancelled' || (e.status === 'published' && e.past)) && (
                        <ArchiveButton event={{ id: e.id, name: e.name }} unmarked={e.status === 'published' ? e.pending : 0} />
                      ))}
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
