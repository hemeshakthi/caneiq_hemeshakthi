'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Lock, User } from 'lucide-react';
import toast from 'react-hot-toast';

// ── Role config ────────────────────────────────────────────────────────────────
type Role = 'operator' | 'manager' | 'finance';

const ROLES: { id: Role; emoji: string; label: string; desc: string }[] = [
  { id: 'operator', emoji: '🔧', label: 'Operator',         desc: 'Weigh-bridge & grading' },
  { id: 'manager',  emoji: '📊', label: 'Shift Manager',    desc: 'Full analytics view'    },
  { id: 'finance',  emoji: '💼', label: 'Finance Director', desc: 'ROI-focused view'       },
];

// ── SVG: sugarcane stalk + circuit lines ───────────────────────────────────────
function CaneCircuitLogo() {
  return (
    <svg viewBox="0 0 200 320" className="h-60 w-36" xmlns="http://www.w3.org/2000/svg">
      {/* Main stalk */}
      <path d="M100 310 C92 250 108 200 96 140 C85 100 102 60 100 18"
        stroke="#10B981" strokeWidth="3" fill="none" strokeLinecap="round" />

      {/* Leaves */}
      <path d="M98 278 C70 258 44 234 56 210" stroke="#10B981" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M98 238 C126 218 150 194 139 170" stroke="#10B981" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M97 196 C69 176 45 152 58 128" stroke="#10B981" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M97 156 C125 136 148 112 137 88" stroke="#10B981" strokeWidth="1.8" fill="none" strokeLinecap="round" />

      {/* Circuit nodes on stalk */}
      <circle cx="98" cy="278" r="4" fill="#10B981" />
      <circle cx="98" cy="238" r="4" fill="#10B981" />
      <circle cx="97" cy="196" r="4" fill="#10B981" />
      <circle cx="97" cy="156" r="4" fill="#10B981" />

      {/* Circuit branch lines */}
      <path d="M98 278 L148 278 L148 252" stroke="#10B981" strokeWidth="1.2" fill="none" strokeDasharray="4 2" opacity="0.65" />
      <path d="M98 238 L50 238 L50 212"  stroke="#10B981" strokeWidth="1.2" fill="none" strokeDasharray="4 2" opacity="0.65" />
      <path d="M97 196 L147 196 L147 170" stroke="#10B981" strokeWidth="1.2" fill="none" strokeDasharray="4 2" opacity="0.65" />

      {/* Circuit endpoint dots */}
      <circle cx="148" cy="252" r="3" fill="#10B981" opacity="0.55" />
      <circle cx="50"  cy="212" r="3" fill="#10B981" opacity="0.55" />
      <circle cx="147" cy="170" r="3" fill="#10B981" opacity="0.55" />

      {/* IC chip at top */}
      <rect x="73" y="6" width="54" height="28" rx="5" fill="#0A0E1A" stroke="#10B981" strokeWidth="2" />
      <text x="100" y="24" textAnchor="middle" fill="#10B981" fontSize="10" fontFamily="monospace" fontWeight="bold">AI</text>

      {/* IC pins left */}
      <line x1="73" y1="13" x2="60" y2="13" stroke="#10B981" strokeWidth="1.5" />
      <line x1="73" y1="20" x2="60" y2="20" stroke="#10B981" strokeWidth="1.5" />
      <line x1="73" y1="27" x2="60" y2="27" stroke="#10B981" strokeWidth="1.5" />

      {/* IC pins right */}
      <line x1="127" y1="13" x2="140" y2="13" stroke="#10B981" strokeWidth="1.5" />
      <line x1="127" y1="20" x2="140" y2="20" stroke="#10B981" strokeWidth="1.5" />
      <line x1="127" y1="27" x2="140" y2="27" stroke="#10B981" strokeWidth="1.5" />
    </svg>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────
export default function LoginPage() {
  const router = useRouter();
  const [role, setRole]         = useState<Role>('manager');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [loading, setLoading]   = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    // Brief artificial delay for feel
    await new Promise((r) => setTimeout(r, 650));
    localStorage.setItem('caneiq_role', role);
    localStorage.setItem('caneiq_tour_seen', 'false'); // reset tour on fresh login
    const label = role === 'finance' ? 'Finance Director' : role === 'manager' ? 'Shift Manager' : 'Operator';
    toast.success(`Welcome to CaneIQ — ${label}`);
    router.push('/dashboard');
  };

  return (
    <div
      className="min-h-screen bg-[#0A0E1A] flex"
      style={{
        backgroundImage:
          'repeating-linear-gradient(45deg, rgba(16,185,129,0.025) 0px, rgba(16,185,129,0.025) 1px, transparent 1px, transparent 22px)',
      }}
    >
      {/* ── LEFT: Branding (hidden on mobile) ─────────────────────────────── */}
      <div className="hidden lg:flex lg:w-[40%] flex-col items-center justify-center p-12 border-r border-white/5 relative overflow-hidden">
        {/* Ambient glow */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_60%_at_50%_50%,rgba(16,185,129,0.07)_0%,transparent_70%)]" />

        <div className="relative flex flex-col items-center text-center gap-6 max-w-xs">
          <CaneCircuitLogo />

          <div>
            <h1 className="font-heading text-4xl font-extrabold text-white tracking-tight">CaneIQ</h1>
            <p className="mt-2 font-heading text-lg italic text-emerald-400 leading-snug">
              Precision AI for Every Tonne
            </p>
          </div>

          <div className="space-y-1.5 text-sm text-gray-500 text-left w-full">
            <p>· Real-time Pol estimation</p>
            <p>· SHAP explainability</p>
            <p>· Edge deployment ready</p>
          </div>

          <div className="w-full rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-5 py-3 text-center">
            <p className="font-mono text-emerald-400 font-bold">±0.18% Pol accuracy</p>
            <p className="text-xs text-emerald-600 mt-0.5">8.3× better than manual estimation</p>
          </div>

          <div className="rounded-full border border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs font-semibold text-amber-400 tracking-wide">
            ISMA SugarNXT 2025 Submission
          </div>
        </div>
      </div>

      {/* ── RIGHT: Login card ──────────────────────────────────────────────── */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md backdrop-blur-xl bg-white/5 border border-white/10 rounded-2xl p-8 lg:p-10"
        >
          <div className="mb-7">
            <h2 className="font-heading text-2xl font-bold text-white">Sign In to CaneIQ</h2>
            <p className="text-sm text-gray-500 mt-1">Select your role and continue</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Role selector */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Your Role</label>
              <div className="grid grid-cols-3 gap-2">
                {ROLES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRole(r.id)}
                    className={`flex flex-col items-center gap-1.5 rounded-xl p-3 border text-center transition-all ${
                      role === r.id
                        ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300'
                        : 'border-white/10 bg-white/3 text-gray-500 hover:border-white/20 hover:text-gray-300'
                    }`}
                  >
                    <span className="text-xl">{r.emoji}</span>
                    <span className="text-xs font-semibold leading-tight">{r.label}</span>
                    <span className="text-[10px] text-gray-600 leading-tight">{r.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Username */}
            <div>
              <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5 block">
                Username
              </label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. mill_operator"
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white/5 border border-white/10 text-gray-100 placeholder:text-gray-600 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/40 transition-colors text-sm"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5 block">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                <input
                  type={showPw ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 rounded-lg bg-white/5 border border-white/10 text-gray-100 placeholder:text-gray-600 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/40 transition-colors text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300 transition-colors"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full justify-center py-3 text-sm font-semibold mt-1"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Signing in…
                </span>
              ) : 'Sign In →'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-gray-600">
            Demo Mode: Use any credentials — any username + any password
          </p>
          <div className="mt-5 pt-5 border-t border-white/5 text-center text-[10px] text-gray-700 space-x-2">
            <span>Version 1.0.0</span>
            <span>·</span>
            <span>ISMA SugarNXT</span>
            <span>·</span>
            <span>CaneIQ Team</span>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
