'use client';

import { useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import Sidebar from './Sidebar';
import Header from './Header';
import { useCaneIQStore } from '@/store';
import DemoController from '@/components/ui/DemoController';
import DemoWalkthrough from '@/components/ui/DemoWalkthrough';
import OfflineIndicator from '@/components/ui/OfflineIndicator';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 2,
    },
  },
});

function ShellInner({ children }: { children: React.ReactNode }) {
  const searchParams  = useSearchParams();
  const setDemoMode   = useCaneIQStore((s) => s.setDemoMode);
  const setUserRole   = useCaneIQStore((s) => s.setUserRole);

  // Activate demo mode from ?demo=true query param
  useEffect(() => {
    if (searchParams.get('demo') === 'true') {
      setDemoMode(true);
    }
  }, [searchParams, setDemoMode]);

  // Restore role from localStorage on every mount
  useEffect(() => {
    const stored = localStorage.getItem('caneiq_role');
    if (stored === 'operator' || stored === 'manager' || stored === 'finance') {
      setUserRole(stored);
    }
  }, [setUserRole]);

  return (
    <div className="flex min-h-screen bg-[#0A0E1A]">
      <Sidebar />
      <div className="flex flex-1 flex-col pl-60">
        <Header />
        <main className="flex-1 overflow-y-auto pt-14">
          {/* Radial gradient background glow */}
          <div className="pointer-events-none fixed inset-0 left-60 bg-radial-dark opacity-60" aria-hidden />
          <div className="relative p-6 animate-fade-in">
            {children}
          </div>
        </main>
      </div>

      {/* Floating overlays — always rendered inside the shell */}
      <OfflineIndicator />
      <DemoController />
      <DemoWalkthrough />
    </div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ShellInner>{children}</ShellInner>
      <Toaster
        position="top-right"
        gutter={8}
        toastOptions={{
          style: {
            background: '#111827',
            color: '#F9FAFB',
            border: '1px solid #1F2937',
            borderRadius: '10px',
            fontSize: '13px',
          },
          success: { iconTheme: { primary: '#10B981', secondary: '#F9FAFB' } },
          error:   { iconTheme: { primary: '#EF4444', secondary: '#F9FAFB' } },
        }}
      />
    </QueryClientProvider>
  );
}
