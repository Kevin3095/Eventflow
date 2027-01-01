'use client';

import Link from 'next/link';
import { useState, useTransition, type CSSProperties } from 'react';
import { moveEvent } from '@/app/panel/actions';
import { ClashCheck } from '@/components/clash-check';
import { Dialog } from '@/components/dialog';
import { CATEGORY_ICONS, Icon } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { PlaceAvailability, usePlaceCheck } from '@/components/place-availability';
import { shifted, type CalendarItem } from '@/lib/calendar-view';
import { CATEGORIES, formatMoment, formatWhen, fromMadrid } from '@/lib/event-options';

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export function EventDetails({ event: e, state, canManage, canMove, onMove, onClose }: {
  event: CalendarItem; state: string; canManage: boolean; canMove: boolean; onMove: () => void; onClose: () => void;
}) {
  const editable = canManage && (e.status === 'draft' || (e.status === 'published' && !e.past));
  return (
    <Dialog title={e.name} onClose={onClose}>
      <button className="close cal-close" type="button" aria-label="Cerrar" onClick={onClose}><Icon name="close" /></button>
      <span className={`cal-kind ${e.look ? 'sport' : e.category}`} style={e.look ? { '--sport': e.look.color } as CSSProperties : undefined}><Icon name={CATEGORY_ICONS[e.category]} />{CATEGORIES[e.category]}</span>
      <div className="cal-facts">
        <p><Icon name="calendar" />{e.when}</p>
        <p><Icon name="pin" /><span>{e.location}<br />{e.centerName}</span></p>
      </div>
      {e.status === 'draft' ? <p><b>Borrador</b> · {e.capacity} plazas</p> : (
        <div className="occupancy"><p><b>{e.registrations} de {e.capacity} plazas</b><span>{e.status === 'published' && !e.past ? 'Publicado' : state.split(' · ')[0]}</span></p>
          <Occupancy taken={e.registrations} capacity={e.capacity} /></div>
      )}
      {canManage && e.waiting > 0 && <p>{e.waiting === 1 ? '1 persona' : `${e.waiting} personas`} en la lista de espera.</p>}
      {e.clashes.map((c) => (
        <p className="notice warning with-icon" key={c.id}><Icon name="alert" /><span>Coincide en el mismo lugar con «{c.name}»{c.status === 'draft' && ' (borrador)'}: {lower(c.when)}.</span></p>
      ))}
      <div className="cal-actions">
        {e.status !== 'draft' && <Link className="button" href={`/panel/eventos/${e.id}/inscritos`}>{canManage ? `Inscritos (${e.registrations})` : 'Pasar lista'}</Link>}
        {editable && <Link className={`button ${e.status === 'draft' ? '' : 'secondary neutral'}`} href={`/panel/eventos/${e.id}`}>Editar</Link>}
        {canMove && <button className="button secondary neutral" type="button" onClick={onMove}>Cambiar fecha</button>}
        {e.status !== 'draft' && <Link className="button secondary neutral" href={`/eventos/${e.id}`}>Página pública</Link>}
      </div>
    </Dialog>
  );
}

/** Con `to` se ha soltado en otro día y solo falta confirmar; sin él, se elige aquí. */
export function ChangeDate({ event: e, to, mails, onClose, onDone }: {
  event: CalendarItem; to?: string; mails: boolean; onClose: () => void; onDone: (text: string) => void;
}) {
  const [date, setDate] = useState((to ?? e.startsAt).slice(0, 10));
  const [time, setTime] = useState((to ?? e.startsAt).slice(11));
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const startsAt = `${date}T${time}`;
  const at = (local: string) => { const moved = shifted(local, e.startsAt, startsAt); return moved ? fromMadrid(moved) : null; };
  const [start, end, closes, opens] = [at(e.startsAt), at(e.endsAt), at(e.registrationDeadline), e.registrationOpensAt ? at(e.registrationOpensAt) : null];
  const changed = startsAt !== e.startsAt;
  const check = usePlaceCheck(e.placeId, startsAt, changed ? shifted(e.endsAt, e.startsAt, startsAt) : '', e.id);
  const blocked = Boolean(check?.blocked) && e.status === 'published';
  const count = e.registrations + e.waiting;
  const notify = count > 0 && e.status === 'published';
  return (
    <Dialog title={to ? `¿Mover «${e.name}»?` : 'Cambiar fecha'} onClose={onClose}>
      <form onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const { ok, message } = await moveEvent(e.id, startsAt);
          if (ok) onDone(`«${e.name}» pasa al ${formatMoment(start!)}.${notify ? mails ? ' Avisaremos por correo a quien está apuntado.' : ' Avisa a quien está apuntado: aún no se envían correos.' : ''}`);
          else setError(message);
        });
      }}>
        {!to && <p>{e.name}</p>}
        {!to && (
          <div className="columns">
            <div className="field"><label htmlFor="newDay">Día</label><input id="newDay" type="date" required value={date} onChange={(x) => setDate(x.target.value)} /></div>
            <div className="field"><label htmlFor="newTime">Empieza a las</label><input id="newTime" type="time" required value={time} onChange={(x) => setTime(x.target.value)} /></div>
          </div>
        )}
        <dl className="cal-change">
          <dt>Antes</dt><dd>{e.when}</dd>
          <dt>Ahora</dt><dd><b>{start && end && changed ? formatWhen(start, end) : '—'}</b></dd>
        </dl>
        {start && closes && changed && (
          <ul className="points">
            {opens && <li>La inscripción se abrirá el {formatMoment(opens)}.</li>}
            <li>La inscripción se cerrará el {formatMoment(closes)}.</li>
            {notify && <li>{count === 1 ? <><b>1 persona</b> sigue apuntada o en espera: no pierde su sitio.</> : <><b>{count} personas</b> siguen apuntadas o en espera: nadie pierde su sitio.</>}</li>}
            {notify && (mails ? <li>Les llegará un correo con el cambio.</li>
              : <li>EventFlow aún no puede enviar correos: <b>avísales tú</b>. Tienes sus direcciones en <Link href={`/panel/eventos/${e.id}/inscritos`}>Inscritos</Link>.</li>)}
          </ul>
        )}
        {changed && e.seriesId && <p className="hint">Se repite: solo cambia esta fecha.</p>}
        {changed && start && end && e.placeId && check && <PlaceAvailability name={e.location} check={check} startsAt={startsAt} endsAt={shifted(e.endsAt, e.startsAt, startsAt)}
          note={blocked ? 'No se puede mover ahí.' : 'Es un borrador: puedes moverlo, pero no publicarlo así.'} onTime={(next) => { setDate(next.slice(0, 10)); setTime(next.slice(11)); }} />}
        {changed && start && end && !e.placeId && <ClashCheck centerId={e.centerId} location={e.location} startsAt={startsAt} endsAt={shifted(e.endsAt, e.startsAt, startsAt)} except={e.id} />}
        {error && <p className="notice error" role="alert">{error}</p>}
        <div className="cal-actions">
          <button className="button" disabled={pending || !changed || !start || blocked}>{notify && mails ? 'Mover y avisar' : 'Mover evento'}</button>
          <button className="button secondary neutral" type="button" onClick={onClose}>No mover</button>
        </div>
      </form>
    </Dialog>
  );
}
