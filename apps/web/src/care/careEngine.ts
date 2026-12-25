import type { HolidayEntry } from '@cc/core';
import { CARE_COPY, interpolateCareCopy, pickNonRepeating } from './careCopy';
import type {
  CareGreetingContext,
  CareGreetingSlot,
  CareIconName,
  CarePersonaId,
  CarePetMood,
  CarePreferences,
} from './types';

function parseHHMMToMinutes(hhmm: string, fallbackMinutes: number): number {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return fallbackMinutes;
  return Number(m[1]) * 60 + Number(m[2]);
}

function formatLocalYmd(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysYmd(dt: Date, delta: number): string {
  const copy = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + delta);
  return formatLocalYmd(copy);
}

function getSpecialDayName(dt: Date, holiday?: HolidayEntry): string | null {
  const md = `${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  if (md === '03-08') return '女神节';
  if (md === '12-31') return '年结跨年日';
  if (md === '01-01') return '元旦';
  if (holiday && holiday.type === 'holiday' && holiday.name) {
    return holiday.name;
  }
  return null;
}

export function buildOffworkCountdownText(prefs: CarePreferences, now = new Date()): string {
  const minsNow = now.getHours() * 60 + now.getMinutes();
  const offMins = parseHHMMToMinutes(prefs.offworkTime, 18 * 60);
  const diff = offMins - minsNow;
  if (diff <= 0) {
    return `已经过了 ${prefs.offworkTime} 下班点，忙完手头这一条就早点收工吧。`;
  }
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  if (h === 0) return `距离 ${prefs.offworkTime} 下班只剩 ${m} 分钟，再坚持一下下。`;
  return `距离 ${prefs.offworkTime} 下班还有 ${h} 小时 ${m} 分钟，稳住节奏。`;
}

export interface ComputeGreetingInput {
  persona: CarePersonaId;
  prefs: CarePreferences;
  userName: string;
  holidays: HolidayEntry[];
  urgentCount: number; // active occurrences with workdaysRemaining <= 3
  pendingCount: number; // total unfiled active occurrences this month
  now?: Date;
  forceSlot?: CareGreetingSlot;
}

const SLOT_META: Record<
  CareGreetingSlot,
  { label: string; mood: CarePetMood; icon: CareIconName }
> = {
  morning: { label: '清晨早安', mood: 'morning', icon: 'sun' },
  taxrush: { label: '征期冲刺', mood: 'morning', icon: 'sparkles' },
  makeup: { label: '调休补班', mood: 'comfort', icon: 'umbrella' },
  lunch: { label: '午间小憩', mood: 'morning', icon: 'coffee' },
  afternoon_tea: { label: '午后护眼', mood: 'idle', icon: 'coffee' },
  offwork: { label: '准点下班', mood: 'offwork', icon: 'sunset' },
  overtime: { label: '晚间加班', mood: 'overtime', icon: 'moon' },
  latenight: { label: '深夜护航', mood: 'overtime', icon: 'moon' },
  holiday_work: { label: '假期值守', mood: 'comfort', icon: 'heart' },
  pre_holiday: { label: '节前收尾', mood: 'morning', icon: 'calendar' },
  special_day: { label: '节日问候', mood: 'celebrate', icon: 'sparkles' },
};

export function computeGreetingContext(input: ComputeGreetingInput): CareGreetingContext {
  const now = input.now ?? new Date();
  const ymd = formatLocalYmd(now);
  const tomorrowYmd = addDaysYmd(now, 1);
  const holidayMap = new Map<string, HolidayEntry>();
  for (const h of input.holidays) {
    holidayMap.set(h.date, h);
  }

  const todayHoliday = holidayMap.get(ymd);
  const tomorrowHoliday = holidayMap.get(tomorrowYmd);
  const dow = now.getDay(); // 0=Sun, 6=Sat
  const isMakeupWorkday = todayHoliday?.type === 'makeup_workday';
  const isOfficialHoliday = todayHoliday?.type === 'holiday';
  const isWeekendRest = (dow === 0 || dow === 6) && !isMakeupWorkday;
  const specialName = getSpecialDayName(now, todayHoliday);

  const minsNow = now.getHours() * 60 + now.getMinutes();
  const offMins = parseHHMMToMinutes(input.prefs.offworkTime, 18 * 60);
  const overtimeMins = Math.max(
    offMins + 30,
    parseHHMMToMinutes(input.prefs.overtimeTime, 19 * 60 + 30)
  );

  let slot: CareGreetingSlot;
  if (input.forceSlot) {
    slot = input.forceSlot;
  } else if (minsNow >= 21 * 60 + 30 || minsNow < 5 * 60) {
    slot = 'latenight';
  } else if (minsNow >= overtimeMins) {
    slot = 'overtime';
  } else if (isOfficialHoliday || isWeekendRest) {
    slot = specialName ? 'special_day' : 'holiday_work';
  } else if (minsNow >= offMins - 15 && minsNow < overtimeMins) {
    slot = 'offwork';
  } else if (minsNow >= 11 * 60 + 45 && minsNow < 13 * 60 + 30) {
    slot = 'lunch';
  } else if (minsNow >= 15 * 60 && minsNow < 16 * 60 + 15) {
    slot = 'afternoon_tea';
  } else if (isMakeupWorkday) {
    slot = 'makeup';
  } else if (specialName) {
    slot = 'special_day';
  } else if (tomorrowHoliday?.type === 'holiday') {
    slot = 'pre_holiday';
  } else if ((now.getDate() >= 10 && now.getDate() <= 15) || input.urgentCount > 0) {
    slot = 'taxrush';
  } else {
    slot = 'morning';
  }

  const meta = SLOT_META[slot];
  const displayName = input.prefs.nickname.trim() || input.userName || '财务伙伴';
  const todoHint =
    input.urgentCount > 0
      ? `今日有 ${input.urgentCount} 项临期申报`
      : input.pendingCount > 0
        ? `本月尚余 ${input.pendingCount} 项待归档`
        : '本月事项已全部清清爽爽';

  const bank = CARE_COPY[input.persona];
  const rawTemplate = pickNonRepeating(
    `greeting:${input.persona}:${slot}`,
    bank.greetings[slot]
  );
  const message = interpolateCareCopy(rawTemplate, {
    name: displayName,
    todoHint,
    offTime: input.prefs.offworkTime,
    specialName: specialName || '节日',
  });

  const showCountdown =
    !isOfficialHoliday && !isWeekendRest && minsNow >= 8 * 60 && minsNow < offMins;

  return {
    slot,
    label: slot === 'special_day' && specialName ? `${specialName}问候` : meta.label,
    mood: meta.mood,
    icon: meta.icon,
    message,
    countdownLabel: showCountdown ? buildOffworkCountdownText(input.prefs, now) : undefined,
    specialName: specialName || undefined,
  };
}

// ---------------- Lightweight Optional Web Audio Chime (Muted by Default) ----------------

let sharedAudioCtx: AudioContext | null = null;

export function playCareChime(
  kind: 'celebrate' | 'trophy' | 'poke',
  soundEnabled: boolean
): void {
  if (!soundEnabled || typeof window === 'undefined') return;
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtor();
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    const now = sharedAudioCtx.currentTime;
    const notes =
      kind === 'trophy'
        ? [523.25, 659.25, 783.99, 1046.5]
        : kind === 'celebrate'
          ? [587.33, 880]
          : [698.46, 880];

    notes.forEach((freq, i) => {
      if (!sharedAudioCtx) return;
      const osc = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.0001, now + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.05, now + i * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 0.26);
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.28);
    });
  } catch {
    // ignore audio playback restrictions
  }
}
