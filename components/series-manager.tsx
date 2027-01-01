'use client';

import { useState, useTransition } from 'react';
import { addDates, manageDrafts } from '@/app/panel/eventos/series/actions';
import { Dialog } from '@/components/dialog';
import { Icon } from '@/components/icon';
import { NO_REPEAT, RepeatFields, useRepeatDates } from '@/components/repeat-fields';
import { lastRepeat, repeatDays, type Frequency } from '@/lib/repeat';

const plus = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

/** Desde qué día siguen las fechas: el siguiente a la última, sin perder el ritmo y nunca en el pasado. */
function follow(last: string, frequency: Frequency | '', today: string) {
  if (frequency === 'monthly') return repeatDays({ frequency, weekdays: [] }, last, lastRepeat(last)).find((d) => d > last && d >= today) ?? today;
  let from = plus(last, 1);
  while (from < today) from = plus(from, 14);
  return from;
}

type Last = { startsAt: string; minutes: number; placeId: string | null };

export function AddDates({ id, frequency, weekdays, last, taken, today }: {
  id: string; frequency: Frequency; weekdays: number[]; last: Last; taken: string[]; today: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="button secondary" type="button" onClick={() => setOpen(true)}><Icon name="plus" />Añadir fechas</button>
      {open && <AddForm {...{ id, frequency, weekdays, last, taken, today }} onClose={() => setOpen(false)} />}
    </>
  );
}

function AddForm({ id, frequency, weekdays, last, taken, today, onClose }: Parameters<typeof AddDates>[0] & { onClose: () => void }) {
  const [repeat, setRepeat] = useState({ ...NO_REPEAT, frequency, weekdays } as typeof NO_REPEAT);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const from = follow(last.startsAt.slice(0, 10), repeat.frequency, today);
  const dates = useRepeatDates(repeat, from, last.startsAt.slice(11), last.minutes, last.placeId, taken);
  return (
    <Dialog title="Añadir fechas" onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(async () => setError(await addDates(id, data)));
      }}>
        <p>Serán iguales que la última: mismas horas, lugar y plazas.</p>
        <input type="hidden" name="from" value={from} />
        <RepeatFields value={repeat} onChange={setRepeat} dates={dates} opens={false} optional={false} />
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className="button" name="intent" value="publish" disabled={pending || !dates.chosen || dates.checking}>{dates.chosen ? `Publicar ${dates.chosen === 1 ? '1 actividad' : `${dates.chosen} actividades`}` : 'Publicar'}</button>
        <button className="button secondary" name="intent" value="save" disabled={pending || !dates.chosen}>Guardar borradores</button>
        <button className="button secondary neutral" type="button" onClick={onClose}>Volver</button>
      </form>
    </Dialog>
  );
}

const drafts = (n: number) => (n === 1 ? '1 borrador' : `${n} borradores`);

/** Borradores de la serie: se publican o se eliminan todos a la vez. */
export function SeriesDrafts({ id, count, ready }: { id: string; count: number; /** Los que aún no han pasado. */ ready: number }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (action: 'publish' | 'delete') => startTransition(async () => { setError((await manageDrafts(id, action)) ?? null); setAsking(false); });
  return (
    <section className="card series-drafts">
      <p><b>{count === 1 ? 'Hay 1 fecha en borrador' : `Hay ${count} fechas en borrador`}.</b> No se {count === 1 ? 've' : 'ven'} en la web.</p>
      <div className="row-actions">
        {ready > 0 && <button className="button" type="button" disabled={pending} onClick={() => run('publish')}>Publicar {drafts(ready)}</button>}
        <button className="button destructive" type="button" disabled={pending} onClick={() => setAsking(true)}>Eliminar {drafts(count)}</button>
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
      {asking && (
        <Dialog title={`¿Eliminar ${drafts(count)}?`} onClose={() => setAsking(false)}>
          <p>Se {count === 1 ? 'borrará' : 'borrarán'} definitivamente. Las fechas publicadas no cambian.</p>
          <button className="button destructive solid" type="button" disabled={pending} onClick={() => run('delete')}>Sí, eliminar</button>
          <button className="button secondary" type="button" data-first onClick={() => setAsking(false)}>No, volver</button>
        </Dialog>
      )}
    </section>
  );
}
