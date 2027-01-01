'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef, useState, type CSSProperties } from 'react';
import { logoutAction } from '@/app/login/actions';
import { FluidToggle } from '@/components/fluid-toggle';
import { Icon } from '@/components/icon';
import { Logo } from '@/components/logo';
import { roleLabel, type Role } from '@/lib/event-options';

const CREATE = { href: '/panel/eventos/nuevo', label: 'Crear evento', icon: 'plus' } as const;
const EVENTS = { href: '/panel/eventos', label: 'Eventos', icon: 'list' } as const;
const CALENDAR = { href: '/panel/calendario', label: 'Calendario', icon: 'calendar' } as const;
const PLACES = { href: '/panel/instalaciones', label: 'Instalaciones', icon: 'court' } as const;
const DAILY = [
  { href: '/panel', label: 'Inicio', icon: 'home' },
  CALENDAR,
  EVENTS,
  { href: '/panel/participantes', label: 'Participantes', icon: 'people' },
  { href: '/panel/avisos', label: 'Avisos', icon: 'mail' },
  { href: '/panel/estadisticas', label: 'Estadísticas', icon: 'bars' },
] as const;
const COMPLEX = [
  { href: '/panel/centros', label: 'Centros', icon: 'pin' },
  PLACES,
  { href: '/panel/deportes', label: 'Deportes', icon: 'ball' },
] as const;
const CONTROL = [
  { href: '/panel/personas', label: 'Personas y accesos', icon: 'key' },
  { href: '/panel/actividad', label: 'Actividad', icon: 'clock' },
  { href: '/panel/privacidad', label: 'Privacidad y copias', icon: 'shield' },
] as const;
type Group = { title?: string; links: readonly (typeof CREATE | (typeof DAILY)[number] | (typeof COMPLEX)[number] | (typeof CONTROL)[number])[] };

/** Cada rol ve solo lo suyo. «Crear evento» va el primero, como botón. */
const groupsFor = (role: Role): Group[] => (role === 'collaborator' ? [{ links: [CALENDAR, EVENTS] }] : [
  { links: [CREATE] }, { links: DAILY }, { title: 'El complejo', links: role === 'admin' ? COMPLEX : [PLACES] },
  ...(role === 'admin' ? [{ title: 'Control', links: CONTROL }] : []),
]);

/** Puesto de cada opción en la cadena que cae desde el botón (solo en pantallas pequeñas). */
const place = (i: number) => ({ '--i': i }) as CSSProperties;

export function PanelNav({ userName, role }: { userName: string; role: Role }) {
  const pathname = usePathname();
  // En pantallas pequeñas el menú se abre en una página y se cierra solo al cambiar a otra.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const toggle = useRef<HTMLButtonElement>(null);
  const groups = groupsFor(role);
  const links = groups.flatMap((g) => [...g.links]);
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
        <Logo href="/panel" />
        <FluidToggle ref={toggle} open={open} controls="menu-panel" onToggle={() => setOpenAt(open ? null : pathname)} />
      </div>
      <div className={`sidebar-body ${open ? 'open' : ''}`} id="menu-panel">
        <nav aria-label="Panel">
          {groups.map(({ title, links: own }) => (
            <div key={own[0].href} className={own[0] === CREATE ? 'nav-create' : undefined}>
              {title && <p>{title}</p>}
              {own.map((l) => (
                <Link key={l.href} href={l.href} style={place(links.indexOf(l))} aria-current={l.href === current ? 'page' : undefined} onClick={() => setOpenAt(null)}>
                  <Icon name={l.icon} /><span>{l.label}</span>
                </Link>
              ))}
            </div>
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
