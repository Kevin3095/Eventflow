'use client';

import { useEffect, useState } from 'react';
import { checkDates } from '@/app/panel/instalaciones/actions';
import { dayName } from '@/lib/calendar-view';
import { countDates, FREQUENCIES, lastRepeat, OPENINGS, repeatDays, WEEKDAYS, weekdayOf, type Frequency } from '@/lib/repeat';

export type Repeat = {
  frequency: Frequency | '';
  /** Nulo: el día de la semana de la primera fecha. */
  weekdays: number[] | null;
  /** Vacío: el que se propone. */
  until: string; opens: string; removed: string[];
};
export const NO_REPEAT: Repeat = { frequency: '', weekdays: null, until: '', opens: '7', removed: [] };

const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const isDay = (day: string) => /^20\d\d-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day));
const plus = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

/** Las fechas que salen de la regla, las que no se pueden usar y las que quedan marcadas. */
export function useRepeatDates(value: Repeat, from: string, time: string, minutes: number, placeId: string | null, taken: string[] = []) {
  const start = isDay(from) ? from : '';
  const weekdays = value.frequency === 'monthly' || !value.weekdays ? (start ? [weekdayOf(start)] : []) : value.weekdays;
  const last = start && lastRepeat(start);
  const proposed = start && (value.frequency === 'monthly' ? last : plus(start, value.frequency === 'biweekly' ? 98 : 49));
  const until = value.until || proposed;
  const days = value.frequency && start && isDay(until) ? repeatDays({ frequency: value.frequency, weekdays }, start, until).filter((d) => !taken.includes(d)) : [];
  const starts = days.map((day) => `${day}T${time}`);
  const key = JSON.stringify([placeId, minutes, starts]);
  const [found, setFound] = useState<{ key: string; reasons: (string | null)[] }>();
  const ask = Boolean(placeId && starts.length && minutes > 0 && /^\d\d:\d\d$/.test(time));
  useEffect(() => {
    if (!ask) return;
    let current = true;
    const timer = setTimeout(async () => {
      const [place, length, all] = JSON.parse(key) as [string, number, string[]];
      const reasons = await checkDates(place, all, length).catch(() => []);
      if (current) setFound({ key, reasons });
    }, 400);
    return () => { current = false; clearTimeout(timer); };
  }, [key, ask]);
  const reasons = ask && found?.key === key ? found.reasons : [];
  const rows = days.map((day, i) => ({ day, reason: reasons[i] ?? null, on: !reasons[i] && !value.removed.includes(day) }));
  return { weekdays, until, last, rows, chosen: rows.filter((r) => r.on).length, checking: ask && found?.key !== key };
}
type Dates = ReturnType<typeof useRepeatDates>;

export function RepeatFields({ value, onChange, dates, opens = true, optional = true, error }: {
  value: Repeat; onChange: (value: Repeat) => void; dates: Dates;
  /** Pregunta cuándo se abre la inscripción. */
  opens?: boolean;
  /** Se puede elegir «No se repite». */
  optional?: boolean; error?: string;
}) {
  const set = (change: Partial<Repeat>) => onChange({ ...value, ...change });
  const { weekdays, until, last, rows, chosen } = dates;
  return (
    <>
      <div className="field">
        <label htmlFor="frequency">Se repite</label>
        <select id="frequency" name="frequency" value={value.frequency} aria-describedby={error ? 'repeat-error' : undefined}
          onChange={(e) => set({ frequency: e.target.value as Repeat['frequency'], until: '', removed: [] })}>
          {optional && <option value="">No se repite</option>}
          {Object.entries(FREQUENCIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        {error && <p className="field-error" id="repeat-error">{error}</p>}
      </div>
      {value.frequency && (
        <>
          {value.frequency === 'monthly' ? weekdays.map((d) => <input key={d} type="hidden" name="weekdays" value={d} />) : (
            <fieldset>
              <legend>Qué días</legend>
              <div className="week-days">
                {LETTERS.map((letter, i) => (
                  <label key={letter}>
                    <input type="checkbox" name="weekdays" value={i + 1} checked={weekdays.includes(i + 1)} aria-label={WEEKDAYS[i]}
                      onChange={(e) => set({ weekdays: e.target.checked ? [...weekdays, i + 1].sort() : weekdays.filter((d) => d !== i + 1), removed: [] })} />
                    <span aria-hidden="true">{letter}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="columns pairwise">
            <div className="field">
              <label htmlFor="until">Hasta el</label>
              <input id="until" name="until" type="date" required value={until} max={last || undefined} aria-describedby="until-hint" onChange={(e) => set({ until: e.target.value })} />
              <p className="hint" id="until-hint">Como mucho, 6 meses.</p>
            </div>
            {opens && <div className="field">
              <label htmlFor="opens">La inscripción se abre</label>
              <select id="opens" name="opens" value={value.opens} aria-describedby="opens-hint" onChange={(e) => set({ opens: e.target.value })}>
                {['7', '0', '14'].map((key) => <option key={key} value={key}>{OPENINGS[key as unknown as keyof typeof OPENINGS]}</option>)}
              </select>
              <p className="hint" id="opens-hint">Cierra 2 horas antes de cada una.</p>
            </div>}
          </div>
          <fieldset className="repeat-dates">
            <legend aria-live="polite">{rows.length === 0 ? 'Ninguna fecha' : countDates(chosen)}</legend>
            {rows.length === 0 ? <p className="hint">Indica el inicio, qué días y hasta cuándo.</p> : <p className="hint">Quita las que no quieras, por ejemplo un festivo.</p>}
            <div>
              {rows.map(({ day, reason, on }) => (
                <label key={day}>
                  <input type="checkbox" name="days" value={day} checked={on} disabled={Boolean(reason)}
                    onChange={(e) => set({ removed: e.target.checked ? value.removed.filter((d) => d !== day) : [...value.removed, day] })} />
                  <span><b>{dayName(day)}</b>{reason ? <small className="bad">{reason}</small> : !on && <small>La has quitado tú</small>}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="hint">Cada fecha tendrá sus propias plazas, su lista de espera y su lista de asistencia.</p>
        </>
      )}
    </>
  );
}
