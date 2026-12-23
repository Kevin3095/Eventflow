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
/** Fecha por partes para las tarjetas: 15, «ene» y «viernes, 18:30». */
export const dateParts = (date: Date) => ({ day: day.format(date), month: month.format(date), when: when.format(date) });

/** Permite encontrar «Pérez» escribiendo «perez». */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const isEmail = (text: string) => text.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);

export const ATTENDANCE = { pending: 'Sin registrar', attended: 'Asistió', absent: 'No asistió' } as const;
export type Attendance = keyof typeof ATTENDANCE;

export type EventStatus = keyof typeof STATUS;
export type Center = { id: string; name: string; active: boolean };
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
export type FormState = { errors?: Partial<Record<keyof EventValues, string>>; message?: string; ok?: boolean };
