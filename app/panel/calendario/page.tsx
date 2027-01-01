import type { Metadata } from 'next';
import Link from 'next/link';
import { Calendar } from '@/components/calendar';
import { CalendarFilters } from '@/components/calendar-filters';
import { Icon } from '@/components/icon';
import { requireOrganizer } from '@/lib/auth';
import { filterQuery, passes, readCalendarFilter } from '@/lib/calendar-filter';
import { during, isDay, isView, periodOf, VIEWS, type View } from '@/lib/calendar-view';
import { listCalendar, listCenters, listCreators, listSports } from '@/lib/events';
import { sendsMail } from '@/lib/mail';
import { madridToday } from '@/lib/period';

export const metadata: Metadata = { title: 'Calendario' };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const organizer = await requireOrganizer();
  const search = await searchParams;
  const canManage = organizer.role !== 'collaborator';
  const today = madridToday();
  const view: View = isView(search.vista) ? search.vista : 'mes';
  const day = isDay(search.fecha) ? search.fecha : today;
  const period = periodOf(view, day);
  const filter = readCalendarFilter((key) => search[key]);
  const query = filterQuery(filter);
  const filtered = Object.keys(query).length > 0;

  const [allCenters, sports, creators, all] = await Promise.all([
    listCenters(organizer.id), listSports(organizer.id), organizer.role === 'admin' ? listCreators(organizer.id) : [],
    listCalendar(organizer.id, period.gridFrom, period.gridTo)]);
  const centers = allCenters.filter((c) => c.mine);
  const events = all.filter((e) => passes(filter, e));
  const inPeriod = events.filter((e) => during(e, period.from, period.to));
  const next = inPeriod.length ? null : (await listCalendar(organizer.id, period.to, null)).find((e) => passes(filter, e)) ?? null;
  const places = new Set(inPeriod.map((e) => e.centerId)).size;

  const url = (changes: Record<string, string>) => `/panel/calendario?${new URLSearchParams({ vista: view, fecha: day, ...query, ...changes })}`;
  // En el mes, «hoy» y el día elegido solo importan si están en él.
  const chosen = view === 'mes' && !isDay(search.fecha) ? today : day;

  return (
    <>
      <div className="heading cal-heading">
        <div>
          <h1>{period.title}</h1>
          <p className="subtitle">{inPeriod.length === 0 ? 'Sin eventos' : `${inPeriod.length} ${inPeriod.length === 1 ? 'evento' : 'eventos'}${centers.length > 1 ? ` en ${places} ${places === 1 ? 'centro' : 'centros'}` : ''}`}</p>
        </div>
        <div className="cal-steps">
          <Link className="button secondary neutral" href={url({ fecha: period.previous })} aria-label={`${period.unit} anterior`}><Icon name="previous" /></Link>
          <Link className="button secondary neutral" href={url({ fecha: today })}>Hoy</Link>
          <Link className="button secondary neutral" href={url({ fecha: period.next })} aria-label={`${period.unit} siguiente`}><Icon name="next" /></Link>
        </div>
        <a className="button secondary neutral cal-file" href={`/panel/calendario/archivo?${new URLSearchParams(query)}`}><Icon name="download" />Descargar calendario</a>
        {canManage && <Link className="button wide-only" href={`/panel/eventos/nuevo${view === 'dia' && day >= today ? `?dia=${day}` : ''}`}><Icon name="plus" />Crear evento</Link>}
      </div>
      {search.aviso === 'nada' && <p className="notice" role="status">No hay actividades publicadas próximas{filtered && ' con estos filtros'}: no hay nada que descargar.</p>}
      <nav className="tabs" aria-label="Vista">
        {Object.entries(VIEWS).map(([key, label]) => (
          <Link key={key} href={url({ vista: key })} aria-current={key === view ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>
      <CalendarFilters key={JSON.stringify([view, day, query])} view={view} day={day} filter={filter} clear={`/panel/calendario?${new URLSearchParams({ vista: view, fecha: day })}`}
        centers={centers.length > 1 ? centers.map(({ id, name }) => ({ id, name })) : []} sports={sports.map(({ id, name }) => ({ id, name }))} creators={creators.length > 1 ? creators : []} />
      <Calendar view={view} day={chosen} today={today} period={period} events={events} query={query} canManage={canManage} mails={sendsMail()}
        filtered={filtered} sports={sports.filter((s) => events.some((e) => e.sportId === s.id)).map(({ id, name, icon, color }) => ({ id, name, icon, color }))} next={next && { name: next.name, when: next.when, day: next.startsAt.slice(0, 10) }} />
    </>
  );
}
