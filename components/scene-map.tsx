'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, type CSSProperties } from 'react';
import day from '@/app/images/escena-dia.webp';
import { SportIcon } from '@/components/sport-icon';
import { frameBox, type Position } from '@/lib/scene';
import type { SportLook } from '@/lib/sport-options';

export type Mark = SportLook & { id: string; name: string; x: number; y: number; href?: string; current?: boolean };
const percent = (value: number) => `${value * 100}%`;
const ALT = 'Vista aérea recreada del complejo deportivo, con pistas de pádel, un campo de fútbol 7 y pistas de vóley playa. Al fondo, Madrid.';

/** El nombre va centrado bajo el marcador, salvo junto a un borde: entonces se corre hacia dentro. */
const side = (x: number) => (x < .1 ? x * 5 : x > .9 ? 1 - (1 - x) * 5 : .5);

/** La foto del complejo con un marcador por instalación. Con `onPick`, pulsarla elige un punto. */
export function SceneMap({ marks, frame, onPick }: { marks: Mark[]; frame?: Position | null; onPick?: (x: number, y: number) => void }) {
  const box = frame && frameBox(frame);
  const scroller = useRef<HTMLDivElement>(null);
  // En el móvil la foto no cabe entera: se abre por el marcador que importa.
  const first = (marks.find((m) => m.current) ?? marks[0])?.x ?? .5;
  const start = useRef(first);
  useEffect(() => {
    const area = scroller.current!;
    area.scrollLeft = start.current * area.scrollWidth - area.clientWidth / 2;
  }, []);
  return (
    <div ref={scroller} className="scene" tabIndex={0} role="group" aria-label="Foto del complejo">
      <div className={onPick ? 'scene-photo picking' : 'scene-photo'} onClick={onPick && ((e) => {
        const area = e.currentTarget.getBoundingClientRect();
        const at = (point: number, start: number, size: number) => Math.round(Math.min(Math.max((point - start) / size, 0), 1) * 1e4) / 1e4;
        onPick(at(e.clientX, area.left, area.width), at(e.clientY, area.top, area.height));
      })}>
        <Image src={day} alt={ALT} fill sizes="(min-width: 75rem) 60rem, (min-width: 44rem) 100vw, 44rem" priority draggable={false} />
        {box && <i className="scene-frame" style={{ left: percent(box.left), top: percent(box.top), width: percent(box.width), height: percent(box.height) }} />}
        {marks.map((m) => {
          const inside = <><i><SportIcon icon={m.icon} /></i><b>{m.name}</b></>;
          const props = { className: `mark${m.current ? ' current' : ''}${m.y > .88 ? ' low' : ''}`, style: { left: percent(m.x), top: percent(m.y), '--sport': m.color, '--side': side(m.x) } as CSSProperties };
          return m.href ? <Link key={m.id} href={m.href} {...props}><span className="sr-only">Editar </span>{inside}</Link> : <span key={m.id} {...props}>{inside}</span>;
        })}
      </div>
    </div>
  );
}

/** Lo que se verá al visitar la instalación. */
export function FramePreview({ frame }: { frame: Position }) {
  const box = frameBox(frame);
  return (
    <div className="frame-preview">
      <div style={{ width: percent(1 / box.width), height: percent(1 / box.height), left: percent(-box.left / box.width), top: percent(-box.top / box.height) }}>
        <Image src={day} alt="" fill sizes="120rem" draggable={false} />
      </div>
    </div>
  );
}
