import { getActivity } from '@/lib/activity';

/** La actividad para su ficha en el mapa: lo mismo que enseña su página, sin salir de la foto. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const activity = await getActivity((await params).id, new URL(request.url).searchParams.get('otra') === '1');
  // Puede llevar los datos de quien ha entrado en «Mis actividades»: no se guarda en ningún sitio.
  return Response.json(activity, { status: activity ? 200 : 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
