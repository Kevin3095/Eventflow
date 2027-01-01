import { fileResponse, fileSlug, notFoundResponse } from '@/lib/download';
import { isUuid } from '@/lib/events';
import { getOwnRegistration } from '@/lib/own-registration';
import { listOwnActivities } from '@/lib/participant';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const activity = (await listOwnActivities()).find((a) => a.id === id);
  // El nombre es el de la inscripción: cambiar los datos después no cambia quién vino.
  const own = activity && isUuid(id) ? await getOwnRegistration(id) : null;
  if (!own || !activity || activity.attendance !== 'attended' || activity.eventStatus !== 'published' || activity.endsAt.getTime() > Date.now()) {
    return notFoundResponse('Este justificante no existe.');
  }
  const { certificatePdf } = await import('@/lib/pdf');
  return fileResponse(await certificatePdf({ ...activity, fullName: own.fullName }), `justificante-${fileSlug(activity.name)}.pdf`);
}
