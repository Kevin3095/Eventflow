import Link from 'next/link';
import type { ReactNode } from 'react';
import { PublicNav } from '@/components/public-nav';
import { writesMail } from '@/lib/mail';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Link href="/" className="logo">EventFlow</Link>
          <PublicNav account={writesMail()} />
        </div>
      </header>
      <main>{children}</main>
      <footer className="footer">
        <div className="wrap">
          <span className="logo">EventFlow</span>
          <nav aria-label="Pie">{writesMail() && <Link href="/avisos">Recibir avisos</Link>}<Link href="/privacidad">Privacidad</Link><Link href="/panel">Acceso de organizadores</Link></nav>
        </div>
      </footer>
    </>
  );
}
