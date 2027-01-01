'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { ActivityForm, HowWaiting, Mine, Soon, UNAVAILABLE } from '@/components/activity-form';
import { EventLinks } from '@/components/event-links';
import { EventPhoto } from '@/components/event-photo';
import { Icon } from '@/components/icon';
import { Occupancy } from '@/components/occupancy';
import { SportIcon } from '@/components/sport-icon';
import type { Activity } from '@/lib/activity';
import type { Light } from '@/lib/daylight';
import { finderUrl, LIST_URL, NO_FILTERS } from '@/lib/finder';
import type { MapEvent, MapPlace } from '@/lib/public-places';
import { frameBox, SCENE_RATIO } from '@/lib/scene';
import { QUICK } from '@/lib/scene-photos';
import type { SportLook } from '@/lib/sport-options';

/** Un enlace que se abre sin salir del mapa. */
export type MapLink = { href: string; onClick: (e: MouseEvent) => void; onPointerEnter?: () => void };
/** Un clic normal se queda en el mapa; con una tecla o el botón central, el enlace se abre aparte. */
export const plainClick = (e: MouseEvent) => !e.defaultPrevented && !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
export const count = (n: number) => (n === 0 ? 'Sin actividades' : n === 1 ? '1 actividad' : `${n} actividades`);
const MAX_ROWS = 6;

/** La franja de foto que encabeza la ficha: la misma zona que enfoca la cámara. */
function strip(place: MapPlace | undefined, light: Light): CSSProperties {
  if (!place) return { backgroundImage: `url("${QUICK[light]}")`, backgroundSize: 'cover', backgroundPosition: 'center 40%' };
  const box = frameBox(place.position), width = Math.min(box.width * .9, 1), height = width * SCENE_RATIO / 2.8;
  const at = (center: number, size: number) => `${Math.min(1, Math.max(0, (center - size / 2) / (1 - size || 1))) * 100}%`;
  return { backgroundImage: `url("${QUICK[light]}")`, backgroundSize: `${100 / width}% auto`, backgroundPosition: `${at(box.left + box.width / 2, width)} ${at(box.top + box.height / 2, height)}` };
}

const SportTag = ({ look, name }: { look?: SportLook; name: string }) => (
  <span className="sheet-sport" style={look && { '--sport': look.color } as CSSProperties}>{look && <SportIcon icon={look.icon} />}{name}</span>
);
const CloseButton = ({ href, onClose }: { href: string; onClose: () => void }) => (
  <a className="sheet-close" href={href} role="button" aria-label="Cerrar" onClick={(e) => { if (plainClick(e)) { e.preventDefault(); onClose(); } }}
    onKeyDown={(e) => { if (e.key === ' ') { e.preventDefault(); onClose(); } }}><Icon name="close" /></a>
);

export function PlaceSheet({ place, light, closeUrl, onClose, link }: { place: MapPlace; light: Light; closeUrl: string; onClose: () => void; link: (activity: string) => MapLink }) {
  const rows = place.events.slice(0, MAX_ROWS);
  return (
    <>
      <div className="sheet-nav"><CloseButton href={closeUrl} onClose={onClose} /></div>
      <div className="sheet-photo" style={strip(place, light)}>
        {place.sportName && <SportTag look={place} name={place.sportName} />}
      </div>
      <div className="sheet-body">
        <h2>{place.name}</h2>
        <p className="map-line"><Icon name="pin" />{place.centerName}</p>
        {place.hours && <p className="map-line"><Icon name="clock" />{place.hours}</p>}
        {place.closed && <p className="map-line closed"><Icon name="lock" />{place.closed}</p>}
        {place.description && <p>{place.description}</p>}
        {place.photos.length > 0 && (
          // Con varias fotos se desliza; con el teclado, también.
          <div className={place.photos.length > 1 ? 'sheet-gallery several' : 'sheet-gallery'} role="group" aria-label="Fotos de la instalación" tabIndex={place.photos.length > 1 ? 0 : undefined}>
            {place.photos.map((p) => <EventPhoto key={p.id} photo={p} sizes="(max-width: 900px) 90vw, 24rem" />)}
          </div>
        )}
        {place.directions && <a className="map-go light" href={place.directions} target="_blank" rel="noreferrer"><Icon name="route" />Cómo llegar</a>}
        <h3>{rows.length ? 'Próximas actividades' : 'Todavía no hay actividades programadas'}</h3>
        {rows.length > 0 && <ul>{rows.map((e) => (
          <li key={e.id}><a className="sheet-row" {...link(e.id)}><span><b>{e.name}</b>{e.when}</span><span className={e.open ? 'free' : undefined}>{e.spots}</span></a></li>
        ))}</ul>}
        {place.events.length > rows.length && <p><Link href={finderUrl({ ...NO_FILTERS, center: place.centerId, sport: place.sportId ?? '' })}>Ver todas en la lista</Link></p>}
      </div>
    </>
  );
}

export function Together({ places, link, onClose }: { places: MapPlace[]; link: (place: string) => MapLink; onClose: () => void }) {
  return (
    <>
      <div className="sheet-nav"><CloseButton href="/" onClose={onClose} /></div>
      <div className="sheet-photo bare" />
      <div className="sheet-body">
        <h2>{places.length} instalaciones juntas</h2>
        <ul>{places.map((p) => (
          <li key={p.id}><a className="sheet-row" {...link(p.id)}><span><b>{p.name}</b>{[p.sportName, p.centerName].filter(Boolean).join(' · ')}</span><span className="plain">{count(p.events.length)}</span></a></li>
        ))}</ul>
      </div>
    </>
  );
}

