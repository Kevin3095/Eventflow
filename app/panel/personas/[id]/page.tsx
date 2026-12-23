import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AccessBadge } from '@/components/access-badge';
import { AccessManager } from '@/components/access-manager';
import { listPeople } from '@/lib/access';
import { getLinkExpiry, requireAdmin } from '@/lib/auth';
import { formatDate, initials } from '@/lib/event-options';
import { listCenters } from '@/lib/events';

export const metadata: Metadata = { title: 'Cambiar acceso' };

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const person = (await listPeople(admin.id)).find((p) => p.id === id && p.role !== 'admin');
  if (!person) notFound();
  const [centers, expiry] = await Promise.all([listCenters(admin.id), getLinkExpiry(id)]);
  return (
    <>
      <Link className="back" href="/panel/personas">← Personas y accesos</Link>
      <div className="with-tile person-head">
        <span className="avatar" aria-hidden="true">{initials(person.fullName)}</span>
        <div>
          <h1>{person.fullName}</h1>
          <p className="subtitle">{person.email}</p>
        </div>
      </div>
      <p className="badges"><AccessBadge {...person} />
        <span className="muted">{person.lastAccess && `Último acceso: ${formatDate.format(person.lastAccess)}. `}
          {expiry && (expiry > new Date() ? `Tiene un enlace sin usar, válido hasta el ${formatDate.format(expiry)}.` : 'Su último enlace ha caducado.')}</span></p>
      <AccessManager person={{ id, fullName: person.fullName, role: person.role, centerIds: person.centerIds, active: person.active }}
        centers={centers.filter((c) => c.active || person.centerIds.includes(c.id))} />
    </>
  );
}
