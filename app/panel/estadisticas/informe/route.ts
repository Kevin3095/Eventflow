import { fileResponse, fileSlug, notFoundResponse } from '@/lib/download';
import { formatShort } from '@/lib/event-options';
import { PERIODS } from '@/lib/period';
import { attendanceOf, loadStats, percent, showPercent, showRating, type Stats } from '@/lib/report';
import { formatRating } from '@/lib/reviews';
import type { Cell } from '@/lib/xlsx';

const ratio = (part: number, whole: number): Cell => (whole ? { percent: part / whole } : null);
const decimal = (value: number | null): Cell => (value === null ? null : { decimal: value });
const average = (points: number | null, count: number) => (points === null ? null : points / count);

async function excel(s: Stats, scope: string) {
  const { workbook } = await import('@/lib/xlsx');
  const { stats, rated } = s;
  const absent = s.events.reduce((n, e) => n + e.absent, 0), capacity = s.events.reduce((n, e) => n + e.capacity, 0);
  return workbook([
    { name: 'Resumen', columns: [['Dato', 30], ['Valor', 34]], rows: [
      ['Periodo', `${s.from} a ${s.to}`], ['Centros', scope], ['Actividades', stats.events], ['Inscripciones', stats.registrations], ['Asistieron', stats.attended],
      ['Asistencia', ratio(stats.attended, stats.attended + absent)], ['Ocupación', ratio(stats.registrations, capacity)],
      ['Valoración (de 1 a 5)', decimal(rated.value)], ['Opiniones contadas', rated.count]] },
    { name: 'Por actividad', columns: [['Actividad', 36], ['Fecha', 12], ['Centro', 30], ['Plazas', 9], ['Inscritos', 10], ['Ocupación', 11], ['Asistieron', 11], ['Faltaron', 10], ['Sin marcar', 11], ['Asistencia', 11], ['Valoración', 11], ['Opiniones', 10]],
      rows: s.events.map((e) => [e.name, { date: e.day }, e.centerName, e.capacity, e.registrations, ratio(e.registrations, e.capacity), e.attended, e.absent, e.pending,
        ratio(e.attended, e.attended + e.absent), decimal(average(e.points, e.reviews)), e.reviews]) },
    { name: 'Por centro', columns: [['Centro organizador', 32], ['Actividades', 12], ['Inscripciones', 13], ['Ocupación', 11], ['Asistieron', 11], ['Asistencia', 11], ['Valoración', 11]],
      rows: s.byCenter.map((c) => [c.name, c.events, c.registrations, ratio(c.registrations, c.capacity), c.attended, ratio(c.attended, c.marked), decimal(c.rated.value)]) },
    { name: 'De qué centro vienen', columns: [['Centro de trabajo', 32], ['Inscripciones', 13], ['Parte del total', 15]],
      rows: s.origins.map(([name, count]) => [name, count, ratio(count, stats.registrations)]) },
  ]);
}

async function pdf(s: Stats, scope: string) {
  const { reportPdf } = await import('@/lib/pdf');
  const text = (value: string | number, more = {}) => ({ text: String(value), ...more });
  return reportPdf({
    title: 'Informe de actividades', period: `Del ${s.from} al ${s.to}`, place: scope, note: `Solo cifras, sin datos personales. Hecho el ${formatShort.format(new Date())}.`,
    numbers: s.kpis.map(([label, value, before]) => ({ label, value: String(value), under: before == null ? undefined : `Antes: ${before}` })),
    chart: { title: `Personas que asistieron, por ${s.byYear ? 'año' : 'mes'}`, data: s.events.length ? s.byBucket : [] },
    tables: !s.events.length ? [] : [
      { title: 'Por actividad', columns: [{ title: 'Actividad', width: 40 }, { title: 'Fecha', width: 17 }, { title: 'Inscritos', width: 14, right: true }, { title: 'Asistieron', width: 13, right: true }, { title: 'Asistencia', width: 13, right: true }, { title: 'Valoración', width: 15, right: true }],
        rows: s.events.map((e) => [text(e.name, { bold: true, under: e.centerName }), text(formatShort.format(e.startsAt)), text(`${e.registrations} de ${e.capacity}`), text(e.attended),
          text(showPercent(percent(e.attended, e.attended + e.absent))), e.points !== null ? text(`${formatRating(e.points / e.reviews)} (${e.reviews})`) : text(e.reviews ? 'Pocas' : '—', { muted: true })]) },
      ...(s.byCenter.length > 1 ? [{ title: 'Comparar centros', columns: [{ title: 'Centro organizador', width: 40 }, { title: 'Actividades', width: 15, right: true }, { title: 'Inscripciones', width: 16, right: true }, { title: 'Ocupación', width: 14, right: true }, { title: 'Asistencia', width: 14, right: true }, { title: 'Valoración', width: 14, right: true }],
        rows: s.byCenter.map((c) => [text(c.name, { bold: true }), text(c.events), text(c.registrations), text(showPercent(percent(c.registrations, c.capacity))), text(showPercent(percent(c.attended, c.marked))), text(showRating(c.rated.value))]) }] : []),
      { title: 'De qué centro vienen', columns: [{ title: 'Centro de trabajo', width: 60 }, { title: 'Inscripciones', width: 20, right: true }, { title: 'Parte del total', width: 20, right: true }],
        rows: s.origins.map(([name, count]) => [text(name), text(count), text(showPercent(percent(count, s.stats.registrations)))]) },
    ],
  });
}

/** Las mismas cifras que Estadísticas, con los mismos filtros y permisos. Sin nombres ni comentarios. */
export async function GET(request: Request) {
  const search = new URL(request.url).searchParams;
  const format = search.get('formato');
  if (format !== 'pdf' && format !== 'excel') return notFoundResponse('El informe no existe.');
  const s = await loadStats({ periodo: search.get('periodo') ?? undefined, centro: search.get('centro') ?? undefined });
  const scope = s.center?.name ?? (s.centers.length === 1 ? s.centers[0].name : 'Todos los centros');
  const name = `informe-${fileSlug(PERIODS[s.period].label)}`;
  return format === 'pdf' ? fileResponse(await pdf(s, scope), `${name}.pdf`) : fileResponse(await excel(s, scope), `${name}.xlsx`);
}
