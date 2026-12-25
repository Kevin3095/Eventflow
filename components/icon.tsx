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
  menu: <path d="M3 5h14M3 10h14M3 15h14" />,
  key: <><circle cx="6.5" cy="13.5" r="3.5" /><path d="M9 11l8-8M14 6l2.5 2.5" /></>,
  clock: <><circle cx="10" cy="10" r="7.5" /><path d="M10 5.5V10l3 2" /></>,
  copy: <><rect x="7" y="7" width="10" height="10" rx="2" /><path d="M13 7V5a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2" /></>,
  ball: <><circle cx="10" cy="10" r="7.5" /><path d="M10 2.5v15M2.5 10h15M4.8 4.6c3 3.2 3 7.6 0 10.8M15.2 4.6c-3 3.2-3 7.6 0 10.8" strokeWidth="1.5" /></>,
  camera: <><path d="M3 6h3l1.5-2h5L14 6h3v10H3z" strokeLinejoin="round" /><circle cx="10" cy="11" r="2.75" /></>,
  box: <><path d="M2.5 4h15v4h-15zM4 8v8h12V8M8 11.5h4" strokeLinejoin="round" /></>,
  pin: <><path d="M10 18s6-5.5 6-10A6 6 0 004 8c0 4.5 6 10 6 10z" /><circle cx="10" cy="8" r="2" /></>,
};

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
