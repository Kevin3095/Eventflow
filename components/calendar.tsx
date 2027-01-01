'use client';

import Link from 'next/link';
import { useState, type CSSProperties, type DragEvent, type MouseEvent } from 'react';
import { ChangeDate, EventDetails } from '@/components/calendar-dialogs';
import { EventPhoto } from '@/components/event-photo';
import { CATEGORY_ICONS, Icon } from '@/components/icon';
import { SportIcon } from '@/components/sport-icon';
import {
  dayName, dayNumber, daysBetween, during, hoursFor, hoursLabel, occupies, onDay, placeInDay, startLabel, weekday,
  type CalendarItem, type Period, type View,
} from '@/lib/calendar-view';
import { CATEGORIES, type Category } from '@/lib/event-options';

/** Lo que aún no ha empezado se puede cambiar de día; un borrador, siempre. */
const movable = (e: CalendarItem) => e.status === 'draft' || (e.status === 'published' && !e.started);
const state = (e: CalendarItem) => (e.status === 'draft' ? 'Borrador' : e.status === 'cancelled' ? 'Cancelado'
  : e.past ? `Terminado · ${e.registrations} de ${e.capacity}` : e.registrations >= e.capacity ? 'Completo' : `${e.registrations} de ${e.capacity}`);
const look = (e: CalendarItem) => `cal-ev ${e.look ? 'sport' : e.category} ${e.status}${e.past && e.status === 'published' ? ' past' : ''}`;
const tint = (e: CalendarItem | undefined) => (e?.look ? { '--sport': e.look.color } as CSSProperties : undefined);
const symbol = (e: CalendarItem) => (e.look ? <SportIcon icon={e.look.icon} /> : <Icon name={CATEGORY_ICONS[e.category]} />);
/** La foto de la actividad o, si no tiene, la de su deporte. */
const photoOf = (e: CalendarItem) => e.photo ?? e.sportPhoto;
const people = (n: number) => `${n} ${n === 1 ? 'evento' : 'eventos'}`;

type Props = {
  view: View; day: string; today: string; period: Period; events: CalendarItem[]; query: Record<string, string>;
  canManage: boolean; mails: boolean; filtered: boolean; next: { name: string; when: string; day: string } | null;
  /** Los deportes de lo que se ve, para la leyenda. */
  sports: { id: string; name: string; icon: string; color: string }[];
};

