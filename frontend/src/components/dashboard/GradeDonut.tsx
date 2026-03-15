'use client';

import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { GRADE_CONFIG } from '@/types';
import type { Grade, AnalyticsSummary } from '@/types';

interface Props {
  summary: AnalyticsSummary | null;
  isLoading?: boolean;
}

const GRADES: Grade[] = ['PREMIUM', 'GRADE_A', 'GRADE_B', 'GRADE_C', 'SUBSTANDARD'];

function getCount(summary: AnalyticsSummary, grade: Grade): number {
  const map: Record<Grade, number> = {
    PREMIUM:     summary.premium_count,
    GRADE_A:     summary.grade_a_count,
    GRADE_B:     summary.grade_b_count,
    GRADE_C:     summary.grade_c_count,
    SUBSTANDARD: summary.substandard_count,
  };
  return map[grade] ?? 0;
}

export default function GradeDonut({ summary, isLoading }: Props) {
  if (isLoading) {
    return (
      <div className="card flex flex-col items-center justify-center min-h-[260px]">
        <div className="h-40 w-40 rounded-full skeleton" />
        <div className="mt-4 space-y-2 w-full max-w-[160px]">
          {[...Array(5)].map((_, i) => <div key={i} className="h-3 skeleton rounded" />)}
        </div>
      </div>
    );
  }

  const data = GRADES.map((g) => ({
    name: GRADE_CONFIG[g].label,
    value: summary ? getCount(summary, g) : 0,
    color: GRADE_CONFIG[g].color,
    grade: g,
  })).filter((d) => d.value > 0);

  const total = data.reduce((s, d) => s + d.value, 0);

  return (
    <div className="card flex flex-col">
      <h3 className="font-heading text-sm font-semibold text-gray-300 mb-4">Today's Grade Mix</h3>

      <div className="flex-1 flex flex-col items-center">
        {/* Donut */}
        <div className="relative" style={{ width: 180, height: 180 }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data.length > 0 ? data : [{ name: 'empty', value: 1, color: '#1F2937', grade: 'GRADE_A' as Grade }]}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={85}
                dataKey="value"
                startAngle={90}
                endAngle={-270}
                strokeWidth={2}
                stroke="#0A0E1A"
                isAnimationActive
                animationBegin={0}
                animationDuration={800}
              >
                {data.map((entry, i) => (
                  <Cell key={i} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8, fontSize: 12 }}
                formatter={(v: number, name: string) => [`${v} trucks (${total > 0 ? ((v/total)*100).toFixed(0) : 0}%)`, name]}
              />
            </PieChart>
          </ResponsiveContainer>

          {/* Center text */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="font-mono text-xl font-bold text-white">{total}</span>
            <span className="text-[10px] text-gray-500">trucks</span>
          </div>
        </div>

        {/* Legend */}
        <div className="mt-4 w-full space-y-1.5">
          {GRADES.map((g) => {
            const count = summary ? getCount(summary, g) : 0;
            const cfg = GRADE_CONFIG[g];
            const pct = total > 0 ? ((count / total) * 100).toFixed(0) : '0';
            return (
              <div key={g} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: cfg.color }} />
                  <span className="text-gray-400">{cfg.label}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-gray-300">{count}</span>
                  <span className="font-mono text-gray-600 w-8 text-right">{pct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
