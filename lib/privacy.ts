// Responsable de los datos y plazos. Mientras falte algo, la web pide usar solo datos inventados.
import { cache } from 'react';
import { asAnon, asUser } from './db';
import type { MailKind } from './mail-templates';

export type Privacy = { name: string | null; email: string | null; months: number | null };

export const getPrivacy = cache((): Promise<Privacy> => asAnon(async (c) =>
  (await c.query('select name, email, months from public.get_privacy()')).rows[0] ?? { name: null, email: null, months: null }));

export const isReady = (p: Privacy) => Boolean(p.name && p.email && p.months);

export type DataSettings = {
  name: string | null; email: string | null; keepRegistrations: number | null; keepLog: number | null; sentToday: number;
  failed: { id: number; kind: MailKind; to: string; at: string }[]; backupAt: Date | null; backupPhotos: number | null; photoBytes: string;
};
export const getDataSettings = (adminId: string): Promise<DataSettings> => asUser(adminId, async (c) =>
  (await c.query('select * from public.get_data_settings()')).rows[0]);
