import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Columns, Ratio } from '@/components/charts';
import { Icon } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { EventMark } from '@/components/sport-icon';
import { TodayHero } from '@/components/today-hero';
import { requireOrganizer } from '@/lib/auth';
import { dateParts, formatMoment } from '@/lib/event-options';
import { addDays } from '@/lib/calendar-view';
import { listEvents } from '@/lib/events';
import { madridToday } from '@/lib/period';
import { listPlaces } from '@/lib/places';
import { listAlerts, listDailyRegistrations, percent, showPercent, total, type Alert } from '@/lib/stats';
import { todayOf } from '@/lib/today';

export const metadata: Metadata = { title: 'Inicio' };

const ICONS = { promoted: 'mail', free: 'people', attendance: 'check', low: 'bell', draft: 'list', access: 'key' } as const satisfies Record<Alert['kind'], string>;
const MAX_ALERTS = 6;
const MAX_NEXT = 5;

export default async function HomePage() {
  const organizer = await requireOrganizer();
  if (organizer.role === 'collaborator') redirect('/panel/eventos'); // Entra directamente a pasar lista.
  const events = await listEvents(organizer.id);
  const [alerts, days, places] = await Promise.all([listAlerts(organizer, events), listDailyRegistrations(organizer.id), listPlaces(organizer.id)]);

  const upcoming = events.filter((e) => e.status === 'published' && !e.past);
  const taken = total(upcoming, (e) => e.registrations);
  const capacity = total(upcoming, (e) => e.capacity);
  const centers = [...new Set(upcoming.map((e) => e.centerName))].sort((a, b) => a.localeCompare(b, 'es'));
  const signups = total(days, (d) => d.total);
  const peak = days.findIndex((d) => d.total === Math.max(...days.map((x) => x.total)));

  const today = madridToday();
  const now = new Date().getTime();
  const day = todayOf(events, places, today, now);
  const target = events.find((e) => e.id === day.target);
  const next = upcoming.find((e) => e.startsAt.getTime() > now);
  /** «Hoy», «Mañana» o «13 ene». */
  const dayLabel = (local: string, date: Date) => {
    const on = local.slice(0, 10);
    return on === today ? 'Hoy' : on === addDays(today, 1) ? 'Mañana' : `${dateParts(date).day} ${dateParts(date).month}`;
  };

  return (
    <>
      <TodayHero day={day} next={next ? `La siguiente es «${next.name}», ${formatMoment(next.startsAt)}.` : 'Crea la primera y aparecerá aquí.'}
        listOpen={Boolean(target && target.startsAt.getTime() <= now + 36e5)} />
      <dl className="kpis">
        <div><dt>Próximos eventos</dt><dd>{upcoming.length}</dd></div>
        <div><dt>Inscripciones</dt><dd>{taken}</dd></div>
        <div><dt>Plazas libres</dt><dd>{capacity - taken}</dd></div>
        <div><dt>Ocupación</dt><dd>{showPercent(percent(taken, capacity))}</dd></div>
      </dl>
      <div className="home">
        <section>
          <h2>Lo siguiente</h2>
          {upcoming.length === 0 ? <p className="muted">No hay eventos próximos.</p> : (
            <ul className="rows">
              {upcoming.slice(0, MAX_NEXT).map((e) => (
                <li key={e.id} className="next-event">
                  <p className="when"><b>{e.local.startsAt.slice(11).replace(/^0/, '')}</b><span>{dayLabel(e.local.startsAt, e.startsAt)}</span></p>
                  <EventMark look={e.look} category={e.category} />
                  <div><Link href={`/panel/eventos/${e.id}`}>{e.name}</Link><p className="muted">{e.location}{centers.length > 1 && ` · ${e.centerName}`}</p></div>
                  <div className="occupancy">
                    <p><b>{e.registrations} de {e.capacity}</b><span>{e.registrations >= e.capacity ? 'Completo' : `${e.capacity - e.registrations} libres`}</span></p>
                    <Occupancy taken={e.registrations} capacity={e.capacity} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {upcoming.length > MAX_NEXT && <Link href="/panel/eventos">Ver los {upcoming.length} próximos</Link>}
        </section>
        <section>
          <h2>Necesita tu atención</h2>
          {alerts.length === 0 ? <p className="muted">Todo al día. No hay nada pendiente.</p> : (
            <ul className="rows">
              {alerts.slice(0, MAX_ALERTS).map((a) => (
                <li key={`${a.kind}-${a.id}`} className="alert">
                  <span className={`alert-icon ${a.kind === 'access' ? 'mint' : ''}`}><Icon name={ICONS[a.kind]} /></span>
                  <div><b>{a.title}</b><p className="muted">{a.text}</p><Link href={a.href}>{a.link}<span className="sr-only">: {a.title}</span></Link></div>
                </li>
              ))}
            </ul>
          )}
          {alerts.length > MAX_ALERTS && <p className="muted">Y {alerts.length - MAX_ALERTS} más. Irán apareciendo al resolver estos.</p>}
        </section>
        <section>
          <h2>Inscripciones por día</h2>
          {signups === 0 ? <p className="muted">Nadie se ha apuntado en los últimos 14 días.</p> : (
            <>
              <p className="muted">{signups} en los últimos 14 días</p>
              <Columns title="Inscripciones por día" data={days.map((d, i) => ({
                label: dateParts(d.day).day, value: d.total, shown: i === peak || i === 13, axis: (13 - i) % 3 === 0,
              }))} />
            </>
          )}
        </section>
        {centers.length > 1 && (
          <section>
            <h2>Ocupación por centro</h2>
            <p className="muted">De los próximos eventos</p>
            {centers.map((name) => {
              const own = upcoming.filter((e) => e.centerName === name);
              return <Ratio key={name} name={name} part={total(own, (e) => e.registrations)} whole={total(own, (e) => e.capacity)} />;
            })}
          </section>
        )}
      </div>
    </>
  );
}
