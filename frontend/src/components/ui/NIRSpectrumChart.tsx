'use client';

import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, ReferenceArea } from 'recharts';

interface Props {
  spectrum: number[];
  height?: number;
}

// Convert 64-band index to approximate wavelength (1100–2045nm range)
function indexToWl(i: number) { return 1100 + i * (945 / 63); }

const CustomTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded border border-gray-700 bg-gray-900 px-2 py-1 text-[10px]">
      <span className="font-mono text-gray-300">{payload[0]?.payload?.wl?.toFixed(0)}nm</span>
      <span className="font-mono text-emerald-400 ml-2">{payload[0]?.value?.toFixed(4)}</span>
    </div>
  );
};

export default function NIRSpectrumChart({ spectrum, height = 100 }: Props) {
  const data = spectrum.map((abs, i) => ({
    wl: Math.round(indexToWl(i)),
    abs: Math.max(0, abs),
    i,
  }));

  const minAbs = Math.min(...data.map(d => d.abs));
  const maxAbs = Math.max(...data.map(d => d.abs));

  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="nirGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="#10B981" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#10B981" stopOpacity={0}   />
            </linearGradient>
          </defs>

          {/* Sucrose absorption band ~1680nm */}
          <ReferenceArea x1={1650} x2={1730} fill="#A78BFA" fillOpacity={0.12}
            label={{ value: 'Sucrose', fill: '#A78BFA', fontSize: 8, position: 'insideTop' }} />
          {/* Moisture absorption band ~1450nm */}
          <ReferenceArea x1={1400} x2={1500} fill="#F59E0B" fillOpacity={0.12}
            label={{ value: 'H₂O', fill: '#F59E0B', fontSize: 8, position: 'insideTop' }} />

          <XAxis dataKey="wl" hide />
          <YAxis domain={[minAbs * 0.95, maxAbs * 1.05]} hide />
          <Tooltip content={<CustomTooltip />} />
          <Area
            type="monotone"
            dataKey="abs"
            stroke="#10B981"
            strokeWidth={1.5}
            fill="url(#nirGrad)"
            dot={false}
            isAnimationActive
            animationDuration={600}
          />
        </AreaChart>
      </ResponsiveContainer>

      {/* Wavelength scale */}
      <div className="flex justify-between mt-0.5 text-[9px] font-mono text-gray-700">
        <span>1100nm</span>
        <span>1450nm</span>
        <span>1680nm</span>
        <span>2045nm</span>
      </div>
    </div>
  );
}
