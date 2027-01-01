import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AddDates, SeriesDrafts } from '@/components/series-manager';
import { requireOrganizer } from '@/lib/auth';
import { dayName } from '@/lib/calendar-view';
import { isUuid } from '@/lib/events';
import { madridToday } from '@/lib/period';
import { shortDayOf, spanText } from '@/lib/place-view';
import { countDates, minutesBetween, repeatLabel } from '@/lib/repeat';
import { getSeries, type SeriesDate } from '@/lib/series';

export const metadata: Metadata = { title: 'Fechas de la actividad' };

const madridDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' });
function signup(d: SeriesDate, now: number) {
  if (d.status === 'draft') return 'Borrador';
  if (d.status === 'cancelled') return 'Cancelada';
  if (d.past) return 'Ya pasó';
  if (d.opensAt && d.opensAt.getTime() > now) return `Abre el ${shortDayOf(madridDay.format(d.opensAt))}`;
  if (d.closesAt.getTime() < now) return 'Cerrada';
  return d.registrations >= d.capacity ? 'Abierta, completa' : 'Abierta';
}
const NOTICES = { publicadas: 'Actividades publicadas. Ya se ven en la web, en una sola página.', creadas: 'Borradores creados. Revísalos y publícalos cuando quieras.', anadidas: 'Fechas añadidas.' };

export default async function SeriesPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ aviso?: string | string[] }>;
}) {
  const organizer = await requireOrganizer();
  if (organizer.role === 'collaborator') notFound();
  const { id } = await params;
  const { aviso } = await searchParams;
  const series = isUuid(id) ? await getSeries(organizer.id, id) : null;
  if (!series) notFound();
  const { dates } = series;
  const now = new Date().getTime();
  const next = dates.find((d) => !d.past && d.status !== 'cancelled' && !d.archived);
  const shown = next ?? dates.at(-1)!, last = dates.at(-1)!;
  const shownPublic = dates.find((d) => !d.past && d.status === 'published');
  const drafts = dates.filter((d) => d.status === 'draft');
  const days = dates.map((d) => d.startsAt.slice(0, 10));
  return (
    <>
      <Link className="back" href="/panel/eventos">← Eventos</Link>
      <div className="heading">
        <div>
          <h1>{shown.name}</h1>
          <p className="subtitle">{repeatLabel(series, days)}, {spanText(shown)} · {shown.location} · {countDates(dates.length)}</p>
        </div>
        <div className="row-actions">
          {shownPublic && <Link className="button secondary" href={`/eventos/${shownPublic.id}`}>Ver página pública</Link>}
          <AddDates id={series.id} frequency={series.frequency} weekdays={series.weekdays} taken={days} today={madridToday()}
            last={{ startsAt: last.startsAt, minutes: minutesBetween(last.startsAt, last.endsAt), placeId: last.placeId }} />
          {next && <Link className="button" href={`/panel/eventos/${next.id}`}>Editar</Link>}
        </div>
      </div>
      {typeof aviso === 'string' && Object.hasOwn(NOTICES, aviso) && <p className="notice ok" role="status">{NOTICES[aviso as keyof typeof NOTICES]}</p>}
      {drafts.length > 0 && <SeriesDrafts key={drafts.length} id={series.id} count={drafts.length} ready={drafts.filter((d) => !d.past).length} />}
      <table className="events series">
        <thead><tr><th scope="col">Fecha</th><th scope="col">Con plaza</th><th scope="col">En espera</th><th scope="col">Inscripción</th><th scope="col"><span className="sr-only">Acciones</span></th></tr></thead>
        <tbody>
          {dates.map((d) => (
            <tr key={d.id} className={d.past || d.status === 'cancelled' ? 'gone' : undefined}>
              <td>{dayName(d.startsAt.slice(0, 10))}{d.startsAt.slice(11) !== shown.startsAt.slice(11) && <span className="email">{spanText(d)}</span>}{d.location !== shown.location && <span className="email">{d.location}</span>}</td>
              <td>{d.registrations} de {d.capacity}<span className="mobile-only"> con plaza</span></td>
              <td>{d.waiting}<span className="mobile-only"> en espera</span></td>
              <td>{signup(d, now)}</td>
              <td><div className="row-actions"><Link className="button secondary neutral" href={`/panel/eventos/${d.id}`}>Abrir<span className="sr-only"> {dayName(d.startsAt.slice(0, 10))}</span></Link></div></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">Al editar o cancelar una fecha podrás elegir si el cambio es solo para ella o también para las siguientes.</p>
    </>
  );
}
