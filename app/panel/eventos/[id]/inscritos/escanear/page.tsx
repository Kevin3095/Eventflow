import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { QrScanner } from '@/components/check-in';
import { requireOrganizer } from '@/lib/auth';
import { getEvent, isUuid, listAttendance } from '@/lib/events';

export const metadata: Metadata = { title: 'Escanear QR' };

export default async function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireOrganizer();
  const { id } = await params;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event) notFound();
  if (event.status !== 'published' || !event.attendanceOpen) redirect(`/panel/eventos/${id}/inscritos`);
  const people = await listAttendance(organizer.id, id);
  return <QrScanner eventId={id} eventName={event.name} people={people.length} attended={people.filter((p) => p.attendance === 'attended').length} />;
}