type ActivityProps = {
  id: string;
  /** Sin definir mientras llega; nulo si ya no es pública. */
  activity: Activity | 'failed' | null | undefined;
  /** Lo que ya se sabe de ella por el mapa. */
  brief?: MapEvent; place?: MapPlace; look?: SportLook; light: Light;
  /** En el formulario, y si ya se ha confirmado. */
  form: boolean; done: boolean;
  links: { up: MapLink | null; info: MapLink; form: MapLink; other: MapLink; map: MapLink };
  onClose: () => void; onDone: () => void; onRetry: () => void;
};

/** La actividad en dos pasos, verla y apuntarse, sin salir del mapa. Los dos están siempre montados para no perder lo escrito. */
export function ActivitySheet({ id, activity: a, brief, place, look, light, form, done, links, onClose, onDone, onRetry }: ActivityProps) {
  const ready = a && a !== 'failed' ? a : null;
  const sport = ready?.sportName ?? place?.sportName;
  const back = form ? links.info : links.up;
  return (
    <>
      <div className="sheet-nav">
        {back && <a className="sheet-close back" {...back} aria-label="Volver"><ArrowLeft className="icon" aria-hidden="true" /></a>}
        <CloseButton href={links.map.href} onClose={onClose} />
      </div>
      <div className="sheet-photo" style={ready?.photo ? undefined : strip(place, light)}>
        {ready?.photo && <EventPhoto photo={ready.photo} sizes="(max-width: 900px) 20rem, 27rem" />}
        {sport && <SportTag look={look} name={sport} />}
      </div>
      {ready ? (
        <>
          <div className="sheet-body" hidden={form}><Info activity={ready} done={done} links={links} /></div>
          <div className="sheet-body" hidden={!form}>
            {!done && <p className="sheet-about"><b>{ready.name}</b>{[ready.day, ready.time].filter(Boolean).join(', ')}</p>}
            {ready.opens ? <Soon activity={ready} />
              : <ActivityForm activity={ready} other={links.other} onDone={onDone} inMap={<a className="map-go" {...links.map}>Volver al mapa</a>} />}
          </div>
        </>
      ) : (
        <div className="sheet-body" aria-busy={a === undefined}>
          {a === undefined ? <><h2>{brief?.name ?? 'Actividad'}</h2>{brief && <p className="map-line"><Icon name="calendar" />{brief.when}</p>}<p role="status">Cargando…</p></>
            : a === null ? <><h2>Esta actividad ya no está disponible</h2><p>Puede que se haya retirado o que el enlace no esté completo.</p><Link className="map-go" href={LIST_URL}>Ver todas las actividades</Link></>
              : <><h2>{brief?.name ?? 'No se ha podido cargar'}</h2><p role="alert">No se ha podido cargar la actividad. Comprueba la conexión.</p><button className="map-go" type="button" onClick={onRetry}>Volver a intentarlo</button><p><a href={`/eventos/${id}`}>Abrirla en su página</a></p></>}
        </div>
      )}
    </>
  );
}

const Pair = ({ label, children }: { label: string; children: ReactNode }) => <div><dt>{label}</dt><dd>{children}</dd></div>;

function Info({ activity: a, done, links }: { activity: Activity; done: boolean; links: ActivityProps['links'] }) {
  const closed = !a.dates && !a.waitlist && !a.opens ? UNAVAILABLE[a.availability] : undefined;
  const spots = a.dates ? null : a.waitlist ? 'Está completa' : a.spots === 1 ? 'Queda 1 plaza' : `${a.spots} plazas libres`;
  return (
    <>
      <h2>{a.name}</h2>
      {a.notice && <p className="sheet-notice">{a.notice}</p>}
      <dl className="sheet-when">
        <Pair label="Cuándo">{a.day}{a.time && <span>{a.time.replace(/^d/, 'D')}</span>}</Pair>
        <Pair label="Dónde">{a.location}<span>{a.address ?? a.centerName}</span></Pair>
      </dl>
      {a.mine ? <Mine activity={a} other={links.other} /> : a.opens ? <Soon activity={a} /> : closed && <p className="sheet-notice" role="status">{closed}</p>}
      {!a.dates && a.availability !== 'cancelled' && (
        <div className="sheet-seats">
          <p><b>{a.taken} de {a.capacity}</b> plazas ocupadas{a.waitlist && a.waiting > 0 && `, ${a.waiting} en espera`}</p>
          <Occupancy taken={a.taken} capacity={a.capacity} />
        </div>
      )}
      {a.description && <p className="prose">{a.description}</p>}
      <p className="map-line"><Icon name="people" />Organiza el centro de {a.centerName}</p>
      {a.links && <EventLinks data={a.links} />}
      <dl className="sheet-facts">{a.facts.map(([label, value]) => <Pair key={label} label={label}>{value}</Pair>)}</dl>
      {a.lists.map(([title, items]) => (
        <section key={title}><h3>{title}</h3><ul className="ticks">{items.map((text, i) => <li key={i}><Icon name="check" />{text}</li>)}</ul></section>
      ))}
      {a.waitlist && <details><summary>Cómo funciona la lista de espera</summary><HowWaiting mail={a.form.mail} /></details>}
      {done ? (
        <div className="sheet-foot"><a className="map-go" {...links.form}>Ver mi confirmación</a><p><a {...links.other}>Apuntar a otra persona</a></p></div>
      ) : !a.mine && !a.opens && !closed && (
        <div className="sheet-foot">
          <a className="map-go" {...links.form}>{a.dates ? 'Elegir fechas' : a.waitlist ? 'Entrar en la lista de espera' : 'Apuntarme'}</a>
          <p>{[spots, !a.form.person && 'Sin crear una cuenta'].filter(Boolean).map((t) => `${t}.`).join(' ')}</p>
        </div>
      )}
    </>
  );
}
