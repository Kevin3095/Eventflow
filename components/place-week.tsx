'use client';

import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { blockPlace, listAffected, unblockPlace } from '@/app/panel/instalaciones/actions';
import { Dialog } from '@/components/dialog';
import { Icon } from '@/components/icon';
import { addDays, dayName, dayNumber } from '@/lib/calendar-view';
import { CATEGORIES, list } from '@/lib/event-options';
import { dayText, shortDayOf, spanText, type Busy, type Place } from '@/lib/place-view';

const WORDS = { closed: { state: 'Cerrada', verb: 'Cerrar', done: 'cerrada' }, reserved: { state: 'Reservada', verb: 'Reservar', done: 'reservada' } } as const;
const SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const onDay = (b: Busy, day: string) => b.startsAt < `${addDays(day, 1)}T00:00` && b.endsAt > `${day}T00:00`;

/** Cierra o reserva. Antes de confirmar dice qué actividades quedan dentro. */
function BlockForm({ places, day, onClose, onDone }: { places: Place[]; day: string; onClose: () => void; onDone: (text: string) => void }) {
  const [kind, setKind] = useState<'closed' | 'reserved'>('closed');
  const [placeId, setPlaceId] = useState(places.length === 1 ? places[0].id : '');
  const [startsAt, setStartsAt] = useState(`${day}T08:00`);
  const [endsAt, setEndsAt] = useState(`${day}T22:00`);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<{ key: string; events: Busy[] }>();
  const [pending, startTransition] = useTransition();
  const key = [placeId, startsAt, endsAt].join('|');
  const valid = Boolean(placeId && startsAt && endsAt && endsAt > startsAt);
  useEffect(() => {
    if (!valid) return;
    let current = true;
    const timer = setTimeout(async () => {
      const events = await listAffected(placeId, startsAt, endsAt).catch(() => []);
      if (current) setFound({ key, events });
    }, 400);
    return () => { current = false; clearTimeout(timer); };
  }, [key, valid, placeId, startsAt, endsAt]);
  const events = valid && found?.key === key ? found.events : [];
  const place = places.find((p) => p.id === placeId);
  return (
    <Dialog title="Cerrar o reservar" onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const message = await blockPlace(placeId, kind, startsAt, endsAt, reason);
          setError(message);
          if (!message) onDone(`${place!.name} está ${WORDS[kind].done} ${spanText({ startsAt, endsAt })}${startsAt.slice(0, 10) === endsAt.slice(0, 10) ? ` el ${shortDayOf(startsAt)}` : ''}.`);
        });
      }}>
        <fieldset className="choices">
          <legend className="sr-only">Qué quieres hacer</legend>
          <label className="choice"><input type="radio" name="kind" checked={kind === 'closed'} onChange={() => setKind('closed')} /><span><b>Cerrada</b><small>No se puede usar: obras, limpieza, festivo.</small></span></label>
          <label className="choice"><input type="radio" name="kind" checked={kind === 'reserved'} onChange={() => setKind('reserved')} /><span><b>Reservada</b><small>La usan otras personas, sin actividad de EventFlow.</small></span></label>
        </fieldset>
        <div className="field">
          <label htmlFor="block-place">Instalación</label>
          <select id="block-place" required value={placeId} onChange={(e) => setPlaceId(e.target.value)}>
            <option value="" disabled>Elige una instalación</option>
            {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="block-from">Desde</label><input id="block-from" type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></div>
        <div className="field"><label htmlFor="block-to">Hasta</label><input id="block-to" type="datetime-local" required value={endsAt} onChange={(e) => setEndsAt(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="block-reason">Motivo (opcional)</label>
          <input id="block-reason" maxLength={200} value={reason} aria-describedby="block-hint" onChange={(e) => setReason(e.target.value)} />
          <p className="hint" id="block-hint">Solo lo ve quien organiza.</p>
        </div>
        <div aria-live="polite">
          {events.length > 0 && (
            <p className="notice warning with-icon"><Icon name="alert" /><span><b>{events.length === 1 ? 'Hay 1 actividad' : `Hay ${events.length} actividades`} entonces:</b>{' '}
              {list([...events.slice(0, 6).map((b) => `${b.name} (${shortDayOf(b.startsAt)})`), ...(events.length > 6 ? [`${events.length - 6} más`] : [])])}.{' '}
              {events.length === 1 ? 'No se cancela sola: después podrás cambiarla de lugar.' : 'No se cancelan solas: después podrás cambiarlas de lugar.'}</span></p>
          )}
        </div>
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className="button" disabled={pending}>{WORDS[kind].verb}{place && ` ${place.name}`}</button>
        <button className="button secondary neutral" type="button" onClick={onClose}>Volver</button>
      </form>
    </Dialog>
  );
}

function BusyItem({ busy: b, day, onOpen }: { busy: Busy; day: string; onOpen: (b: Busy) => void }) {
  const hours = dayText(b, day);
  if (b.kind === 'event') {
    const content = <><b>{hours}</b><span>{b.name}</span><span className="sr-only">{CATEGORIES[b.category!]}</span></>;
    return b.mine ? <Link className={`occ ${b.category}`} href={`/panel/eventos/${b.id}`}>{content}</Link> : <div className={`occ ${b.category}`}>{content}</div>;
  }
  const content = b.kind === 'closed' ? <><b><Icon name="lock" />Cerrada</b>{hours !== 'Todo el día' && <span>{hours}</span>}{b.name && <span>{b.name}</span>}</>
    : <><b>{hours}</b><span>Reservada{b.name && `: ${b.name}`}</span></>;
  return b.mine ? <button className={`occ ${b.kind}`} type="button" onClick={() => onOpen(b)}>{content}</button> : <div className={`occ ${b.kind}`}>{content}</div>;
}

/** Ocupación de las instalaciones de un centro: la semana en pantallas anchas y un día en el móvil. */
export function PlaceWeek({ places, busy, days, day, today, canManage }: {
  places: Place[]; busy: Busy[]; days: string[]; day: string; today: string; canManage: boolean;
}) {
  const [open, setOpen] = useState<'new' | Busy | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const shown = places.filter((p) => p.active || busy.some((b) => b.placeId === p.id));
  const items = (place: Place, date: string) => busy.filter((b) => b.placeId === place.id && onDay(b, date))
    .map((b) => <BusyItem key={b.id} busy={b} day={date} onOpen={(x) => { setError(null); setOpen(x); }} />);
  const block = open !== 'new' ? open : null;
  const done = (text: string) => { setOpen(null); setNotice(text); };
  return (
    <>
      {canManage && places.some((p) => p.active) && <button className="button place-add" type="button" onClick={() => { setNotice(''); setOpen('new'); }}><Icon name="lock" />Cerrar o reservar</button>}
      <div aria-live="polite">{notice && <p className="notice ok">{notice}</p>}</div>
      {shown.length === 0 ? <p className="card">Este centro todavía no tiene instalaciones{canManage ? '. Añádelas en «Lista».' : '.'}</p> : (
        <>
          <table className="occ-week">
            <thead><tr><th scope="col">Instalación</th>{days.map((d, i) => (
              <th scope="col" key={d} className={d === today ? 'today' : undefined}>{SHORT[i]} {dayNumber(d)}{d === today && ' · hoy'}</th>))}</tr></thead>
            <tbody>{shown.map((p) => <tr key={p.id}><th scope="row">{p.name}</th>{days.map((d) => <td key={d}>{items(p, d)}</td>)}</tr>)}</tbody>
          </table>
          <div className="occ-day">
            {shown.map((p) => {
              const own = items(p, day);
              return <section className="card" key={p.id}><h2>{p.name}</h2>{own.length ? own : <p className="muted">Libre todo el día</p>}</section>;
            })}
          </div>
          <p className="occ-legend"><span><i className="deporte" />Actividad (cada categoría tiene su color)</span><span><i className="reserved" />Reservada sin actividad</span><span><i className="closed" />Cerrada</span></p>
        </>
      )}
      {open === 'new' && <BlockForm places={places.filter((p) => p.active)} day={day < today ? today : day} onClose={() => setOpen(null)} onDone={done} />}
      {block && (
        <Dialog title={`${places.find((p) => p.id === block.placeId)?.name}: ${block.kind === 'closed' ? 'cerrada' : 'reservada'}`} onClose={() => setOpen(null)}>
          <p>{dayName(block.startsAt.slice(0, 10))}, {spanText(block)}.{block.name && <><br />Motivo: {block.name}</>}</p>
          {error && <p className="notice error" role="alert">{error}</p>}
          <button className="button" type="button" disabled={pending} onClick={() => startTransition(async () => {
            const message = await unblockPlace(block.id);
            if (message) setError(message); else done(block.kind === 'closed' ? 'Cierre quitado: vuelve a estar libre.' : 'Reserva quitada: vuelve a estar libre.');
          })}>{block.kind === 'closed' ? 'Volver a abrir' : 'Quitar la reserva'}</button>
          <button className="button secondary neutral" type="button" data-first onClick={() => setOpen(null)}>Volver</button>
        </Dialog>
      )}
    </>
  );
}
