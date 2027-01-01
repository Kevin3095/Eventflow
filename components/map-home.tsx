'use client';

import { ArrowUpRight, Clock, Minus, Moon, Plus, Sun, Sunset } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { Icon } from '@/components/icon';
import { SportIcon } from '@/components/sport-icon';
import { ViewSwitch } from '@/components/view-switch';
import { lightAt, LIGHTS, type Light } from '@/lib/daylight';
import { finderUrl, mapUrl, NO_FILTERS } from '@/lib/finder';
import type { MapEvent, MapPlace } from '@/lib/public-places';
import { frameBox, SCENE_RATIO } from '@/lib/scene';
import { CLOSE_UPS, FULL, QUICK } from '@/lib/scene-photos';
import { groupSpots, Stage } from '@/lib/stage';

type Props = {
  places: MapPlace[]; centers: { id: string; name: string }[];
  /** La actividad que se ofrece en cada centro; con la clave vacía, en todos. */
  next: Record<string, MapEvent>;
  /** La luz que hay ahora en Madrid, para que la primera foto ya sea la buena. */
  light: Light;
};
type Choice = Light | 'auto';
const CHOICES = [['auto', 'Automático', Clock], ['dia', 'Día', Sun], ['tarde', 'Atardecer', Sunset], ['noche', 'Noche', Moon]] as const;
const SAVED = 'eventflow:luz';
const MAX_ROWS = 6;
const ALT = 'Vista aérea recreada de un complejo deportivo de Madrid, con pistas de pádel, un campo de fútbol 7 y pistas de vóley playa. Al fondo, las Cuatro Torres.';
const useBrowserLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const savedChoice = (): Choice => {
  try { const value = localStorage.getItem(SAVED) as Light; return LIGHTS.includes(value) ? value : 'auto'; } catch { return 'auto'; }
};
/** Un clic normal se queda en el mapa; con una tecla o el botón central, el enlace se abre aparte. */
const plainClick = (e: MouseEvent) => !e.defaultPrevented && !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
const count = (n: number) => (n === 0 ? 'Sin actividades' : n === 1 ? '1 actividad' : `${n} actividades`);

