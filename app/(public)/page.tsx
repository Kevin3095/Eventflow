import { ArrowUpRight } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import scene from '@/app/images/escena/tarde.webp';
import { ButtonWithIcon } from '@/components/button-with-icon';
import { EventCard } from '@/components/event-card';
import { EventPhoto } from '@/components/event-photo';
import { Finder, OnlyFree } from '@/components/finder';
import { Court, Icon } from '@/components/icon';
import { MapHome } from '@/components/map-home';
import { PlaceRows } from '@/components/place-rows';
import { ViewSwitch } from '@/components/view-switch';
import { activityMetadata, getActivity } from '@/lib/activity';
import { lightAt } from '@/lib/daylight';
import { formatLong } from '@/lib/event-options';
import { activityKey, finderUrl, isFiltered, LIST_URL, matches, nothingFound, PAGE, readFilters, readShown, wantsList, WHEN, type Filters, type Params } from '@/lib/finder';
import { writesMail } from '@/lib/mail';
import { listPublicPlaces, nextByCenter } from '@/lib/public-places';
import { groupSeries, listActiveCenters, listPublicEvents, type PublicEvent } from '@/lib/public-events';

/** La actividad que pide la dirección, si pide alguna. */
const wantedActivity = (params: Params) => (!wantsList(params) && typeof params.actividad === 'string' ? params.actividad : '');

export async function generateMetadata({ searchParams }: { searchParams: Promise<Params> }): Promise<Metadata> {
  const id = wantedActivity(await searchParams);
  return (id && await activityMetadata(id)) || { title: 'Próximas actividades' };
}

const STEPS = [
  ['Elige', 'Busca por deporte, centro o fecha y mira cuántas plazas quedan.'],
  ['Apúntate', 'Escribe tu nombre, tu correo y tu centro. Verás la confirmación al momento.'],
  ['Juega', 'Guarda la fecha en tu calendario. Si no puedes venir, libera tu plaza desde tu enlace privado.'],
];

const sportsOf = (events: PublicEvent[]) => [...new Map(events.filter((e) => e.sportId && e.availability !== 'cancelled')
  .map((e) => [e.sportId!, { id: e.sportId!, name: e.sportName! }])).values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));

function Cards({ events }: { events: ReturnType<typeof groupSeries> }) {
  return (
    <ul className="event-cards">{events.map((e) => (
      <li key={e.id} className={`event-card ${e.availability}`}><EventCard {...e} href={`/eventos/${e.id}`} /></li>
    ))}</ul>
  );
}

function Featured({ event }: { event: PublicEvent }) {
  const open = event.availability === 'open';
  return (
    <article className="event-featured">
      <div className={`featured-media ${event.category}`}>
        {event.photo ? <EventPhoto photo={event.photo} sizes="(min-width: 80rem) 40rem, (min-width: 56rem) 55vw, 100vw" /> : <Court />}
      </div>
      <div className="featured-text">
        <p><b>Destacada · {formatLong(event.startsAt)}</b></p>
        <h3><Link href={`/eventos/${event.id}`}>{event.name}</Link></h3>
        {event.description && <p className="featured-lead">{event.description}</p>}
        <p className="featured-place"><Icon name="pin" />{event.centerName}</p>
        <p><b>{event.spots <= 0 ? 'Completo' : `${event.spots === 1 ? '1 plaza libre' : `${event.spots} plazas libres`} de ${event.capacity}`}</b></p>
        <span className="button" aria-hidden="true">{open ? 'Ver y apuntarme' : 'Ver detalles'}</span>
      </div>
    </article>
  );
}

