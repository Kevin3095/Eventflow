import type { ReactNode } from 'react';
import { PanelNav } from '@/components/panel-nav';
import { requireOrganizer } from '@/lib/auth';

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const organizer = await requireOrganizer();
  return (
    <div className="panel">
      <PanelNav userName={organizer.fullName} role={organizer.role} />
      <main className="panel-main">{children}</main>
    </div>
  );
}
