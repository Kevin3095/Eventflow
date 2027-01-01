import { Plus } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { ButtonWithIcon } from '@/components/button-with-icon';
import { Icon } from '@/components/icon';
import { SportBadge } from '@/components/sport-icon';
import { lightAt } from '@/lib/daylight';
import { formatToday } from '@/lib/event-options';
import { QUICK } from '@/lib/scene-photos';
import type { todayOf } from '@/lib/today';

/** Inicio: el complejo con la luz de ahora y, en cada instalación, lo que hay hoy. */
export function TodayHero({ day, next, listOpen }: { day: ReturnType<typeof todayOf>; /** Lo que se dice si hoy no hay nada. */ next: string; listOpen: boolean }) {
  const now = new Date();
  return (
    <section className="today-hero" aria-labelledby="hoy">
      <div className="today-photo" aria-hidden="true"><Image src={QUICK[lightAt(now)]} alt="" fill sizes="(min-width: 64rem) 85vw, (min-width: 54rem) 100vw, 54rem" priority /></div>
      <div className="today-text">
        <p className="today">{formatToday.format(now)}</p>
        <h1 id="hoy">{day.title}</h1>
        <p>{day.text ?? next}</p>
        <div className="row-actions">
          {day.target ? (
            <>
              <Link className="button bright" href={`/panel/eventos/${day.target}/inscritos`}><Icon name="check" />{listOpen ? 'Pasar lista' : 'Ver la lista'}</Link>
              <Link className="button ghost" href="/panel/calendario">Ver el calendario</Link>
            </>
          ) : <ButtonWithIcon text="Crear evento" icon={Plus} turn={90} variant="bright" href="/panel/eventos/nuevo" />}
        </div>
      </div>
      {day.pins.length > 0 && (
        <ul className="today-pins" aria-label="Instalaciones con actividad hoy">
          {day.pins.map((p) => (
            <li key={p.id} className={`${p.small ? 'small' : ''} ${p.x > .78 ? 'flip' : ''}`} style={{ '--x': p.x, '--y': p.y } as CSSProperties}>
              <Link href={`/panel/eventos/${p.eventId}/inscritos`} title={`${p.name}: ${p.text}`}><SportBadge look={p} /><span><b>{p.name}</b><small>{p.text}</small></span></Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
