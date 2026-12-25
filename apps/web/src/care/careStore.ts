import { useCallback, useEffect, useState } from 'react';
import type { CareGreetingSlot, CareIntensity, CarePreferences, CareStyleId } from './types';

const PREFS_KEY_PREFIX = 'cc_care_prefs_v1:';
const DAILY_KEY_PREFIX = 'cc_care_daily_v1:';
const TROPHY_KEY_PREFIX = 'cc_care_trophy_v1:';
const CARE_CHANGE_EVENT = 'cc:care-prefs-change';

const VALID_STYLES = new Set<CareStyleId>(['cute', 'cool', 'quirky', 'tea', 'silent']);
const VALID_INTENSITIES = new Set<CareIntensity>(['full', 'light']);
const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const DEFAULT_CARE_PREFERENCES: CarePreferences = {
  style: 'cute',
  intensity: 'full',
  nickname: '',
  workStartTime: '09:00',
  offworkTime: '18:00',
  overtimeTime: '19:30',
  motionEnabled: true,
  soundEnabled: false,
  bannerCollapsed: false,
  cornerCollapsed: false,
  hasChosenStyle: false,
};

function storageKeyForUser(userId: string): string {
  return `${PREFS_KEY_PREFIX}${userId || 'anon'}`;
}

function sanitizeTime(value: unknown, fallback: string): string {
  return typeof value === 'string' && HHMM_RE.test(value) ? value : fallback;
}

export function normalizeCarePreferences(raw: unknown): CarePreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CARE_PREFERENCES };
  const obj = raw as Record<string, unknown>;
  const style =
    typeof obj.style === 'string' && VALID_STYLES.has(obj.style as CareStyleId)
      ? (obj.style as CareStyleId)
      : DEFAULT_CARE_PREFERENCES.style;
  const intensity =
    typeof obj.intensity === 'string' && VALID_INTENSITIES.has(obj.intensity as CareIntensity)
      ? (obj.intensity as CareIntensity)
      : DEFAULT_CARE_PREFERENCES.intensity;

  return {
    style,
    intensity,
    nickname: typeof obj.nickname === 'string' ? obj.nickname.slice(0, 16) : '',
    workStartTime: sanitizeTime(obj.workStartTime, DEFAULT_CARE_PREFERENCES.workStartTime),
    offworkTime: sanitizeTime(obj.offworkTime, DEFAULT_CARE_PREFERENCES.offworkTime),
    overtimeTime: sanitizeTime(obj.overtimeTime, DEFAULT_CARE_PREFERENCES.overtimeTime),
    motionEnabled:
      typeof obj.motionEnabled === 'boolean'
        ? obj.motionEnabled
        : DEFAULT_CARE_PREFERENCES.motionEnabled,
    soundEnabled:
      typeof obj.soundEnabled === 'boolean'
        ? obj.soundEnabled
        : DEFAULT_CARE_PREFERENCES.soundEnabled,
    bannerCollapsed: Boolean(obj.bannerCollapsed),
    cornerCollapsed: Boolean(obj.cornerCollapsed),
    hasChosenStyle: Boolean(obj.hasChosenStyle),
  };
}

export function loadCarePreferences(userId: string): CarePreferences {
  try {
    const raw = window.localStorage.getItem(storageKeyForUser(userId));
    if (!raw) return { ...DEFAULT_CARE_PREFERENCES };
    return normalizeCarePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CARE_PREFERENCES };
  }
}

export function saveCarePreferences(
  userId: string,
  patch: Partial<CarePreferences>
): CarePreferences {
  const prev = loadCarePreferences(userId);
  const next = normalizeCarePreferences({ ...prev, ...patch });
  try {
    window.localStorage.setItem(storageKeyForUser(userId), JSON.stringify(next));
  } catch {
    // ignore quota / privacy mode issues
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<{ userId: string; prefs: CarePreferences }>(CARE_CHANGE_EVENT, {
        detail: { userId, prefs: next },
      })
    );
  }
  return next;
}

export function useCarePreferences(userId: string) {
  const [prefs, setPrefs] = useState<CarePreferences>(() => loadCarePreferences(userId));

  useEffect(() => {
    setPrefs(loadCarePreferences(userId));
  }, [userId]);

  useEffect(() => {
    const key = storageKeyForUser(userId);
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<{ userId: string; prefs: CarePreferences }>).detail;
      if (detail && detail.userId === userId) {
        setPrefs(detail.prefs);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) {
        setPrefs(loadCarePreferences(userId));
      }
    };
    window.addEventListener(CARE_CHANGE_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CARE_CHANGE_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, [userId]);

  const updatePrefs = useCallback(
    (patch: Partial<CarePreferences>) => {
      const next = saveCarePreferences(userId, patch);
      setPrefs(next);
      return next;
    },
    [userId]
  );

  return { prefs, updatePrefs };
}

// ---------------- Daily Frequency Cap & Combo Tracking ----------------

interface DailyCareState {
  seenSlots: string[];
  completedCount: number;
}

function getLocalYmd(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadDailyState(userId: string, ymd = getLocalYmd()): DailyCareState {
  try {
    const raw = window.localStorage.getItem(`${DAILY_KEY_PREFIX}${userId || 'anon'}:${ymd}`);
    if (!raw) return { seenSlots: [], completedCount: 0 };
    const parsed = JSON.parse(raw) as Partial<DailyCareState>;
    return {
      seenSlots: Array.isArray(parsed.seenSlots) ? parsed.seenSlots.filter((s) => typeof s === 'string') : [],
      completedCount: typeof parsed.completedCount === 'number' ? parsed.completedCount : 0,
    };
  } catch {
    return { seenSlots: [], completedCount: 0 };
  }
}

function saveDailyState(userId: string, state: DailyCareState, ymd = getLocalYmd()): void {
  try {
    window.localStorage.setItem(
      `${DAILY_KEY_PREFIX}${userId || 'anon'}:${ymd}`,
      JSON.stringify(state)
    );
  } catch {
    // ignore storage errors
  }
}

export function getTodayCompletedCount(userId: string): number {
  return loadDailyState(userId).completedCount;
}

export function incrementTodayCompletedCount(userId: string): number {
  const cur = loadDailyState(userId);
  const nextCount = cur.completedCount + 1;
  saveDailyState(userId, { ...cur, completedCount: nextCount });
  return nextCount;
}

export function hasSeenGreetingSlotToday(userId: string, slot: CareGreetingSlot): boolean {
  return loadDailyState(userId).seenSlots.includes(slot);
}

export function markGreetingSlotSeenToday(userId: string, slot: CareGreetingSlot): void {
  const cur = loadDailyState(userId);
  if (cur.seenSlots.includes(slot)) return;
  saveDailyState(userId, { ...cur, seenSlots: [...cur.seenSlots, slot] });
}

export function hasShownMonthlyTrophy(userId: string, ym: string): boolean {
  try {
    return window.localStorage.getItem(`${TROPHY_KEY_PREFIX}${userId || 'anon'}:${ym}`) === '1';
  } catch {
    return false;
  }
}

export function markMonthlyTrophyShown(userId: string, ym: string): void {
  try {
    window.localStorage.setItem(`${TROPHY_KEY_PREFIX}${userId || 'anon'}:${ym}`, '1');
  } catch {
    // ignore
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
