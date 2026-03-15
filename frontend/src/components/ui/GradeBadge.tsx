'use client';

import { GRADE_CONFIG } from '@/types';
import type { Grade } from '@/types';

interface Props {
  grade: Grade;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE = {
  sm: 'px-1.5 py-0.5 text-[10px] gap-1',
  md: 'px-2.5 py-0.5 text-xs gap-1.5',
  lg: 'px-3 py-1 text-sm gap-2',
} as const;

const DOT_SIZE = {
  sm: 'h-1.5 w-1.5',
  md: 'h-2 w-2',
  lg: 'h-2.5 w-2.5',
} as const;

export default function GradeBadge({ grade, size = 'md' }: Props) {
  const cfg = GRADE_CONFIG[grade];
  if (!cfg) return null;

  return (
    <span
      className={`inline-flex items-center rounded-full font-heading font-semibold ring-1 ${cfg.bg} ${cfg.text} ${cfg.ring} ${SIZE[size]}`}
    >
      <span
        className={`rounded-full shrink-0 ${DOT_SIZE[size]}`}
        style={{ backgroundColor: cfg.color }}
      />
      {cfg.label}
    </span>
  );
}
