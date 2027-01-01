import Link from 'next/link';
import Image from 'next/image';
import type { ReactNode } from 'react';
import { EventPhoto } from '@/components/event-photo';
import { EventMark } from '@/components/sport-icon';
import type { Cover } from '@/lib/event-cover';
import type { EventStatus } from '@/lib/event-options';
import { QUICK } from '@/lib/scene-photos';

const TABS = { inscritos: 'Lista', opiniones: 'Opiniones', cartel: 'Cartel' } as const;

/** El cartel solo tiene sentido mientras alguien pueda verlo y venir. */
export const hasPoster = (e: { status: EventStatus; past: boolean }) => e.status === 'published' && !e.past;

/** Sin encuadre se ve el centro del complejo. */
const WHOLE = { frameX: .62, frameY: .56, frameSize: .55 };

/** Cabecera común de las pantallas de una actividad. La foto acompaña: el nombre y la fecha ya lo dicen todo. */
export function EventHeading({ id, name, when, cover, children }: { id: string | null; name: string; when: string; cover: Cover; children?: ReactNode }) {
  const { frameX, frameY, frameSize } = cover.frame ?? WHOLE;
  const center = `${frameX * 100}% ${frameY * 100}%`;
  return (
    <header className="event-cover">
      <div className="cover-photo" aria-hidden="true">
        {cover.photo ? <EventPhoto photo={cover.photo} sizes="(min-width: 64rem) 50vw, 100vw" priority />
          : <Image src={QUICK[cover.light]} alt="" fill sizes="120rem" priority style={{ objectPosition: center, transformOrigin: center, scale: String(Math.min(Math.max(.6 / frameSize, 1), 2)) }} />}
      </div>
      <Link className="back" href={id ? `/panel/eventos/${id}` : '/panel/eventos'}>{id ? '← Volver al evento' : '← Eventos'}</Link>
      <div className="cover-title"><EventMark look={cover.look} category={cover.category} /><div><h1>{name}</h1><p>{when}</p></div></div>
      {children}
    </header>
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
