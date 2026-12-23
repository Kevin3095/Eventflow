import { STATUS, type EventStatus } from '@/lib/event-options';

export function StatusBadge({ status, past, full = false }: { status: EventStatus; past: boolean; full?: boolean }) {
  return (
    <span className="badges">
      <span className={`badge ${status}`}>{STATUS[status]}</span>
      {full && status === 'published' && !past && <span className="badge full">Completo</span>}
      {past && <span className="badge">Pasado</span>}
    </span>
  );
}
