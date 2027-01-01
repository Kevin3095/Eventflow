'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type CSSProperties } from 'react';
import { saveSport, setSportActive, type SportErrors } from '@/app/panel/deportes/actions';
import { Icon } from '@/components/icon';
import { PhotoField } from '@/components/photo-field';
import { SportBadge, SportIcon } from '@/components/sport-icon';
import { KINDS } from '@/lib/place-view';
import { SPORT_COLORS, SPORT_ICONS, type SportRow } from '@/lib/sport-options';

type Row = SportRow & { places: number };

function SportForm({ sport, onClose, onDone }: { sport: Row | null; onClose: () => void; onDone: (text: string) => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<SportErrors>({});
  const [photo, setPhoto] = useState(sport?.photo ?? null);
  const [uploading, setUploading] = useState(false);
  const described = (name: keyof SportErrors) => ({ 'aria-invalid': errors[name] ? true : undefined, 'aria-describedby': errors[name] ? `${name}-error` : undefined });
  const error = (name: keyof SportErrors) => errors[name] && <p className="field-error" id={`${name}-error`} role="alert">{errors[name]}</p>;
  return (
    <form className="card stack sport-form" onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      const place = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'place';
      startTransition(async () => {
        const result = await saveSport(sport?.id ?? null, data);
        if ('errors' in result) setErrors(result.errors);
        else if (place) router.push(`/panel/instalaciones/nueva?deporte=${result.id}`);
        else onDone(sport ? 'Deporte guardado.' : 'Deporte añadido.');
      });
    }}>
      <h2>{sport ? `Editar ${sport.name}` : 'Nuevo deporte'}</h2>
      <div className="field">
        <label htmlFor="name">Nombre del deporte</label>
        <input id="name" name="name" required maxLength={60} autoComplete="off" autoFocus defaultValue={sport?.name} {...described('name')} />
        {error('name')}
      </div>
      <div className="field">
        <label htmlFor="placeKind">Tipo de instalación</label>
        <select id="placeKind" name="placeKind" defaultValue={sport?.placeKind ?? 'pista'}>{Object.entries(KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      </div>
      <fieldset className="swatches">
        <legend>Icono</legend>
        {Object.entries(SPORT_ICONS).map(([value, label]) => (
          <label key={value} title={label}><input type="radio" name="icon" value={value} defaultChecked={value === (sport?.icon ?? 'trofeo')} /><SportIcon icon={value} /><span className="sr-only">{label}</span></label>
        ))}
      </fieldset>
      <fieldset className="swatches colors">
        <legend>Color</legend>
        {Object.entries(SPORT_COLORS).map(([value, label]) => (
          <label key={value} title={label} style={{ '--sport': value } as CSSProperties}><input type="radio" name="color" value={value} defaultChecked={value === (sport?.color ?? '#4da3ff')} /><Icon name="check" /><span className="sr-only">{label}</span></label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor="description">Descripción (opcional)</label>
        <textarea id="description" name="description" rows={3} maxLength={500} defaultValue={sport?.description} {...described('description')} />
        {error('description')}
      </div>
      <PhotoField photo={photo} onChange={setPhoto} busy={uploading} onBusy={setUploading} error={errors.photo}>
        <div className="field">
          <label htmlFor="photo-alt">Describe la foto</label>
          <input id="photo-alt" required maxLength={300} value={photo?.alt ?? ''} onChange={(e) => photo && setPhoto({ ...photo, alt: e.target.value })} />
          <p className="hint">La oirán las personas que no pueden verla.</p>
        </div>
      </PhotoField>
      <input type="hidden" name="photo" value={photo ? JSON.stringify(photo) : ''} />
      {errors.form && <p className="notice error" role="alert">{errors.form}</p>}
      <div className="form-end">
        <button className="button" disabled={pending || uploading}>Guardar</button>
        {!sport && <button className="button secondary" value="place" disabled={pending || uploading}>Crear y colocar su instalación</button>}
        <button className="button secondary neutral" type="button" onClick={onClose}>Cancelar</button>
      </div>
    </form>
  );
}

export function SportManager({ sports }: { sports: Row[] }) {
  const [pending, startTransition] = useTransition();
  /** Deporte que se edita, 'new' para añadir uno, o null con el formulario cerrado. */
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const active = sports.filter((s) => s.active).length;
  const off = sports.length - active;
  const sport = editing === 'new' ? null : editing;
  const show = (next: typeof editing) => { setNotice(null); setEditing(next); };

  return (
    <>
      <div className="heading">
        <div>
          <h1>Deportes</h1>
          <p className="subtitle">{active} {active === 1 ? 'activo' : 'activos'}{off > 0 && ` y ${off} ${off === 1 ? 'desactivado' : 'desactivados'}`}. Los mismos para todos los centros.</p>
        </div>
        <button className="button" type="button" onClick={() => show('new')}><Icon name="plus" />Añadir deporte</button>
      </div>
      <div aria-live="polite">
        {!pending && notice && <p className={`notice ${notice.ok ? 'ok' : 'error'}`}>{notice.text}</p>}
      </div>
      <div className={editing ? 'sports editing' : 'sports'}>
        {editing && <SportForm key={sport?.id ?? 'new'} sport={sport} onClose={() => setEditing(null)} onDone={(text) => { setEditing(null); setNotice({ ok: true, text }); }} />}
        <table className="events">
          <thead><tr><th scope="col">Deporte</th><th scope="col">Instalaciones</th><th scope="col">Eventos</th><th scope="col"><span className="sr-only">Acciones</span></th></tr></thead>
          <tbody>
            {sports.map((s) => (
              <tr key={s.id}>
                <td><span className="with-badge"><SportBadge look={s} /><span>{s.name}{!s.active && <> <span className="badge">Desactivado</span></>}</span></span></td>
                <td>{s.places}<span className="mobile-only"> {s.places === 1 ? 'instalación' : 'instalaciones'}</span></td>
                <td>{s.events}<span className="mobile-only"> {s.events === 1 ? 'evento' : 'eventos'}</span></td>
                <td>
                  <div className="row-actions">
                    <button className="button secondary" type="button" onClick={() => show(s)}>Editar<span className="sr-only"> {s.name}</span></button>
                    <button className="button secondary" type="button" disabled={pending} onClick={() => startTransition(async () => {
                      const message = await setSportActive(s.id, !s.active);
                      setNotice(message ? { ok: false, text: message } : {
                        ok: true, text: s.active ? `${s.name} ya no se puede elegir en eventos nuevos. Los que lo usan lo conservan.` : `${s.name} se puede volver a elegir.`,
                      });
                    })}>{s.active ? 'Desactivar' : 'Activar'}<span className="sr-only"> {s.name}</span></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
