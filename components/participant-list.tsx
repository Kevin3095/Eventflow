'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icon';
import { initials, plain, type Participant } from '@/lib/event-options';

const PAGE = 100;
const count = (p: Participant, result: string) => p.activities.filter((a) => a.result === result).length;

// Se filtra en el navegador para que los nombres y correos buscados no queden en la URL.
export function ParticipantList({ people }: { people: Participant[] }) {
  const [search, setSearch] = useState('');
  const [center, setCenter] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  const term = plain(search.trim());
  const found = people.filter((p) => (!center || p.centerName === center) && (plain(p.fullName).includes(term) || plain(p.email).includes(term)));
  const centers = [...new Set(people.map((p) => p.centerName))].sort((a, b) => a.localeCompare(b, 'es'));
  const person = people.find((p) => p.email === selected);

  // Al abrir la ficha se lleva el foco a su título; al cerrarla, vuelve al nombre pulsado.
  useEffect(() => {
    if (selected) title.current?.focus();
    else { opener.current?.focus(); opener.current = null; }
  }, [selected]);

  if (people.length === 0) return <p className="card">Todavía no se ha apuntado nadie.</p>;
  return (
    <div className={`people ${person ? 'with-side' : ''}`}>
      <div className="roster">
        <div className="filter">
          <div className="field">
            <label htmlFor="buscar">Buscar por nombre o correo</label>
            <input id="buscar" type="search" autoComplete="off" value={search} onChange={(e) => { setSearch(e.target.value); setLimit(PAGE); }} />
          </div>
          {centers.length > 1 && (
            <div className="field">
              <label htmlFor="centro">Centro de trabajo</label>
              <select id="centro" value={center} onChange={(e) => { setCenter(e.target.value); setLimit(PAGE); }}>
                <option value="">Todos los centros</option>
                {centers.map((name) => <option key={name}>{name}</option>)}
              </select>
            </div>
          )}
        </div>
        <p className="hint" role="status">{found.length === 1 ? '1 persona' : `${found.length} personas`}</p>
        {found.length === 0 ? <p className="card">Nadie coincide con la búsqueda.</p> : (
          <table className="events">
            <thead>
              <tr><th scope="col">Persona</th><th scope="col" className="number">Inscripciones</th><th scope="col" className="number">Asistió</th>
                <th scope="col" className="number">Faltó</th><th scope="col">Actividad más reciente</th></tr>
            </thead>
            <tbody>
              {found.slice(0, limit).map((p) => (
                <tr key={p.email} className={p.email === selected ? 'selected' : undefined}>
                  <td>
                    <div className="with-tile">
                      <span className="avatar" aria-hidden="true">{initials(p.fullName)}</span>
                      <div>
                        <button className="name-button" type="button" onClick={(e) => { opener.current = e.currentTarget; setSelected(p.email); }}>{p.fullName}</button>
                        <span className="email">{p.centerName}</span>
                      </div>
                    </div>
                  </td>
                  <td className="number"><span className="mobile-only">Inscripciones: </span>{p.activities.length}</td>
                  <td className="number"><span className="mobile-only">Asistió: </span>{count(p, 'attended')}</td>
                  <td className="number"><span className="mobile-only">Faltó: </span>{count(p, 'absent')}</td>
                  <td><span className="mobile-only">Más reciente: </span>{p.activities[0].name}<span className="under muted">{p.activities[0].day}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {found.length > limit && <button className="button secondary" type="button" onClick={() => setLimit(limit + PAGE)}>Mostrar más</button>}
      </div>
      {person && (
        <aside className="side" aria-labelledby="titulo-ficha">
          <div className="side-head">
            <span className="avatar" aria-hidden="true">{initials(person.fullName)}</span>
            <div><h2 id="titulo-ficha" ref={title} tabIndex={-1}>{person.fullName}</h2><p>{person.email}</p></div>
            <button className="close" type="button" aria-label="Cerrar" onClick={() => setSelected(null)}><Icon name="close" /></button>
          </div>
          <div className="side-body">
            <dl className="kpis small">
              <div><dt>Inscripciones</dt><dd>{person.activities.length}</dd></div>
              <div><dt>Asistió</dt><dd>{count(person, 'attended')}</dd></div>
              <div><dt>Faltó</dt><dd>{count(person, 'absent')}</dd></div>
            </dl>
            <section>
              <h3>Sus actividades</h3>
              <ul className="history">
                {person.activities.map((a) => (
                  <li key={a.id}>
                    <div><Link href={`/panel/eventos/${a.id}/inscritos`}>{a.name}</Link><span className="under muted">{a.date}</span></div>
                    <span className={`result ${a.result}`}>{a.result === 'attended' && <Icon name="check" />}{a.state}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </aside>
      )}
    </div>
  );
}