export function Calendar({ view, day, today, period, events, query, canManage, mails, filtered, next, sports }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  /** Cambio de fecha en marcha. Con `to`, ya se ha soltado en otro día. */
  const [moving, setMoving] = useState<{ id: string; to?: string } | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [done, setDone] = useState<string>();
  const byId = (id: string | null | undefined) => events.find((e) => e.id === id);
  const opened = byId(openId);
  const changing = byId(moving?.id);

  const url = (vista: View, fecha: string) => `/panel/calendario?${new URLSearchParams({ vista, fecha, ...query })}`;
  const createUrl = (date: string) => `/panel/eventos/nuevo?dia=${date}`;
  const canCreate = (date: string) => canManage && date >= today;

  // Un enlace normal que, con JavaScript, abre el resumen sin salir del calendario.
  const link = (e: CalendarItem) => ({
    href: canManage && e.status === 'draft' ? `/panel/eventos/${e.id}` : `/panel/eventos/${e.id}/inscritos`,
    prefetch: false, className: look(e), style: tint(e),
    onClick: (event: MouseEvent) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      setDone(undefined);
      setOpenId(e.id);
    },
  });
  const drag = (e: CalendarItem, from: string) => {
    // Lo que dura varios días se mueve desde el primero.
    const can = canManage && movable(e) && e.startsAt.startsWith(from);
    return {
      draggable: can,
      onDragStart: (event: DragEvent) => { if (!can) return; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', e.name); setDragged(e.id); },
      onDragEnd: () => { setDragged(null); setOver(null); },
    };
  };
  const drop = (date: string) => {
    const e = byId(dragged);
    if (!e || date < today || e.startsAt.startsWith(date)) return {};
    return {
      onDragOver: (event: DragEvent) => { event.preventDefault(); if (over !== date) setOver(date); },
      onDrop: (event: DragEvent) => { event.preventDefault(); setDone(undefined); setMoving({ id: e.id, to: onDay(e.startsAt, date) }); setDragged(null); setOver(null); },
    };
  };
  const on = (date: string) => events.filter((e) => occupies(e, date));
  const label = (e: CalendarItem) => <span className="sr-only">, {CATEGORIES[e.category]}{e.clashes.length > 0 && ', coincide con otro evento'}</span>;
  const warn = (e: CalendarItem) => e.clashes.length > 0 && <Icon name="alert" />;

  const tile = (e: CalendarItem, date: string) => (
    <Link key={e.id} {...link(e)} {...drag(e, date)}>
      <span className="cal-when">{symbol(e)}<b>{startLabel(e, date)}</b>{warn(e)}</span>
      <span className="cal-name">{e.name}</span><span>{state(e)}</span>{label(e)}
    </Link>
  );
  const row = (e: CalendarItem, date: string) => (
    <Link key={e.id} {...link(e)}>
      {symbol(e)}
      <span><b className="cal-name">{e.name}</b><span>{hoursLabel(e, date)} · {state(e)}</span></span>{warn(e)}{label(e)}
    </Link>
  );

  const days = daysBetween(period.gridFrom, period.gridTo);
  const inPeriod = events.filter((e) => during(e, period.from, period.to));
  const empty = inPeriod.length === 0 && (
    <section className="card cal-empty">
      <span className="alert-icon mint"><Icon name="calendar" /></span>
      <h2>{filtered ? 'Ningún evento coincide con estos filtros' : 'No hay eventos en estas fechas'}</h2>
      {next ? <p>El siguiente es «{next.name}»: {next.when.charAt(0).toLowerCase() + next.when.slice(1)}. <Link href={url(view, next.day)}>Ir a esa fecha</Link></p>
        : <p className="muted">{filtered ? 'Prueba con otras fechas o quita los filtros.' : 'Tampoco hay ninguno después.'}</p>}
    </section>
  );

  // Parejas que coinciden en lo que se ve, cada una una vez.
  const pairs = new Map<string, { e: CalendarItem; other: CalendarItem['clashes'][number] }>();
  for (const e of inPeriod) for (const other of e.clashes) {
    const key = [e.id, other.id].sort().join();
    if (!pairs.has(key)) pairs.set(key, { e, other });
  }
  const clashes = [...pairs.values()];

  const grid = (columns: { key: string; head: React.ReactNode; date: string; events: CalendarItem[] }[], minWidth = '') => {
    const placed = columns.map((c) => placeInDay(c.events, c.date));
    const { first, last } = hoursFor(placed.flat());
    const template = `3.625rem ${placed.map((slots) => `minmax(0, ${slots.some((s) => s.lanes > 1) ? 1.7 : 1}fr)`).join(' ')}`;
    return (
      <div className={`cal-grid cal-hours ${minWidth}`} style={{ gridTemplateColumns: template }}>
        <span className="cal-head" />
        {columns.map((c) => <div className="cal-head" key={c.key}>{c.head}</div>)}
        <div className="cal-scale" aria-hidden="true" style={{ height: `${(last - first) * 4}rem` }}>
          {Array.from({ length: last - first }, (_, i) => <span key={i} style={{ top: `${i * 4}rem` }}>{first + i}:00</span>)}
        </div>
        {columns.map((c, i) => (
          <div className={`cal-column ${over === c.date ? 'over' : ''}`} key={c.key} {...drop(c.date)}>
            {placed[i].map((s) => {
              const e = byId(s.id)!;
              const short = s.end - s.start < 60;
              return (
                <Link key={e.id} {...link(e)} {...drag(e, c.date)} style={{
                  ...tint(e), top: `calc(${(s.start / 60 - first) * 4}rem + 1px)`, height: `calc(${((s.end - s.start) / 60) * 4}rem - 2px)`,
                  left: `calc(${(s.lane / s.lanes) * 100}% + 3px)`, width: `calc(${100 / s.lanes}% - 6px)`,
                }}>
                  <span className="cal-when"><b>{short || s.lanes > 1 || view === 'semana' ? startLabel(e, c.date) : hoursLabel(e, c.date)}</b>{short && <span className="cal-name">{e.name}</span>}{warn(e)}</span>
                  {!short && <span className="cal-name">{e.name}</span>}
                  <span>{state(e)}</span>
                  {view === 'dia' && s.end - s.start > 70 && <span>{e.location}</span>}
                  {label(e)}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    );
  };

  const centers = [...new Map(on(day).map((e) => [e.centerId, e.centerName]))].sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const create = (date: string, text: string) => canCreate(date) && <Link className="button cal-create" href={createUrl(date)}><Icon name="plus" />{text}</Link>;
  const heading = (date: string) => <h2 className={date === today ? 'is-today' : undefined}>{dayName(date)}{date === today && <span className="badge">Hoy</span>}</h2>;

  return (
    <div className="calendar">
      <div aria-live="polite">{done && <p className="notice ok">{done}</p>}</div>
      {clashes.length > 0 && (
        <div className="notice warning with-icon"><Icon name="alert" /><div>
          {clashes.slice(0, 3).map(({ e, other }) => (
            <p key={e.id + other.id}><b>Coinciden en {e.location}:</b> «{e.name}» ({e.when.charAt(0).toLowerCase() + e.when.slice(1)}) y «{other.name}» ({other.when.charAt(0).toLowerCase() + other.when.slice(1)}).</p>
          ))}
          {clashes.length > 3 && <p>Y {clashes.length - 3} más, con el mismo símbolo.</p>}
        </div></div>
      )}

      {view === 'mes' && (
        <>
          <div className="cal-wide cal-grid cal-month">
            {days.slice(0, 7).map((d) => <span className="cal-head" key={d}>{weekday(d)}</span>)}
            {days.map((d) => {
              const list = on(d);
              const main = list.find((e) => e.status !== 'cancelled' && photoOf(e)) ?? list.find((e) => e.status !== 'cancelled');
              const picture = main && photoOf(main);
              return (
                <div key={d} className={`cal-day ${d < period.from || d >= period.to ? 'outside' : ''} ${over === d ? 'over' : ''}`} {...drop(d)}>
                  <div className="cal-day-top">
                    <Link className={`number ${d === today ? 'today' : ''} ${picture ? 'pictured' : main ? look(main).replace('cal-ev', 'marked') : ''}`} style={tint(main)} href={url('dia', d)} prefetch={false} aria-label={`${dayName(d)}, ${people(list.length)}`}>
                      {picture && <EventPhoto photo={{ ...picture, alt: '' }} sizes="3rem" />}<b>{dayNumber(d)}</b></Link>
                    {canCreate(d) && <Link className="cal-add" href={createUrl(d)} prefetch={false} aria-label={`Crear evento el ${dayName(d).toLowerCase()}`}><Icon name="plus" />Crear</Link>}
                  </div>
                  {(list.length > 3 ? list.slice(0, 2) : list).map((e) => tile(e, d))}
                  {list.length > 3 && <Link className="cal-more" href={url('dia', d)} prefetch={false}>{list.length - 2} más<span className="sr-only"> el {dayName(d).toLowerCase()}</span></Link>}
                </div>
              );
            })}
          </div>
          <div className="cal-narrow">
            <div className="cal-mini">
              {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => <span key={d} aria-hidden="true">{d}</span>)}
              {days.map((d) => {
                if (d < period.from || d >= period.to) return <i key={d} />;
                const list = on(d);
                // La foto de la primera actividad que tenga; las demás, con un número. Sin foto, un punto por actividad.
                const pictured = list.find((e) => photoOf(e) && e.status !== 'cancelled');
                return (
                  <Link key={d} href={url('mes', d)} scroll={false} prefetch={false} aria-label={`${dayName(d)}, ${people(list.length)}`}
                    aria-current={d === day ? 'date' : undefined} className={`${d === today ? 'today' : ''} ${pictured ? `with-photo ${pictured.past ? 'past' : ''}` : ''}`}>
                    {pictured && <EventPhoto photo={{ ...photoOf(pictured)!, alt: '' }} sizes="4rem" />}
                    <b>{dayNumber(d)}</b>
                    {pictured ? list.length > 1 && <small aria-hidden="true">+{list.length - 1}</small> : <span aria-hidden="true">{list.slice(0, 3).map((e) => <i key={e.id} className={look(e)} style={tint(e)} />)}</span>}
                  </Link>
                );
              })}
            </div>
            {day >= period.from && day < period.to ? (
              <section className="cal-list">
                {heading(day)}
                {on(day).length ? on(day).map((e) => row(e, day)) : inPeriod.length > 0 && <p className="muted">No hay eventos este día.</p>}
                {create(day, `Crear evento el ${dayNumber(day)}`)}
              </section>
            ) : inPeriod.length > 0 && <p className="muted">Elige un día para ver sus eventos.</p>}
          </div>
          {empty}
        </>
      )}

      {view === 'semana' && (empty || (
        <>
          <div className="cal-wide">{grid(days.map((d) => ({
            key: d, date: d, events: events, head: <Link href={url('dia', d)} className={d === today ? 'today' : undefined}><span>{weekday(d)}</span><b>{dayNumber(d)}</b></Link>,
          })))}</div>
          <div className="cal-narrow cal-week">
            {days.filter((d) => d === today || on(d).length > 0).map((d) => (
              <section key={d}>
                <h2 aria-label={dayName(d)} className={d === today ? 'today' : undefined}><span>{weekday(d).slice(0, 3)}</span><b>{dayNumber(d)}</b></h2>
                <div className="cal-list">{on(d).length ? on(d).map((e) => row(e, d)) : <p className="muted">Hoy no hay eventos.</p>}</div>
              </section>
            ))}
          </div>
        </>
      ))}

      {view === 'dia' && (empty || (
        <>
          <div className="cal-wide">{grid(centers.map(([id, name]) => ({ key: id, date: day, head: <b>{name}</b>, events: events.filter((e) => e.centerId === id) })))}</div>
          <div className="cal-narrow cal-list">{on(day).map((e) => row(e, day))}</div>
        </>
      ))}
      {view === 'dia' && <div className="cal-narrow">{create(day, 'Crear evento este día')}</div>}

      {view === 'agenda' && (empty || days.filter((d) => inPeriod.some((e) => (e.startsAt.startsWith(d)) || (d === period.from && occupies(e, d)))).map((d) => (
        <section className="cal-agenda" key={d}>
          {heading(d)}
          {inPeriod.filter((e) => e.startsAt.startsWith(d) || (d === period.from && occupies(e, d))).map((e) => (
            <article key={e.id}>
              <b className="cal-time">{hoursLabel(e, d)}</b>
              <div className="cal-what">
                <Link {...link(e)} className={`cal-title ${e.status}`}>{e.name}</Link>
                <span className="muted">{e.location} · {e.centerName}</span>
              </div>
              <div className="cal-state">
                <span className={`cal-kind ${e.look ? 'sport' : e.category}`} style={tint(e)}>{symbol(e)}{CATEGORIES[e.category]}</span>
                <b className={e.status}>{state(e)}</b>
                {e.clashes.length > 0 && <span className="cal-clash"><Icon name="alert" />Coincide</span>}
              </div>
              <div className="row-actions">
                {e.status !== 'draft' && <Link className="button secondary neutral" href={`/panel/eventos/${e.id}/inscritos`}>{canManage ? 'Inscritos' : 'Pasar lista'}<span className="sr-only"> en {e.name}</span></Link>}
                {canManage && (e.status === 'draft' || (e.status === 'published' && !e.past)) && <Link className="button secondary neutral" href={`/panel/eventos/${e.id}`}>Editar<span className="sr-only"> {e.name}</span></Link>}
              </div>
            </article>
          ))}
        </section>
      )))}

      <div className="cal-legend">
        {sports.map((s) => <span key={s.id}><i className="cal-ev sport" style={{ '--sport': s.color } as CSSProperties}><SportIcon icon={s.icon} /></i>{s.name}</span>)}
        {Object.entries(CATEGORIES).filter(([key]) => events.some((e) => !e.look && e.category === key)).map(([key, text]) => <span key={key}><i className={`cal-ev ${key}`}><Icon name={CATEGORY_ICONS[key as Category]} /></i>{text}</span>)}
        {canManage && <span><i className="cal-ev draft" />Borrador</span>}
        {canManage && <span><Icon name="alert" />Coincide con otro evento</span>}
      </div>
      <p className="hint">{canManage && (view === 'mes' || view === 'semana') && <span className="cal-wide">Arrastra un evento para cambiarlo de día. </span>}«Descargar calendario» incluye las próximas actividades publicadas{filtered && ', con estos filtros'}. Para verlas en Google Calendar, Outlook o Apple, importa el archivo; no se actualiza solo.</p>

      {opened && !changing && (
        <EventDetails event={opened} state={state(opened)} canManage={canManage} canMove={canManage && movable(opened)}
          onMove={() => { setOpenId(null); setMoving({ id: opened.id }); }} onClose={() => setOpenId(null)} />
      )}
      {changing && (
        <ChangeDate event={changing} to={moving!.to} mails={mails} onClose={() => setMoving(null)}
          onDone={(text) => { setMoving(null); setDone(text); }} />
      )}
    </div>
  );
}
