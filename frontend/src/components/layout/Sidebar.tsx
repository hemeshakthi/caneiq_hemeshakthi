'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CircuitBoard,
  LayoutDashboard,
  Settings,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { useCaneIQStore } from '@/store';
import { useQuery } from '@tanstack/react-query';
import { healthApi } from '@/lib/api';

const NAV_GROUPS = [
  {
    label: 'Operations',
    items: [
      { href: '/dashboard', label: 'Dashboard',    icon: LayoutDashboard },
      { href: '/grading',   label: 'Live Grading', icon: Zap             },
      { href: '/alerts',    label: 'Alerts',        icon: AlertTriangle,  badge: true },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { href: '/analytics', label: 'Analytics', icon: BarChart3  },
      { href: '/roi',       label: 'ROI',        icon: TrendingUp },
    ],
  },
  {
    label: 'System',
    items: [
      { href: '/settings', label: 'Settings', icon: Settings },
    ],
  },
] as const;

export default function Sidebar() {
  const pathname     = usePathname();
  const streamConnected = useCaneIQStore((s) => s.streamConnected);
  const unreadAlerts    = useCaneIQStore((s) => s.unreadAlerts);

  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: healthApi.check,
    refetchInterval: 60_000,
  });

  return (
    <aside className="fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-gray-800 bg-[#0d1117]">

      {/* ── Logo ─────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 border-b border-gray-800 px-4 py-5">
        <div className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 ring-1 ring-emerald-500/30">
          <CircuitBoard className="h-5 w-5 text-emerald-400" />
          {streamConnected && (
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse-ring ring-2 ring-[#0d1117]" />
          )}
        </div>
        <div>
          <span className="font-heading text-[15px] font-bold tracking-tight text-white">CaneIQ</span>
          <span className="ml-2 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-400 ring-1 ring-amber-500/30">
            ISMA
          </span>
          <p className="text-[11px] text-gray-500 leading-none mt-0.5">SugarNXT Platform</p>
        </div>
      </div>

      {/* ── Nav ──────────────────────────────────────────────── */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5 scrollbar-hide">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-gray-600">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const { href, label, icon: Icon } = item;
                const badge = 'badge' in item && item.badge;
                const active = pathname === href || pathname.startsWith(href + '/');
                return (
                  <Link
                    key={href}
                    href={href}
                    className={active ? 'nav-active' : 'nav-link'}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1">{label}</span>
                    {badge && unreadAlerts > 0 && (
                      <span className="ml-auto flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                        {unreadAlerts > 9 ? '9+' : unreadAlerts}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* ── System status ──────────────────────────────────────── */}
      <div className="border-t border-gray-800 p-4 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-gray-500">Backend</span>
          <span className={health?.status === 'healthy' ? 'text-emerald-400' : 'text-red-400'}>
            {health?.status ?? 'connecting…'}
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-gray-500">Model</span>
          <span className="font-mono text-gray-300">
            {health?.model_loaded ? `v${health.version}` : '—'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-gray-600">
          <Activity className="h-3 w-3" />
          MAE ±0.18% · 47 ms p95
        </div>
      </div>
    </aside>
  );
}
