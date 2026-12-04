import { create } from 'zustand';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ThemeHue = 'violet' | 'ocean' | 'emerald' | 'sunset';

export interface GuestProfile {
  name: string;
  avatar: string;
  xp: number;
  level: number;
  gamesPlayed: number;
  wins: number;
  streak: number;
}

export interface ArcadeGameStats {
  played: number;
  wins: number;
  bestScore?: number;
}

export interface ToastState {
  id: number;
  message: string;
}

export interface AppState {
  profile: GuestProfile;
  themeMode: ThemeMode;
  themeHue: ThemeHue;
  muted: boolean;
  online: boolean;
  toast: ToastState | null;
  pwaUpdateAvailable: boolean;
  pwaApplyUpdate: (() => Promise<void>) | null;
  arcadeStats: Record<string, ArcadeGameStats>;
  dailyCompletions: Record<string, boolean>;

  setProfileName: (name: string) => void;
  setProfileAvatar: (avatar: string) => void;
  awardXp: (amount: number) => void;
  recordGameResult: (payload: {
    gameId: string;
    won?: boolean;
    score?: number;
    xp?: number;
    dailyKey?: string;
  }) => { leveledUp: boolean };
  setThemeMode: (mode: ThemeMode) => void;
  setThemeHue: (hue: ThemeHue) => void;
  toggleMute: () => void;
  setMuted: (muted: boolean) => void;
  setOnline: (online: boolean) => void;
  showToast: (message: string) => void;
  clearToast: () => void;
  setPwaUpdate: (available: boolean, applyFn?: (() => Promise<void>) | null) => void;
  dismissPwaUpdate: () => void;
  resetProgress: () => void;
}

const STORAGE_KEY = 'buildrivo_web_store_v1';

export function computeLevel(xp: number): number {
  return Math.max(1, Math.floor(xp / 100) + 1);
}

const DEFAULT_PROFILE: GuestProfile = {
  name: 'Guest Player',
  avatar: '🎮',
  xp: 0,
  level: 1,
  gamesPlayed: 0,
  wins: 0,
  streak: 0,
};

interface PersistedSlice {
  profile: GuestProfile;
  themeMode: ThemeMode;
  themeHue: ThemeHue;
  muted: boolean;
  arcadeStats: Record<string, ArcadeGameStats>;
  dailyCompletions: Record<string, boolean>;
}

function loadPersisted(): Partial<PersistedSlice> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<PersistedSlice>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePersisted(slice: PersistedSlice): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slice));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function persistFromState(state: AppState): void {
  savePersisted({
    profile: state.profile,
    themeMode: state.themeMode,
    themeHue: state.themeHue,
    muted: state.muted,
    arcadeStats: state.arcadeStats,
    dailyCompletions: state.dailyCompletions,
  });
}

const initial = loadPersisted();

export const useAppStore = create<AppState>((set, get) => ({
  profile: { ...DEFAULT_PROFILE, ...(initial.profile ?? {}) },
  themeMode: initial.themeMode ?? 'system',
  themeHue: initial.themeHue ?? 'violet',
  muted: initial.muted ?? false,
  online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  toast: null,
  pwaUpdateAvailable: false,
  pwaApplyUpdate: null,
  arcadeStats: initial.arcadeStats ?? {},
  dailyCompletions: initial.dailyCompletions ?? {},

  setProfileName: (name) => {
    const trimmed = name.trim().slice(0, 24) || 'Guest Player';
    set((s) => ({
      profile: { ...s.profile, name: trimmed },
    }));
    persistFromState(get());
  },

  setProfileAvatar: (avatar) => {
    set((s) => ({
      profile: { ...s.profile, avatar: avatar || '🎮' },
    }));
    persistFromState(get());
  },

  awardXp: (amount) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    set((s) => {
      const nextXp = s.profile.xp + Math.round(amount);
      return {
        profile: {
          ...s.profile,
          xp: nextXp,
          level: computeLevel(nextXp),
        },
      };
    });
    persistFromState(get());
  },

  recordGameResult: ({ gameId, won = false, score, xp = 15, dailyKey }) => {
    const prevLevel = get().profile.level;
    set((s) => {
      const prevStats = s.arcadeStats[gameId] ?? { played: 0, wins: 0 };
      const bestScore =
        typeof score === 'number'
          ? Math.max(prevStats.bestScore ?? 0, score)
          : prevStats.bestScore;
      const nextXp = s.profile.xp + Math.max(0, Math.round(xp));
      const nextLevel = computeLevel(nextXp);
      return {
        profile: {
          ...s.profile,
          xp: nextXp,
          level: nextLevel,
          gamesPlayed: s.profile.gamesPlayed + 1,
          wins: s.profile.wins + (won ? 1 : 0),
          streak: won ? s.profile.streak + 1 : 0,
        },
        arcadeStats: {
          ...s.arcadeStats,
          [gameId]: {
            played: prevStats.played + 1,
            wins: prevStats.wins + (won ? 1 : 0),
            bestScore,
          },
        },
        dailyCompletions: dailyKey
          ? { ...s.dailyCompletions, [dailyKey]: true }
          : s.dailyCompletions,
      };
    });
    persistFromState(get());
    return { leveledUp: get().profile.level > prevLevel };
  },

  setThemeMode: (themeMode) => {
    set({ themeMode });
    persistFromState(get());
  },

  setThemeHue: (themeHue) => {
    set({ themeHue });
    persistFromState(get());
  },

  toggleMute: () => {
    set((s) => ({ muted: !s.muted }));
    persistFromState(get());
  },

  setMuted: (muted) => {
    set({ muted });
    persistFromState(get());
  },

  setOnline: (online) => set({ online }),

  showToast: (message) => set({ toast: { id: Date.now(), message } }),

  clearToast: () => set({ toast: null }),

  setPwaUpdate: (pwaUpdateAvailable, pwaApplyUpdate = null) =>
    set({ pwaUpdateAvailable, pwaApplyUpdate }),

  dismissPwaUpdate: () => set({ pwaUpdateAvailable: false }),

  resetProgress: () => {
    set({
      profile: { ...DEFAULT_PROFILE },
      arcadeStats: {},
      dailyCompletions: {},
    });
    persistFromState(get());
  },
}));
