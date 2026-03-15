'use client';

import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, X } from 'lucide-react';
import type { DriftReport } from '@/types';

interface Props {
  drift: DriftReport | null;
  onDismiss: () => void;
}

export default function DriftBanner({ drift, onDismiss }: Props) {
  const router = useRouter();
  const visible = drift?.drift_detected === true;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          className="fixed bottom-0 left-60 right-0 z-50 border-t border-amber-500/30"
          style={{ background: 'linear-gradient(90deg, rgba(245,158,11,0.18) 0%, rgba(120,60,0,0.12) 100%)' }}
        >
          <div className="flex items-center gap-4 px-6 py-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" />

            <div className="flex-1 min-w-0">
              <span className="font-semibold text-amber-300 text-sm">
                Model Drift Detected
              </span>
              {drift!.affected_features.length > 0 && (
                <span className="text-amber-400/70 text-sm ml-2">
                  — {drift!.affected_features.join(', ')}
                </span>
              )}
              <span className="font-mono ml-4 text-xs text-amber-400/60">
                PSI: {drift!.overall_drift_score.toFixed(3)}
                &nbsp;·&nbsp;
                Severity: {drift!.severity}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => router.push('/analytics#drift')}
                className="rounded-lg border border-amber-500/40 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/30 transition-colors"
              >
                View Report
              </button>
              <button
                onClick={onDismiss}
                className="rounded-lg p-1.5 text-amber-400/60 hover:text-amber-300 hover:bg-amber-500/10 transition-colors"
                aria-label="Dismiss"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
