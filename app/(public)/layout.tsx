import Link from 'next/link';
import type { ReactNode } from 'react';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Link href="/" className="logo">EventFlow</Link>
          <nav aria-label="Principal">
            <Link href="/#actividades">Actividades</Link>
            <Link href="/#como-funciona">Cómo funciona</Link>
            <Link href="/panel" className="outlined">Organizadores</Link>
          </nav>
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
