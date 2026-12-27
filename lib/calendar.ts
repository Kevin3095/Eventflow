// Añadir al calendario: archivo .ics (Apple, Outlook y otros) y enlace a Google Calendar.
export type CalendarEvent = {
  id: string; name: string; description: string; place: string; contact: string; startsAt: Date; endsAt: Date; url: string;
};

/** 20270115T173000Z */
const utc = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
const details = (e: CalendarEvent) => [e.description, `Contacto: ${e.contact}`, e.url].filter(Boolean).join('\n\n');

const escape = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n').replace(/\p{Cc}/gu, '');
/** El formato pide líneas de 75 bytes como máximo, sin partir letras. */
function fold(line: string) {
  const lines = [''];
  let size = 0;
  for (const char of line) {
    const bytes = Buffer.byteLength(char);
    if (size + bytes > 74) { lines.push(''); size = 0; }
    lines[lines.length - 1] += char;
    size += bytes;
  }
  return lines.join('\r\n ');
}

/** Las horas van en UTC: cada calendario las muestra en la suya. */
const entry = (e: CalendarEvent, now: Date, alarm: boolean) => [
  'BEGIN:VEVENT', `UID:${e.id}@eventflow`, `DTSTAMP:${utc(now)}`, `DTSTART:${utc(e.startsAt)}`, `DTEND:${utc(e.endsAt)}`,
  `SUMMARY:${escape(e.name)}`, `LOCATION:${escape(e.place)}`, `DESCRIPTION:${escape(details(e))}`, `URL:${e.url}`,
  ...(alarm ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(e.name)}`, 'TRIGGER:-PT2H', 'END:VALARM'] : []), 'END:VEVENT',
];
const wrap = (entries: string[]) => `${[
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EventFlow//EventFlow//ES', 'METHOD:PUBLISH', ...entries, 'END:VCALENDAR',
].map(fold).join('\r\n')}\r\n`;

/** Una actividad, con aviso dos horas antes. */
export const calendarFile = (e: CalendarEvent, now = new Date()) => wrap(entry(e, now, true));
/** Varias, sin aviso: a quien organiza le sonaría por todas. */
export const calendarOf = (events: CalendarEvent[], now = new Date()) => wrap(events.flatMap((e) => entry(e, now, false)));

export const googleCalendarUrl = (e: CalendarEvent) => `https://calendar.google.com/calendar/render?${new URLSearchParams({
  action: 'TEMPLATE', text: e.name, dates: `${utc(e.startsAt)}/${utc(e.endsAt)}`, details: details(e).slice(0, 1500), location: e.place,
})}`;
