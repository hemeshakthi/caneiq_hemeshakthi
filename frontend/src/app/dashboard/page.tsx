import type { Metadata } from 'next';
import DashboardClient from './DashboardClient';
import AppShell from '@/components/layout/AppShell';

export const metadata: Metadata = { title: 'Dashboard' };

export default function DashboardPage() {
  return (
    <AppShell>
      <DashboardClient />
    </AppShell>
  );
}
