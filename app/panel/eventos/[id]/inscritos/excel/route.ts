import { requireOrganizer } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { fileResponse, fileSlug, notFoundResponse } from '@/lib/download';
import { ATTENDANCE, REGISTRATION_STATUS } from '@/lib/event-options';
import { getEvent, isUuid, listRegistrations } from '@/lib/events';

/** «2027-01-15T18:30», hora de Madrid. */
const local = (date: Date | null) => date && { date: date.toLocaleString('sv-SE', { timeZone: 'Europe/Madrid' }).slice(0, 16).replace(' ', 'T') };

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireOrganizer();
  const { id } = await params;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event || organizer.role === 'collaborator') return notFoundResponse('El evento no existe.');
  // Primero se anota la descarga: si no se puede, no se entrega la lista.
  await asUser(organizer.id, (c) => c.query('select public.log_download($1)', [id]));
  const people = await listRegistrations(organizer.id, id);
  const { workbook } = await import('@/lib/xlsx');
  return fileResponse(workbook([{
    name: 'Inscritos',
    columns: [['Nombre', 32], ['Correo', 34], ['Centro de trabajo', 30], ['Fecha de inscripción', 20], ['Estado', 12], ['Fecha de cancelación', 20], ['Asistencia', 15], ['Llegada', 17]],
    rows: people.map((r) => [r.fullName, r.email, r.centerName, local(r.createdAt), REGISTRATION_STATUS[r.status], local(r.cancelledAt),
      r.status === 'active' ? ATTENDANCE[r.attendance] : '', local(r.arrivedAt)]),
  }]), `inscritos-${fileSlug(event.name)}.xlsx`);
}
