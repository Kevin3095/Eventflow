import type { Metadata } from 'next';
import Link from 'next/link';
import { AccessBadge, RoleBadge } from '@/components/access-badge';
import { GrantAccess } from '@/components/grant-access';
import { listPeople } from '@/lib/access';
import { requireAdmin } from '@/lib/auth';
import { formatDate, initials, list } from '@/lib/event-options';
import { listCenters } from '@/lib/events';

export const metadata: Metadata = { title: 'Personas y accesos' };

export default async function PeoplePage() {
  const admin = await requireAdmin();
  const [people, centers] = await Promise.all([listPeople(admin.id), listCenters(admin.id)]);
  return (
    <>
      <div className="heading">
        <div>
          <h1>Personas y accesos</h1>
          <p className="subtitle">{people.length === 1 ? '1 persona' : `${people.length} personas`}. Solo tú puedes ver y cambiar esta pantalla.</p>
        </div>
        <a className="button to-form" href="#dar-acceso">Dar acceso</a>
      </div>
      <div className="access">
        <div className="access-list">
          <table className="events">
            <thead><tr><th scope="col">Persona</th><th scope="col">Rol y centros</th><th scope="col">Estado</th></tr></thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div className="with-tile">
                      <span className="avatar" aria-hidden="true">{initials(p.fullName)}</span>
                      <div>{p.role === 'admin' ? p.fullName : <Link href={`/panel/personas/${p.id}`}>{p.fullName}</Link>}<span className="email">{p.email}</span></div>
                    </div>
                  </td>
                  <td><RoleBadge role={p.role} /><span className="under">{p.role === 'admin' ? 'Todos los centros' : list(p.centerNames)}</span></td>
                  <td><AccessBadge {...p} />{p.lastAccess && <span className="under muted">Último acceso: {formatDate.format(p.lastAccess)}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <GrantAccess centers={centers.filter((c) => c.active)} />
      </div>
    </>
  );
}
