/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  safelist: [
    // grade badge classes used dynamically
    'badge-premium', 'badge-grade-a', 'badge-grade-b', 'badge-grade-c', 'badge-substandard',
    'badge-grade-A', 'badge-grade-B', 'badge-grade-C', 'badge-grade-D', 'badge-grade-R',
    // dynamic text/bg colors for grades
    'text-violet-300', 'text-emerald-400', 'text-blue-400', 'text-amber-400', 'text-red-400',
    'bg-violet-500/20', 'bg-emerald-500/20', 'bg-blue-500/20', 'bg-amber-500/20', 'bg-red-500/20',
    'ring-violet-500/30', 'ring-emerald-500/30', 'ring-blue-500/30', 'ring-amber-500/30', 'ring-red-500/30',
    'border-violet-500', 'border-emerald-500', 'border-blue-500', 'border-amber-500', 'border-red-500',
  ],
  theme: {
    extend: {
      colors: {
        // caneiq kept as emerald-mapped palette so existing components don't break
        caneiq: {
          50:  '#ecfdf5',
          100: '#d1fae5',
          200: '#a7f3d0',
          300: '#6ee7b7',
          400: '#34d399',
          500: '#10b981',
          600: '#059669',
          700: '#047857',
          800: '#065f46',
          900: '#064e3b',
          950: '#022c22',
        },
        // grade colors
        grade: {
          PREMIUM:     '#A78BFA',
          GRADE_A:     '#10B981',
          GRADE_B:     '#3B82F6',
          GRADE_C:     '#F59E0B',
          SUBSTANDARD: '#EF4444',
        },
      },
      fontFamily: {
        syne:    ['var(--font-syne)', 'Syne', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono:    ['var(--font-mono)', 'DM Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
        sans:    ['var(--font-sans)', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        emerald: '0 0 20px rgba(16,185,129,0.15)',
        card:    '0 4px 24px rgba(0,0,0,0.4)',
        glow:    '0 0 40px rgba(16,185,129,0.2)',
      },
      backgroundImage: {
        'radial-dark': 'radial-gradient(ellipse 80% 50% at 50% -20%, rgba(16,185,129,0.08) 0%, transparent 60%)',
      },
      animation: {
        'pulse-ring':     'pulse-ring 2s ease-in-out infinite',
        'slide-in-right': 'slide-in-right 0.3s ease-out',
        'fade-in':        'fade-in 0.3s ease-out',
        'pulse-slow':     'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
      keyframes: {
        'pulse-ring': {
          '0%':   { transform: 'scale(0.95)', boxShadow: '0 0 0 0 rgba(16,185,129,0.7)' },
          '70%':  { transform: 'scale(1)',    boxShadow: '0 0 0 8px rgba(16,185,129,0)' },
          '100%': { transform: 'scale(0.95)', boxShadow: '0 0 0 0 rgba(16,185,129,0)' },
        },
        'slide-in-right': {
          from: { transform: 'translateX(100%)', opacity: '0' },
          to:   { transform: 'translateX(0)',    opacity: '1' },
        },
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [
    require('@tailwindcss/forms'),
  ],
};
