'use client';

import { useState, useTransition } from 'react';
import { deletePlace, savePlace, setPlaceActive, type PlaceErrors } from '@/app/panel/instalaciones/actions';
import { Dialog } from '@/components/dialog';
import { Icon } from '@/components/icon';
import { PlaceCheck } from '@/components/place-check';
import { formatBrief } from '@/lib/event-options';
import type { PlaceRow } from '@/lib/places';
import { KINDS, shortDayOf } from '@/lib/place-view';

type Option = { id: string; name: string };

function PlaceForm({ place, centers, centerId, onClose, onDone }: {
  place?: PlaceRow; centers: Option[]; centerId?: string; onClose: () => void; onDone: (text: string) => void;
}) {
  const [errors, setErrors] = useState<PlaceErrors>({});
  const [map, setMap] = useState(place?.mapPlace ?? '');
  const [asking, setAsking] = useState<'off' | 'delete' | null>(null);
  const [pending, startTransition] = useTransition();
  const attrs = (name: keyof PlaceErrors, hint?: string) => ({
    id: `place-${name}`, name, 'aria-invalid': errors[name] ? true : undefined, 'aria-describedby': errors[name] ? `place-${name}-error` : hint,
  });
  const error = (name: keyof PlaceErrors) => errors[name] && <p className="field-error" id={`place-${name}-error`} role="alert">{errors[name]}</p>;
  const run = (action: () => Promise<string | null>, text: string) => startTransition(async () => {
    const message = await action();
    if (message) { setErrors({ form: message }); setAsking(null); } else onDone(text);
  });

  if (place && asking) {
    return (
      <Dialog key="ask" title={asking === 'off' ? `¿Desactivar ${place.name}?` : `¿Eliminar ${place.name}?`} onClose={onClose}>
        <p>{asking === 'delete' ? 'No se ha usado en ninguna actividad. Se borrará con sus cierres y reservas.'
          : `No se podrá elegir en actividades nuevas. ${place.upcoming ? 'Las que ya tiene siguen en pie.' : 'Puedes volver a activarla.'}`}</p>
        <button className="button destructive solid" type="button" disabled={pending}
          onClick={() => run(() => (asking === 'off' ? setPlaceActive(place.id, false) : deletePlace(place.id)), asking === 'off' ? `${place.name} está desactivada.` : `${place.name} se ha eliminado.`)}>
          {asking === 'off' ? 'Sí, desactivar' : 'Sí, eliminar'}</button>
        <button className="button secondary" type="button" autoFocus onClick={() => setAsking(null)}>No, volver</button>
      </Dialog>
    );
  }
  return (
    <Dialog key="form" title={place ? 'Editar instalación' : 'Añadir instalación'} onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(async () => {
          const found = await savePlace(place?.id ?? null, data);
          if (found) setErrors(found); else onDone(place ? 'Instalación guardada.' : 'Instalación añadida.');
        });
      }}>
        <div className="field">
          <label htmlFor="place-name">Nombre</label>
          <input {...attrs('name')} required maxLength={120} autoComplete="off" autoFocus defaultValue={place?.name} />
          {error('name')}
        </div>
        <div className="field">
          <label htmlFor="place-kind">Tipo</label>
          <select {...attrs('kind')} defaultValue={place?.kind ?? 'pista'}>{Object.entries(KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          {error('kind')}
        </div>
        {!place && (
          <div className="field">
            <label htmlFor="place-centerId">Centro</label>
            <select {...attrs('centerId')} required defaultValue={centerId ?? ''}>
              <option value="" disabled>Elige un centro</option>
              {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {error('centerId')}
          </div>
        )}
        <div className="field">
          <label htmlFor="place-capacity">Cuántas personas caben (opcional)</label>
          <input {...attrs('capacity')} type="number" min={1} max={99999} inputMode="numeric" defaultValue={place?.capacity ?? ''} />
          {error('capacity')}
        </div>
        <div className="field">
          <label htmlFor="place-mapPlace">Dirección o enlace de Google Maps (opcional)</label>
          <input {...attrs('mapPlace', 'place-map-hint')} maxLength={1000} value={map} onChange={(e) => setMap(e.target.value)} />
          {error('mapPlace') || <p className="hint" id="place-map-hint">Así el botón «Cómo llegar» funciona en todas sus actividades.</p>}
          {!errors.mapPlace && <PlaceCheck place={map} saved={place} />}
        </div>
        <label className="check">
          <input type="checkbox" name="shared" value="1" defaultChecked={place?.shared} />
          <span><b>Caben varias actividades a la vez</b><small>Por ejemplo, un pabellón con varias pistas. Entonces solo se avisa si coinciden.</small></span>
        </label>
        {errors.form && <p className="notice error" role="alert">{errors.form}</p>}
        <button className="button" disabled={pending}>Guardar</button>
        <button className="button secondary neutral" type="button" onClick={onClose}>No guardar</button>
        {place && (
          <div className="place-more">
            {place.active ? <button className="text-button" type="button" onClick={() => setAsking('off')}>Desactivar</button>
              : <button className="text-button" type="button" disabled={pending} onClick={() => run(() => setPlaceActive(place.id, true), `${place.name} está activa.`)}>Volver a activar</button>}
            {place.unused && <button className="text-button" type="button" onClick={() => setAsking('delete')}>Eliminar</button>}
          </div>
        )}
      </form>
    </Dialog>
  );
}

const state = (p: PlaceRow): [style: string, text: string] => (!p.active ? ['', 'Desactivada']
  : p.closedUntil ? ['cancelled', `Cerrada hasta el ${shortDayOf(p.closedUntil)}`] : p.shared ? ['', 'Se comparte'] : ['published', 'Abierta']);

/** Instalaciones agrupadas por centro. Quien organiza solo las consulta. */
export function PlaceList({ places, centers, canManage }: { places: PlaceRow[]; centers: Option[]; canManage: boolean }) {
  const [open, setOpen] = useState<{ place?: PlaceRow } | null>(null);
  const [notice, setNotice] = useState('');
  const groups = centers.map((c) => ({ ...c, places: places.filter((p) => p.centerId === c.id) })).filter((g) => g.places.length > 0);
  const show = (place?: PlaceRow) => { setNotice(''); setOpen({ place }); };
  const add = canManage && <button className="button place-add" type="button" onClick={() => show()}><Icon name="plus" />Añadir instalación</button>;
  return (
    <>
      {add}
      <div aria-live="polite">{notice && <p className="notice ok">{notice}</p>}</div>
      {groups.length === 0 && <p className="card">{canManage ? 'Todavía no hay instalaciones. Añade la primera y podrás elegirla al crear una actividad.' : 'Todavía no hay instalaciones en tus centros.'}</p>}
      {groups.map((g) => (
        <section key={g.id} className="place-group">
          <h2>{g.name}</h2>
          <table className="events places">
            <thead><tr><th scope="col">Instalación</th><th scope="col">Tipo</th><th scope="col">Caben</th><th scope="col">Próxima actividad</th><th scope="col">Estado</th>
              {canManage && <th scope="col"><span className="sr-only">Acciones</span></th>}</tr></thead>
            <tbody>
              {g.places.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{KINDS[p.kind]}</td>
                  <td>{p.capacity ? <><span className="mobile-only">Caben </span>{p.capacity}</> : <span className="muted">Sin indicar</span>}</td>
                  <td>{p.next ? `${p.next.name} · ${formatBrief.format(p.next.startsAt)}` : <span className="muted">Ninguna<span className="mobile-only"> actividad próxima</span></span>}</td>
                  <td><span className={`badge ${state(p)[0]}`}>{state(p)[1]}</span></td>
                  {canManage && <td><div className="row-actions"><button className="button secondary neutral" type="button" onClick={() => show(p)}>Editar<span className="sr-only"> {p.name}</span></button></div></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      {open && <PlaceForm place={open.place} centers={centers} centerId={centers.length === 1 ? centers[0].id : undefined} onClose={() => setOpen(null)}
        onDone={(text) => { setOpen(null); setNotice(text); }} />}
    </>
  );
}
