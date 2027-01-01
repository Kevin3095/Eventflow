'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { checkPlaceFree, type PlaceCheck } from '@/app/panel/instalaciones/actions';
import { Icon } from '@/components/icon';
import { dayName } from '@/lib/calendar-view';
import { list } from '@/lib/event-options';
import { busyText, dayText, shortDayOf, spanText, type Busy } from '@/lib/place-view';

/** Consulta si la instalación está libre a esas horas, cuando se deja de escribir. */
export function usePlaceCheck(placeId: string | null, startsAt: string, endsAt: string, except: string | null): PlaceCheck | null {
  const key = [placeId, startsAt, endsAt].join('|');
  const [found, setFound] = useState<{ key: string; result: PlaceCheck | null }>();
  useEffect(() => {
    if (!placeId || !startsAt || !endsAt || endsAt <= startsAt) return;
    let current = true;
    const timer = setTimeout(async () => {
      const result = await checkPlaceFree(placeId, startsAt, endsAt, except).catch(() => null);
      if (current) setFound({ key, result });
    }, 400);
    return () => { current = false; clearTimeout(timer); };
  }, [key, placeId, startsAt, endsAt, except]);
  return placeId && found?.key === key ? found.result : null;
}

const hour = (local: string) => Number(local.slice(11, 13)) + Number(local.slice(14)) / 60;

/** El día de la instalación, con la actividad dentro, y qué se puede hacer si no cabe. */
export function PlaceAvailability({ name, check, startsAt, endsAt, note, onPlace, onTime }: {
  name: string; check: PlaceCheck; startsAt: string; endsAt: string;
  /** Qué se puede hacer igualmente, si está ocupada. */
  note: string;
  onPlace?: (id: string) => void; onTime: (startsAt: string, endsAt: string) => void;
}) {
  const day = startsAt.slice(0, 10);
  const span = (b: Pick<Busy, 'startsAt' | 'endsAt'>) => [b.startsAt.slice(0, 10) < day ? 0 : hour(b.startsAt), b.endsAt.slice(0, 10) > day ? 24 : hour(b.endsAt)];
  const own = span({ startsAt, endsAt });
  // De 8 a 22, o más si la actividad o lo que ya hay se sale. Un cierre de todo el día no lo alarga.
  const inside = [own, ...check.day.filter((b) => dayText(b, day) !== 'Todo el día').map(span)];
  const first = Math.min(8, ...inside.map(([from]) => Math.floor(from))), last = Math.max(22, ...inside.map(([, to]) => Math.ceil(to)));
  const bar = ([from, to]: number[]) => {
    const start = Math.max(from, first), end = Math.min(to, last);
    return { '--from': `${((start - first) / (last - first)) * 100}%`, '--long': `${(Math.max(end - start, .25) / (last - first)) * 100}%` } as CSSProperties;
  };
  // Cada hora en su sitio de la barra; si el día es largo, de cuatro en cuatro, para que quepan en el móvil.
  const every = last - first > 16 ? 4 : 2;
  const marks = Array.from({ length: Math.floor((last - first) / every) + 1 }, (_, i) => { const at = (i * every) / (last - first) * 100; return { hour: first + i * every, style: { left: `${at}%`, translate: `-${at}%` } }; });
  const { blocked, beside, free, next, outside } = check;
  const sameDay = next?.startsAt.slice(0, 10) === day;
  return (
    <div className="place-day">
      <h3>{name}, {dayName(day).toLowerCase()}</h3>
      <div className="place-line" aria-hidden="true">
        {check.day.map((b) => <i key={b.id} className={b.kind} style={bar(span(b))} />)}
        <i className={blocked ? 'own bad' : 'own'} style={bar(own)} />
      </div>
      <div className="place-hours" aria-hidden="true">{marks.map((m) => <span key={m.hour} style={m.style}>{m.hour}:00</span>)}</div>
      <ul className="place-key">
        {check.day.map((b) => <li key={b.id}><i className={b.kind} />{b.kind === 'event' ? b.name : b.kind === 'closed' ? 'Cerrada' : `Reservada${b.name && `: ${b.name}`}`} <span className="muted">{dayText(b, day)}</span></li>)}
        <li><i className={blocked ? 'own bad' : 'own'} />Tu actividad</li>
      </ul>
      <div aria-live="polite">
        {blocked ? (
          <div className="notice error with-icon place-busy"><Icon name="alert" /><div>
            <p><b>{name} {busyText(blocked)}.</b> {note}</p>
            {free.length > 0 && (onPlace ? <><p>Libres a esa hora:</p><div className="row-actions">{free.map((p) => <button key={p.id} className="button secondary neutral" type="button" onClick={() => onPlace(p.id)}>{p.name}</button>)}</div></>
              : <p>Libres a esa hora: {list(free.map((p) => p.name))}. Para cambiar de lugar, edita la actividad.</p>)}
            {next && <><p>{sameDay ? `O en ${name}, más tarde:` : `O en ${name}, otro día:`}</p><div className="row-actions"><button className="button secondary neutral" type="button" onClick={() => onTime(next.startsAt, next.endsAt)}>
              {sameDay ? spanText(next).replace(/^d/, 'D') : `El ${shortDayOf(next.startsAt)}, ${spanText(next)}`}</button></div></>}
          </div></div>
        ) : beside.length > 0 ? (
          <p className="notice warning with-icon"><Icon name="alert" /><span>A esa hora también {beside.length === 1 ? 'está' : 'están'} {list(beside.map((b) => b.kind === 'event' ? `«${b.name}»` : `una reserva${b.name && ` (${b.name})`}`))}. Aquí caben varias actividades a la vez.</span></p>
        ) : <p className="place-check"><Icon name="check" /><span>{name} está libre a esa hora.</span></p>}
        {outside && <p className="notice warning with-icon"><Icon name="clock" /><span>{outside === 'cerrada' ? `Ese día ${name} no suele abrir.` : `Ese día ${name} suele abrir ${outside}.`} Puedes seguir, pero confirma que habrá acceso.</span></p>}
      </div>
    </div>
  );
}
