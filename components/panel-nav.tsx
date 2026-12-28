'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { logoutAction } from '@/app/login/actions';
import { Icon } from '@/components/icon';
import { roleLabel, type Role } from '@/lib/event-options';

const EVENTS = { href: '/panel/eventos', label: 'Eventos', icon: 'list' } as const;
const CALENDAR = { href: '/panel/calendario', label: 'Calendario', icon: 'calendar' } as const;
const MANAGE = [
  { href: '/panel', label: 'Inicio', icon: 'home' },
  EVENTS,
  CALENDAR,
  { href: '/panel/avisos', label: 'Avisos', icon: 'mail' },
  { href: '/panel/eventos/nuevo', label: 'Crear evento', icon: 'plus' },
  { href: '/panel/participantes', label: 'Participantes', icon: 'people' },
  { href: '/panel/estadisticas', label: 'Estadísticas', icon: 'bars' },
] as const;
const ADMIN = [
  { href: '/panel/centros', label: 'Centros', icon: 'pin' },
  { href: '/panel/deportes', label: 'Deportes', icon: 'ball' },
  { href: '/panel/personas', label: 'Personas y accesos', icon: 'key' },
  { href: '/panel/actividad', label: 'Actividad', icon: 'clock' },
  { href: '/panel/privacidad', label: 'Privacidad y copias', icon: 'shield' },
] as const;

export function PanelNav({ userName, role }: { userName: string; role: Role }) {
  const pathname = usePathname();
  // En pantallas pequeñas el menú se abre en una página y se cierra solo al cambiar a otra.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const links = [...(role === 'collaborator' ? [EVENTS, CALENDAR] : MANAGE), ...(role === 'admin' ? ADMIN : [])];
  const current = links.filter((l) => l.href === pathname || (l.href !== '/panel' && pathname.startsWith(`${l.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <Link href="/panel" className="logo">EventFlow <span>Panel</span></Link>
        <button className="menu-button" type="button" aria-expanded={open} aria-controls="menu-panel"
          onClick={() => setOpenAt(open ? null : pathname)}><Icon name="menu" />Menú</button>
      </div>
      <div className={`sidebar-body ${open ? 'open' : ''}`} id="menu-panel">
        <nav aria-label="Panel">
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={l.href === current ? 'page' : undefined} onClick={() => setOpenAt(null)}>
              <Icon name={l.icon} />{l.label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-foot">
          <Link href="/"><Icon name="out" />Ver web pública</Link>
          <form action={logoutAction}><button><Icon name="exit" />Cerrar sesión</button></form>
          <p>{userName}<span>{roleLabel(role)}</span></p>
        </div>
      </div>
    </aside>
  );
}
