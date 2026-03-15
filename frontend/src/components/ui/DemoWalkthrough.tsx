'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BarChart2, FlaskConical, Gauge, LayoutDashboard, TrendingUp, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCaneIQStore } from '@/store';

interface Step {
  title:       string;
  description: string;
  Icon:        LucideIcon;
  hint:        string;  // short "look here" hint
}

const STEPS: Step[] = [
  {
    title:       'Live KPI Strip',
    description: 'The four cards at the top update in real-time with each truck arrival — total revenue, trucks graded today, average Pol%, and active alerts.',
    Icon:        LayoutDashboard,
    hint:        'Top of the dashboard',
  },
  {
    title:       'Real-time Pol Gauge',
    description: 'The spring-animated needle shows the latest Pol% reading from the 3-model ensemble. Zone colours indicate grade: red = substandard, emerald = Grade A, violet = Premium.',
    Icon:        Gauge,
    hint:        'Left panel, large gauge',
  },
  {
    title:       'Truck Feed & SHAP',
    description: 'Click any row in the truck feed table to open the SHAP attribution slide-over — showing exactly which sensor features drove the grade decision.',
    Icon:        BarChart2,
    hint:        'Centre table — click a row',
  },
  {
    title:       'Simulate Truck Arrival',
    description: 'Click "New Grading" in the top bar to simulate a full truck arrival with NIR spectrum, camera image, and brix/moisture inputs through the ensemble pipeline.',
    Icon:        FlaskConical,
    hint:        '"New Grading" button — top right',
  },
  {
    title:       'ROI Financial Impact',
    description: 'Visit the ROI page to see ₹ revenue projections, grade-value vs flat-rate comparison, and seasonal forecasts — all in Indian number format.',
    Icon:        TrendingUp,
    hint:        'Sidebar → ROI Projection',
  },
];

const TOUR_KEY = 'caneiq_tour_seen';

export default function DemoWalkthrough() {
  const { tourActive, stopTour } = useCaneIQStore();
  const [step, setStep] = useState(0);

  // Auto-trigger on first login
  useEffect(() => {
    const seen = localStorage.getItem(TOUR_KEY);
    if (seen === 'false') {
      // Delay slightly so dashboard has time to render
      const t = setTimeout(() => {
        useCaneIQStore.getState().startTour();
        localStorage.setItem(TOUR_KEY, 'true');
      }, 1800);
      return () => clearTimeout(t);
    }
  }, []);

  function close() {
    stopTour();
    setStep(0);
  }

  function next() {
    if (step < STEPS.length - 1) setStep((s) => s + 1);
    else close();
  }

  function prev() {
    if (step > 0) setStep((s) => s - 1);
  }

  const current = STEPS[step];
  const StepIcon = current.Icon;

  return (
    <AnimatePresence>
      {tourActive && (
        <>
          {/* Overlay */}
          <motion.div
            key="overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm"
            onClick={close}
          />

          {/* Tour card — centred */}
          <motion.div
            key={`step-${step}`}
            initial={{ opacity: 0, scale: 0.92, y: 20 }}
            animate={{ opacity: 1, scale: 1,    y: 0  }}
            exit={{    opacity: 0, scale: 0.92, y: 20 }}
            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
            className="fixed left-1/2 top-1/2 z-[61] w-[460px] max-w-[90vw] -translate-x-1/2 -translate-y-1/2"
          >
            <div className="rounded-2xl border border-emerald-500/25 bg-[#0D1421] shadow-[0_0_60px_rgba(16,185,129,0.12)] overflow-hidden">
              {/* Progress bar */}
              <div className="h-0.5 bg-white/5">
                <motion.div
                  className="h-full bg-emerald-500"
                  animate={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
                  transition={{ duration: 0.4, ease: 'easeOut' }}
                />
              </div>

              <div className="p-7">
                {/* Step counter + close */}
                <div className="mb-5 flex items-center justify-between">
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-400">
                    Step {step + 1} of {STEPS.length}
                  </span>
                  <button
                    onClick={close}
                    className="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-white/5 hover:text-gray-300"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Icon + title */}
                <div className="mb-4 flex items-start gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 ring-1 ring-emerald-500/20">
                    <StepIcon className="h-6 w-6 text-emerald-400" />
                  </div>
                  <div>
                    <h3 className="font-heading text-lg font-bold text-white">{current.title}</h3>
                    <p className="mt-0.5 text-xs text-emerald-500/70">
                      📍 {current.hint}
                    </p>
                  </div>
                </div>

                {/* Description */}
                <p className="mb-6 text-sm leading-relaxed text-gray-400">
                  {current.description}
                </p>

                {/* Step dots */}
                <div className="mb-5 flex justify-center gap-1.5">
                  {STEPS.map((_, i) => (
                    <button
                      key={i}
                      onClick={() => setStep(i)}
                      className={`h-1.5 rounded-full transition-all ${
                        i === step
                          ? 'w-6 bg-emerald-500'
                          : 'w-1.5 bg-white/15 hover:bg-white/30'
                      }`}
                    />
                  ))}
                </div>

                {/* Prev / Next */}
                <div className="flex gap-2">
                  <button
                    onClick={prev}
                    disabled={step === 0}
                    className="flex-1 rounded-lg border border-white/10 bg-white/5 py-2.5 text-sm font-semibold text-gray-400 transition-colors hover:text-gray-200 disabled:opacity-30"
                  >
                    ← Previous
                  </button>
                  <button
                    onClick={next}
                    className="flex-1 rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
                  >
                    {step === STEPS.length - 1 ? 'Done ✓' : 'Next →'}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
