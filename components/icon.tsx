import type { Category } from '@/lib/event-options';

const PATHS = {
  list: <><path d="M7 5h10M7 10h10M7 15h10" /><path d="M3 5h.01M3 10h.01M3 15h.01" strokeLinecap="round" strokeWidth="3" /></>,
  plus: <path d="M10 4v12M4 10h12" />,
  home: <><path d="M3 9l7-6 7 6v8H3z" /><path d="M8 17v-5h4v5" /></>,
  people: <><circle cx="7.5" cy="7" r="3" /><path d="M2 17c0-3.5 2.5-5 5.5-5s5.5 1.5 5.5 5M13 4.3a3 3 0 010 5.4M15 12.4c2 .6 3 2.2 3 4.6" /></>,
  bars: <path d="M4 17V10M10 17V3M16 17V7" />,
  bell: <path d="M5 14V9a5 5 0 0110 0v5l1.5 1.5h-13zM8.5 18h3" />,
  out: <path d="M8 4H4v12h12v-4M11 3h6v6M17 3l-8 8" />,
  exit: <path d="M8 4H4v12h4M8 10h9M13 6l4 4-4 4" />,
  check: <path d="M4 10.5l4 4 8-9" />,
  close: <path d="M5 5l10 10M15 5L5 15" />,
  download: <path d="M10 3v9M6 8.5l4 4 4-4M4 16h12" />,
  qr: <><path d="M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3z" /><path d="M11 11h2v2h-2zM15 11h3v2h-3zM11 15h2v3h-2zM15 15h3v3h-3z" fill="currentColor" stroke="none" /></>,
  undo: <path d="M7 4L3 8l4 4M3.500 8H12a4.500 4.500 0 010 9H7" />,
  file: <path d="M5 2.500h6.500L16 7v10.500H5zM11 2.500V7.500h5" strokeLinejoin="round" />,
  menu: <path d="M3 5h14M3 10h14M3 15h14" />,
  key: <><circle cx="6.5" cy="13.5" r="3.5" /><path d="M9 11l8-8M14 6l2.5 2.5" /></>,
  clock: <><circle cx="10" cy="10" r="7.5" /><path d="M10 5.5V10l3 2" /></>,
  copy: <><rect x="7" y="7" width="10" height="10" rx="2" /><path d="M13 7V5a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2" /></>,
  ball: <><circle cx="10" cy="10" r="7.5" /><path d="M10 2.5v15M2.5 10h15M4.8 4.6c3 3.2 3 7.6 0 10.8M15.2 4.6c-3 3.2-3 7.6 0 10.8" strokeWidth="1.5" /></>,
  camera: <><path d="M3 6h3l1.5-2h5L14 6h3v10H3z" strokeLinejoin="round" /><circle cx="10" cy="11" r="2.75" /></>,
  box: <><path d="M2.5 4h15v4h-15zM4 8v8h12V8M8 11.5h4" strokeLinejoin="round" /></>,
  calendar: <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8.5h14M7 2v4M13 2v4" /></>,
  route: <path d="M10 2l8 8-8 8-8-8zM7.5 12V9.5H12M10.5 7.5l2 2-2 2" />,
  share: <><circle cx="15" cy="4.5" r="2.5" /><circle cx="5" cy="10" r="2.5" /><circle cx="15" cy="15.5" r="2.5" /><path d="M7.2 8.8l5.6-3.1M7.2 11.2l5.6 3.1" /></>,
  star: <path d="M10 2.5l2.3 4.8 5.2.7-3.8 3.6 1 5.2-4.7-2.6-4.7 2.6 1-5.2L2.5 8l5.2-.7z" strokeLinejoin="round" />,
  tune: <><path d="M3 6h7M14 6h3M3 14h3M10 14h7" /><circle cx="12" cy="6" r="2" /><circle cx="8" cy="14" r="2" /></>,
  link: <path d="M8.5 11.5a3.5 3.5 0 005 0l2.5-2.5a3.5 3.5 0 00-5-5l-1 1M11.5 8.5a3.5 3.5 0 00-5 0L4 11a3.5 3.5 0 005 5l1-1" />,
  chat: <path d="M3 17l1-3.5a7 7 0 112.7 2.6z" strokeLinejoin="round" />,
  mail: <><rect x="2.5" y="4" width="15" height="12" rx="2" /><path d="M3 5.5l7 5.5 7-5.5" /></>,
  shield: <><path d="M10 2l7 2.5V9c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V4.5z" strokeLinejoin="round" /><path d="M7 10l2 2 4-4" /></>,
  search: <><circle cx="8.5" cy="8.5" r="5.5" /><path d="M12.5 12.5L18 18" /></>,
  previous: <path d="M12.5 4l-6 6 6 6" />,
  next: <path d="M7.5 4l6 6-6 6" />,
  heart: <path d="M10 17S3 12.5 3 7.5a3.8 3.8 0 017-2 3.8 3.8 0 017 2C17 12.5 10 17 10 17z" strokeLinejoin="round" />,
  book: <path d="M10 5C8 3.5 5.5 3.2 2.5 3.5v12c3-.3 5.5 0 7.5 1.5 2-1.5 4.5-1.8 7.5-1.5v-12c-3-.3-5.5 0-7.5 1.5zM10 5v12" strokeLinejoin="round" />,
  cup: <path d="M4 6h10v6a4 4 0 01-4 4H8a4 4 0 01-4-4zM14 8h1.5a2 2 0 010 4H14M7 2v2M11 2v2" />,
  alert: <path d="M10 3l8 14H2zM10 8.5v4M10 14.5v.500" strokeLinejoin="round" />,
  court: <path d="M2.500 4h15v12h-15zM10 4v12M2.500 8h3v4h-3M17.500 8h-3v4h3" />,
  lock: <path d="M4.500 9h11v8h-11zM7 9V6a3 3 0 016 0v3" />,
  repeat: <path d="M4 8a6 6 0 0111-2l1.500 2M16.500 4v4h-4M16 12a6 6 0 01-11 2l-1.500-2M3.500 16v-4h4" />,
  user: <><circle cx="10" cy="7" r="3.500" /><path d="M3.500 17.500c0-3.500 3-5.500 6.500-5.500s6.500 2 6.500 5.500" /></>,
  pin: <><path d="M10 18s6-5.5 6-10A6 6 0 004 8c0 4.5 6 10 6 10z" /><circle cx="10" cy="8" r="2" /></>,
};

/** Icono de cada categoría, para no depender solo del color. */
export const CATEGORY_ICONS = { deporte: 'ball', bienestar: 'heart', formacion: 'book', social: 'cup', otro: 'box' } as const satisfies Record<Category, keyof typeof PATHS>;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2">
      {PATHS[name]}
    </svg>
  );
}

/** Líneas de una pista, como adorno. */
export function Court() {
  return (
    <svg className="court" aria-hidden="true" viewBox="0 0 480 300" preserveAspectRatio="xMaxYMid slice" fill="none" stroke="currentColor" strokeWidth="4">
      <path d="M20 20h440v260H20zM240 20v260M20 95h95v110H20M460 95h-95v110h95" />
      <circle cx="240" cy="150" r="45" />
      <path d="M115 115a35 35 0 010 70M365 115a35 35 0 000 70" />
    </svg>
  );
}
