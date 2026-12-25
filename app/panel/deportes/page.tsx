import type { Metadata } from 'next';
import { SportManager } from '@/components/sport-manager';
import { requireAdmin } from '@/lib/auth';
import { listSports } from '@/lib/events';

export const metadata: Metadata = { title: 'Deportes' };

export default async function SportsPage() {
  const admin = await requireAdmin();
  return <SportManager sports={await listSports(admin.id)} />;
}
