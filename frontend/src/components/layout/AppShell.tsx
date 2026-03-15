'use client';

import { useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import Sidebar from './Sidebar';
import Header from './Header';
import { useCaneIQStore } from '@/store';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 2,
    },
  },
});

function ShellInner({ children }: { children: React.ReactNode }) {
  const searchParams = useSearchParams();
  const setDemoMode  = useCaneIQStore((s) => s.setDemoMode);

  useEffect(() => {
    if (searchParams.get('demo') === 'true') {
      setDemoMode(true);
    }
  }, [searchParams, setDemoMode]);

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
