// Textos y tipos compartidos entre servidor y navegador.
export const CATEGORIES = {
  deporte: 'Deporte', bienestar: 'Bienestar', formacion: 'Formación', social: 'Social', otro: 'Otro',
} as const;

export type Category = keyof typeof CATEGORIES;

export const LEVELS = { todos: 'Para todos', iniciacion: 'Iniciación', medio: 'Medio', avanzado: 'Avanzado' } as const;
export type Level = keyof typeof LEVELS;
export type Sport = { id: string; name: string; active: boolean };

/** Qué llevar y normas: una cosa por línea. */
export const lines = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);

export const STATUS = { draft: 'Borrador', published: 'Publicado', cancelled: 'Cancelado' } as const;

export const formatDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Madrid' });

const madrid = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-ES', { ...options, timeZone: 'Europe/Madrid' });
const day = madrid({ day: 'numeric' });
const month = madrid({ month: 'short' });
const when = madrid({ weekday: 'long', hour: 'numeric', minute: '2-digit' });
export const formatDay = madrid({ day: 'numeric', month: 'long' });
export const formatShort = madrid({ day: 'numeric', month: 'short', year: 'numeric' });
const year = madrid({ year: 'numeric' });
const shortDay = madrid({ weekday: 'short', day: 'numeric', month: 'short' });
const shortDayYear = madrid({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
/** «vie, 15 ene», con el año si no es el actual. */
export const formatWeekday = (date: Date) => (year.format(date) === year.format(new Date()) ? shortDay : shortDayYear).format(date);
export const formatToday = madrid({ weekday: 'long', day: 'numeric', month: 'long' });
/** Fecha por partes para las tarjetas: 15, «ene» y «viernes, 18:30». */
export const dateParts = (date: Date) => ({ day: day.format(date), month: month.format(date), when: when.format(date) });

const time = madrid({ hour: 'numeric', minute: '2-digit' });
export const formatTime = time;
const longDay = madrid({ weekday: 'long', day: 'numeric', month: 'long' });
const dayKey = madrid({ dateStyle: 'short' });
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** «el lunes 11 de enero a las 9:00» necesita la fecha sin mayúscula ni coma. */
export const formatMoment = (date: Date) => `${longDay.format(date).replace(',', '')} a las ${time.format(date)}`;
/** «Viernes 15 de enero, 18:30» */
export const formatLong = (date: Date) => `${capital(longDay.format(date).replace(',', ''))}, ${time.format(date)}`;
/** «Viernes 15 de enero, de 18:30 a 20:30»; si termina otro día, las dos fechas. */
export const formatWhen = (start: Date, end: Date) => (dayKey.format(start) === dayKey.format(end)
  ? `${capital(longDay.format(start).replace(',', ''))}, de ${time.format(start)} a ${time.format(end)}`
  : `Del ${formatMoment(start)} al ${formatMoment(end)}`);
export const formatBrief = madrid({ day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** «Hoy, 10:14» o «8 ene, 9:12». */
export const formatRecent = (date: Date) => (dayKey.format(date) === dayKey.format(new Date()) ? `Hoy, ${time.format(date)}` : formatBrief.format(date));

/** Interpreta «2027-01-15T18:30» como hora de Madrid. Devuelve null si no es una fecha. */
export function fromMadrid(local: string): Date | null {
  const asUtc = Date.parse(`${local}Z`);
  if (Number.isNaN(asUtc)) return null;
  const seen = new Date(asUtc).toLocaleString('sv-SE', { timeZone: 'Europe/Madrid' });
  return new Date(asUtc - (Date.parse(`${seen.replace(' ', 'T')}Z`) - asUtc));
}

/** Permite encontrar «Pérez» escribiendo «perez». */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const isEmail = (text: string) => text.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);

/** Roles que se pueden dar desde el panel, con lo que permite cada uno. */
export const GRANTABLE_ROLES = {
  manager: { label: 'Responsable de centro', can: 'Todo lo de sus centros' },
  organizer: { label: 'Organizador/a', can: 'Solo los eventos que cree' },
  collaborator: { label: 'Colaborador/a', can: 'Pasar lista, sin ver correos' },
} as const;
export type GrantableRole = keyof typeof GRANTABLE_ROLES;
export type Role = 'admin' | GrantableRole;
export const roleLabel = (role: Role) => (role === 'admin' ? 'Administración general' : GRANTABLE_ROLES[role].label);

export const list = (items: string[]) => new Intl.ListFormat('es', { type: 'conjunction' }).format(items);

/** Iniciales del nombre y del último apellido. */
export const initials = (name: string) => {
  const words = name.trim().split(/\s+/);
  return [words[0], words.length > 1 ? words.at(-1) : ''].map((w) => [...(w ?? '')][0] ?? '').join('').toUpperCase();
};

export const ATTENDANCE = { pending: 'Sin registrar', attended: 'Asistió', absent: 'No asistió' } as const;
export type Attendance = keyof typeof ATTENDANCE;

export type EventStatus = keyof typeof STATUS;
export type Center = {
  id: string; name: string; active: boolean;
  /** La persona conectada tiene acceso a este centro. */
  mine: boolean;
};
export type EventValues = {
  name: string; description: string; category: string; centerId: string; contact: string;
  /** Instalación, o vacío si el lugar se escribe a mano. El nombre y el mapa salen de ella. */
  placeId: string; location: string;
  startsAt: string; endsAt: string; registrationOpensAt: string; registrationDeadline: string; capacity: string;
  sportId: string; level: string; whatToBring: string; rules: string;
  photoId: string; photoAlt: string; photoX: string; photoY: string;
  /** Enlace de Google Maps o dirección, y el destino que entienden todas las aplicaciones. */
  mapPlace: string; mapTarget: string;
  /** «1» si se envía el recordatorio del día antes; vacío si no. */
  sendReminder: string;
  /** «1» si se pide opinión a quienes asistan; vacío si no. */
  askReview: string;
};
/** Fechas de un evento tal como las usa un campo de fecha: hora de Madrid, «2027-01-15T18:30». */
export type LocalDates = { startsAt: string; endsAt: string; registrationOpensAt: string; registrationDeadline: string };
export type RegistrationValues = { fullName: string; email: string; workCenterId: string };
export type RegistrationState = {
  errors?: Partial<Record<keyof RegistrationValues | 'dates', string>>; message?: string;
  /** Terminó bien: con plaza o, si hay `position`, en la lista de espera. El enlace solo se conoce ahora. */
  registered?: { email: string; url: string; position?: number;
    /** Ha pedido avisos: falta que los confirme desde su correo. */
    announcements?: boolean;
    /** Si se ha apuntado a varias fechas de una serie: cada una con su enlace y su puesto, si espera. */
    dates?: { when: string; url: string; position?: number }[] };
};
export type RegistrationStatus = 'active' | 'waiting' | 'cancelled';
export const REGISTRATION_STATUS = { active: 'Activa', waiting: 'En espera', cancelled: 'Cancelada' } as const satisfies Record<RegistrationStatus, string>;
/** Una inscripción, tal como la muestra el panel. */
export type Person = {
  id: string; fullName: string; email: string; centerId: string; centerName: string; attendance: Attendance;
  status: RegistrationStatus; createdAt: string; cancelledAt: string | null;
  /** Puesto en la lista de espera, si aún espera. */
  position?: number;
  /** Cuándo consiguió plaza desde la lista. */
  promotedAt: string | null;
  /** La dejó la propia persona. */
  selfCancelled: boolean;
  /** Hora a la que se escaneó su QR, «18:24». */
  arrivedAt: string | null;
  others: { id: string; name: string; state: string }[];
};
/** Una persona, reconocida por su correo, con sus actividades de la más reciente a la más antigua. */
export type Participant = {
  email: string; fullName: string; centerName: string;
  activities: { id: string; name: string; day: string; date: string; state: string; result: 'upcoming' | Attendance }[];
};
export type FormState = { errors?: Partial<Record<keyof EventValues | 'repeat', string>>; message?: string; ok?: boolean;
  /** Acaba de publicarse: se ofrece anunciarla. */
  published?: boolean };
export type AccessState = {
  errors?: Partial<Record<'fullName' | 'email' | 'role' | 'centers', string>>; message?: string; ok?: boolean;
  /** Código del enlace recién creado. Solo se muestra una vez: en la base de datos queda su huella. */
  token?: string;
  /** El enlace también se le ha enviado por correo. */
  mailed?: boolean;
};
