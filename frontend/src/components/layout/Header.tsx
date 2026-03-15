'use client';

import { useQuery } from '@tanstack/react-query';
import { healthApi } from '@/lib/api';
import { Bell, Wifi, WifiOff } from 'lucide-react';
import Link from 'next/link';

export default function Header() {
  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: healthApi.check,
    refetchInterval: 60_000,
  });

  const isOnline = health?.status === 'healthy';

  return (
    <header className="flex items-center justify-between px-6 py-3 bg-gray-900 border-b border-gray-800">
      <div className="flex items-center gap-2">
        {isOnline ? (
          <Wifi className="h-4 w-4 text-green-400" />
        ) : (
          <WifiOff className="h-4 w-4 text-red-400" />
        )}
        <span className="text-xs text-gray-400">
          {isOnline ? `API Online · Model ${health?.model_loaded ? 'loaded' : 'loading'}` : 'API Offline'}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <Link href="/alerts" className="p-1.5 rounded-lg hover:bg-gray-800 transition-colors">
          <Bell className="h-4 w-4 text-gray-400" />
        </Link>
        <div className="h-7 w-7 rounded-full bg-caneiq-600/30 flex items-center justify-center text-xs font-bold text-caneiq-400">
          M
        </div>
      </div>
    </header>
  );
}
