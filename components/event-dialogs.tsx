'use client';

import { useState, useTransition } from 'react';
import { archiveEvent, duplicateEvent, restoreEvent } from '@/app/panel/actions';
import { Dialog } from '@/components/dialog';
import { Icon } from '@/components/icon';
import { formatBrief, fromMadrid, type LocalDates } from '@/lib/event-options';

const WEEK = 7 * 864e5;
// Las fechas se mueven como hora escrita, sin zona: así las 18:30 siguen siendo las 18:30 aunque cambie la hora.
const parse = (local: string) => Date.parse(`${local}Z`);
const write = (time: number) => new Date(time).toISOString().slice(0, 16);

/** El mismo día de la semana y a la misma hora, en la primera semana que aún no ha pasado. */
function nextWeek(startsAt: string) {
  const start = parse(startsAt);
  return write(start + Math.max(1, Math.ceil((Date.now() - start) / WEEK)) * WEEK);
}

type Event = { id: string; name: string };
const context = (name: string) => <span className="sr-only"> {name}</span>;

export function DuplicateButton({ event, dates, label }: { event: Event; dates: LocalDates; label?: string }) {
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const shift = parse(startsAt ?? '') - parse(dates.startsAt);
  const moved = (local: string) => {
    const date = Number.isNaN(shift) ? null : fromMadrid(write(parse(local) + shift));
    return date ? formatBrief.format(date) : '—';
  };
  return (
    <>
      <button className="button secondary" type="button" onClick={() => { setError(undefined); setStartsAt(nextWeek(dates.startsAt)); }}>
        {label ? <><Icon name="copy" />{label}</> : 'Duplicar'}{context(event.name)}</button>
      {startsAt !== null && (
        <Dialog title={`Duplicar «${event.name}»`} onClose={() => setStartsAt(null)}>
          <form className="stack" onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => setError((await duplicateEvent(event.id, startsAt))?.message));
          }}>
            <p>Se copia todo menos los inscritos. Queda en borrador hasta que lo publiques.</p>
            <div className="field">
              <label htmlFor="newStart">Nueva fecha de inicio</label>
              <input id="newStart" type="datetime-local" required data-first value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            </div>
            <div>
              <h3>Lo demás se ajusta solo</h3>
              <dl className="pairs">
                <div><dt>Fin</dt><dd>{moved(dates.endsAt)}</dd></div>
                {dates.registrationOpensAt && <div><dt>Se abre</dt><dd>{moved(dates.registrationOpensAt)}</dd></div>}
                <div><dt>Se cierra</dt><dd>{moved(dates.registrationDeadline)}</dd></div>
              </dl>
            </div>
            {error && <p className="notice error" role="alert">{error}</p>}
            <button className="button" disabled={pending}>Crear borrador</button>
            <button className="button secondary" type="button" onClick={() => setStartsAt(null)}>No, volver</button>
          </form>
        </Dialog>
      )}
    </>
  );
}

export function ArchiveButton({ event, unmarked, label }: { event: Event; unmarked: number; label?: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  return (
    <>
      <button className="button secondary" type="button" onClick={() => { setError(undefined); setOpen(true); }}>
        {label ? <><Icon name="box" />{label}</> : 'Archivar'}{context(event.name)}</button>
      {open && (
        <Dialog title={`¿Archivar «${event.name}»?`} onClose={() => setOpen(false)}>
          {unmarked > 0 && <p className="notice warning"><b>{unmarked === 1 ? 'Falta 1 persona' : `Faltan ${unmarked} personas`} por marcar. Si archivas, dejará de avisarte en Inicio.</b></p>}
          <ul className="ticks">
            {['Pasa a la pestaña Archivados', 'Deja de verse en la web pública', 'Sigue contando en Estadísticas', 'Puedes recuperarlo cuando quieras']
              .map((text) => <li key={text}><Icon name="check" />{text}</li>)}
          </ul>
          {error && <p className="notice error" role="alert">{error}</p>}
          <button className="button" type="button" disabled={pending} onClick={() => startTransition(async () => {
            const { ok, message } = await archiveEvent(event.id);
            setError(message);
            if (ok) setOpen(false);
          })}><Icon name="box" />Sí, archivar</button>
          <button className="button secondary" type="button" data-first onClick={() => setOpen(false)}>No, volver</button>
        </Dialog>
      )}
    </>
  );
}

export function RestoreButton({ event }: { event: Event }) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  return (
    <>
      <button className="button secondary" type="button" disabled={pending}
        onClick={() => startTransition(async () => setError((await restoreEvent(event.id)).message))}>Recuperar{context(event.name)}</button>
      {error && <p className="field-error" role="alert">{error}</p>}
    </>
  );
}
