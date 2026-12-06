import { create } from 'zustand';
import {
  addFriendToV2,
  deleteAllData,
  exportAllData,
  getLocalLeaderboardFromV2,
  readV2Store,
  removeFriendFromV2,
  writeV2Store,
  type FriendEntry,
  type FriendInput,
  type LeaderboardEntry,
} from '@arcade/storage';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ThemeHue = 'violet' | 'ocean' | 'emerald' | 'sunset';
export type ReducedMotionMode = 'system' | 'on' | 'off';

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
  reducedMotion: ReducedMotionMode;
  muted: boolean;
  online: boolean;
  toast: ToastState | null;
  pwaUpdateAvailable: boolean;
  pwaApplyUpdate: (() => Promise<void>) | null;
  arcadeStats: Record<string, ArcadeGameStats>;
  dailyCompletions: Record<string, boolean>;
  friends: FriendEntry[];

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
  setReducedMotion: (mode: ReducedMotionMode) => void;
  toggleMute: () => void;
  setMuted: (muted: boolean) => void;
  setOnline: (online: boolean) => void;
  showToast: (message: string) => void;
  clearToast: () => void;
  setPwaUpdate: (available: boolean, applyFn?: (() => Promise<void>) | null) => void;
  dismissPwaUpdate: () => void;
  addFriend: (friend: FriendInput) => void;
  removeFriend: (id: string) => void;
  getLeaderboard: () => LeaderboardEntry[];
  exportUserData: () => string;
  deleteAllUserData: () => void;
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
  reducedMotion: ReducedMotionMode;
  muted: boolean;
  arcadeStats: Record<string, ArcadeGameStats>;
  dailyCompletions: Record<string, boolean>;
}

function loadPersisted(): Partial<PersistedSlice> & { friends?: FriendEntry[] } {
  try {
    const v2 = readV2Store();
    const theme = v2.settings?.theme;
    const themeMode: ThemeMode =
      theme === 'light' || theme === 'dark' || theme === 'system' ? theme : 'system';
    const reducedMotion: ReducedMotionMode =
      v2.settings?.reducedMotion === true ? 'on' : 'system';
    return {
      profile: {
        ...DEFAULT_PROFILE,
        name: typeof v2.profile?.name === 'string' && v2.profile.name ? v2.profile.name : DEFAULT_PROFILE.name,
        avatar: typeof v2.profile?.avatar === 'string' && v2.profile.avatar ? v2.profile.avatar : DEFAULT_PROFILE.avatar,
        xp: typeof v2.progression?.xp === 'number' ? v2.progression.xp : 0,
        level: typeof v2.progression?.level === 'number' ? v2.progression.level : 1,
        gamesPlayed: typeof v2.stats?.played === 'number' ? v2.stats.played : 0,
        wins: typeof v2.stats?.wins === 'number' ? v2.stats.wins : 0,
        streak: typeof v2.stats?.streak === 'number' ? v2.stats.streak : 0,
      },
      themeMode,
      reducedMotion,
      muted: v2.settings?.soundEnabled === false,
      arcadeStats: (v2.arcadeStats as Record<string, ArcadeGameStats>) ?? {},
      dailyCompletions: (v2.arcadeDaily as Record<string, boolean>) ?? {},
      friends: (Array.isArray(v2.friends) ? v2.friends : []) as FriendEntry[],
    };
  } catch {
    return {};
  }
}

function savePersisted(slice: PersistedSlice): void {
  try {
    const v2 = readV2Store();
    v2.profile = { ...v2.profile, name: slice.profile.name, avatar: slice.profile.avatar };
    v2.progression = { ...v2.progression, xp: slice.profile.xp, level: slice.profile.level };
    v2.stats = {
      ...v2.stats,
      played: slice.profile.gamesPlayed,
      wins: slice.profile.wins,
      streak: slice.profile.streak,
    };
    v2.settings = {
      ...v2.settings,
      theme: slice.themeMode,
      soundEnabled: !slice.muted,
      reducedMotion: slice.reducedMotion === 'on',
    };
    v2.arcadeStats = slice.arcadeStats;
    v2.arcadeDaily = slice.dailyCompletions;
    writeV2Store(v2);

    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(slice));
    }
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function persistFromState(state: AppState): void {
  savePersisted({
    profile: state.profile,
    themeMode: state.themeMode,
    themeHue: state.themeHue,
    reducedMotion: state.reducedMotion,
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
  reducedMotion: initial.reducedMotion ?? 'system',
  muted: initial.muted ?? false,
  online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  toast: null,
  pwaUpdateAvailable: false,
  pwaApplyUpdate: null,
  arcadeStats: initial.arcadeStats ?? {},
  dailyCompletions: initial.dailyCompletions ?? {},
  friends: initial.friends ?? [],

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

  setReducedMotion: (reducedMotion) => {
    set({ reducedMotion });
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

  addFriend: (friend) => {
    const friends = addFriendToV2(friend);
    set({ friends });
  },

  removeFriend: (id) => {
    const friends = removeFriendFromV2(id);
    set({ friends });
  },

  getLeaderboard: () => getLocalLeaderboardFromV2(),

  exportUserData: () => exportAllData(),

  deleteAllUserData: () => {
    deleteAllData();
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
    set({
      profile: { ...DEFAULT_PROFILE },
      arcadeStats: {},
      dailyCompletions: {},
      friends: [],
    });
  },

  resetProgress: () => {
    set({
      profile: { ...DEFAULT_PROFILE },
      arcadeStats: {},
      dailyCompletions: {},
    });
    persistFromState(get());
  },
}));
