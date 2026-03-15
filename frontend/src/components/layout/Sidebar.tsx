'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AlertTriangle, BarChart2, FlaskConical, LayoutDashboard,
  Leaf, Settings, TrendingUp,
} from 'lucide-react';
import { clsx } from 'clsx';
import { NAV_LINKS } from '@/lib/constants';

const ICONS: Record<string, React.ReactNode> = {
  LayoutDashboard: <LayoutDashboard className="h-4 w-4" />,
  FlaskConical:    <FlaskConical className="h-4 w-4" />,
  BarChart2:       <BarChart2 className="h-4 w-4" />,
  TrendingUp:      <TrendingUp className="h-4 w-4" />,
  Bell:            <AlertTriangle className="h-4 w-4" />,
  Settings:        <Settings className="h-4 w-4" />,
};

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-56 shrink-0 flex flex-col bg-gray-900 border-r border-gray-800">
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-4 py-5 border-b border-gray-800">
        <div className="p-1.5 rounded-lg bg-caneiq-600/20 ring-1 ring-caneiq-600/30">
          <Leaf className="h-5 w-5 text-caneiq-400" />
        </div>
        <div>
          <span className="font-bold text-white text-sm">CaneIQ</span>
          <span className="block text-xs text-gray-500">v1.0.0</span>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 p-3 space-y-0.5">
        {NAV_LINKS.map(({ href, label, icon }) => {
          const active = pathname === href || pathname.startsWith(href + '/');
          return (
            <Link
              key={href}
              href={href}
              className={clsx(
                'sidebar-link',
                active && 'sidebar-link-active',
              )}
            >
              {ICONS[icon]}
              {label}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="p-4 border-t border-gray-800">
        <p className="text-xs text-gray-600 text-center">
          MAE ±0.18% · 47ms latency
        </p>
      </div>
    </aside>
  );
}
