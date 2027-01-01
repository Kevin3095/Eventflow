import type { ReactNode } from 'react';
import { PanelNav } from '@/components/panel-nav';
import { requireOrganizer } from '@/lib/auth';

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const organizer = await requireOrganizer();
  return (
    <div className="panel">
      <a className="skip" href="#contenido">Saltar al contenido</a>
      <PanelNav userName={organizer.fullName} role={organizer.role} />
      <main id="contenido" className="panel-main" tabIndex={-1}>{children}</main>
    </div>
  );
}
