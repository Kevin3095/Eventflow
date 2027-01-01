import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AutoSelect } from '@/components/auto-select';
import { Icon } from '@/components/icon';
import { PlaceList } from '@/components/place-list';
import { PlaceWeek } from '@/components/place-week';
import { requireOrganizer } from '@/lib/auth';
import { addDays, dayName, daysBetween, isDay, periodOf } from '@/lib/calendar-view';
import { isUuid, listCenters } from '@/lib/events';
import { madridToday } from '@/lib/period';
import { listBusy, listPlaceRows } from '@/lib/places';

export const metadata: Metadata = { title: 'Instalaciones' };

type Search = { vista?: string | string[]; fecha?: string | string[]; centro?: string | string[] };

export default async function PlacesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const organizer = await requireOrganizer();
  if (organizer.role === 'collaborator') notFound();
  const { vista, fecha, centro } = await searchParams;
  const week = vista === 'ocupacion';
  const canManage = organizer.role !== 'organizer';
  const [all, places] = await Promise.all([listCenters(organizer.id), listPlaceRows(organizer.id)]);
  const centers = all.filter((c) => c.mine && (c.active || places.some((p) => p.centerId === c.id)));
  const tabs = (
    <nav className="tabs" aria-label="Instalaciones">
      <Link href="/panel/instalaciones" aria-current={week ? undefined : 'page'}>Lista</Link>
      <Link href="/panel/instalaciones?vista=ocupacion" aria-current={week ? 'page' : undefined}>Ocupación</Link>
    </nav>
  );
  if (!week) {
    return (
      <div className="place-page">
        <div><h1>Instalaciones</h1><p className="subtitle">Las pistas, campos y salas donde se hacen las actividades</p></div>
        {tabs}
        <PlaceList places={places} centers={centers.map(({ id, name }) => ({ id, name }))} canManage={canManage} />
      </div>
    );
  }
  const today = madridToday();
  const day = isDay(fecha) ? fecha : today;
  const period = periodOf('semana', day);
  // Sin elegir, el primero que tenga instalaciones.
  const center = centers.find((c) => isUuid(centro) && c.id === centro) ?? centers.find((c) => places.some((p) => p.centerId === c.id)) ?? centers[0];
  const busy = center ? await listBusy(organizer.id, center.id, `${period.from}T00:00`, `${period.to}T00:00`) : [];
  const url = (date: string) => `/panel/instalaciones?${new URLSearchParams({ vista: 'ocupacion', fecha: date, ...(center && { centro: center.id }) })}`;
  return (
    <div className="place-page">
      <div><h1>Instalaciones</h1><p className="subtitle"><span className="occ-wide">Semana: {period.title}</span><span className="occ-narrow">{center?.name}</span></p></div>
      {tabs}
      <div className="occ-bar">
        <div className="cal-steps occ-wide">
          <Link className="button secondary neutral" href={url(period.previous)} aria-label="Semana anterior"><Icon name="previous" /></Link>
          <Link className="button secondary neutral" href={url(today)}>Hoy</Link>
          <Link className="button secondary neutral" href={url(period.next)} aria-label="Semana siguiente"><Icon name="next" /></Link>
        </div>
        {centers.length > 1 && <AutoSelect label="Centro" name="centro" value={center!.id} hidden={{ vista: 'ocupacion', fecha: day }} options={centers.map(({ id, name }) => ({ id, name }))} />}
        <div className="occ-steps occ-narrow">
          <Link className="button secondary neutral" href={url(addDays(day, -1))} aria-label="Día anterior"><Icon name="previous" /></Link>
          <b>{dayName(day)}</b>
          <Link className="button secondary neutral" href={url(addDays(day, 1))} aria-label="Día siguiente"><Icon name="next" /></Link>
        </div>
      </div>
      <PlaceWeek key={`${center?.id}${day}`} places={places.filter((p) => p.centerId === center?.id)} busy={busy} days={daysBetween(period.from, period.to)} day={day} today={today} canManage={canManage} />
    </div>
  );
}
