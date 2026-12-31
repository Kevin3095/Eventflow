import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ButtonWithIcon } from '@/components/button-with-icon';
import { Columns, Ratio } from '@/components/charts';
import { DateTile } from '@/components/date-tile';
import { Icon } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { requireOrganizer } from '@/lib/auth';
import { dateParts, formatToday } from '@/lib/event-options';
import { listEvents } from '@/lib/events';
import { listAlerts, listDailyRegistrations, percent, showPercent, total, type Alert } from '@/lib/stats';

export const metadata: Metadata = { title: 'Inicio' };

const ICONS = { promoted: 'mail', free: 'people', attendance: 'check', low: 'bell', draft: 'list', access: 'key' } as const satisfies Record<Alert['kind'], string>;
const MAX_ALERTS = 6;

export default async function HomePage() {
  const organizer = await requireOrganizer();
  if (organizer.role === 'collaborator') redirect('/panel/eventos'); // Entra directamente a pasar lista.
  const events = await listEvents(organizer.id);
  const [alerts, days] = await Promise.all([listAlerts(organizer, events), listDailyRegistrations(organizer.id)]);

  const upcoming = events.filter((e) => e.status === 'published' && !e.past);
  const taken = total(upcoming, (e) => e.registrations);
  const capacity = total(upcoming, (e) => e.capacity);
  const centers = [...new Set(upcoming.map((e) => e.centerName))].sort((a, b) => a.localeCompare(b, 'es'));
  const signups = total(days, (d) => d.total);
  const peak = days.findIndex((d) => d.total === Math.max(...days.map((x) => x.total)));

  return (
    <>
      <div className="heading">
        <div>
          <h1>Inicio</h1>
          <p className="subtitle today">{formatToday.format(new Date())}</p>
        </div>
        <ButtonWithIcon text="Crear evento" icon={Plus} turn={90} href="/panel/eventos/nuevo" />
      </div>
      <dl className="kpis">
        <div><dt>Próximos eventos</dt><dd>{upcoming.length}</dd></div>
        <div><dt>Inscripciones</dt><dd>{taken}</dd></div>
        <div><dt>Plazas libres</dt><dd>{capacity - taken}</dd></div>
        <div><dt>Ocupación</dt><dd>{showPercent(percent(taken, capacity))}</dd></div>
      </dl>
      <div className="home">
        <div>
          <section className="card">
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
          {centers.length > 1 && (
            <section className="card">
              <h2>Ocupación por centro</h2>
              <p className="muted">De los próximos eventos</p>
              {centers.map((name) => {
                const own = upcoming.filter((e) => e.centerName === name);
                return <Ratio key={name} name={name} part={total(own, (e) => e.registrations)} whole={total(own, (e) => e.capacity)} />;
              })}
            </section>
          )}
        </div>
        <div>
          <section className="card">
            <h2>Próximos eventos</h2>
            {upcoming.length === 0 ? <p className="muted">No hay eventos próximos.</p> : (
              <ul className="rows">
                {upcoming.slice(0, 4).map((e) => (
                  <li key={e.id} className="next-event">
                    <DateTile date={e.startsAt} category={e.category} />
                    <div><Link href={`/panel/eventos/${e.id}`}>{e.name}</Link><p className="muted"><span className="today">{dateParts(e.startsAt).when}</span> · {e.centerName}</p></div>
                    <div className="occupancy">
                      <p><b>{e.registrations} de {e.capacity}</b><span>{e.registrations >= e.capacity ? 'Completo' : `${e.capacity - e.registrations} libres`}</span></p>
                      <Occupancy taken={e.registrations} capacity={e.capacity} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {upcoming.length > 4 && <Link href="/panel/eventos">Ver los {upcoming.length} próximos</Link>}
          </section>
          <section className="card">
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
        </div>
      </div>
    </>
  );
}
