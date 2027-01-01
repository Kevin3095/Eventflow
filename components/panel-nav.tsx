'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef, useState, type CSSProperties } from 'react';
import { logoutAction } from '@/app/login/actions';
import { FluidToggle } from '@/components/fluid-toggle';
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
const PLACES = { href: '/panel/instalaciones', label: 'Instalaciones', icon: 'court' } as const;
const ADMIN = [
  { href: '/panel/centros', label: 'Centros', icon: 'pin' },
  PLACES,
  { href: '/panel/deportes', label: 'Deportes', icon: 'ball' },
  { href: '/panel/personas', label: 'Personas y accesos', icon: 'key' },
  { href: '/panel/actividad', label: 'Actividad', icon: 'clock' },
  { href: '/panel/privacidad', label: 'Privacidad y copias', icon: 'shield' },
] as const;

/** Puesto de cada opción en la cadena que cae desde el botón (solo en pantallas pequeñas). */
const place = (i: number) => ({ '--i': i }) as CSSProperties;

export function PanelNav({ userName, role }: { userName: string; role: Role }) {
  const pathname = usePathname();
  // En pantallas pequeñas el menú se abre en una página y se cierra solo al cambiar a otra.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const toggle = useRef<HTMLButtonElement>(null);
  const links = [...(role === 'collaborator' ? [EVENTS, CALENDAR] : MANAGE), ...(role === 'admin' ? ADMIN : role === 'collaborator' ? [] : [PLACES])];
  const current = links.filter((l) => l.href === pathname || (l.href !== '/panel' && pathname.startsWith(`${l.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <aside className="sidebar" onKeyDown={(e) => {
      if (e.key !== 'Escape' || !open) return;
      setOpenAt(null);
      toggle.current?.focus();
    }}>
      <div className={`fluid-backdrop ${open ? 'open' : ''}`} onClick={() => setOpenAt(null)} />
      <div className="sidebar-top">
        <Link href="/panel" className="logo">EventFlow <span>Panel</span></Link>
        <FluidToggle ref={toggle} open={open} controls="menu-panel" onToggle={() => setOpenAt(open ? null : pathname)} />
      </div>
      <div className={`sidebar-body ${open ? 'open' : ''}`} id="menu-panel">
        <nav aria-label="Panel">
          {links.map((l, i) => (
            <Link key={l.href} href={l.href} style={place(i)} aria-current={l.href === current ? 'page' : undefined} onClick={() => setOpenAt(null)}>
              <Icon name={l.icon} /><span>{l.label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-foot">
          <Link href="/" style={place(links.length)}><Icon name="out" /><span>Ver web pública</span></Link>
          <form action={logoutAction}><button style={place(links.length + 1)}><Icon name="exit" /><span>Cerrar sesión</span></button></form>
          <p>{userName}<span>{roleLabel(role)}</span></p>
        </div>
      </div>
    </aside>
  );
}
