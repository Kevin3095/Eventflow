'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { logoutAction } from '@/app/login/actions';
import { Icon } from '@/components/icon';

const LINKS = [
  { href: '/panel', label: 'Eventos', icon: 'list' },
  { href: '/panel/eventos/nuevo', label: 'Crear evento', icon: 'plus' },
] as const;

export function PanelNav({ userName }: { userName: string }) {
  const pathname = usePathname();
  // En pantallas pequeñas el menú se abre en una página y se cierra solo al cambiar a otra.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const current = pathname === '/panel/eventos/nuevo' ? pathname : '/panel';

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <Link href="/panel" className="logo">EventFlow <span>Panel</span></Link>
        <button className="menu-button" type="button" aria-expanded={open} aria-controls="menu-panel"
          onClick={() => setOpenAt(open ? null : pathname)}><Icon name="menu" />Menú</button>
      </div>
      <div className={`sidebar-body ${open ? 'open' : ''}`} id="menu-panel">
        <nav aria-label="Panel">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={l.href === current ? 'page' : undefined} onClick={() => setOpenAt(null)}>
              <Icon name={l.icon} />{l.label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-foot">
          <Link href="/"><Icon name="out" />Ver web pública</Link>
          <form action={logoutAction}><button><Icon name="exit" />Cerrar sesión</button></form>
          <p>{userName}</p>
        </div>
      </div>
    </aside>
  );
}
