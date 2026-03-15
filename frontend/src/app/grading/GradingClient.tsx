'use client';

import { useState } from 'react';
import GradingForm from '@/components/grading/GradingForm';
import GradeResult from '@/components/grading/GradeResult';
import type { GradingResult } from '@/types';

export default function GradingClient() {
  const [result, setResult] = useState<GradingResult | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Sugarcane Grading</h1>
        <p className="text-gray-400 text-sm mt-1">
          Submit sensor readings to get instant Pol% prediction and quality grade
        </p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <GradingForm onResult={setResult} />
        {result && <GradeResult result={result} />}
      </div>
    </div>
  );
}
