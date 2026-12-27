'use client';

import { useEffect, useState } from 'react';
import { checkClashes } from '@/app/panel/actions';
import { Icon } from '@/components/icon';
import { list, STATUS } from '@/lib/event-options';
import type { CalendarItem } from '@/lib/calendar-view';

type Clash = CalendarItem['clashes'][number];
const describe = (c: Clash) => `«${c.name}»${c.status === 'draft' ? ` (${STATUS.draft.toLowerCase()})` : ''}, ${c.when.charAt(0).toLowerCase()}${c.when.slice(1)}`;

/** Avisa si el lugar ya está ocupado a esas horas. No impide guardar. */
export function ClashCheck({ centerId, location, startsAt, endsAt, except }: {
  centerId: string; location: string; startsAt: string; endsAt: string; except?: string;
}) {
  const key = JSON.stringify([centerId, location.trim(), startsAt, endsAt]);
  const [found, setFound] = useState<{ key: string; clashes: Clash[] }>();
  useEffect(() => {
    if (!centerId || !location.trim() || !startsAt || !endsAt) return;
    let current = true;
    // Espera a que se termine de escribir.
    const timer = setTimeout(async () => {
      const clashes = await checkClashes(centerId, location, startsAt, endsAt, except ?? null).catch(() => []);
      if (current) setFound({ key, clashes });
    }, 500);
    return () => { current = false; clearTimeout(timer); };
  }, [key, centerId, location, startsAt, endsAt, except]);
  const clashes = found?.key === key ? found.clashes : [];
  return (
    <div aria-live="polite">
      {clashes.length > 0 && (
        <p className="notice warning with-icon"><Icon name="alert" /><span>En ese lugar y a esas horas ya {clashes.length === 1 ? 'está' : 'están'} {list(clashes.map(describe))}. Puedes guardarlo igualmente.</span></p>
      )}
    </div>
  );
}
