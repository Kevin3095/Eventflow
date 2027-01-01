import { requireOrganizer } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { fileResponse, fileSlug, notFoundResponse } from '@/lib/download';
import { ATTENDANCE, formatDate, formatTime, formatWhen } from '@/lib/event-options';
import { getEvent, isUuid, listRegistrations } from '@/lib/events';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireOrganizer();
  const { id } = await params;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event || organizer.role === 'collaborator') return notFoundResponse('El evento no existe.');
  await asUser(organizer.id, (c) => c.query('select public.log_download($1)', [id]));
  // En papel se busca por el nombre, no por cuándo se apuntó cada persona.
  const people = (await listRegistrations(organizer.id, id)).filter((r) => r.status === 'active').sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));
  const { rollPdf } = await import('@/lib/pdf');
  return fileResponse(await rollPdf({
    name: event.name, when: formatWhen(event.start, event.end), place: event.location,
    note: `Lleva nombres: destrúyela cuando no la necesites. Hecha el ${formatDate.format(new Date())}.`,
  }, people.map((r) => ({
    name: r.fullName, center: r.centerName,
    mark: r.attendance === 'pending' ? '' : r.arrivedAt ? `Sí, ${formatTime.format(r.arrivedAt)}` : ATTENDANCE[r.attendance],
  }))), `lista-${fileSlug(event.name)}.pdf`);
}
