// Avisos por correo: lo que se ha enviado, los recordatorios, los textos y a quién se puede escribir.
import { asUser } from './db';
import type { EditableKind, MailKind, MailText } from './mail-templates';

export type Notice = {
  kind: MailKind; eventId: string; eventName: string;
  /** Solo en los mensajes que escribe quien organiza. */
  subject: string;
  people: number; sent: number; failed: number; at: Date;
};
/** Correos de una actividad que gestiona la persona conectada, agrupados por envío. Los 100 más recientes. */
export const listNotices = (userId: string, kind: MailKind | null, eventId: string | null): Promise<Notice[]> => asUser(userId, async (c) =>
  (await c.query('select * from public.list_notices($1, $2)', [kind, eventId])).rows);

export const listNoticeEvents = (userId: string): Promise<{ id: string; name: string }[]> => asUser(userId, async (c) =>
  (await c.query('select id, name from public.list_notice_events()')).rows);

export type NoticeStatus = { sentToday: number; queued: number; failed: { id: number; kind: MailKind; to: string; event: string | null; at: string }[] };
export const getNoticeStatus = (userId: string): Promise<NoticeStatus> => asUser(userId, async (c) =>
  (await c.query('select * from public.get_notice_status()')).rows[0]);

export type ReminderSettings = { enabled: boolean; time: string };
export const getReminderSettings = (userId: string): Promise<ReminderSettings> => asUser(userId, async (c) =>
  (await c.query('select enabled, "time" from public.get_reminder_settings()')).rows[0]);

export const listUpcomingReminders = (userId: string): Promise<{ id: string; name: string; at: Date; people: number }[]> =>
  asUser(userId, async (c) => (await c.query('select id, name, at, people from public.list_upcoming_reminders()')).rows);

export type MailTexts = Partial<Record<EditableKind, MailText>>;
export const listMailTexts = (adminId: string): Promise<MailTexts> => asUser(adminId, async (c) =>
  Object.fromEntries((await c.query('select kind, subject, title, body from public.list_mail_texts()')).rows
    .map(({ kind, ...text }) => [kind, text])));

export type AnnounceKind = 'new' | 'places';
export type Audience = { active: number; waiting: number; subscribers: number; announced: AnnounceKind[] };
/** Cuántas personas recibirían cada cosa. */
export const getAudience = (userId: string, eventId: string): Promise<Audience> => asUser(userId, async (c) =>
  (await c.query('select active, waiting, subscribers, announced from public.get_audience($1)', [eventId])).rows[0]);
