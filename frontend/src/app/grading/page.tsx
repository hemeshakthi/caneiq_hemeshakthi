import type { Metadata } from 'next';
import AppShell from '@/components/layout/AppShell';
import GradingClient from './GradingClient';

export const metadata: Metadata = { title: 'Grading' };

export default function GradingPage() {
  return (
    <AppShell>
      <GradingClient />
    </AppShell>
  );
}
