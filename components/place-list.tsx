import Link from 'next/link';
import { SportBadge } from '@/components/sport-icon';
import { formatBrief } from '@/lib/event-options';
import type { PlaceRow } from '@/lib/places';
import { hoursText, KINDS, shortDayOf } from '@/lib/place-view';
import { NO_SPORT, type SportRow } from '@/lib/sport-options';

const state = (p: PlaceRow): [style: string, text: string] => (!p.active ? ['', 'Desactivada']
  : p.closedUntil ? ['cancelled', `Cerrada hasta el ${shortDayOf(p.closedUntil)}`] : p.shared ? ['', 'Se comparte'] : ['published', 'Abierta']);

/** Instalaciones agrupadas por centro. Quien organiza solo las consulta. */
export function PlaceList({ places, centers, sports, canManage }: { places: PlaceRow[]; centers: { id: string; name: string }[]; sports: SportRow[]; canManage: boolean }) {
  const groups = centers.map((c) => ({ ...c, places: places.filter((p) => p.centerId === c.id) })).filter((g) => g.places.length > 0);
  return (
    <>
      {groups.length === 0 && <p className="card">{canManage ? 'Todavía no hay instalaciones. Añade la primera y podrás elegirla al crear una actividad.' : 'Todavía no hay instalaciones en tus centros.'}</p>}
      {groups.map((g) => (
        <section key={g.id} className="place-group">
          <h2>{g.name}</h2>
          <table className="events places">
            <thead><tr><th scope="col">Instalación</th><th scope="col">Tipo</th><th scope="col">Caben</th><th scope="col">Próxima actividad</th><th scope="col">Estado</th>
              {canManage && <th scope="col"><span className="sr-only">Acciones</span></th>}</tr></thead>
            <tbody>
              {g.places.map((p) => {
                const sport = sports.find((s) => s.id === p.sportId);
                return (
                  <tr key={p.id}>
                    <td><span className="with-badge"><SportBadge look={sport ?? NO_SPORT} /><span>{p.name}{(sport || p.hours.length > 0) && <small>{[sport?.name, hoursText(p.hours)].filter(Boolean).join(' · ')}</small>}</span></span></td>
                    <td>{KINDS[p.kind]}</td>
                    <td>{p.capacity ? <><span className="mobile-only">Caben </span>{p.capacity}</> : <span className="muted">Sin indicar</span>}</td>
                    <td>{p.next ? `${p.next.name} · ${formatBrief.format(p.next.startsAt)}` : <span className="muted">Ninguna<span className="mobile-only"> actividad próxima</span></span>}</td>
                    <td><span className={`badge ${state(p)[0]}`}>{state(p)[1]}</span></td>
                    {canManage && <td><div className="row-actions"><Link className="button secondary neutral" href={`/panel/instalaciones/${p.id}`}>Editar<span className="sr-only"> {p.name}</span></Link></div></td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}
