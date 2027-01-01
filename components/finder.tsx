'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Dialog } from '@/components/dialog';
import { Icon } from '@/components/icon';
import { finderUrl, matches, NO_FILTERS, WHEN, type Filters, type Findable, type When } from '@/lib/finder';

type Option = { id: string; name: string };
type Props = {
  filters: Filters; centers: Option[]; sports: Option[];
  /** Actividades que encajan con el texto buscado, sin sus textos: para contar mientras se eligen filtros. */
  items: (Omit<Findable, 'name' | 'description' | 'sportName'> & { /** Las fechas de una serie cuentan como una actividad. */ seriesId: string | null })[];
};

/**
 * Buscador. Es un formulario normal que lleva a la dirección con los filtros, así que funciona sin JavaScript.
 * En el móvil solo queda a la vista el texto; lo demás se elige en una ventana.
 */
export function Finder({ filters, centers, sports, items }: Props) {
  const router = useRouter();
  const text = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Filters | null>(null);
  const chosen = [filters.sport, filters.center, filters.when, filters.free].filter(Boolean).length;

  return (
    <>
      <form id="buscador" className="finder" action="/" key={finderUrl(filters)} onSubmit={(e) => {
        e.preventDefault(); // Sin campos vacíos en la dirección.
        const data = new FormData(e.currentTarget);
        router.push(finderUrl({
          text: String(data.get('buscar')).trim(), sport: filters.sport, center: String(data.get('centro')),
          when: String(data.get('cuando')) as When | '', free: data.has('libres'),
        }));
      }}>
        <div className="field finder-text">
          <label htmlFor="buscar">Qué te apetece</label>
          <input ref={text} id="buscar" name="buscar" type="search" maxLength={80} placeholder="Pádel, senderismo…" defaultValue={filters.text} />
        </div>
        <div className="field finder-more">
          <label htmlFor="centro">Centro</label>
          <select id="centro" name="centro" defaultValue={filters.center}>
            <option value="">Todos los centros</option>
            {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="field finder-more">
          <label htmlFor="cuando">Cuándo</label>
          <select id="cuando" name="cuando" defaultValue={filters.when}>
            <option value="">Cualquier día</option>
            {Object.entries(WHEN).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <input type="hidden" name="vista" value="lista" />
        {filters.sport && <input type="hidden" name="deporte" value={filters.sport} />}
        <button className="button finder-go"><Icon name="search" /><span>Buscar</span></button>
        <button className="button secondary finder-open" type="button"
          onClick={() => setDraft({ ...filters, text: text.current!.value.trim() })}>
          <Icon name="tune" />Filtros{chosen > 0 && ` (${chosen})`}
        </button>
        <noscript><style>{'.finder .finder-more { display: grid !important } .finder .finder-open { display: none !important } .finder-row, .finder-row .wide-only { display: flex !important }'}</style></noscript>
      </form>
      {draft && (
        <FilterDialog draft={draft} setDraft={setDraft} centers={centers} sports={sports} onClose={() => setDraft(null)}
          // El texto lo busca el servidor: si aún no se ha enviado, no se sabe cuántas habrá.
          count={draft.text === filters.text ? countCards(items.filter((e) => matches({ ...e, name: '', description: '', sportName: null }, { ...draft, text: '' }))) : null}
          onApply={(next) => { setDraft(null); router.push(finderUrl(next)); }} />
      )}
    </>
  );
}

const countCards = (items: { seriesId: string | null }[]) => items.filter((e) => !e.seriesId).length + new Set(items.map((e) => e.seriesId).filter(Boolean)).size;

function FilterDialog({ draft, setDraft, centers, sports, count, onApply, onClose }: {
  draft: Filters; setDraft: (f: Filters) => void; centers: Option[]; sports: Option[]; count: number | null;
  onApply: (f: Filters) => void; onClose: () => void;
}) {
  const found = count === null ? 'actividades' : count === 1 ? '1 actividad' : `${count} actividades`;
  return (
    <Dialog title="Filtros" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); onApply(draft); }}>
        {sports.length > 0 && (
          <fieldset>
            <legend>Deporte</legend>
            <div className="chips">
              {[{ id: '', name: 'Todos' }, ...sports].map((s) => (
                <label key={s.id} className="chip">
                  <input className="sr-only" type="radio" name="deporte" checked={draft.sport === s.id} onChange={() => setDraft({ ...draft, sport: s.id })} />{s.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="field">
          <label htmlFor="filtro-centro">Centro</label>
          <select id="filtro-centro" value={draft.center} onChange={(e) => setDraft({ ...draft, center: e.target.value })}>
            <option value="">Todos los centros</option>
            {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filtro-cuando">Cuándo</label>
          <select id="filtro-cuando" value={draft.when} onChange={(e) => setDraft({ ...draft, when: e.target.value as When | '' })}>
            <option value="">Cualquier día</option>
            {Object.entries(WHEN).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <label className="only-free">
          <input type="checkbox" checked={draft.free} onChange={(e) => setDraft({ ...draft, free: e.target.checked })} />Solo con plazas libres
        </label>
        <button className="button">Ver {found}</button>
        <p className="sr-only" role="status">{found}</p>
        <button className="button secondary neutral" type="button" onClick={() => onApply({ ...NO_FILTERS, text: draft.text })}>Quitar filtros</button>
      </form>
    </Dialog>
  );
}

/** Pertenece al formulario del buscador: sin JavaScript se aplica al pulsar «Buscar». */
export function OnlyFree({ filters }: { filters: Filters }) {
  const router = useRouter();
  return (
    <label className="only-free wide-only">
      <input type="checkbox" name="libres" value="1" form="buscador" key={finderUrl(filters)} defaultChecked={filters.free}
        onChange={(e) => router.push(finderUrl({ ...filters, free: e.target.checked }))} />Solo con plazas libres
    </label>
  );
}
