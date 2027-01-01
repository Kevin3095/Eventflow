import { dayName } from '@/lib/calendar-view';

const first = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** Solo una fecha de la serie, o esa y las siguientes. Las pasadas nunca cambian. */
export function ScopeChoice({ day, count, later, onChange }: {
  /** La fecha abierta, «2027-01-21». */
  day: string;
  /** Cuántas fechas son con las siguientes, contando esta. */
  count: number; later: boolean; onChange: (later: boolean) => void;
}) {
  const name = first(dayName(day));
  return (
    <fieldset className="choices">
      <legend className="sr-only">Qué fechas</legend>
      <label className="choice"><input type="radio" name="scope" checked={!later} onChange={() => onChange(false)} /><b>Solo el {name}</b></label>
      <label className="choice"><input type="radio" name="scope" checked={later} onChange={() => onChange(true)} /><b>El {name.replace(/^\S+ /, '')} y las siguientes ({count})</b></label>
    </fieldset>
  );
}
