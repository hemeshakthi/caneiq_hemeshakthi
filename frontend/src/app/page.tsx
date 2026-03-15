'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ArrowRight, Cpu, Eye, Zap } from 'lucide-react';

// ── Architecture diagram ──────────────────────────────────────────────────────
function ArchDiagram() {
  const nodes = [
    { label: 'Sensor Array',  sub: 'NIR · RGB · Brix',      x: 60  },
    { label: 'Edge (Jetson)', sub: 'Orin Nano · 47ms',       x: 220 },
    { label: 'FastAPI',       sub: 'Ensemble · SHAP',        x: 380 },
    { label: 'Dashboard',     sub: 'Live · ROI · Alerts',    x: 540 },
  ];

  return (
    <svg viewBox="0 0 660 100" className="mx-auto w-full max-w-2xl" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <style>{`
          @keyframes dashFlow { to { stroke-dashoffset: -20; } }
          .flow-line { animation: dashFlow 1.4s linear infinite; }
        `}</style>
      </defs>

      {/* Connecting lines */}
      {[160, 320, 480].map((x) => (
        <line key={x} x1={x} y1={35} x2={x + 60} y2={35}
          stroke="#10B981" strokeWidth="1.5" strokeDasharray="6 4"
          className="flow-line" opacity="0.55" />
      ))}

      {/* Arrow heads */}
      {[217, 377, 537].map((x) => (
        <polygon key={x} points={`${x},30 ${x + 8},35 ${x},40`}
          fill="#10B981" opacity="0.65" />
      ))}

      {/* Nodes */}
      {nodes.map(({ label, sub, x }) => (
        <g key={label} transform={`translate(${x}, 12)`}>
          <rect x="0" y="0" width="100" height="46" rx="7"
            fill="#0F1726" stroke="#10B981" strokeWidth="1" opacity="0.95" />
          <text x="50" y="19" textAnchor="middle"
            fill="#E5E7EB" fontSize="9" fontFamily="system-ui" fontWeight="600">{label}</text>
          <text x="50" y="32" textAnchor="middle"
            fill="#6B7280" fontSize="7.5" fontFamily="monospace">{sub}</text>
        </g>
      ))}
    </svg>
  );
}

// ── Feature cards ─────────────────────────────────────────────────────────────
const FEATURES = [
  {
    Icon:  Zap,
    title: 'Multi-Modal Fusion',
    desc:  'RGB camera + NIR spectrum + tabular sensor data fused via cross-attention ensemble. XGBoost · Ridge · CNN — three models, one consensus.',
    tag:   '3-model ensemble',
    color: 'emerald',
  },
  {
    Icon:  Eye,
    title: 'SHAP Explainability',
    desc:  'Per-prediction waterfall chart showing which features drove the grade decision. Natural language explanation generated for every truck.',
    tag:   'Full audit trail',
    color: 'violet',
  },
  {
    Icon:  Cpu,
    title: 'Industrial Ready',
    desc:  'Jetson Orin Nano edge deployment. MQTT + OPC-UA integration. 47ms inference latency. Designed for real mill environments.',
    tag:   '47ms · Edge',
    color: 'amber',
  },
] as const;

type ColorKey = 'emerald' | 'violet' | 'amber';
const COLOR_MAP: Record<ColorKey, { ring: string; bg: string; text: string; badge: string }> = {
  emerald: { ring: 'ring-emerald-500/20', bg: 'bg-emerald-500/10', text: 'text-emerald-400', badge: 'bg-emerald-500/15 text-emerald-400' },
  violet:  { ring: 'ring-violet-500/20',  bg: 'bg-violet-500/10',  text: 'text-violet-400',  badge: 'bg-violet-500/15 text-violet-400'  },
  amber:   { ring: 'ring-amber-500/20',   bg: 'bg-amber-500/10',   text: 'text-amber-400',   badge: 'bg-amber-500/15 text-amber-400'   },
};

