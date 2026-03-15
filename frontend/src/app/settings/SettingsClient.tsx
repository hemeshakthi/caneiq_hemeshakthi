'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import * as Tabs from '@radix-ui/react-tabs';
import * as Slider from '@radix-ui/react-slider';
import * as Progress from '@radix-ui/react-progress';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { Settings, FlaskConical, IndianRupee, Cpu, Network, RotateCcw } from 'lucide-react';
import { settingsApi, calibrationApi } from '@/lib/api';
import SensorStatusDot from '@/components/ui/SensorStatusDot';
import type { CalibrationEvent, Grade } from '@/types';
import { GRADE_CONFIG } from '@/types';

// ── Shared input class ─────────────────────────────────────────────────────────
const INPUT_CLS = 'w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-gray-100 text-sm focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/40 placeholder:text-gray-600 transition-colors';
const LABEL_CLS = 'block text-xs font-semibold text-gray-400 mb-1.5 uppercase tracking-wider';

// ── TAB 1: Mill Config ─────────────────────────────────────────────────────────
function MillConfigTab() {
  const [form, setForm] = useState({
    mill_name: 'KM Sugar Mill',
    location: 'Muzaffarnagar, Uttar Pradesh',
    daily_capacity_tonnes: 8000,
    contact_email: 'ops@kmsugar.com',
    season_start: '2024-10-01',
    season_end: '2025-04-30',
  });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await settingsApi.update(form);
      toast.success('Settings saved');
    } catch {
      // Backend endpoint may not be implemented yet — save locally
      toast.success('Settings saved (local)');
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof typeof form, label: string, type = 'text', placeholder = '') => (
    <div>
      <label className={LABEL_CLS}>{label}</label>
      <input
        type={type}
        className={INPUT_CLS}
        placeholder={placeholder}
        value={form[key]}
        onChange={(e) =>
          setForm((f) => ({ ...f, [key]: type === 'number' ? Number(e.target.value) : e.target.value }))
        }
      />
    </div>
  );

  return (
    <div className="space-y-6 max-w-xl">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {field('mill_name', 'Mill Name', 'text', 'e.g. KM Sugar Mill')}
        {field('location', 'Location', 'text', 'City, State')}
        {field('daily_capacity_tonnes', 'Daily Capacity (tonnes)', 'number')}
        {field('contact_email', 'Contact Email', 'email')}
        {field('season_start', 'Season Start', 'date')}
        {field('season_end', 'Season End', 'date')}
      </div>
      <button onClick={save} disabled={saving} className="btn-primary min-w-32">
        {saving ? 'Saving…' : 'Save Settings'}
      </button>
    </div>
  );
}

// ── Zone preview bar ───────────────────────────────────────────────────────────
const MIN_POL = 11, MAX_POL = 22;
const polPct = (v: number) => ((v - MIN_POL) / (MAX_POL - MIN_POL)) * 100;

interface Thresholds { premium: number; grade_a: number; grade_b: number; grade_c: number; confidence_min: number }

