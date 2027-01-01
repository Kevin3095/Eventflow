import { Occupancy } from '@/components/occupancy';
import { SportBadge } from '@/components/sport-icon';
import { WEEKDAYS, type heatOf, type SportTotal } from '@/lib/insights';
import { NO_SPORT } from '@/lib/sport-options';
import { percent, showPercent } from '@/lib/stats';

type Column = { label: string; value: number; /** Etiqueta del eje y cifra siempre a la vista. */ axis?: boolean; shown?: boolean; /** Lo que hubo en el periodo anterior: una línea sobre la columna. */ before?: number };

/** Columnas de una sola serie. Las cifras ocultas salen al pasar por encima; un lector de pantalla las lee todas. */
export function Columns({ data, title }: { data: Column[]; title: string }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.value, d.before ?? 0]));
  return (
    <div className="chart" role="img" aria-label={`${title}. ${data.map((d) => `${d.label}: ${d.value}${d.before === undefined ? '' : ` (antes ${d.before})`}`).join(', ')}.`}>
      <div className="chart-columns">
        {data.map((d) => (
          <div key={d.label}><b className={d.shown === false ? 'on-hover' : undefined}>{d.value}</b><i style={{ height: `${(d.value / max) * 100}%` }} />{d.before !== undefined && <u title={`Antes: ${d.before}`} style={{ bottom: `${(d.before / max) * 100}%` }} />}</div>
        ))}
      </div>
      <div className="chart-axis">{data.map((d) => <span key={d.label}>{d.axis !== false && d.label}</span>)}</div>
    </div>
  );
}

export function Ratio({ name, part, whole }: { name: string; part: number; whole: number }) {
  return (
    <div className="ratio">
      <p><span>{name}</span><span><b>{showPercent(percent(part, whole))}</b> {part} de {whole}</span></p>
      <Occupancy taken={part} capacity={whole} />
    </div>
  );
}

/** Franjas y días de la semana: cuanto más oscuro, más gente. La cifra siempre está escrita. */
export const Heat = ({ rows }: { rows: ReturnType<typeof heatOf>['rows'] }) => (
  <table className="heat">
    <thead><tr><td />{WEEKDAYS.map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
    <tbody>{rows.map((r) => <tr key={r.name}><th scope="row">{r.name}</th>{r.cells.map((c, i) => <td key={WEEKDAYS[i]} className={`tone-${c.tone}`}>{c.value}</td>)}</tr>)}</tbody>
  </table>
);

/** La barra clara son las personas apuntadas; la oscura, las que vinieron. */
export function SportBars({ sports }: { sports: SportTotal[] }) {
  const max = Math.max(1, ...sports.map((s) => s.registrations));
  return (
    <ul className="sport-bars">
      {sports.map((s) => (
        <li key={s.key}>
          <SportBadge look={s.look ?? NO_SPORT} />
          <span>{s.name}</span>
          <span className="sport-bar"><i aria-hidden="true" style={{ width: `${(s.registrations / max) * 100}%` }}><i style={{ width: `${(s.attended / s.registrations) * 100}%` }} /></i>
            <small>{s.attended} de {s.registrations}{s.pending > 0 && `, ${s.pending} sin marcar`}</small></span>
          <b>{showPercent(percent(s.attended, s.attended + s.absent))}</b>
        </li>
      ))}
    </ul>
  );
}
