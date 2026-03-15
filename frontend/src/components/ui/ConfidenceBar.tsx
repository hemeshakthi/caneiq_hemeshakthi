'use client';

interface Props {
  confidence: number; // 0-1
  width?: number;
}

export default function ConfidenceBar({ confidence, width = 64 }: Props) {
  const pct = Math.round(confidence * 100);
  const color =
    pct >= 80 ? '#10B981' :
    pct >= 60 ? '#F59E0B' :
                '#EF4444';

  return (
    <div
      className="relative"
      title={`Confidence: ${pct}%`}
      style={{ width }}
    >
      <div className="h-1 rounded-full bg-gray-700">
        <div
          className="h-1 rounded-full transition-all duration-500"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
      <span className="block mt-0.5 text-[10px] font-mono tabular-nums text-gray-500">
        {pct}%
      </span>
    </div>
  );
}
