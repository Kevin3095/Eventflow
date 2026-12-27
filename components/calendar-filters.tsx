'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/icon';
import type { CalendarFilter } from '@/lib/calendar-filter';
import { CATEGORIES } from '@/lib/event-options';

type Option = { id: string; name: string };

/** En el móvil los filtros se pliegan. Es un formulario normal: también funciona sin JavaScript. */
export function CalendarFilters({ view, day, filter, clear, centers, sports, creators }: {
  view: string; day: string; filter: CalendarFilter; clear: string; centers: Option[]; sports: Option[]; creators: Option[];
}) {
  const [open, setOpen] = useState(false);
  const count = Object.values(filter).filter(Boolean).length;
  const select = (name: keyof CalendarFilter, label: string, any: string, options: Option[]) => options.length > 0 && (
    <div className="field">
      <label htmlFor={`f-${name}`}>{label}</label>
      <select id={`f-${name}`} name={name} defaultValue={filter[name] ?? ''}>
        <option value="">{any}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </div>
  );
  return (
    <>
      <button className="button secondary neutral cal-toggle" type="button" aria-expanded={open} aria-controls="cal-filters" onClick={() => setOpen(!open)}>
        <Icon name="tune" />Filtros{count > 0 && ` (${count})`}</button>
      <form className={`filter cal-filter ${open ? 'open' : ''}`} id="cal-filters" action="/panel/calendario">
        <input type="hidden" name="vista" value={view} />
        <input type="hidden" name="fecha" value={day} />
        {select('centro', 'Centro', 'Todos los centros', centers)}
        {select('deporte', 'Deporte', 'Todos los deportes', sports)}
        {select('categoria', 'Categoría', 'Todas las categorías', Object.entries(CATEGORIES).map(([id, name]) => ({ id, name })))}
        {select('organiza', 'Organiza', 'Cualquier persona', creators)}
        <button className="button secondary">Filtrar</button>
        {count > 0 && <Link href={clear}>Quitar filtros</Link>}
      </form>
    </>
  );
}
