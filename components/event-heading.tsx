import Link from 'next/link';
import type { ReactNode } from 'react';
import type { EventStatus } from '@/lib/event-options';

const TABS = { inscritos: 'Lista', opiniones: 'Opiniones', cartel: 'Cartel' } as const;

/** El cartel solo tiene sentido mientras alguien pueda verlo y venir. */
export const hasPoster = (e: { status: EventStatus; past: boolean }) => e.status === 'published' && !e.past;

/** Cabecera común de las pantallas de una actividad. */
export function EventHeading({ id, name, when, children }: { id: string | null; name: string; when: string; children?: ReactNode }) {
  return (
    <>
      <Link className="back" href={id ? `/panel/eventos/${id}` : '/panel/eventos'}>{id ? '← Volver al evento' : '← Eventos'}</Link>
      <div className="heading people-heading">
        <div><h1>{name}</h1><p className="subtitle">{when}</p></div>
        {children}
      </div>
    </>
  );
}

export function EventTabs({ id, current, status, past }: { id: string; current: keyof typeof TABS; status: EventStatus; past: boolean }) {
  const shown = (Object.keys(TABS) as (keyof typeof TABS)[]).filter((t) => t === 'inscritos' || (t === 'opiniones' ? status === 'published' : hasPoster({ status, past })));
  return shown.length > 1 && (
    <nav className="tabs" aria-label="Actividad">
      {shown.map((t) => <Link key={t} href={`/panel/eventos/${id}/${t}`} aria-current={t === current ? 'page' : undefined}>{TABS[t]}</Link>)}
    </nav>
  );
}
