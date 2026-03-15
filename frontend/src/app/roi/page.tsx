import type { Metadata } from 'next';
import AppShell from '@/components/layout/AppShell';
import ROIClient from './ROIClient';

export const metadata: Metadata = { title: 'ROI Calculator' };

export default function ROIPage() {
  return (
    <AppShell>
      <ROIClient />
    </AppShell>
  );
}
