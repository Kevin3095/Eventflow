import Link from 'next/link';
import type { ReactNode } from 'react';
import { logoutAction } from '@/app/login/actions';
import { requireOrganizer } from '@/lib/auth';

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const organizer = await requireOrganizer();
  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Link href="/panel" className="logo">EventFlow <span>Panel</span></Link>
          <form action={logoutAction}>
            <span className="user">{organizer.fullName}</span>
            <button className="link">Cerrar sesión</button>
          </form>
        </div>
      </header>
      <main className="wrap">{children}</main>
    </>
  );
}
