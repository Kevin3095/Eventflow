import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/logo';
import { PublicNav } from '@/components/public-nav';
import { writesMail } from '@/lib/mail';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="skip" href="#contenido">Saltar al contenido</a>
      <header className="topbar">
        <div className="wrap">
          <Logo />
          <PublicNav account={writesMail()} />
        </div>
      </header>
      <main id="contenido" tabIndex={-1}>{children}</main>
      <footer className="footer">
        <div className="wrap">
          <Logo plain />
          <nav aria-label="Pie">{writesMail() && <Link href="/avisos">Recibir avisos</Link>}<Link href="/privacidad">Privacidad</Link><Link href="/panel">Acceso de organizadores</Link></nav>
        </div>
      </footer>
    </>
  );
}
