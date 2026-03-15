'use client';

interface Props {
  status: 'healthy' | 'degraded' | 'offline';
  size?: 'sm' | 'md';
}

const CONFIG = {
  healthy:  { dot: 'bg-emerald-400', ring: 'ring-emerald-400/40', label: 'HEALTHY',  text: 'text-emerald-400' },
  degraded: { dot: 'bg-amber-400',   ring: 'ring-amber-400/40',   label: 'DEGRADED', text: 'text-amber-400'   },
  offline:  { dot: 'bg-red-400',     ring: 'ring-red-400/40',     label: 'OFFLINE',  text: 'text-red-400'     },
};

export default function SensorStatusDot({ status, size = 'md' }: Props) {
  const cfg = CONFIG[status] ?? CONFIG.offline;
  const dotSize = size === 'sm' ? 'h-2 w-2' : 'h-3 w-3';

  return (
    <div className="flex items-center gap-1.5">
      <span className={`relative flex shrink-0 ${dotSize}`}>
        <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-60 ${cfg.dot}`} />
        <span className={`relative inline-flex rounded-full ${dotSize} ${cfg.dot}`} />
      </span>
      <span className={`text-xs font-semibold tracking-wide ${cfg.text}`}>{cfg.label}</span>
    </div>
  );
}
