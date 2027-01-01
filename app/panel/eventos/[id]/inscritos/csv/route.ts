import { requireOrganizer } from '@/lib/auth';
import { csvCell } from '@/lib/csv';
import { asUser } from '@/lib/db';
import { fileResponse, fileSlug, notFoundResponse } from '@/lib/download';
import { ATTENDANCE, REGISTRATION_STATUS } from '@/lib/event-options';
import { getEvent, isUuid, listRegistrations } from '@/lib/events';

const formatDate = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid',
});
const date = (value: Date) => formatDate.format(value).replace(',', '');

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const organizer = await requireOrganizer();
  const { id } = await params;
  const event = isUuid(id) ? await getEvent(organizer.id, id) : null;
  if (!event || organizer.role === 'collaborator') return notFoundResponse('El evento no existe.');

  // Primero se anota la descarga: si no se puede, no se entrega la lista.
  await asUser(organizer.id, (c) => c.query('select public.log_download($1)', [id]));
  const rows = [
    ['Nombre', 'Correo', 'Centro de trabajo', 'Fecha de inscripción', 'Estado', 'Fecha de cancelación', 'Asistencia'],
    ...(await listRegistrations(organizer.id, id)).map((r) => [
      r.fullName, r.email, r.centerName, date(r.createdAt), REGISTRATION_STATUS[r.status],
      r.cancelledAt ? date(r.cancelledAt) : '', r.status === 'active' ? ATTENDANCE[r.attendance] : '',
    ]),
  ];
  // Con la marca inicial (BOM) y punto y coma, Excel en español lo abre bien sin configurar nada.
  return fileResponse(`\uFEFF${rows.map((row) => row.map(csvCell).join(';')).join('\r\n')}\r\n`, `inscritos-${fileSlug(event.name)}.csv`);
}
