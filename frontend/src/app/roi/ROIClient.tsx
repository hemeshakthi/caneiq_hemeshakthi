'use client';

import { useState } from 'react';
import ROICalculator from '@/components/roi/ROICalculator';
import ROIChart from '@/components/roi/ROIChart';
import type { ROIResult } from '@/types';

export default function ROIClient() {
  const [result, setResult] = useState<ROIResult | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">ROI Calculator</h1>
        <p className="text-gray-400 text-sm mt-1">
          Quantify financial returns of CaneIQ vs. manual wet-chemistry grading
        </p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ROICalculator onResult={setResult} />
        {result && <ROIChart result={result} />}
      </div>
    </div>
  );
}
