'use client';

import { useState } from 'react';
import { ATTENDANCE, type Attendance } from '@/lib/event-options';

type Person = {
  id: string; fullName: string; email: string; centerName: string; attendance: Attendance;
  createdAt: string; cancelledAt: string | null;
};

// Permite encontrar «Pérez» escribiendo «perez».
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Se filtra en el navegador para que los nombres y correos buscados no queden en la URL.
export function RegistrationList({ people }: { people: Person[] }) {
  const [search, setSearch] = useState('');
  const [center, setCenter] = useState('');
  const centers = [...new Set(people.map((p) => p.centerName))].sort((a, b) => a.localeCompare(b, 'es'));
  const term = plain(search.trim());
  const found = people.filter((p) =>
    (!center || p.centerName === center) && (plain(p.fullName).includes(term) || plain(p.email).includes(term)));

  return (
    <>
      <div className="columns">
        <div className="field">
          <label htmlFor="buscar">Buscar por nombre o correo</label>
          <input id="buscar" type="search" autoComplete="off" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="centro">Centro de trabajo</label>
          <select id="centro" value={center} onChange={(e) => setCenter(e.target.value)}>
            <option value="">Todos los centros</option>
            {centers.map((name) => <option key={name}>{name}</option>)}
          </select>
        </div>
      </div>
      <p className="hint" role="status">{found.length === 1 ? '1 inscripción' : `${found.length} inscripciones`}</p>
      {found.length === 0 ? <p className="card">Nadie coincide con la búsqueda.</p> : (
        <table className="events">
          <thead>
            <tr>
              <th scope="col">Nombre y correo</th><th scope="col">Centro de trabajo</th>
              <th scope="col">Fecha de inscripción</th><th scope="col">Estado</th><th scope="col">Asistencia</th>
            </tr>
          </thead>
          <tbody>
            {found.map((p) => (
              <tr key={p.id}>
                <td>{p.fullName}<span className="email">{p.email}</span></td>
                <td>{p.centerName}</td>
                <td><span className="mobile-only">Inscripción: </span>{p.createdAt}</td>
                <td>{p.cancelledAt
                  ? <><span className="badge cancelled">Cancelada</span> {p.cancelledAt}</>
                  : <span className="badge published">Activa</span>}</td>
                <td><span className="mobile-only">Asistencia: </span>{p.cancelledAt ? '—' : ATTENDANCE[p.attendance]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
