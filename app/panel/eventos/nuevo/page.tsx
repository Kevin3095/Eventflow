import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EventForm } from '@/components/event-form';
import { requireOrganizer } from '@/lib/auth';
import { listCenters, listSports } from '@/lib/events';

export const metadata: Metadata = { title: 'Crear evento' };

export default async function NewEventPage() {
  const organizer = await requireOrganizer();
  if (organizer.role === 'collaborator') notFound();
  const [centers, sports] = await Promise.all([listCenters(organizer.id), listSports(organizer.id)]);
  return (
    <>
      <Link className="back" href="/panel/eventos">← Eventos</Link>
      <h1>Crear evento</h1>
      <EventForm centers={centers.filter((c) => c.active && c.mine)} sports={sports.filter((s) => s.active)} />
    </>
  );
}