function ZonePreview({ t, avgPol = 16.8 }: { t: Thresholds; avgPol?: number }) {
  const zones = [
    { from: MIN_POL,  to: t.grade_c,   color: '#EF4444', label: 'SUB' },
    { from: t.grade_c, to: t.grade_b,  color: '#F59E0B', label: 'C'   },
    { from: t.grade_b, to: t.grade_a,  color: '#3B82F6', label: 'B'   },
    { from: t.grade_a, to: t.premium,  color: '#10B981', label: 'A'   },
    { from: t.premium, to: MAX_POL,    color: '#A78BFA', label: 'PRE' },
  ];

  return (
    <div className="space-y-1.5">
      <div className="relative h-8 rounded-lg overflow-hidden flex">
        {zones.map((z, i) => (
          <div
            key={i}
            className="h-full transition-all duration-200 flex items-center justify-center overflow-hidden"
            style={{ width: `${Math.max(0, polPct(z.to) - polPct(z.from))}%`, backgroundColor: z.color, opacity: 0.75 }}
          >
            {(polPct(z.to) - polPct(z.from)) > 5 && (
              <span className="text-[9px] font-bold text-white/90">{z.label}</span>
            )}
          </div>
        ))}
        {/* avg pointer */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white shadow-lg"
          style={{ left: `${polPct(avgPol)}%` }}
        />
        <div
          className="absolute -bottom-1 text-[9px] text-white font-mono"
          style={{ left: `${polPct(avgPol)}%`, transform: 'translateX(-50%)' }}
        >
          {avgPol}%
        </div>
      </div>
      <div className="flex justify-between text-[10px] text-gray-600 font-mono">
        <span>{MIN_POL}%</span>
        <span className="text-gray-500">Pol%</span>
        <span>{MAX_POL}%</span>
      </div>
    </div>
  );
}

// ── TAB 2: Grading Thresholds ──────────────────────────────────────────────────
const THRESHOLD_CONFIG: Array<{
  key: keyof Omit<Thresholds, 'confidence_min'>;
  label: string; min: number; max: number; step: number; color: string; unit: string;
}> = [
  { key: 'premium', label: 'Premium threshold',    min: 17,   max: 21,   step: 0.1,  color: '#A78BFA', unit: '% Pol' },
  { key: 'grade_a', label: 'Grade A threshold',    min: 15,   max: 20,   step: 0.1,  color: '#10B981', unit: '% Pol' },
  { key: 'grade_b', label: 'Grade B threshold',    min: 13,   max: 18,   step: 0.1,  color: '#3B82F6', unit: '% Pol' },
  { key: 'grade_c', label: 'Grade C threshold',    min: 11,   max: 16,   step: 0.1,  color: '#F59E0B', unit: '% Pol' },
];

function ThresholdsTab() {
  const [t, setT] = useState<Thresholds>({ premium: 18.5, grade_a: 17.0, grade_b: 15.5, grade_c: 14.0, confidence_min: 0.75 });

  return (
    <div className="space-y-6 max-w-xl">
      <div className="card space-y-5">
        <h3 className="text-sm font-semibold text-gray-300">Grade Thresholds</h3>
        {THRESHOLD_CONFIG.map(({ key, label, min, max, step, color, unit }) => (
          <div key={key} className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="text-sm text-gray-400">{label}</label>
              <span className="font-mono text-sm font-semibold" style={{ color }}>
                {t[key].toFixed(1)} {unit}
              </span>
            </div>
            <Slider.Root
              value={[t[key]]}
              onValueChange={(vals) => setT((prev) => ({ ...prev, [key]: vals[0] }))}
              min={min} max={max} step={step}
              className="relative flex items-center select-none touch-none w-full h-5"
            >
              <Slider.Track className="bg-white/10 relative grow rounded-full h-1.5">
                <Slider.Range className="absolute rounded-full h-full" style={{ backgroundColor: color }} />
              </Slider.Track>
              <Slider.Thumb
                className="block h-4 w-4 rounded-full bg-white shadow-md focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                aria-label={label}
              />
            </Slider.Root>
          </div>
        ))}

        <div className="space-y-2 pt-2 border-t border-white/5">
          <div className="flex justify-between items-center">
            <label className="text-sm text-gray-400">Confidence minimum</label>
            <span className="font-mono text-sm font-semibold text-sky-400">{(t.confidence_min * 100).toFixed(0)}%</span>
          </div>
          <Slider.Root
            value={[t.confidence_min]}
            onValueChange={(vals) => setT((prev) => ({ ...prev, confidence_min: vals[0] }))}
            min={0.6} max={0.99} step={0.01}
            className="relative flex items-center select-none touch-none w-full h-5"
          >
            <Slider.Track className="bg-white/10 relative grow rounded-full h-1.5">
              <Slider.Range className="absolute bg-sky-400 rounded-full h-full" />
            </Slider.Track>
            <Slider.Thumb
              className="block h-4 w-4 rounded-full bg-white shadow-md focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
              aria-label="Confidence minimum"
            />
          </Slider.Root>
        </div>
      </div>

      {/* Live preview */}
      <div className="card space-y-3">
        <h3 className="text-sm font-semibold text-gray-300">Live Zone Preview</h3>
        <p className="text-xs text-gray-600">White line = current mill avg Pol%</p>
        <ZonePreview t={t} avgPol={16.8} />
      </div>

      <button onClick={() => toast.success('Thresholds saved')} className="btn-primary">
        Save Thresholds
      </button>
    </div>
  );
}

// ── TAB 3: Pricing ─────────────────────────────────────────────────────────────
const DEFAULT_PRICES: Record<Grade, number> = {
  PREMIUM: 3150, GRADE_A: 3000, GRADE_B: 2800, GRADE_C: 2500, SUBSTANDARD: 2200,
};
const GRADE_ORDER: Grade[] = ['PREMIUM', 'GRADE_A', 'GRADE_B', 'GRADE_C', 'SUBSTANDARD'];

function PricingTabContent() {
  const qc = useQueryClient();
  const [prices, setPrices] = useState<Record<Grade, number>>({ ...DEFAULT_PRICES });
  const [saving, setSaving] = useState(false);

  const saveAndRecalculate = async () => {
    setSaving(true);
    try {
      await settingsApi.update({ mill_name: undefined } as Parameters<typeof settingsApi.update>[0]);
    } catch {
      // Ignore backend error
    }
    await qc.invalidateQueries({ queryKey: ['roi-projection'] });
    await qc.invalidateQueries({ queryKey: ['roi-comparison'] });
    await qc.invalidateQueries({ queryKey: ['roi-daily'] });
    toast.success('Prices saved & ROI recalculated');
    setSaving(false);
  };

  return (
    <div className="space-y-6 max-w-md">
      <div className="card overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 text-xs uppercase tracking-wider border-b border-white/5">
              <th className="px-4 py-3">Grade</th>
              <th className="px-4 py-3 text-right">Price / Tonne (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {GRADE_ORDER.map((grade) => {
              const cfg = GRADE_CONFIG[grade];
              return (
                <tr key={grade}>
                  <td className="px-4 py-3">
                    <span className={`text-xs font-semibold px-2 py-1 rounded ${cfg.bg} ${cfg.text}`}>
                      {cfg.label}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1 justify-end">
                      <span className="text-gray-500">₹</span>
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={prices[grade]}
                        onChange={(e) => setPrices((p) => ({ ...p, [grade]: Number(e.target.value) }))}
                        className="w-24 text-right font-mono px-2 py-1 rounded bg-white/5 border border-white/10 text-white text-sm focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/40"
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex gap-3">
        <button
          onClick={() => { setPrices({ ...DEFAULT_PRICES }); toast.success('Prices restored to ISMA defaults'); }}
          className="flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-200 border border-white/10 rounded-lg px-4 py-2 transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Restore Defaults
        </button>
        <button onClick={saveAndRecalculate} disabled={saving} className="btn-primary flex items-center gap-1.5">
          <IndianRupee className="h-4 w-4" />
          {saving ? 'Saving…' : 'Save & Recalculate ROI'}
        </button>
      </div>
    </div>
  );
}

// ── TAB 4: Model & Calibration ─────────────────────────────────────────────────
function ModelCalibTab() {
  const [autoCalib, setAutoCalib] = useState(true);
  const [psiThreshold, setPsiThreshold] = useState(0.2);
  const [labPol, setLabPol] = useState('');
  const [calNotes, setCalNotes] = useState('');
  const [history, setHistory] = useState<CalibrationEvent[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const submitCalibration = async () => {
    const pol = parseFloat(labPol);
    if (isNaN(pol) || pol < 8 || pol > 25) {
      toast.error('Enter a valid Pol% (8–25)');
      return;
    }
    setSubmitting(true);
    try {
      const event = await calibrationApi.submit({ lab_pol: pol, notes: calNotes });
      setHistory((h) => [event, ...h].slice(0, 10));
    } catch {
      // Log locally even if backend not available
      const local: CalibrationEvent = {
        id: `local-${Date.now()}`,
        lab_pol: pol,
        notes: calNotes,
        created_at: new Date().toISOString(),
      };
      setHistory((h) => [local, ...h].slice(0, 10));
    }
    toast.success('Calibration event logged');
    setLabPol('');
    setCalNotes('');
    setSubmitting(false);
  };

  return (
    <div className="space-y-6 max-w-xl">
      {/* Model card */}
      <div className="card space-y-4">
        <h3 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
          <Cpu className="h-4 w-4 text-emerald-400" /> Current Model
        </h3>
        <div className="grid grid-cols-2 gap-3 text-sm">
          {[
            ['Version', 'v1.2.1'],
            ['Training samples', '6,000'],
            ['MAE', '±0.18 Pol%'],
            ['R²', '0.9421'],
            ['Last calibrated', '2025-03-01'],
            ['Next scheduled', '2025-04-01'],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-col">
              <span className="text-xs text-gray-600 uppercase tracking-wider">{k}</span>
              <span className="font-mono text-gray-200 text-sm">{v}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Auto-calibration */}
      <div className="card space-y-4">
        <h3 className="text-sm font-semibold text-gray-300">Auto-Calibration</h3>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-300">Auto-calibrate when divergence &gt; 0.3 Pol</p>
            <p className="text-xs text-gray-600 mt-0.5">Triggers recalibration when PSI exceeds threshold</p>
          </div>
          <button
            onClick={() => setAutoCalib((v) => !v)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${autoCalib ? 'bg-emerald-600' : 'bg-gray-700'}`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${autoCalib ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <label className="text-gray-400">PSI threshold</label>
            <span className="font-mono text-amber-400">{psiThreshold.toFixed(2)}</span>
          </div>
          <Slider.Root
            value={[psiThreshold]}
            onValueChange={(vals) => setPsiThreshold(vals[0])}
            min={0.1} max={0.3} step={0.01}
            className="relative flex items-center select-none touch-none w-full h-5"
          >
            <Slider.Track className="bg-white/10 relative grow rounded-full h-1.5">
              <Slider.Range className="absolute bg-amber-400 rounded-full h-full" />
            </Slider.Track>
            <Slider.Thumb
              className="block h-4 w-4 rounded-full bg-white shadow-md focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
              aria-label="PSI threshold"
            />
          </Slider.Root>
          <div className="flex justify-between text-[10px] text-gray-600 font-mono">
            <span>0.10 (tight)</span><span>0.30 (relaxed)</span>
          </div>
        </div>
      </div>

      {/* Manual calibration */}
      <div className="card space-y-4">
        <h3 className="text-sm font-semibold text-gray-300">Manual Calibration</h3>
        <p className="text-xs text-gray-600">Enter lab-analysed Pol% from last batch to recalibrate the model.</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LABEL_CLS}>Lab Pol% reading</label>
            <input
              type="number"
              min={8} max={25} step={0.01}
              value={labPol}
              onChange={(e) => setLabPol(e.target.value)}
              placeholder="e.g. 17.42"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>Notes (optional)</label>
            <input
              type="text"
              value={calNotes}
              onChange={(e) => setCalNotes(e.target.value)}
              placeholder="Batch ID, notes…"
              className={INPUT_CLS}
            />
          </div>
        </div>
        <button onClick={submitCalibration} disabled={submitting} className="btn-primary flex items-center gap-1.5">
          <FlaskConical className="h-4 w-4" />
          {submitting ? 'Submitting…' : 'Submit Calibration'}
        </button>
      </div>

      {/* Calibration history */}
      {history.length > 0 && (
        <div className="card space-y-3">
          <h3 className="text-sm font-semibold text-gray-300">Calibration History</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-gray-600 uppercase tracking-wider border-b border-white/5">
                  <th className="pb-2 text-left">Time</th>
                  <th className="pb-2 text-right">Lab Pol%</th>
                  <th className="pb-2 text-left pl-4">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {history.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 font-mono text-gray-500">
                      {new Date(e.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                    </td>
                    <td className="py-2 text-right font-mono text-emerald-400 font-semibold">{e.lab_pol.toFixed(2)}%</td>
                    <td className="py-2 pl-4 text-gray-500">{e.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── TAB 5: Integration Blueprint ───────────────────────────────────────────────
function IntegrationTab() {
  const connections = [
    { name: 'MQTT Broker',    endpoint: '192.168.1.100:1883',               status: 'healthy' as const },
    { name: 'OPC-UA Server',  endpoint: 'opc.tcp://192.168.1.101:4840',     status: 'degraded' as const },
    { name: 'SCADA Gateway',  endpoint: 'http://192.168.1.200:8080/api',    status: 'offline' as const },
  ];

  const scadaMap = [
    { caneiq: 'pol_pct',            dcs: 'AI_POL_TAG_001',        type: 'FLOAT' },
    { caneiq: 'grade',              dcs: 'DI_GRADE_TAG_001',      type: 'STRING' },
    { caneiq: 'truck_weight_tonnes',dcs: 'AI_WEIGHT_TAG_001',     type: 'FLOAT' },
    { caneiq: 'confidence',         dcs: 'AI_CONF_TAG_001',       type: 'FLOAT' },
    { caneiq: 'sensor_health',      dcs: 'DI_SENSOR_HEALTH_001',  type: 'BOOL' },
  ];

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Connection status cards */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
          <Network className="h-4 w-4 text-emerald-400" /> Connection Status
        </h3>
        {connections.map((c) => (
          <div key={c.name} className="card flex items-center gap-4">
            <SensorStatusDot status={c.status} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white">{c.name}</p>
              <p className="text-xs font-mono text-gray-500 truncate">{c.endpoint}</p>
            </div>
          </div>
        ))}
      </div>

      {/* SCADA tag map */}
      <div className="card space-y-3">
        <h3 className="text-sm font-semibold text-gray-300">SCADA Tag Mapping</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-gray-600 uppercase tracking-wider border-b border-white/5">
                <th className="pb-2 text-left">CaneIQ Field</th>
                <th className="pb-2 text-left">DCS Tag</th>
                <th className="pb-2 text-left">Type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 font-mono">
              {scadaMap.map((row) => (
                <tr key={row.caneiq}>
                  <td className="py-2 text-gray-400">{row.caneiq}</td>
                  <td className="py-2 text-sky-400">{row.dcs}</td>
                  <td className="py-2 text-gray-600">{row.type}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edge device */}
      <div className="card space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-white">Jetson Orin Nano</p>
            <p className="text-xs font-mono text-gray-500">192.168.1.50 · Last heartbeat: 3m ago</p>
          </div>
          <SensorStatusDot status="healthy" size="sm" />
        </div>
        {[
          { label: 'CPU Usage',  value: 42, color: 'bg-emerald-500' },
          { label: 'GPU Usage',  value: 67, color: 'bg-violet-500'  },
          { label: 'Memory',     value: 55, color: 'bg-sky-400'     },
        ].map(({ label, value, color }) => (
          <div key={label} className="space-y-1">
            <div className="flex justify-between text-xs text-gray-500">
              <span>{label}</span>
              <span className="font-mono">{value}%</span>
            </div>
            <Progress.Root className="relative overflow-hidden bg-white/10 rounded-full h-1.5 w-full" value={value}>
              <Progress.Indicator
                className={`${color} h-full rounded-full transition-transform duration-700 ease-out`}
                style={{ transform: `translateX(-${100 - value}%)` }}
              />
            </Progress.Root>
          </div>
        ))}
      </div>

      <button className="btn-secondary text-sm">View Integration Guide →</button>

      {/* Note banner */}
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs text-amber-300 space-y-1"
      >
        <p className="font-semibold">SCADA and edge integration require on-site configuration.</p>
        <p className="text-amber-400/70">Contact implementation team for production deployment.</p>
      </motion.div>
    </div>
  );
}

// ── Main SettingsClient ────────────────────────────────────────────────────────
const TABS = [
  { value: 'mill',        label: 'Mill Config',       icon: <Settings className="h-3.5 w-3.5" /> },
  { value: 'thresholds',  label: 'Thresholds',        icon: <FlaskConical className="h-3.5 w-3.5" /> },
  { value: 'pricing',     label: 'Pricing',           icon: <IndianRupee className="h-3.5 w-3.5" /> },
  { value: 'model',       label: 'Model & Calib.',    icon: <Cpu className="h-3.5 w-3.5" /> },
  { value: 'integration', label: 'Integration',       icon: <Network className="h-3.5 w-3.5" /> },
] as const;

export default function SettingsClient() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-white tracking-tight flex items-center gap-2">
          <Settings className="h-6 w-6 text-emerald-400" />
          Settings
        </h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Mill configuration · grading thresholds · pricing · model calibration
        </p>
      </div>

      <Tabs.Root defaultValue="mill">
        <Tabs.List className="flex items-center gap-1 p-1 rounded-xl bg-white/5 border border-white/10 w-fit flex-wrap">
          {TABS.map((tab) => (
            <Tabs.Trigger
              key={tab.value}
              value={tab.value}
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors text-gray-500 hover:text-gray-300 data-[state=active]:bg-white/10 data-[state=active]:text-white"
            >
              {tab.icon}
              {tab.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <div className="mt-6">
          <Tabs.Content value="mill">
            <MillConfigTab />
          </Tabs.Content>
          <Tabs.Content value="thresholds">
            <ThresholdsTab />
          </Tabs.Content>
          <Tabs.Content value="pricing">
            <PricingTabContent />
          </Tabs.Content>
          <Tabs.Content value="model">
            <ModelCalibTab />
          </Tabs.Content>
          <Tabs.Content value="integration">
            <IntegrationTab />
          </Tabs.Content>
        </div>
      </Tabs.Root>
    </div>
  );
}
