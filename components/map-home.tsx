'use client';

import { ArrowUpRight, Clock, Minus, Moon, Plus, Sun, Sunset } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { Icon } from '@/components/icon';
import { SportIcon } from '@/components/sport-icon';
import { ActivitySheet, count, plainClick, PlaceSheet, Together, type MapLink } from '@/components/map-sheets';
import { ViewSwitch } from '@/components/view-switch';
import type { Activity } from '@/lib/activity';
import { lightAt, LIGHTS, type Light } from '@/lib/daylight';
import { activityKey, mapUrl } from '@/lib/finder';
import type { MapEvent, MapPlace } from '@/lib/public-places';
import { CLOSE_UPS, FULL, QUICK } from '@/lib/scene-photos';
import { groupSpots, Stage } from '@/lib/stage';

type Props = {
  places: MapPlace[]; centers: { id: string; name: string }[];
  /** La actividad que se ofrece en cada centro; con la clave vacía, en todos. */
  next: Record<string, MapEvent>;
  /** La luz que hay ahora en Madrid, para que la primera foto ya sea la buena. */
  light: Light;
  /** La actividad abierta, si se ha llegado por su enlace o se acaba de actualizar. Los datos son nulos si no es pública. */
  activity?: { key: string; data: Activity | null };
};
/** Lo que enseña la ficha: una instalación, varias muy juntas o una actividad. */
type View = { key: string; places: MapPlace[]; activity?: { id: string; someoneElse: boolean; form: boolean } };
type Choice = Light | 'auto';
const CHOICES = [['auto', 'Automático', Clock], ['dia', 'Día', Sun], ['tarde', 'Atardecer', Sunset], ['noche', 'Noche', Moon]] as const;
const SAVED = 'eventflow:luz';
const ALT = 'Vista aérea recreada de un complejo deportivo de Madrid, con pistas de pádel, un campo de fútbol 7 y pistas de vóley playa. Al fondo, las Cuatro Torres.';
const useBrowserLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const savedChoice = (): Choice => {
  try { const value = localStorage.getItem(SAVED) as Light; return LIGHTS.includes(value) ? value : 'auto'; } catch { return 'auto'; }
};

