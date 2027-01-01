'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition, type ReactNode } from 'react';
import { deletePlace, savePlace, setPlaceActive, type PlaceErrors } from '@/app/panel/instalaciones/actions';
import { Dialog } from '@/components/dialog';
import { PhotoField } from '@/components/photo-field';
import { PlaceCheck } from '@/components/place-check';
import { FramePreview, SceneMap, type Mark } from '@/components/scene-map';
import type { Photo } from '@/lib/photo-options';
import type { PlaceRow } from '@/lib/places';
import { KINDS, MAX_PLACE_PHOTOS, WEEKDAYS, type Hours, type Kind } from '@/lib/place-view';
import { FRAME, type Position } from '@/lib/scene';
import { NO_SPORT, type SportRow } from '@/lib/sport-options';

type Props = {
  place?: PlaceRow; photos: Photo[]; sports: SportRow[]; centers: { id: string; name: string }[]; others: Mark[];
  /** Deporte recién creado, al venir de añadirlo. */
  sportId?: string;
};
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Crear o cambiar una instalación: sus datos y su sitio en la foto. */
export function PlaceEditor({ place, photos: saved, sports, centers, others, sportId }: Props) {
  const router = useRouter();
  const [errors, setErrors] = useState<PlaceErrors>({});
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState<'off' | 'delete' | null>(null);
  const [name, setName] = useState(place?.name ?? '');
  const [sport, setSport] = useState(place?.sportId ?? sportId ?? '');
  const look = sports.find((s) => s.id === sport) ?? null;
  const [kind, setKind] = useState<Kind>(place?.kind ?? look?.placeKind ?? 'pista');
  const [map, setMap] = useState(place?.mapPlace ?? '');
  const [position, setPosition] = useState<Position | null>(place?.position ?? null);
  const [hours, setHours] = useState<Hours[]>(place?.hours ?? []);
  const [photos, setPhotos] = useState(() => saved.map((photo, key) => ({ key, photo: photo as Photo | null })));
  const nextKey = useRef(saved.length + 1);
  const [uploading, setUploading] = useState(false);

  const attrs = (field: keyof PlaceErrors, hint?: string) => ({
    id: `place-${field}`, name: field, 'aria-invalid': errors[field] ? true : undefined, 'aria-describedby': errors[field] ? `place-${field}-error` : hint,
  });
  const error = (field: keyof PlaceErrors) => errors[field] && <p className="field-error" id={`place-${field}-error`} role="alert">{errors[field]}</p>;
  const field = (id: keyof PlaceErrors, label: string, control: ReactNode) => <div className="field"><label htmlFor={`place-${id}`}>{label}</label>{control}{error(id)}</div>;
  const run = (action: () => Promise<string | null>, done: string) => startTransition(async () => {
    const message = await action();
    setAsking(null);
    if (message) setErrors({ form: message }); else router.push(`/panel/instalaciones?aviso=${done}`);
  });
  const pick = (x: number, y: number) => setPosition((p) => ({ x, y, frameX: x, frameY: y, frameSize: p?.frameSize ?? FRAME.start }));
  const openDay = (weekday: number, open: boolean) => setHours((all) => {
    if (!open) return all.filter((h) => h.weekday !== weekday);
    // Como el último día anterior que abre, que es lo habitual.
    const like = all.findLast((h) => h.weekday < weekday) ?? all[0] ?? { opens: '09:00', closes: '21:00' };
    return [...all, { ...like, weekday }].sort((a, b) => a.weekday - b.weekday);
  });
  const setTime = (weekday: number, part: 'opens' | 'closes', value: string) =>
    setHours((all) => all.map((h) => (h.weekday === weekday ? { ...h, [part]: part === 'closes' && value === '00:00' ? '24:00' : value } : h)));
  // Siempre hay un hueco libre para añadir la siguiente.
  const fields = photos.length < MAX_PLACE_PHOTOS ? [...photos, { key: nextKey.current, photo: null }] : photos;
  const changePhoto = (key: number, photo: Photo | null) => {
    if (!photo) setPhotos((all) => all.filter((p) => p.key !== key));
    else if (photos.some((p) => p.key === key)) setPhotos((all) => all.map((p) => (p.key === key ? { key, photo } : p)));
    else { nextKey.current = key + 1; setPhotos((all) => [...all, { key, photo }]); }
  };
  const marks: Mark[] = position ? [...others, { ...(look ?? NO_SPORT), id: 'own', name: name.trim() || 'Esta instalación', x: position.x, y: position.y, current: true }] : others;
  const slider = (key: keyof Position, label: string, min = 0, max = 1) => position && (
    <div className="field">
      <label htmlFor={`position-${key}`}>{label}</label>
      <input id={`position-${key}`} type="range" min={min * 100} max={max * 100} step={.5} value={position[key] * 100}
        onChange={(e) => {
          const value = Number(e.target.value) / 100;
          // Mover el marcador lleva consigo lo que enfoca la cámara.
          setPosition({ ...position, [key]: value, ...(key === 'x' && { frameX: value }), ...(key === 'y' && { frameY: value }) });
        }} />
    </div>
  );

  return (
    <>
      <form className="place-editor" onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(async () => { const found = await savePlace(place?.id ?? null, data); if (found) setErrors(found); });
      }}>
        <section className="card stack">
          <h2>Qué es</h2>
          {field('name', 'Nombre', <input {...attrs('name')} required maxLength={120} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />)}
          <div className="columns">
            {field('sportId', 'Deporte principal', (
              <select {...attrs('sportId')} value={sport} onChange={(e) => {
                setSport(e.target.value);
                const next = sports.find((s) => s.id === e.target.value);
                if (!place && next) setKind(next.placeKind);
              }}>
                <option value="">Ninguno en concreto</option>
                {sports.map((s) => <option key={s.id} value={s.id}>{s.name}{!s.active && ' (desactivado)'}</option>)}
              </select>
            ))}
            {field('kind', 'Tipo', <select {...attrs('kind')} value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{Object.entries(KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>)}
          </div>
          {!place && field('centerId', 'Centro', (
            <select {...attrs('centerId')} required defaultValue={centers.length === 1 ? centers[0].id : ''}>
              <option value="" disabled>Elige un centro</option>
              {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          ))}
          {field('description', 'Descripción (opcional)', <textarea {...attrs('description')} rows={3} maxLength={1000} defaultValue={place?.description} />)}
        </section>

        <section className="card stack place-position">
          <div>
            <h2>Dónde está en la foto</h2>
            <p className="hint">{position ? 'Pulsa otro punto para cambiarla de sitio. El recuadro es lo que enfocará la cámara.' : 'Pulsa la foto donde está la instalación. Puedes dejarlo para después.'}</p>
          </div>
          <SceneMap marks={marks} frame={position} onPick={pick} />
          {error('position')}
          {position ? (
            <>
              <details>
                <summary>Ajustar con precisión</summary>
                <div className="columns">{slider('x', 'Marcador: izquierda o derecha')}{slider('y', 'Marcador: arriba o abajo')}{slider('frameX', 'Cámara: izquierda o derecha')}{slider('frameY', 'Cámara: arriba o abajo')}</div>
              </details>
              <div className="frame-row">
                <div className="stack">
                  {slider('frameSize', 'Cuánto se ve al acercarse', FRAME.min, FRAME.max)}
                  <button className="text-button" type="button" onClick={() => setPosition(null)}>Quitar de la foto</button>
                </div>
                <figure><FramePreview frame={position} /><figcaption>Así se acercará la cámara</figcaption></figure>
              </div>
            </>
          ) : <button className="button secondary neutral" type="button" onClick={() => pick(.5, .5)}>Colocar en el centro y ajustar</button>}
          <input type="hidden" name="position" value={position ? JSON.stringify(position) : ''} />
        </section>

        <div className="stack">
          <section className="card stack">
            <fieldset className="hours" aria-describedby={errors.hours ? 'place-hours-error' : 'place-hours-hint'}>
              <legend>Horario habitual (opcional)</legend>
              <p className="hint" id="place-hours-hint">Marca los días que abre. Una actividad fuera de este horario avisa, pero se puede crear.</p>
              {WEEKDAYS.map((day, i) => {
                const own = hours.find((h) => h.weekday === i + 1);
                return (
                  <div key={day}>
                    <label className="check"><input type="checkbox" checked={Boolean(own)} onChange={(e) => openDay(i + 1, e.target.checked)} />{capital(day)}</label>
                    {own ? <span><input type="time" required aria-label={`${capital(day)}, abre a las`} value={own.opens} onChange={(e) => setTime(i + 1, 'opens', e.target.value)} /> a <input
                      type="time" required aria-label={`${capital(day)}, cierra a las`} value={own.closes === '24:00' ? '00:00' : own.closes} onChange={(e) => setTime(i + 1, 'closes', e.target.value)} /></span>
                      : <span className="muted">{hours.length ? 'Cerrada' : 'Sin indicar'}</span>}
                  </div>
                );
              })}
            </fieldset>
            {error('hours')}
            <input type="hidden" name="hours" value={JSON.stringify(hours)} />
          </section>
          <section className="card stack">
            <h2>Uso y dirección</h2>
            {field('capacity', 'Cuántas personas caben (opcional)', <input {...attrs('capacity')} type="number" min={1} max={99999} inputMode="numeric" defaultValue={place?.capacity ?? ''} />)}
            <label className="check">
              <input type="checkbox" name="shared" value="1" defaultChecked={place?.shared} />
              <span><b>Caben varias actividades a la vez</b><small>Por ejemplo, un pabellón con varias pistas. Entonces solo se avisa si coinciden.</small></span>
            </label>
            <div className="field">
              <label htmlFor="place-mapPlace">Dirección o enlace de Google Maps (opcional)</label>
              <input {...attrs('mapPlace', 'place-map-hint')} maxLength={1000} value={map} onChange={(e) => setMap(e.target.value)} />
              {error('mapPlace') || <p className="hint" id="place-map-hint">Así el botón «Cómo llegar» funciona en todas sus actividades.</p>}
              {!errors.mapPlace && <PlaceCheck place={map} saved={place} />}
            </div>
          </section>
          {fields.map(({ key, photo }, i) => (
            <section className="card stack" key={key}>
              <PhotoField id={`photo-${key}`} title={photo ? `Foto ${i + 1}` : photos.length ? 'Otra foto (opcional)' : 'Foto (opcional)'} photo={photo} onChange={(next) => changePhoto(key, next)} busy={uploading} onBusy={setUploading}>
                <div className="field">
                  <label htmlFor={`photo-${key}-alt`}>Describe la foto</label>
                  <input id={`photo-${key}-alt`} required maxLength={300} value={photo?.alt ?? ''} onChange={(e) => changePhoto(key, photo && { ...photo, alt: e.target.value })} />
                  <p className="hint">La oirán las personas que no pueden verla.</p>
                </div>
              </PhotoField>
            </section>
          ))}
          {error('photos')}
          <input type="hidden" name="photos" value={JSON.stringify(photos.map((p) => p.photo))} />
          <div aria-live="polite">
            {!pending && errors.form && <p className="notice error">{errors.form}</p>}
            {!pending && !errors.form && Object.keys(errors).length > 0 && <p className="notice error">Revisa los campos marcados.</p>}
          </div>
          <div className="form-end">
            <button className="button" disabled={pending || uploading}>Guardar</button>
            <Link className="button secondary neutral" href="/panel/instalaciones">No guardar</Link>
          </div>
          {place && (
            <div className="place-more">
              {place.active ? <button className="text-button" type="button" onClick={() => setAsking('off')}>Desactivar</button>
                : <button className="text-button" type="button" disabled={pending} onClick={() => run(() => setPlaceActive(place.id, true), 'activada')}>Volver a activar</button>}
              {place.unused && <button className="text-button" type="button" onClick={() => setAsking('delete')}>Eliminar</button>}
            </div>
          )}
        </div>
      </form>
      {place && asking && (
        <Dialog title={asking === 'off' ? `¿Desactivar ${place.name}?` : `¿Eliminar ${place.name}?`} onClose={() => setAsking(null)}>
          <p>{asking === 'delete' ? 'No se ha usado en ninguna actividad. Se borrará con su horario, sus fotos, sus cierres y sus reservas.'
            : `No se podrá elegir en actividades nuevas. ${place.upcoming ? 'Las que ya tiene siguen en pie.' : 'Puedes volver a activarla.'}`}</p>
          <button className="button destructive solid" type="button" disabled={pending}
            onClick={() => (asking === 'off' ? run(() => setPlaceActive(place.id, false), 'desactivada') : run(() => deletePlace(place.id), 'eliminada'))}>
            {asking === 'off' ? 'Sí, desactivar' : 'Sí, eliminar'}</button>
          <button className="button secondary" type="button" data-first onClick={() => setAsking(null)}>No, volver</button>
        </Dialog>
      )}
    </>
  );
}
