import Link from 'next/link';
import { ArrowRight, BarChart3, CircuitBoard, Cpu, Shield, Zap } from 'lucide-react';

const FEATURES = [
  {
    icon: Cpu,
    title: 'Causally-Grounded AI',
    desc: 'XGBoost + Ridge + Image ensemble with causal masking. MAE ±0.18% Pol — 8× better than manual.',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/10',
  },
  {
    icon: Zap,
    title: '47 ms Edge Inference',
    desc: 'FastAPI backend with ONNX export path. Works offline on raspberry-pi class edge hardware.',
    color: 'text-amber-400',
    bg: 'bg-amber-500/10',
  },
  {
    icon: BarChart3,
    title: 'Real-Time ROI Tracking',
    desc: 'Grade-based INR revenue vs flat-rate benchmark. Seasonal projections across the Oct–Apr crushing window.',
    color: 'text-blue-400',
    bg: 'bg-blue-500/10',
  },
  {
    icon: Shield,
    title: 'Drift & Sensor Monitoring',
    desc: 'PSI-based concept drift detection and NIR sensor health checks with auto-alert escalation.',
    color: 'text-violet-400',
    bg: 'bg-violet-500/10',
  },
];

const ACCURACY_ROWS = [
  { label: 'CaneIQ AI',      mae: '±0.18%', latency: '47 ms',  grade: '94.2%', highlight: true  },
  { label: 'Manual (lab)',   mae: '±1.50%', latency: '4–6 hr', grade: '78.0%', highlight: false },
  { label: 'Legacy refract', mae: '±0.90%', latency: '15 min', grade: '83.0%', highlight: false },
];

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-[#0A0E1A] text-gray-100">

      {/* ── Top nav ───────────────────────────────────────────── */}
      <nav className="flex items-center justify-between px-8 py-5 border-b border-gray-800/60">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 ring-1 ring-emerald-500/30">
            <CircuitBoard className="h-4.5 w-4.5 text-emerald-400" />
          </div>
          <span className="font-heading text-base font-bold text-white">CaneIQ</span>
          <span className="ml-1 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-400 ring-1 ring-amber-500/30">
            ISMA SugarNXT
          </span>
        </div>
        <Link href="/dashboard" className="btn-primary text-sm">
          Open Platform <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </nav>

      {/* ── Hero ──────────────────────────────────────────────── */}
      <section className="relative mx-auto max-w-5xl px-8 py-24 text-center">
        {/* glow */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_40%_at_50%_0%,rgba(16,185,129,0.12)_0%,transparent_60%)]" />

        <div className="relative">
          <span className="mb-6 inline-block rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-semibold text-emerald-400 tracking-wide">
            Phase 4 · Enterprise Design System
          </span>

          <h1 className="font-heading text-6xl font-extrabold leading-[1.08] tracking-tight text-white mb-6">
            AI Cane Grading<br />
            <span className="text-gradient">at Mill Scale</span>
          </h1>

          <p className="mx-auto max-w-2xl text-lg text-gray-400 leading-relaxed mb-8">
            Replace manual refractometer checks with an NIR + camera + brix ensemble model.
            Grade 120 trucks/day with <span className="text-emerald-400 font-semibold">±0.18% Pol accuracy</span> and full SHAP explainability.
          </p>

          <div className="flex items-center justify-center gap-4 mb-16">
            <Link href="/dashboard?demo=true" className="btn-primary px-6 py-3 text-sm">
              View Live Demo <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="http://localhost:8000/docs"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary px-6 py-3 text-sm"
            >
              API Docs
            </a>
          </div>

          {/* Stat strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 max-w-3xl mx-auto">
            {[
              { value: '±0.18%',  label: 'Pol MAE'         },
              { value: '47 ms',   label: 'Inference'        },
              { value: '5 / 5',   label: 'Causal tests'     },
              { value: '₹2,700+', label: '/tonne premium'   },
            ].map(({ value, label }) => (
              <div key={label} className="card py-4 text-center">
                <div className="font-mono text-2xl font-semibold text-emerald-400">{value}</div>
                <div className="mt-1 text-xs text-gray-500">{label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Features ──────────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-8 pb-20">
        <h2 className="font-heading text-center text-2xl font-bold text-white mb-10">
          Everything a sugar mill needs
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {FEATURES.map(({ icon: Icon, title, desc, color, bg }) => (
            <div key={title} className="metric-card flex gap-4">
              <div className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${bg} ring-1 ring-white/5`}>
                <Icon className={`h-5 w-5 ${color}`} />
              </div>
              <div>
                <h3 className="font-semibold text-white mb-1">{title}</h3>
                <p className="text-sm text-gray-400 leading-relaxed">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Accuracy comparison ───────────────────────────────── */}
      <section className="mx-auto max-w-4xl px-8 pb-24">
        <h2 className="font-heading text-center text-2xl font-bold text-white mb-8">
          Accuracy benchmark
        </h2>
        <div className="card overflow-hidden p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-800 text-left text-xs uppercase tracking-wider text-gray-500">
                <th className="px-5 py-3">Method</th>
                <th className="px-5 py-3">Pol MAE</th>
                <th className="px-5 py-3">Turnaround</th>
                <th className="px-5 py-3">Grade Accuracy</th>
              </tr>
            </thead>
            <tbody>
              {ACCURACY_ROWS.map(({ label, mae, latency, grade, highlight }) => (
                <tr
                  key={label}
                  className={`border-b border-gray-800 last:border-0 ${highlight ? 'bg-emerald-950/30' : ''}`}
                >
                  <td className={`px-5 py-3.5 font-medium ${highlight ? 'text-emerald-400' : 'text-gray-300'}`}>
                    {label}
                  </td>
                  <td className="font-mono px-5 py-3.5 text-gray-200">{mae}</td>
                  <td className="font-mono px-5 py-3.5 text-gray-200">{latency}</td>
                  <td className="font-mono px-5 py-3.5 text-gray-200">{grade}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── Footer ─────────────────────────────────────────────── */}
      <footer className="border-t border-gray-800 px-8 py-6 text-center text-xs text-gray-600">
        CaneIQ · ISMA SugarNXT · Built with Next.js 14 + FastAPI + CaneIQEnsemble ML
      </footer>
    </main>
  );
}