/** La portada: la foto del complejo a pantalla completa. Lo abierto vive en la dirección, así que Atrás lo cierra y se puede compartir. */
export function MapHome({ places, centers, next, light: madrid, activity: sent }: Props) {
  const params = useSearchParams();
  const center = centers.find((c) => c.id === params.get('centro'))?.id ?? '';
  const visible = useMemo(() => places.filter((p) => !center || p.centerId === center), [places, center]);
  const place = visible.find((p) => p.id === params.get('instalacion'));
  const [together, setTogether] = useState<string[] | null>(null);

  // ---- Actividades: lo que no viene con la página se pide al abrirlas, y lo último que llega manda.
  const activityId = params.get('actividad') ?? '', someoneElse = params.get('otra') === '1', form = params.get('paso') === 'inscripcion';
  const wanted = activityId && activityKey(activityId, someoneElse);
  const [loaded, setLoaded] = useState<Record<string, Activity | 'failed' | null | undefined>>(sent ? { [sent.key]: sent.data } : {});
  const [received, setReceived] = useState(sent);
  if (sent !== received) { setReceived(sent); if (sent) setLoaded({ ...loaded, [sent.key]: sent.data }); }
  const asked = useRef(new Set<string>());
  const load = (id: string, other = false) => {
    const key = activityKey(id, other);
    if (asked.current.has(key)) return;
    asked.current.add(key);
    fetch(`/eventos/${encodeURIComponent(id)}/ficha${other ? '?otra=1' : ''}`, { cache: 'no-store' })
      .then((r) => { if (!r.ok && r.status !== 404) throw new Error(String(r.status)); return r.json() as Promise<Activity | null>; })
      .then((data) => setLoaded((all) => ({ ...all, [key]: data })), () => setLoaded((all) => (all[key] ? all : { ...all, [key]: 'failed' })))
      .finally(() => asked.current.delete(key));
  };
  const handled = useRef(sent?.key ?? '');
  useEffect(() => {
    // La que acaba de llegar con la página no se vuelve a pedir; las demás, siempre: las plazas cambian.
    if (wanted === handled.current) return;
    handled.current = wanted;
    if (wanted) load(activityId, someoneElse);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);
  const known = (key: string) => { const data = loaded[key]; return data && data !== 'failed' ? data : undefined; };
  const activityPlace = activityId ? places.find((p) => p.events.some((e) => e.id === activityId)) ?? places.find((p) => p.id === known(wanted)?.placeId) : undefined;
  /** Confirmada en esta visita: su ficha ya se puede cerrar sin perder nada. */
  const [done, setDone] = useState('');
  const [again, setAgain] = useState(0);

  const current = activityPlace ?? place;
  const choice = place || activityId ? [] : visible.filter((p) => together?.includes(p.id));
  const open: View | null = activityId ? { key: `actividad-${wanted}`, places: activityPlace ? [activityPlace] : [], activity: { id: activityId, someoneElse, form } }
    : place ? { key: place.id, places: [place] } : choice.length ? { key: choice.map((p) => p.id).join(), places: choice } : null;
  const openKey = open?.key ?? '';
  // La ficha conserva lo que enseñaba mientras se aparta.
  const [last, setLast] = useState(open);
  if (open && (open.key !== last?.key || open.activity?.form !== last.activity?.form || open.places[0] !== last.places[0])) {
    setLast(open);
    if (open.key !== last?.key) setDone(''); // La confirmación se va con su ficha.
  }
  const shown = open ?? last;
  const writing = Boolean(activityId) && form && done !== openKey;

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
  const close = () => { if (place || activityId) go(mapUrl({ center })); else setTogether(null); };
  const link = (url: string): MapLink => ({ href: url, onClick: follow(url) });
  /** Al acercar el puntero ya se va pidiendo. */
  const toActivity = (id: string): MapLink => ({ ...link(mapUrl({ activity: id, center })), onPointerEnter: () => { if (!known(id)) load(id); } });
  // Con el formulario a medias, tocar el mapa o pulsar Escape no lo cierra.
  useBrowserLayout(() => { latest.current.spots = spots; latest.current.tap = () => { if (open && !writing) close(); }; });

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
  const target = current?.position ?? (open?.places.length ? around(open.places) : null);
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

  const stepKey = openKey && form ? `${openKey}-paso` : openKey;
  // ---- Foco: a la ficha al abrirla, y al cerrarla a donde se estaba.
  const before = useRef(stepKey), pinOf = useRef('');
  useEffect(() => {
    if (openKey) pinOf.current = open!.places.map((p) => p.id).join();
    if (before.current === stepKey) return;
    before.current = stepKey;
    if (openKey) { sheet.current!.scrollTop = 0; sheet.current!.focus({ preventScroll: true }); return; }
    const active = document.activeElement;
    if (active && active !== document.body && !sheet.current?.contains(active)) return;
    (document.getElementById(opener.current) ?? document.getElementById(`pin-${pinOf.current}`) ?? photo.current)?.focus({ preventScroll: true });
  }, [openKey]);
  useEffect(() => {
    if (!openKey) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) latest.current.tap(); };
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
  const ofSport = (id: string) => { const all = visible.filter((p) => p.sportId === id); return all[(all.findIndex((p) => p.id === current?.id) + 1) % all.length].id; };
  const offer = next[center];

  const shownKey = shown?.activity ? activityKey(shown.activity.id, shown.activity.someoneElse) : '';
  const details = known(shownKey);
  const brief = shown?.activity && [...places.flatMap((p) => p.events), ...Object.values(next)].find((e) => e.id === shown.activity!.id);
  const look = shown?.places[0] ?? places.find((p) => p.sportId && p.sportId === details?.sportId);
  const otherUrl = shown?.activity ? mapUrl({ activity: shown.activity.id, someoneElse: true, form: true, center }) : '';
  const name = !shown ? 'Ficha' : shown.activity ? details?.name ?? brief?.name ?? 'Actividad' : shown.places.length > 1 ? 'Instalaciones juntas' : shown.places[0].name;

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
          <a id="deporte-todos" href={mapUrl({ center })} aria-current={current || activityId ? undefined : 'true'} onClick={follow(mapUrl({ center }))}>Vista general</a>
          {sports.map((p) => {
            const url = mapUrl({ place: ofSport(p.sportId!), center });
            return <a key={p.sportId} id={`deporte-${p.sportId}`} href={url} aria-current={current?.sportId === p.sportId ? 'true' : undefined} onClick={follow(url)}><SportIcon icon={p.icon} /><span>{p.sportName}</span></a>;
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
            <a id="proxima" className="map-go" {...toActivity(offer.id)}>{offer.action}<ArrowUpRight className="icon" aria-hidden="true" /></a>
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

      <aside ref={sheet} className={shown?.activity?.form ? 'map-sheet writing' : 'map-sheet'} tabIndex={-1} inert={!open} aria-label={name}>
        {shown?.activity ? <ActivitySheet key={`${shown.key}-${again}`} id={shown.activity.id} activity={loaded[shownKey]} brief={brief} place={shown.places[0]} look={look} light={light}
          form={shown.activity.form} done={done === shown.key} onClose={close} onDone={() => { setDone(shown.key); sheet.current!.scrollTop = 0; }} onRetry={() => { setLoaded({ ...loaded, [shownKey]: undefined }); load(shown.activity!.id, shown.activity!.someoneElse); }}
          links={{
            map: link(mapUrl({ center })), up: shown.places[0] ? link(mapUrl({ place: shown.places[0].id, center })) : null,
            info: link(mapUrl({ activity: shown.activity.id, someoneElse: shown.activity.someoneElse, center })), form: link(mapUrl({ activity: shown.activity.id, someoneElse: shown.activity.someoneElse, form: true, center })),
            other: { href: otherUrl, onClick: (e) => { if (!plainClick(e)) return; if (done === shown.key) { setDone(''); setAgain(again + 1); } follow(otherUrl)(e); } },
          }} />
          : shown && (shown.places.length > 1 ? <Together places={shown.places} onClose={close} link={(id) => link(mapUrl({ place: id, center }))} />
            : <PlaceSheet place={shown.places[0]} light={light} onClose={close} closeUrl={mapUrl({ center })} link={toActivity} />)}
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
