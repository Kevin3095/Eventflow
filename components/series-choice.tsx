'use client';

import type { DateChoice } from '@/lib/public-events';

/** Cuántas fechas se ven antes de «Ver las que faltan». */
const FIRST = 4;

/** Casillas con las fechas de una actividad que se repite. Funciona también sin JavaScript. */
export function SeriesChoice({ dates, chosen, onChange, error }: { dates: DateChoice[]; chosen: string[]; onChange: (chosen: string[]) => void; error?: string }) {
  const option = (d: DateChoice) => (
    <label key={d.id} className="choice date">
      <input type="checkbox" name="dates" value={d.id} disabled={!d.open} checked={chosen.includes(d.id)}
        onChange={(e) => onChange(e.target.checked ? [...chosen, d.id] : chosen.filter((id) => id !== d.id))} />
      <span><b>{d.day}</b>{d.differs && <small><b>{d.differs}</b></small>}<small>{d.note}</small></span>
    </label>
  );
  const rest = dates.slice(FIRST);
  return (
    <fieldset className="date-choices" aria-describedby={error ? 'dates-error' : undefined}>
      <legend>Elige tus fechas</legend>
      {dates.filter((d) => d.full).map((d) => <input key={d.id} type="hidden" name="waitlistFor" value={d.id} />)}
      {dates.slice(0, FIRST).map(option)}
      {rest.length > 0 && (
        <details open={rest.some((d) => chosen.includes(d.id)) || undefined}>
          <summary>{rest.length === 1 ? 'Ver la fecha que falta' : `Ver las ${rest.length} fechas que faltan`}</summary>
          {rest.map(option)}
        </details>
      )}
      {error && <p className="field-error" id="dates-error">{error}</p>}
    </fieldset>
  );
}
