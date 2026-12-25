import type { TrackCategory, TransitionAction } from '@cc/core';

export type CarePersonaId = 'cute' | 'cool' | 'quirky' | 'tea';
export type CareStyleId = CarePersonaId | 'silent';
export type CareIntensity = 'full' | 'light';

export type CarePetExpr = 'idle' | 'celebrate' | 'overtime';
export type CarePetMood =
  | 'idle'
  | 'morning'
  | 'celebrate'
  | 'offwork'
  | 'overtime'
  | 'comfort'
  | 'trophy'
  | 'fluster';

export type CareGreetingSlot =
  | 'morning'
  | 'taxrush'
  | 'makeup'
  | 'lunch'
  | 'afternoon_tea'
  | 'offwork'
  | 'overtime'
  | 'latenight'
  | 'holiday_work'
  | 'pre_holiday'
  | 'special_day';

export type CareIconName =
  | 'sun'
  | 'sparkles'
  | 'umbrella'
  | 'coffee'
  | 'sunset'
  | 'moon'
  | 'trophy'
  | 'heart'
  | 'calendar';

export interface CarePreferences {
  style: CareStyleId;
  intensity: CareIntensity;
  nickname: string;
  workStartTime: string; // HH:mm
  offworkTime: string; // HH:mm
  overtimeTime: string; // HH:mm
  motionEnabled: boolean;
  soundEnabled: boolean;
  bannerCollapsed: boolean;
  cornerCollapsed: boolean;
  hasChosenStyle: boolean;
}

export type CareActionKind =
  | TrackCategory
  | 'preparer_check'
  | 'reviewer_approve'
  | 'reviewer_reject'
  | 'fx_sync'
  | 'approval_done';

export interface CareCelebrationEvent {
  id: number;
  kind: CareActionKind;
  subtitle: string;
  isCombo?: boolean;
  comboCount?: number;
  isGentle?: boolean; // e.g. reject: no celebratory burst
}

export interface CareActionContext {
  action?: TransitionAction;
  category?: TrackCategory;
  title?: string;
}

export interface CareGreetingContext {
  slot: CareGreetingSlot;
  label: string;
  mood: CarePetMood;
  icon: CareIconName;
  message: string;
  countdownLabel?: string;
  specialName?: string;
}

export interface CarePersonaMeta {
  id: CarePersonaId;
  name: string;
  petName: string;
  shortPetName: string;
  tagline: string;
  accent: string;
  accentSoft: string;
  accentBorder: string;
  auraColor: string;
  particleColors: readonly string[];
  particleShape: 'petal_star' | 'cross_star' | 'confetti_bolt' | 'leaf_ripple';
  sampleQuote: string;
}
