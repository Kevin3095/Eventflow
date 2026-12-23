import type { Metadata } from 'next';
import Link from 'next/link';
import { EventForm } from '@/components/event-form';
import { requireOrganizer } from '@/lib/auth';
import { listCenters } from '@/lib/events';

export const metadata: Metadata = { title: 'Crear evento' };

export default async function NewEventPage() {
  const organizer = await requireOrganizer();
  const centers = await listCenters(organizer.id);
  return (
    <>
      <Link className="back" href="/panel">← Eventos</Link>
      <h1>Crear evento</h1>
      <EventForm centers={centers.filter((c) => c.active)} />
    </>
  );
}
