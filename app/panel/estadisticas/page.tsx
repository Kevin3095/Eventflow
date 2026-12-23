import type { Metadata } from 'next';
import Link from 'next/link';
import { Columns, Ratio } from '@/components/charts';
import { Occupancy } from '@/components/occupancy';
import { requireManager } from '@/lib/auth';
import { dateParts, formatDay, formatShort } from '@/lib/event-options';
import { isUuid, listCenters } from '@/lib/events';
import { buckets, madridToday, periodRange, PERIODS, type Period, type Range } from '@/lib/period';
import { listPastEvents, percent, showPercent, summarize, total } from '@/lib/stats';

export const metadata: Metadata = { title: 'Estadísticas' };

const MAX_ROWS = 100;
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
const bucketLabel = (key: string) => (key.length === 4 ? key : dateParts(noon(`${key}-15`)).month);

export default async function StatsPage({ searchParams }: { searchParams: Promise<{ periodo?: string | string[]; centro?: string | string[] }> }) {
  const organizer = await requireManager();
  const { periodo, centro } = await searchParams;
  const period: Period = typeof periodo === 'string' && Object.hasOwn(PERIODS, periodo) ? periodo as Period : '6m';
  const centers = (await listCenters(organizer.id)).filter((c) => c.mine);
  const centerId = centers.find((c) => isUuid(centro) && c.id === centro)?.id;
  const all = await listPastEvents(organizer.id, centerId);

  const { now, before } = periodRange(period, madridToday(), all.at(-1)?.day);
  const inside = ({ from, to }: Range) => all.filter((e) => e.day >= from && e.day < to);
  const events = inside(now);
  const stats = summarize(events);
  const previous = before && summarize(inside(before));
  const byBucket = buckets(now).map((key) => ({ label: bucketLabel(key), value: total(events.filter((e) => e.day.startsWith(key)), (e) => e.attended) }));
  const byYear = buckets(now)[0]?.length === 4;
  const byCenter = centers.map((c) => ({ ...c, events: events.filter((e) => e.centerId === c.id) })).filter((c) => c.events.length);
  const origins = new Map<string, number>();
  for (const e of events) for (const [name, count] of Object.entries(e.origins)) origins.set(name, (origins.get(name) ?? 0) + count);
  const lastDay = new Date(noon(now.to).getTime() - 864e5);

  const kpis = [
    ['Actividades', stats.events, previous?.events],
    ['Inscripciones', stats.registrations, previous?.registrations],
    ['Asistieron', stats.attended, previous?.attended],
    ['Asistencia', showPercent(stats.attendance), previous && showPercent(previous.attendance)],
    ['Ocupación', showPercent(stats.occupancy), previous && showPercent(previous.occupancy)],
  ] as const;

  return (
    <>
      <div>
        <h1>Estadísticas</h1>
        <p className="subtitle">Actividades celebradas entre el {formatShort.format(noon(now.from))} y el {formatShort.format(lastDay)}.
          {PERIODS[period].before && ` «Antes» son ${PERIODS[period].before}.`}</p>
      </div>
      <form className="filter" key={`${period}|${centerId}`}>
        <div className="field">
          <label htmlFor="periodo">Periodo</label>
          <select id="periodo" name="periodo" defaultValue={period}>
            {Object.entries(PERIODS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        {centers.length > 1 && <div className="field">
          <label htmlFor="centro">Centro</label>
          <select id="centro" name="centro" defaultValue={centerId ?? ''}>
            <option value="">Todos los centros</option>
            {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>}
        <button className="button secondary">Filtrar</button>
      </form>
      <dl className="kpis">
        {kpis.map(([label, value, old]) => (
          <div key={label}><dt>{label}</dt><dd>{value}{old != null && <small>Antes: {old}</small>}</dd></div>
        ))}
      </dl>
      {events.length === 0 ? <p className="card">No se celebró ninguna actividad en este periodo.</p> : (
        <>
          <div className="stats-pair">
            <section className="card">
              <h2>Personas que asistieron, por {byYear ? 'año' : 'mes'}</h2>
              <p className="muted">{stats.attended} en total</p>
              <Columns title="Personas que asistieron" data={byBucket} />
            </section>
            <section className="card plain">
              <h2>De qué centro vienen</h2>
              {stats.registrations === 0 ? <p className="muted">No hubo inscripciones.</p> : (
                <>
                  <p className="muted">Centro de trabajo de las {stats.registrations} inscripciones</p>
                  {[...origins].sort((a, b) => b[1] - a[1]).map(([name, count]) => <Ratio key={name} name={name} part={count} whole={stats.registrations} />)}
                </>
              )}
            </section>
          </div>
          {byCenter.length > 1 && (
            <section className="stack-title">
              <h2>Comparar centros</h2>
              <p className="muted">Según el centro que organiza la actividad</p>
              <table className="events">
                <thead><tr><th scope="col">Centro</th><th scope="col" className="number">Actividades</th><th scope="col" className="number">Inscripciones</th>
                  <th scope="col">Ocupación</th><th scope="col">Asistencia</th></tr></thead>
                <tbody>
                  {byCenter.map((c) => {
                    const [regs, places] = [total(c.events, (e) => e.registrations), total(c.events, (e) => e.capacity)];
                    const [yes, marked] = [total(c.events, (e) => e.attended), total(c.events, (e) => e.attended + e.absent)];
                    return (
                      <tr key={c.id}>
                        <td>{c.name}</td>
                        <td className="number"><span className="mobile-only">Actividades: </span>{c.events.length}</td>
                        <td className="number"><span className="mobile-only">Inscripciones: </span>{regs}</td>
                        <td><div className="bar-cell"><span className="mobile-only">Ocupación </span><b>{showPercent(percent(regs, places))}</b><Occupancy taken={regs} capacity={places} /></div></td>
                        <td><div className="bar-cell plain"><span className="mobile-only">Asistencia </span><b>{showPercent(percent(yes, marked))}</b><Occupancy taken={yes} capacity={marked || 1} /></div></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}
          <section className="stack-title">
            <h2>Por actividad</h2>
            <p className="legend"><span className="attended">Asistieron</span><span className="absent">Faltaron</span><span>Sin marcar</span></p>
            <table className="events">
              <thead><tr><th scope="col">Actividad</th><th scope="col">Fecha</th><th scope="col" className="number">Inscritos</th><th scope="col">Asistencia</th>
                <th scope="col" className="number">Asistieron</th><th scope="col" className="number">%</th></tr></thead>
              <tbody>
                {events.slice(0, MAX_ROWS).map((e) => (
                  <tr key={e.id}>
                    <td><Link href={`/panel/eventos/${e.id}/inscritos`}>{e.name}</Link><span className="email">{e.centerName}</span></td>
                    <td>{formatDay.format(e.startsAt)}</td>
                    <td className="number"><span className="mobile-only">Inscritos: </span>{e.registrations} de {e.capacity}</td>
                    <td>{e.registrations > 0 && (
                      <div className="split light" role="img" aria-label={`Asistieron ${e.attended}, faltaron ${e.absent}, sin marcar ${e.pending}`}>
                        {([['attended', e.attended], ['absent', e.absent], ['', e.pending]] as const).map(([kind, n]) => n > 0 && <i key={kind} className={kind} style={{ flexGrow: n }} />)}
                      </div>
                    )}</td>
                    <td className="number"><span className="mobile-only">Asistieron: </span>{e.attended}</td>
                    <td className="number"><span className="mobile-only">Asistencia: </span><b>{showPercent(percent(e.attended, e.attended + e.absent))}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {events.length > MAX_ROWS && <p className="hint">Se muestran las {MAX_ROWS} más recientes de {events.length}. Las cifras de arriba las cuentan todas.</p>}
          </section>
        </>
      )}
    </>
  );
}