export default function LandingPage() {
  const router = useRouter();

  // Redirect if already logged in
  useEffect(() => {
    const role = localStorage.getItem('caneiq_role');
    if (role === 'operator' || role === 'manager' || role === 'finance') {
      router.replace('/dashboard');
    }
  }, [router]);

  return (
    <div
      className="min-h-screen bg-[#0A0E1A] text-white"
      style={{
        backgroundImage:
          'repeating-linear-gradient(45deg, rgba(16,185,129,0.02) 0px, rgba(16,185,129,0.02) 1px, transparent 1px, transparent 24px)',
      }}
    >
      {/* ── Nav ──────────────────────────────────────────────────────────── */}
      <nav className="sticky top-0 z-10 flex items-center justify-between border-b border-white/5 bg-[#0A0E1A]/80 px-6 py-4 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <span className="font-heading text-xl font-extrabold text-white">CaneIQ</span>
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-amber-400">
            ISMA SugarNXT 2025
          </span>
        </div>
        <Link
          href="/login"
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
        >
          View Demo
        </Link>
      </nav>

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative flex flex-col items-center justify-center overflow-hidden px-6 py-24 text-center">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_50%_50%,rgba(16,185,129,0.07)_0%,transparent_70%)]" />
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="relative"
        >
          <h1 className="font-heading text-7xl font-extrabold tracking-tight text-white sm:text-8xl">
            CaneIQ
          </h1>
          <p className="mx-auto mt-4 max-w-xl font-heading text-xl text-gray-400 sm:text-2xl">
            Precision AI for Sugarcane Grading
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-1 font-mono text-sm text-emerald-400">
            <span>±0.18% Pol% accuracy</span>
            <span className="text-gray-700">·</span>
            <span>47ms inference</span>
            <span className="text-gray-700">·</span>
            <span>SHAP explainable</span>
          </div>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/login?role=manager"
              className="flex items-center gap-2 rounded-xl bg-emerald-600 px-7 py-3.5 text-base font-semibold text-white shadow-[0_0_20px_rgba(16,185,129,0.35)] transition-all hover:bg-emerald-500 hover:shadow-[0_0_28px_rgba(16,185,129,0.5)]"
            >
              View Live Demo <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-white/10 bg-white/5 px-7 py-3.5 text-base font-semibold text-gray-300 transition-colors hover:border-white/20 hover:text-white"
            >
              Sign In
            </Link>
          </div>
        </motion.div>
      </section>

      {/* ── Feature cards ────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-6 pb-20">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          {FEATURES.map(({ Icon, title, desc, tag, color }, i) => {
            const c = COLOR_MAP[color];
            return (
              <motion.div
                key={title}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 + i * 0.08, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                className={`rounded-2xl border border-white/8 bg-white/3 p-6 ring-1 ${c.ring}`}
              >
                <div className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl ring-1 ${c.bg} ${c.ring}`}>
                  <Icon className={`h-5 w-5 ${c.text}`} />
                </div>
                <h3 className="mb-2 font-heading text-base font-bold text-white">{title}</h3>
                <p className="mb-4 text-sm leading-relaxed text-gray-500">{desc}</p>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${c.badge}`}>{tag}</span>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* ── Accuracy comparison ───────────────────────────────────────────── */}
      <section className="mx-auto max-w-4xl px-6 pb-20">
        <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[1fr_auto_1fr]">
          {/* Manual */}
          <div className="rounded-2xl border border-red-500/20 bg-red-500/5 p-6 text-center">
            <p className="mb-3 font-heading text-sm font-semibold uppercase tracking-wider text-red-400">
              Manual Estimation
            </p>
            <p className="font-mono text-3xl font-bold text-red-400">±1.5%</p>
            <p className="mt-1 text-xs text-gray-600">Pol% error</p>
            <div className="mt-4 space-y-1 text-left text-xs text-gray-600">
              <p>✗ No audit trail</p>
              <p>✗ Operator-dependent</p>
              <p>✗ Slow (~5 min/truck)</p>
            </div>
          </div>

          {/* Delta */}
          <div className="flex flex-col items-center gap-2 px-4">
            <div className="rounded-full border border-emerald-500/25 bg-emerald-500/15 px-4 py-2 text-center">
              <p className="font-heading text-lg font-extrabold text-emerald-400">8.3×</p>
              <p className="text-[10px] text-emerald-600">more accurate</p>
            </div>
          </div>

          {/* CaneIQ */}
          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-6 text-center">
            <p className="mb-3 font-heading text-sm font-semibold uppercase tracking-wider text-emerald-400">
              CaneIQ AI
            </p>
            <p className="font-mono text-3xl font-bold text-emerald-400">±0.18%</p>
            <p className="mt-1 text-xs text-gray-600">Pol% error</p>
            <div className="mt-4 space-y-1 text-left text-xs text-gray-600">
              <p>✓ Full SHAP audit trail</p>
              <p>✓ 3-model ensemble</p>
              <p>✓ 47ms / truck</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Architecture diagram ──────────────────────────────────────────── */}
      <section className="mx-auto max-w-3xl px-6 pb-20">
        <p className="mb-8 text-center font-heading text-sm uppercase tracking-widest text-gray-600">
          System Architecture
        </p>
        <div className="rounded-2xl border border-white/8 bg-white/3 p-8">
          <ArchDiagram />
        </div>
      </section>

      {/* ── Footer ───────────────────────────────────────────────────────── */}
      <footer className="border-t border-white/5 py-6 text-center text-xs text-gray-700">
        Built for ISMA SugarNXT 2025 · CaneIQ Team · v1.0.0
      </footer>
    </div>
  );
}