export default async function HomePage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const filters = readFilters(params);
  const shown = readShown(params);
  const filtered = isFiltered(filters);
  const [centers, all] = await Promise.all([listActiveCenters(), listPublicEvents()]);
  const now = new Date();
  const allPlaces = await listPublicPlaces(all);
  if (!wantsList(params)) {
    const wanted = wantedActivity(params), someoneElse = params.otra === '1';
    return <MapHome places={allPlaces} centers={centers} next={nextByCenter(all)} light={lightAt(now)}
      activity={wanted ? { key: activityKey(wanted, someoneElse), data: await getActivity(wanted, someoneElse) } : undefined} />;
  }

  const featured = filtered ? undefined : all.find((e) => e.featured);
  const found = groupSeries(all.filter((e) => e !== featured && !(featured?.seriesId && e.seriesId === featured.seriesId) && matches(e, filters, now)), all)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()); // Una serie va por la fecha que enseña.
  const sports = sportsOf(all);
  const sport = sports.find((s) => s.id === filters.sport);
  const center = centers.find((c) => c.id === filters.center);
  // Solo se ofrecen deportes que dan resultados con los demás filtros, y el elegido.
  const offered = new Set(sportsOf(all.filter((e) => matches(e, { ...filters, sport: '' }, now))).map((s) => s.id));
  const chips = sports.filter((s) => offered.has(s.id) || s === sport);
  const without = (change: Partial<Filters>) => finderUrl({ ...filters, ...change });
  const tags = ([
    [filters.text && `«${filters.text}»`, { text: '' }],
    [filters.sport && (sport?.name ?? 'Deporte'), { sport: '' }],
    [filters.center && (center?.name ?? 'Centro'), { center: '' }],
    [filters.when && WHEN[filters.when], { when: '' }],
    [filters.free && 'Con plazas libres', { free: false }],
  ] as [string | false, Partial<Filters>][]).filter(([label]) => label);

  const choices = (
    <div className="finder-row">
      {chips.length > 0 && (
        <nav className="chips wide-only" aria-label="Deporte">
          {[{ id: '', name: 'Todos' }, ...chips].map((s) => (
            <Link key={s.id} className="chip" href={without({ sport: s.id })} prefetch={false} aria-current={filters.sport === s.id ? 'true' : undefined}>{s.name}</Link>
          ))}
        </nav>
      )}
      <OnlyFree filters={filters} />
    </div>
  );
  // Una instalación no tiene texto, fecha ni plazas que buscar.
  const places = filters.text || filters.when || filters.free ? [] : allPlaces.filter((p) => (!filters.sport || p.sportId === filters.sport) && (!filters.center || p.centerId === filters.center));
  const installations = places.length > 0 && (
    <section className="wrap section compact" id="instalaciones">
      <h2>Instalaciones</h2>
      <PlaceRows places={places} />
    </section>
  );
  const more = found.length > shown && (
    <Link className="button secondary more" href={finderUrl(filters, shown + PAGE)} scroll={false} prefetch={false}>Ver más</Link>
  );

  return (
    <>
      {filtered ? (
        <section className="hero results"><div className="wrap"><h1>Actividades</h1><ViewSwitch view="list" center={filters.center} /></div></section>
      ) : (
        <section className="hero home">
          <div className="hero-text">
            <h1>Sal del trabajo. <br />Entra en juego.</h1>
            <p>Actividades cerca de tu centro. Apúntate con tu correo, sin crear una cuenta.</p>
            <ViewSwitch view="list" center="" />
          </div>
          <div className="hero-media">
            <Image src={scene} alt="" fill sizes="100vw" loading="eager" fetchPriority="high" />
          </div>
        </section>
      )}
      <div className="wrap">
        <Finder filters={filters} centers={centers} sports={sports} items={all.filter((e) => matches(e, { ...filters, sport: '', center: '', when: '', free: false }, now))
          .map(({ sportId, centerId, startsAt, endsAt, spots, availability, seriesId }) => ({ sportId, centerId, startsAt, endsAt, spots, availability, seriesId }))} />
      </div>
      {filtered ? (
        <>
        <section className="wrap section compact" id="actividades">
          {choices}
          <div className="found">
            {found.length > 0 && <h2><span role="status">{found.length === 1 ? '1 actividad' : `${found.length} actividades`}</span></h2>}
            {tags.map(([label, change]) => (
              <Link key={label as string} className="tag" href={without(change)} prefetch={false}>
                <span className="sr-only">Quitar filtro: </span>{label}<Icon name="close" />
              </Link>
            ))}
            {found.length > 0 && <Link className="clear" href={LIST_URL}>Quitar filtros</Link>}
          </div>
          {found.length > 0 ? <><Cards events={found.slice(0, shown)} />{more}</> : (
            <>
              <div className="nothing" role="status">
                <h2>{nothingFound(filters, sport?.name, center?.name)}</h2>
                <p>Prueba con {filters.when ? 'otra fecha' : 'otra búsqueda'} o mira todo lo que viene.</p>
                <Link className="button" href={LIST_URL}>Quitar filtros</Link>
              </div>
              {all.length > 0 && <><h2>Lo próximo</h2><Cards events={groupSeries(all.filter((e) => e.availability !== 'cancelled'), all).slice(0, 3)} /></>}
            </>
          )}
        </section>
        {installations}
        </>
      ) : (
        <>
          <section className="wrap section" id="actividades">
            <h2>Próximas actividades</h2>
            {all.length === 0 ? <p className="card">No hay próximas actividades por ahora.</p> : (
              <>
                {choices}
                {featured && <Featured event={featured} />}
                {found.length > 0 && <Cards events={found.slice(0, shown)} />}
                {more}
              </>
            )}
          </section>
          {installations}
          {writesMail() && centers.length > 0 && (
            <section className="wrap section join-notices">
              <div>
                <h2>Que no se te pase ninguna</h2>
                <p>Te escribimos cuando haya una actividad nueva en tu centro. No hace falta que te apuntes a nada.</p>
                <ButtonWithIcon text="Quiero avisos" icon={ArrowUpRight} href="/avisos" />
              </div>
            </section>
          )}
          <section className="steps" id="como-funciona">
            <div className="wrap section">
              <h2>Cómo funciona</h2>
              <ol>
                {STEPS.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}
              </ol>
            </div>
          </section>
        </>
      )}
    </>
  );
}
