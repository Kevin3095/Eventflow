import { Occupancy } from '@/components/occupancy';
import { percent, showPercent } from '@/lib/stats';

type Column = { label: string; value: number; /** Etiqueta del eje y cifra siempre a la vista. */ axis?: boolean; shown?: boolean };

/** Columnas de una sola serie. Las cifras ocultas salen al pasar por encima; un lector de pantalla las lee todas. */
export function Columns({ data, title }: { data: Column[]; title: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="chart" role="img" aria-label={`${title}. ${data.map((d) => `${d.label}: ${d.value}`).join(', ')}.`}>
      <div className="chart-columns">
        {data.map((d) => (
          <div key={d.label}><b className={d.shown === false ? 'on-hover' : undefined}>{d.value}</b><i style={{ height: `${(d.value / max) * 100}%` }} /></div>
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
