// Textos y tipos compartidos entre servidor y navegador.
export const CATEGORIES = {
  deporte: 'Deporte', bienestar: 'Bienestar', formacion: 'Formación', social: 'Social', otro: 'Otro',
} as const;

export const STATUS = { draft: 'Borrador', published: 'Publicado', cancelled: 'Cancelado' } as const;

export const formatDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Madrid' });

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
export type FormState = { errors?: Partial<Record<keyof EventValues, string>>; message?: string; ok?: boolean };
