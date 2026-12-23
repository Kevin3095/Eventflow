import { STATUS, type EventStatus } from '@/lib/event-options';

export function StatusBadge({ status, past }: { status: EventStatus; past: boolean }) {
  return (
    <span className="badges">
      <span className={`badge ${status}`}>{STATUS[status]}</span>
      {past && <span className="badge">Pasado</span>}
    </span>
  );
}
