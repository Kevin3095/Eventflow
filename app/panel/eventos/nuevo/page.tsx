import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EventForm } from '@/components/event-form';
import { requireOrganizer } from '@/lib/auth';
import { isDay } from '@/lib/calendar-view';
import { listCenters, listSports } from '@/lib/events';
import { getReminderSettings } from '@/lib/notices';
import { listPlaces } from '@/lib/places';
import { getReviewSettings } from '@/lib/reviews';

export const metadata: Metadata = { title: 'Crear evento' };

export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ dia?: string | string[] }> }) {
  const organizer = await requireOrganizer();
  if (organizer.role === 'collaborator') notFound();
  const { dia } = await searchParams;
  // Desde el calendario: el día elegido, con una hora de partida que se puede cambiar.
  const day = isDay(dia) ? dia : null;
  const [centers, sports, reminders, reviews, places] = await Promise.all([listCenters(organizer.id), listSports(organizer.id), getReminderSettings(organizer.id), getReviewSettings(organizer.id), listPlaces(organizer.id)]);
  return (
    <>
      {day ? <Link className="back" href={`/panel/calendario?fecha=${day}`}>← Calendario</Link> : <Link className="back" href="/panel/eventos">← Eventos</Link>}
      <h1>Crear evento</h1>
      <EventForm places={places} reminders={reminders} reviews={reviews} initial={day ? { startsAt: `${day}T18:00`, endsAt: `${day}T19:30` } : undefined} centers={centers.filter((c) => c.active && c.mine)} sports={sports.filter((s) => s.active)} />
    </>
  );
}
