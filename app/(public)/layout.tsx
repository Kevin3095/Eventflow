import Link from 'next/link';
import type { ReactNode } from 'react';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Link href="/" className="logo">EventFlow</Link>
          <Link href="/panel" className="link">Acceso de organizadores</Link>
        </div>
      </header>
      <main className="wrap">{children}</main>
    </>
  );
}
