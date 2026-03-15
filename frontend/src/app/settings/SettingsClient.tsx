'use client';

import { useSettingsStore } from '@/store';
import toast from 'react-hot-toast';
import { Settings } from 'lucide-react';

export default function SettingsClient() {
  const {
    apiUrl, confidenceThreshold, autoRefresh, refreshIntervalMs,
    setApiUrl, setConfidenceThreshold, setAutoRefresh, setRefreshIntervalMs,
  } = useSettingsStore();

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <Settings className="h-6 w-6 text-caneiq-400" />
          Settings
        </h1>
        <p className="text-gray-400 text-sm mt-1">Configure CaneIQ dashboard preferences</p>
      </div>

      <div className="card space-y-6">
        <h2 className="text-lg font-semibold text-white">API Configuration</h2>
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-1.5">Backend API URL</label>
          <input
            type="url"
            value={apiUrl}
            onChange={(e) => setApiUrl(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-gray-100
                       focus:outline-none focus:border-caneiq-500 focus:ring-1 focus:ring-caneiq-500"
          />
        </div>
      </div>

      <div className="card space-y-6">
        <h2 className="text-lg font-semibold text-white">ML Configuration</h2>
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-1.5">
            Confidence Threshold: {(confidenceThreshold * 100).toFixed(0)}%
          </label>
          <input
            type="range"
            min={0.5} max={0.99} step={0.01}
            value={confidenceThreshold}
            onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
            className="w-full accent-caneiq-500"
          />
          <p className="text-xs text-gray-500 mt-1">
            Predictions below this threshold will trigger low-confidence alerts.
          </p>
        </div>
      </div>

      <div className="card space-y-4">
        <h2 className="text-lg font-semibold text-white">Dashboard</h2>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-300">Auto Refresh</p>
            <p className="text-xs text-gray-500">Automatically refresh dashboard data</p>
          </div>
          <button
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              autoRefresh ? 'bg-caneiq-600' : 'bg-gray-700'
            }`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              autoRefresh ? 'translate-x-6' : 'translate-x-1'
            }`} />
          </button>
        </div>
      </div>

      <button
        onClick={() => toast.success('Settings saved')}
        className="btn-primary"
      >
        Save Settings
      </button>
    </div>
  );
}
