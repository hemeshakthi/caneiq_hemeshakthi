import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Alert, GradingResult } from '@/types';

// ── Main CaneIQ store ─────────────────────────────────────────────────────────
interface CaneIQStore {
  activeTruck: GradingResult | null;
  streamConnected: boolean;
  unreadAlerts: number;
  isDemoMode: boolean;
  userRole: 'operator' | 'manager' | 'finance';
  tourActive: boolean;
  setActiveTruck: (truck: GradingResult | null) => void;
  setStreamConnected: (v: boolean) => void;
  setUnreadAlerts: (n: number) => void;
  incrementUnreadAlerts: () => void;
  setDemoMode: (v: boolean) => void;
  setUserRole: (role: 'operator' | 'manager' | 'finance') => void;
  startTour: () => void;
  stopTour: () => void;
}

export const useCaneIQStore = create<CaneIQStore>()((set) => ({
  activeTruck: null,
  streamConnected: false,
  unreadAlerts: 0,
  isDemoMode: false,
  userRole: 'operator',
  tourActive: false,
  setActiveTruck: (truck) => set({ activeTruck: truck }),
  setStreamConnected: (v) => set({ streamConnected: v }),
  setUnreadAlerts: (n) => set({ unreadAlerts: n }),
  incrementUnreadAlerts: () => set((s) => ({ unreadAlerts: s.unreadAlerts + 1 })),
  setDemoMode: (v) => set({ isDemoMode: v }),
  setUserRole: (role) => set({ userRole: role }),
  startTour: () => set({ tourActive: true }),
  stopTour: () => set({ tourActive: false }),
}));

// ── Grading history store ─────────────────────────────────────────────────────
interface GradingStore {
  lastResult: GradingResult | null;
  isGrading: boolean;
  recentResults: GradingResult[];
  setLastResult: (result: GradingResult) => void;
  setIsGrading: (v: boolean) => void;
  clearHistory: () => void;
}

export const useGradingStore = create<GradingStore>()((set) => ({
  lastResult: null,
  isGrading: false,
  recentResults: [],
  setLastResult: (result) =>
    set((state) => ({
      lastResult: result,
      recentResults: [result, ...state.recentResults].slice(0, 50),
    })),
  setIsGrading: (v) => set({ isGrading: v }),
  clearHistory: () => set({ recentResults: [], lastResult: null }),
}));

// ── Alert store ───────────────────────────────────────────────────────────────
interface AlertStore {
  unreadCount: number;
  alerts: Alert[];
  setAlerts: (alerts: Alert[]) => void;
  markAllRead: () => void;
  incrementUnread: () => void;
}

export const useAlertStore = create<AlertStore>()((set) => ({
  unreadCount: 0,
  alerts: [],
  setAlerts: (alerts) => set({ alerts }),
  markAllRead: () => set({ unreadCount: 0 }),
  incrementUnread: () => set((state) => ({ unreadCount: state.unreadCount + 1 })),
}));

// ── UI store (persisted) ──────────────────────────────────────────────────────
interface UIStore {
  sidebarCollapsed: boolean;
  theme: 'dark' | 'light';
  toggleSidebar: () => void;
  setTheme: (t: 'dark' | 'light') => void;
}

export const useUIStore = create<UIStore>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      theme: 'dark',
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setTheme: (t) => set({ theme: t }),
    }),
    { name: 'caneiq-ui' }
  )
);

// ── Settings store (persisted) ────────────────────────────────────────────────
interface SettingsStore {
  apiUrl: string;
  confidenceThreshold: number;
  autoRefresh: boolean;
  refreshIntervalMs: number;
  setApiUrl: (url: string) => void;
  setConfidenceThreshold: (v: number) => void;
  setAutoRefresh: (v: boolean) => void;
  setRefreshIntervalMs: (v: number) => void;
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      apiUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000',
      confidenceThreshold: 0.75,
      autoRefresh: true,
      refreshIntervalMs: 30_000,
      setApiUrl: (url) => set({ apiUrl: url }),
      setConfidenceThreshold: (v) => set({ confidenceThreshold: v }),
      setAutoRefresh: (v) => set({ autoRefresh: v }),
      setRefreshIntervalMs: (v) => set({ refreshIntervalMs: v }),
    }),
    { name: 'caneiq-settings' }
  )
);
