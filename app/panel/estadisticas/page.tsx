import type { Metadata } from 'next';
import Link from 'next/link';
import { Columns, Heat, Ratio, SportBars } from '@/components/charts';
import { DownloadReport } from '@/components/downloads';
import { Icon } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { formatDay } from '@/lib/event-options';
import { PERIODS } from '@/lib/period';
import { loadStats, percent, showPercent, showRating, type StatsSearch } from '@/lib/report';
import { formatRating } from '@/lib/reviews';

export const metadata: Metadata = { title: 'Estadísticas' };

const MAX_ROWS = 100;

export default async function StatsPage({ searchParams }: { searchParams: Promise<StatsSearch> }) {
  const s = await loadStats(await searchParams);
  const { period, centers, center, events, stats, rated, previous, byYear, byBucket, byCenter, origins } = s;
  const before = (value: string | number | undefined | null) => value != null && <small>Antes: {value}</small>;
  // «De cada 10 personas, vinieron 8» solo es exacto en las decenas.
  const tenths = stats.attendance === null ? null : Math.round(stats.attendance / 10);

  return (
    <>
      <div className="heading stats-heading">
        <div>
          <h1>Estadísticas</h1>
          <p className="subtitle">Actividades celebradas entre el {s.from} y el {s.to}.
            {PERIODS[period].before && ` «Antes» son ${PERIODS[period].before}.`}</p>
        </div>
        <div className="stats-tools">
          <form className="filter" key={`${period}|${center?.id}`}>
            <div className="field">
              <label htmlFor="periodo">Periodo</label>
              <select id="periodo" name="periodo" defaultValue={period}>
                {Object.entries(PERIODS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
            {centers.length > 1 && <div className="field">
              <label htmlFor="centro">Centro</label>
              <select id="centro" name="centro" defaultValue={center?.id ?? ''}>
                <option value="">Todos los centros</option>
                {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>}
            <button className="button secondary">Filtrar</button>
          </form>
          {events.length > 0 && <DownloadReport scope={`${PERIODS[period].label} · ${center?.name ?? (centers.length === 1 ? centers[0].name : 'Todos los centros')}`}
          query={`periodo=${period}${center ? `&centro=${center.id}` : ''}`} />}
        </div>
      </div>
      <dl className="kpis score">
        <div className="main">
          <dt>Asistencia</dt>
          <dd>{showPercent(stats.attendance)}{before(previous && showPercent(previous.attendance))}</dd>
          <dd className="note">{tenths === null ? 'Aún no hay asistencia marcada.' : `De cada 10 personas marcadas en la lista, ${tenths === 1 ? 'vino' : 'vinieron'} ${stats.attendance! % 10 ? 'unas ' : ''}${tenths}.`}
            {s.pending > 0 && ` ${s.pending === 1 ? 'Queda 1' : `Quedan ${s.pending}`} sin marcar.`}</dd>
        </div>
        {([
          ['Plazas ofrecidas', s.capacity, s.capacityBefore, `en ${stats.events} ${stats.events === 1 ? 'actividad' : 'actividades'}${previous ? ` (antes, ${previous.events})` : ''}`, 'offered'],
          ['Inscripciones', stats.registrations, previous?.registrations, `${showPercent(stats.occupancy)} de ocupación${previous ? ` (antes, ${showPercent(previous.occupancy)})` : ''}`, 'signed'],
          ['Asistieron', stats.attended, previous?.attended, '', 'came'],
        ] as const).map(([label, value, old, note, kind]) => (
          <div key={label} className={`step ${kind}`}>
            <dt>{label}{note && <span>{note}</span>}</dt>
            <dd>{value}{before(old)}</dd>
            <dd className="track" aria-hidden="true"><i style={{ width: `${s.capacity ? (value / s.capacity) * 100 : 0}%` }} /></dd>
          </div>
        ))}
        <div className="rating"><dt>Valoración</dt><dd>{showRating(rated.value)}<Icon name="star" />{rated.count > 0 && <small>{rated.count} {rated.count === 1 ? 'opinión' : 'opiniones'}</small>}{before(s.ratedBefore && showRating(s.ratedBefore.value))}</dd></div>
      </dl>
      {events.length === 0 ? <p className="card">No se celebró ninguna actividad en este periodo.</p> : (
        <>
          <div className="stats-pair">
            <section>
              <h2>Personas que asistieron, por {byYear ? 'año' : 'mes'}</h2>
              <p className="muted">{stats.attended} en total{s.best && `. Lo mejor, ${s.best.label}, con ${s.best.value}`}</p>
              <Columns title="Personas que asistieron" data={byBucket.map((b, i) => ({ ...b, before: s.bucketsBefore?.[i] }))} />
              {s.bucketsBefore && <p className="legend"><span className="attended">Asistieron</span><span className="line">{period === '6m' ? 'Seis meses antes' : 'El mismo mes, un año antes'}</span></p>}
            </section>
            <section>
              <h2>Cuándo viene más gente</h2>
              <p className="muted">{s.heat.best ?? (stats.attended ? 'Personas que asistieron, según el día y la hora' : 'Aún no hay asistencia marcada')}</p>
              <Heat rows={s.heat.rows} />
              <p className="hint">Según la hora a la que empieza: mañana hasta las 12, mediodía hasta las 16, tarde hasta las 19.</p>
            </section>
            <section>
              <h2>Por deporte</h2>
              <p className="muted">{s.bySport.length ? 'Cuántas personas vinieron, de las que se apuntaron' : 'No hubo inscripciones.'}</p>
              <SportBars sports={s.bySport} />
            </section>
            <section className="plain">
              <h2>De qué centro vienen</h2>
              {stats.registrations === 0 ? <p className="muted">No hubo inscripciones.</p> : (
                <>
                  <p className="muted">Centro de trabajo de las {stats.registrations} inscripciones</p>
                  {origins.map(([name, count]) => <Ratio key={name} name={name} part={count} whole={stats.registrations} />)}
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
                  <th scope="col">Ocupación</th><th scope="col">Asistencia</th><th scope="col" className="number">Valoración</th></tr></thead>
                <tbody>
                  {byCenter.map((c) => (
                      <tr key={c.id}>
                        <td>{c.name}</td>
                        <td className="number"><span className="mobile-only">Actividades: </span>{c.events}</td>
                        <td className="number"><span className="mobile-only">Inscripciones: </span>{c.registrations}</td>
                        <td><div className="bar-cell"><span className="mobile-only">Ocupación </span><b>{showPercent(percent(c.registrations, c.capacity))}</b><Occupancy taken={c.registrations} capacity={c.capacity} /></div></td>
                        <td><div className="bar-cell plain"><span className="mobile-only">Asistencia </span><b>{showPercent(percent(c.attended, c.marked))}</b><Occupancy taken={c.attended} capacity={c.marked || 1} /></div></td>
                        <td className="number"><span className="mobile-only">Valoración: </span><b>{showRating(c.rated.value)}</b></td>
                      </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <section className="stack-title">
            <h2>Por actividad</h2>
            <p className="legend"><span className="attended">Asistieron</span><span className="absent">Faltaron</span><span>Sin marcar</span></p>
            <table className="events">
              <thead><tr><th scope="col">Actividad</th><th scope="col">Fecha</th><th scope="col" className="number">Inscritos</th><th scope="col">Asistencia</th>
                <th scope="col" className="number">Asistieron</th><th scope="col" className="number">%</th><th scope="col" className="number">Valoración</th></tr></thead>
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
                    <td className="number"><span className="mobile-only">Valoración: </span>{e.points !== null ? <><b>{formatRating(e.points / e.reviews)}</b> ({e.reviews})</>
                      : <span className="muted">{e.reviews ? 'Pocas opiniones' : '—'}</span>}</td>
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