/** La portada: la foto del complejo a pantalla completa. Lo abierto vive en la dirección, así que Atrás lo cierra y se puede compartir. */
export function MapHome({ places, centers, next, light: madrid }: Props) {
  const params = useSearchParams();
  const center = centers.find((c) => c.id === params.get('centro'))?.id ?? '';
  const visible = useMemo(() => places.filter((p) => !center || p.centerId === center), [places, center]);
  const place = visible.find((p) => p.id === params.get('instalacion'));
  const [together, setTogether] = useState<string[] | null>(null);
  const choice = place ? null : visible.filter((p) => together?.includes(p.id));
  const open = place ? [place] : choice?.length ? choice : null;
  const openKey = open?.map((p) => p.id).join() ?? '';
  // La ficha conserva lo que enseñaba mientras se aparta.
  const [shown, setShown] = useState(open);
  if (open && open.map((p) => p.id).join() !== shown?.map((p) => p.id).join()) setShown(open);

  const [choiceOfLight, setChoice] = useState<Choice>('auto');
  const [now, setNow] = useState(madrid);
  const [first] = useState(madrid);
  const light = choiceOfLight === 'auto' ? now : choiceOfLight;

  const root = useRef<HTMLElement>(null), photo = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null);
  const layers = useRef<HTMLDivElement>(null), marks = useRef<HTMLDivElement>(null), sheet = useRef<HTMLElement>(null), row = useRef<HTMLElement>(null);
  const stage = useRef<Stage | null>(null);
  const opener = useRef('');

  // ---- Marcadores: con el nombre del deporte si solo hay una instalación de ese deporte.
  const spots = useMemo(() => visible.map((p) => {
    const label = p.sportName && visible.filter((o) => o.sportId === p.sportId).length === 1 ? p.sportName : p.name;
    return { id: p.id, x: p.position.x, y: p.position.y, label, width: 58 + Math.min(label.length, 26) * 8.6, place: p };
  }), [visible]);
  const [scale, setScale] = useState<number | null>(null);
  const groups = useMemo(() => (scale === null ? spots.map((s) => [s]) : groupSpots(spots, scale)), [spots, scale]);
  const latest = useRef({ spots, key: '', tap: () => {} });

  const go = (url: string) => {
    setTogether(null);
    const query = url.slice(1);
    if (query === window.location.search) { stage.current?.reset(); return; }
    window.history.pushState(null, '', query || window.location.pathname);
  };
  const follow = (url: string) => (e: MouseEvent) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    opener.current = e.currentTarget.id;
    go(url);
  };
  const close = () => { if (place) go(mapUrl({ center })); else setTogether(null); };
  useBrowserLayout(() => { latest.current.spots = spots; latest.current.tap = () => { if (open) close(); }; });

  useBrowserLayout(() => {
    const created = new Stage({ root: photo.current!, world: world.current!, photos: layers.current!, marks: marks.current! }, {
      quick: QUICK, full: FULL, closeUps: CLOSE_UPS, light: first,
      onTap: () => latest.current.tap(),
      // Solo se vuelve a dibujar cuando cambia qué marcadores van juntos.
      onScale: (s) => {
        const key = groupSpots(latest.current.spots, s).map((g) => g.map((i) => i.id).join()).join('|');
        if (key !== latest.current.key) { latest.current.key = key; setScale(s); }
      },
    });
    stage.current = created;
    return () => { created.destroy(); stage.current = null; };
  }, [first]);

  useBrowserLayout(() => { latest.current.key = ''; stage.current?.refresh(); }, [groups]);

  // ---- Cámara
  const target = place?.position ?? (open ? around(open) : null);
  const targetKey = target ? Object.values(target).join() : '';
  useBrowserLayout(() => {
    const area = root.current!, panel = sheet.current!;
    const aim = () => {
      const beside = panel.offsetWidth < area.clientWidth * .75;
      return !openKey ? { left: 0, bottom: 0 } : beside ? { left: panel.offsetLeft + panel.offsetWidth, bottom: 0 } : { left: 0, bottom: panel.offsetHeight };
    };
    let size = '';
    const move = () => { size = `${area.clientWidth}x${area.clientHeight}`; stage.current?.go(target, aim()); };
    move();
    // Al girar el móvil, la ficha pasa de abajo al lado.
    const watch = new ResizeObserver(() => { if (openKey && size !== `${area.clientWidth}x${area.clientHeight}`) move(); });
    watch.observe(area);
    return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey, targetKey]);

  // En el móvil la fila de deportes se desliza: el elegido queda a la vista.
  useEffect(() => {
    const chosen = row.current?.querySelector<HTMLElement>('[aria-current]');
    if (chosen) row.current!.scrollTo({ left: chosen.offsetLeft - (row.current!.clientWidth - chosen.offsetWidth) / 2, behavior: 'smooth' });
  }, [openKey]);

  // ---- Foco: a la ficha al abrirla, y al cerrarla a donde se estaba.
  const before = useRef(openKey);
  useEffect(() => {
    if (before.current === openKey) return;
    const last = before.current;
    before.current = openKey;
    if (openKey) { sheet.current?.focus({ preventScroll: true }); return; }
    const active = document.activeElement;
    if (active && active !== document.body && !sheet.current?.contains(active)) return;
    (document.getElementById(opener.current) ?? document.getElementById(`pin-${last}`) ?? photo.current)?.focus({ preventScroll: true });
  }, [openKey]);
  useEffect(() => {
    if (!openKey) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') latest.current.tap(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [openKey]);

  // ---- Luz
  useEffect(() => {
    setChoice(savedChoice());
    const tick = () => setNow(lightAt(new Date()));
    tick();
    const timer = setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => { void stage.current?.light(light); }, [light]);
  const choose = (value: Choice) => {
    setChoice(value);
    try { if (value === 'auto') localStorage.removeItem(SAVED); else localStorage.setItem(SAVED, value); } catch { /* Sin permiso para guardar, dura lo que la visita. */ }
  };

  const sports = [...new Map(visible.filter((p) => p.sportId).map((p) => [p.sportId!, p])).values()].sort((a, b) => a.sportName!.localeCompare(b.sportName!, 'es'));
  /** Si ya se está viendo una de ese deporte, la siguiente. */
  const ofSport = (id: string) => { const all = visible.filter((p) => p.sportId === id); return all[(all.findIndex((p) => p.id === place?.id) + 1) % all.length].id; };
  const offer = next[center];

  return (
    <section ref={root} className={open ? 'immersive opened' : 'immersive'} aria-label="Mapa">
      <div className="map-intro">
        <h1>Explora el mapa</h1>
        <form action="/" className="map-center" inert={Boolean(open)}>
          <input type="hidden" name="vista" value="mapa" />
          <label className="sr-only" htmlFor="mapa-centro">Centro</label>
          <select id="mapa-centro" name="centro" key={center} defaultValue={center} onChange={(e) => go(mapUrl({ center: e.target.value }))}>
            <option value="">Todos los centros</option>
            {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <noscript><button className="map-go">Ver</button></noscript>
        </form>
        <p className={center && !visible.length ? 'map-empty' : 'sr-only'} role="status">
          {visible.length ? `${visible.length === 1 ? '1 instalación' : `${visible.length} instalaciones`} en el mapa` : center ? 'Este centro todavía no tiene instalaciones en el mapa. Mira sus actividades en la lista.' : ''}
        </p>
      </div>
      {sports.length > 0 && (
        <nav ref={row} className="map-sports" aria-label="Deportes">
          <a id="deporte-todos" href={mapUrl({ center })} aria-current={place ? undefined : 'true'} onClick={follow(mapUrl({ center }))}>Vista general</a>
          {sports.map((p) => {
            const url = mapUrl({ place: ofSport(p.sportId!), center });
            return <a key={p.sportId} id={`deporte-${p.sportId}`} href={url} aria-current={place?.sportId === p.sportId ? 'true' : undefined} onClick={follow(url)}><SportIcon icon={p.icon} /><span>{p.sportName}</span></a>;
          })}
        </nav>
      )}

      <div ref={photo} className="stage" tabIndex={0} role="group" aria-label="Foto del complejo. Con las flechas te mueves; con más y menos, te acercas o te alejas.">
        <div ref={world} className="world">
          {/* eslint-disable-next-line @next/next/no-img-element -- Se mueve y se amplía: next/image elegiría el tamaño equivocado. */}
          <img src={QUICK[first]} alt={ALT} width={1600} height={999} draggable={false} fetchPriority="high" />
          <div ref={layers} className="photos" />
          {['left', 'top', 'right', 'bottom'].map((side) => <i key={side} className={`edge ${side}`} />)}
        </div>
        <div className="map-shade" />
        <div ref={marks} className="pins">
          {groups.map((group) => {
            const [spot] = group, mine = group.map((s) => s.id);
            const x = group.reduce((sum, s) => sum + s.x, 0) / group.length, y = group.reduce((sum, s) => sum + s.y, 0) / group.length;
            const show = () => stage.current?.reveal(x, y);
            const url = mapUrl({ place: spot.id, center });
            return (
              <div key={mine.join()} className="pin" data-x={x} data-y={y} data-width={group.length > 1 ? 168 : spot.width} style={{ '--x': x, '--y': y, '--sport': spot.place.color } as CSSProperties}>
                {group.length > 1 ? (
                  <button id={`pin-${mine.join()}`} type="button" onFocus={show} onClick={(e) => { opener.current = e.currentTarget.id; setTogether(mine); }}>
                    <b className="pin-count" aria-hidden="true">{group.length}</b><b><span className="sr-only">{group.length} </span>instalaciones</b>
                  </button>
                ) : (
                  <a id={`pin-${spot.id}`} href={url} draggable={false} onFocus={show} onClick={follow(url)}>
                    <SportIcon icon={spot.place.icon} /><b>{spot.label}</b><small>{count(spot.place.events.length)}</small>
                  </a>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <article className="map-next" inert={Boolean(open)}>
        {offer ? (
          <>
            <p className="map-when">{offer.featured && <><b>Destacada</b><i /></>}<b>{offer.when}</b></p>
            <h2>{offer.name}</h2>
            <p className="map-line"><Icon name="pin" />{offer.centerName}</p>
            <p className="map-line"><Icon name="people" />{offer.spots}</p>
            <Link className="map-go" href={`/eventos/${offer.id}`}>{offer.action}<ArrowUpRight className="icon" aria-hidden="true" /></Link>
          </>
        ) : <><h2>No hay próximas actividades</h2><p className="map-line">{center ? 'Prueba con otro centro.' : 'Vuelve pronto: aquí verás la siguiente.'}</p></>}
      </article>

      <div className="map-lights" role="group" aria-label="Luz del mapa">
        {CHOICES.map(([value, label, Symbol]) => (
          <button key={value} type="button" aria-pressed={choiceOfLight === value} aria-label={label} title={value === 'auto' ? 'Automático: la luz que hay ahora en Madrid' : label} onClick={() => choose(value)}>
            <Symbol className="icon" aria-hidden="true" />{choiceOfLight === value && <span aria-hidden="true">{label}</span>}
          </button>
        ))}
      </div>
      <div className="map-tools">
        <ViewSwitch view="map" center={center} />
        <div className="map-zoom">
          <button type="button" aria-label="Acercar" onClick={() => stage.current?.zoom(1.4)}><Plus className="icon" aria-hidden="true" /></button>
          <button type="button" aria-label="Alejar" onClick={() => stage.current?.zoom(1 / 1.4)}><Minus className="icon" aria-hidden="true" /></button>
        </div>
      </div>
      <p className="map-note">La vista es una recreación. <Link href="/privacidad">Privacidad</Link></p>

      <aside ref={sheet} className="map-sheet" tabIndex={-1} inert={!open} aria-label={shown ? shown.length > 1 ? 'Instalaciones juntas' : shown[0].name : 'Instalación'}>
        {shown && (shown.length > 1 ? <Together places={shown} onClose={close} link={(id) => ({ href: mapUrl({ place: id, center }), onClick: follow(mapUrl({ place: id, center })) })} />
          : <PlaceSheet place={shown[0]} light={light} onClose={close} closeUrl={mapUrl({ center })} />)}
      </aside>
      <noscript><style>{'.map-lights, .map-zoom { display: none !important }'}</style></noscript>
    </section>
  );
}

/** Un encuadre en el que caben todas. */
function around(places: MapPlace[]) {
  const xs = places.map((p) => p.position.x), ys = places.map((p) => p.position.y);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
  return { x, y, frameX: x, frameY: y, frameSize: Math.min(1, Math.max(.3, (Math.max(...xs) - Math.min(...xs)) * 1.6)) };
}

/** La franja de foto que encabeza la ficha: la misma zona que enfoca la cámara. */
function strip({ position }: MapPlace, light: Light): CSSProperties {
  const box = frameBox(position), width = Math.min(box.width * .9, 1), height = width * SCENE_RATIO / 2.8;
  const at = (center: number, size: number) => `${Math.min(1, Math.max(0, (center - size / 2) / (1 - size || 1))) * 100}%`;
  return { backgroundImage: `url("${QUICK[light]}")`, backgroundSize: `${100 / width}% auto`, backgroundPosition: `${at(box.left + box.width / 2, width)} ${at(box.top + box.height / 2, height)}` };
}

function PlaceSheet({ place, light, closeUrl, onClose }: { place: MapPlace; light: Light; closeUrl: string; onClose: () => void }) {
  const rows = place.events.slice(0, MAX_ROWS);
  return (
    <>
      <div className="sheet-photo" style={strip(place, light)}>
        {place.sportName && <span className="sheet-sport" style={{ '--sport': place.color } as CSSProperties}><SportIcon icon={place.icon} />{place.sportName}</span>}
        <CloseButton href={closeUrl} onClose={onClose} />
      </div>
      <div className="sheet-body">
        <h2>{place.name}</h2>
        <p className="map-line"><Icon name="pin" />{place.centerName}</p>
        {place.hours && <p className="map-line"><Icon name="clock" />{place.hours}</p>}
        {place.closed && <p className="map-line closed"><Icon name="lock" />{place.closed}</p>}
        {place.description && <p>{place.description}</p>}
        {place.directions && <a className="map-go light" href={place.directions} target="_blank" rel="noreferrer"><Icon name="route" />Cómo llegar</a>}
        <h3>{rows.length ? 'Próximas actividades' : 'Todavía no hay actividades programadas'}</h3>
        {rows.length > 0 && <ul>{rows.map((e) => (
          <li key={e.id}><Link className="sheet-row" href={`/eventos/${e.id}`}><span><b>{e.name}</b>{e.when}</span><span className={e.open ? 'free' : undefined}>{e.spots}</span></Link></li>
        ))}</ul>}
        {place.events.length > rows.length && <p><Link href={finderUrl({ ...NO_FILTERS, center: place.centerId, sport: place.sportId ?? '' })}>Ver todas en la lista</Link></p>}
      </div>
    </>
  );
}

function Together({ places, link, onClose }: { places: MapPlace[]; link: (id: string) => { href: string; onClick: (e: MouseEvent) => void }; onClose: () => void }) {
  return (
    <>
      <div className="sheet-photo bare"><CloseButton href="/" onClose={onClose} /></div>
      <div className="sheet-body">
        <h2>{places.length} instalaciones juntas</h2>
        <ul>{places.map((p) => (
          <li key={p.id}><a className="sheet-row" {...link(p.id)}><span><b>{p.name}</b>{[p.sportName, p.centerName].filter(Boolean).join(' · ')}</span><span className="plain">{count(p.events.length)}</span></a></li>
        ))}</ul>
      </div>
    </>
  );
}

const CloseButton = ({ href, onClose }: { href: string; onClose: () => void }) => (
  <a className="sheet-close" href={href} role="button" aria-label="Cerrar" onClick={(e) => { if (plainClick(e)) { e.preventDefault(); onClose(); } }}
    onKeyDown={(e) => { if (e.key === ' ') { e.preventDefault(); onClose(); } }}><Icon name="close" /></a>
);
