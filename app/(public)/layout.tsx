import Link from 'next/link';
import type { ReactNode } from 'react';
import { PublicNav } from '@/components/public-nav';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Link href="/" className="logo">EventFlow</Link>
          <PublicNav />
        </div>
      </header>
      <main>{children}</main>
      <footer className="footer">
        <div className="wrap">
          <span className="logo">EventFlow</span>
          <Link href="/panel">Acceso de organizadores</Link>
        </div>
      </footer>
    </>
  );
}
