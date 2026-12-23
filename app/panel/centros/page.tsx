import type { Metadata } from 'next';
import { CenterManager } from '@/components/center-manager';
import { listCenterCards } from '@/lib/access';
import { requireAdmin } from '@/lib/auth';

export const metadata: Metadata = { title: 'Centros' };

export default async function CentersPage() {
  const admin = await requireAdmin();
  return <CenterManager centers={await listCenterCards(admin.id)} />;
}
