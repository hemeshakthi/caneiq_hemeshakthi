import type { Metadata } from 'next';
import AppShell from '@/components/layout/AppShell';
import AlertsClient from './AlertsClient';

export const metadata: Metadata = { title: 'Alerts' };

export default function AlertsPage() {
  return (
    <AppShell>
      <AlertsClient />
    </AppShell>
  );
}
