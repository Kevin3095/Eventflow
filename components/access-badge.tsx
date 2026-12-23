import { roleLabel, type Role } from '@/lib/event-options';

export const RoleBadge = ({ role }: { role: Role }) => <span className={`badge role-${role}`}>{roleLabel(role)}</span>;

/** La administración general siempre está activa aunque no conste su último acceso. */
export function AccessBadge({ role, active, lastAccess }: { role: Role; active: boolean; lastAccess: Date | null }) {
  if (!active) return <span className="badge cancelled">Sin acceso</span>;
  return lastAccess || role === 'admin' ? <span className="badge published">Activo</span> : <span className="badge draft">Pendiente de entrar</span>;
}
