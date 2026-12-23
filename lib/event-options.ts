// Textos y tipos compartidos entre servidor y navegador.
export const CATEGORIES = {
  deporte: 'Deporte', bienestar: 'Bienestar', formacion: 'Formación', social: 'Social', otro: 'Otro',
} as const;

export type Category = keyof typeof CATEGORIES;

export const STATUS = { draft: 'Borrador', published: 'Publicado', cancelled: 'Cancelado' } as const;

export const formatDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Madrid' });

const madrid = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-ES', { ...options, timeZone: 'Europe/Madrid' });
const day = madrid({ day: 'numeric' });
const month = madrid({ month: 'short' });
const when = madrid({ weekday: 'long', hour: 'numeric', minute: '2-digit' });
export const formatDay = madrid({ day: 'numeric', month: 'long' });
export const formatShort = madrid({ day: 'numeric', month: 'short', year: 'numeric' });
export const formatToday = madrid({ weekday: 'long', day: 'numeric', month: 'long' });
/** Fecha por partes para las tarjetas: 15, «ene» y «viernes, 18:30». */
export const dateParts = (date: Date) => ({ day: day.format(date), month: month.format(date), when: when.format(date) });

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
  name: string; description: string; category: string; centerId: string; location: string; contact: string;
  startsAt: string; endsAt: string; registrationDeadline: string; capacity: string;
};
export type RegistrationValues = { fullName: string; email: string; workCenterId: string };
export type RegistrationState = {
  errors?: Partial<Record<keyof RegistrationValues, string>>; message?: string; registeredEmail?: string;
};
/** Una inscripción, tal como la muestra el panel. */
export type Person = {
  id: string; fullName: string; email: string; centerId: string; centerName: string; attendance: Attendance;
  createdAt: string; cancelledAt: string | null;
  others: { id: string; name: string; state: string }[];
};
/** Una persona, reconocida por su correo, con sus actividades de la más reciente a la más antigua. */
export type Participant = {
  email: string; fullName: string; centerName: string;
  activities: { id: string; name: string; day: string; date: string; state: string; result: 'upcoming' | Attendance }[];
};
export type FormState = { errors?: Partial<Record<keyof EventValues, string>>; message?: string; ok?: boolean };
export type AccessState = {
  errors?: Partial<Record<'fullName' | 'email' | 'role' | 'centers', string>>; message?: string; ok?: boolean;
  /** Código del enlace recién creado. Solo se muestra una vez: en la base de datos queda su huella. */
  token?: string;
};
