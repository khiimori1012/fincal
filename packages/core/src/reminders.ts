import { addDays, daysInMonth, pad2, subtractWorkdays, type HolidayMap } from './holidays.js';
import type { ComputedReminder, ReminderRule } from './types.js';

export const REMINDER_HOURS: readonly string[] = [
  '00',
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
  '13',
  '14',
  '15',
  '16',
  '17',
  '18',
  '19',
  '20',
  '21',
  '22',
  '23',
] as const;

export const REMINDER_QUARTER_MINUTES = ['00', '15', '30', '45'] as const;

export type ReminderQuarterMinute = (typeof REMINDER_QUARTER_MINUTES)[number];

const QUARTER_MINUTE_SET = new Set<string>(REMINDER_QUARTER_MINUTES);
const VALID_RULE_TYPES = new Set<ReminderRule['type']>([
  'calendar_days_before',
  'workdays_before',
  'on_deadline',
  'exact_date',
]);
const VALID_LEVELS = new Set<ReminderRule['level']>(['info', 'warning', 'urgent']);

/**
 * Strictly validates YYYY-MM-DD format and ensures the calendar date actually exists.
 */
export function isValidYmdDate(value: string): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [yStr, mStr, dStr] = value.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (!Number.isInteger(year) || year < 1970 || year > 9999) return false;
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  if (!Number.isInteger(day) || day < 1 || day > daysInMonth(year, month)) return false;
  return true;
}

/**
 * Strictly validates HH:mm in 24-hour clock (00:00..23:59).
 */
export function isValidTimeHHmm(value: string): boolean {
  if (typeof value !== 'string' || !/^\d{2}:\d{2}$/.test(value)) {
    return false;
  }
  const [hStr, mStr] = value.split(':');
  const hour = Number(hStr);
  const minute = Number(mStr);
  return (
    Number.isInteger(hour) &&
    hour >= 0 &&
    hour <= 23 &&
    Number.isInteger(minute) &&
    minute >= 0 &&
    minute <= 59
  );
}

/**
 * Validates HH:mm and ensures minute is on a 15-minute boundary (00, 15, 30, 45).
 */
export function isQuarterHourTime(value: string): boolean {
  if (!isValidTimeHHmm(value)) return false;
  const minute = value.slice(3, 5);
  return QUARTER_MINUTE_SET.has(minute);
}

/**
 * Snaps any HH:mm string to the nearest 15-minute slot within the same day (00:00..23:45).
 * Falls back to '09:00' if input is not a valid HH:mm string.
 */
export function snapToQuarterHour(time: string): string {
  if (!isValidTimeHHmm(time)) return '09:00';
  if (isQuarterHourTime(time)) return time;
  const hour = Number(time.slice(0, 2));
  const minute = Number(time.slice(3, 5));
  const totalMinutes = hour * 60 + minute;
  const snapped = Math.min(23 * 60 + 45, Math.max(0, Math.round(totalMinutes / 15) * 15));
  const nextHour = Math.floor(snapped / 60);
  const nextMin = snapped % 60;
  return `${pad2(nextHour)}:${pad2(nextMin)}`;
}

/**
 * Returns true when an occurrence's reminder rules contain user-customized exact-date reminders.
 */
export function hasCustomExactReminders(rules: readonly ReminderRule[] | null | undefined): boolean {
  return Array.isArray(rules) && rules.some((r) => Boolean(r && r.type === 'exact_date'));
}

export type ValidateReminderRulesResult =
  | { ok: true; rules: ReminderRule[] }
  | { ok: false; error: string };

/**
 * Validates and normalizes an array of ReminderRule entries from API / client payloads.
 */
export function validateAndNormalizeReminderRules(
  input: unknown,
  opts?: { requireQuarterHour?: boolean; maxRules?: number }
): ValidateReminderRulesResult {
  if (!Array.isArray(input)) {
    return { ok: false, error: '提醒配置格式无效，需为提醒列表' };
  }
  const maxRules = opts?.maxRules ?? 20;
  const requireQuarterHour = opts?.requireQuarterHour !== false;

  if (input.length === 0) {
    return {
      ok: false,
      error: '至少保留 1 条提醒；如不需要提醒，请关闭提醒通知开关',
    };
  }
  if (input.length > maxRules) {
    return {
      ok: false,
      error: `单条事项最多可设置 ${maxRules} 条提醒`,
    };
  }

  const normalized: ReminderRule[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < input.length; i++) {
    const raw = input[i];
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: `第 ${i + 1} 条提醒格式无效` };
    }
    const rec = raw as Record<string, unknown>;
    const type = rec.type as ReminderRule['type'];
    if (typeof type !== 'string' || !VALID_RULE_TYPES.has(type)) {
      return { ok: false, error: `第 ${i + 1} 条提醒规则类型无效` };
    }

    const level = rec.level as ReminderRule['level'];
    if (typeof level !== 'string' || !VALID_LEVELS.has(level)) {
      return { ok: false, error: `第 ${i + 1} 条提醒级别无效` };
    }

    const time = typeof rec.time === 'string' ? rec.time.trim() : '';
    if (requireQuarterHour) {
      if (!isQuarterHourTime(time)) {
        return {
          ok: false,
          error: '提醒时间需精确到 15 分钟间隔（如 09:00、09:15、09:30、09:45）',
        };
      }
    } else if (!isValidTimeHHmm(time)) {
      return {
        ok: false,
        error: '提醒时间格式无效，请使用 HH:mm（00:00–23:59）',
      };
    }

    const rawLabel = typeof rec.label === 'string' ? rec.label.trim().slice(0, 80) : '';
    const rawId = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim().slice(0, 64) : undefined;

    if (type === 'exact_date') {
      const date = typeof rec.date === 'string' ? rec.date.trim() : '';
      if (!isValidYmdDate(date)) {
        return { ok: false, error: '请填写有效的提醒日期（YYYY-MM-DD）' };
      }
      const dedupeKey = `exact_date:${date}:0:${time}`;
      if (seenKeys.has(dedupeKey)) {
        return { ok: false, error: '存在重复的提醒日期和时间，请调整后再保存' };
      }
      seenKeys.add(dedupeKey);

      const rule: ReminderRule = {
        ...(rawId ? { id: rawId } : {}),
        type: 'exact_date',
        date,
        offset: 0,
        time,
        level,
        label: rawLabel || '自定义定点提醒',
      };
      normalized.push(rule);
    } else {
      let offset = 0;
      if (type === 'on_deadline') {
        if (rec.offset !== undefined && rec.offset !== 0) {
          return { ok: false, error: '截止日当天提醒的偏移天数必须为 0' };
        }
        offset = 0;
      } else {
        if (
          typeof rec.offset !== 'number' ||
          !Number.isInteger(rec.offset) ||
          rec.offset < 0 ||
          rec.offset > 365
        ) {
          return { ok: false, error: '提前提醒偏移天数需为 0–365 的整数' };
        }
        offset = rec.offset;
      }

      const dedupeKey = `${type}::${offset}:${time}`;
      if (seenKeys.has(dedupeKey)) {
        return { ok: false, error: '存在重复的提醒日期和时间，请调整后再保存' };
      }
      seenKeys.add(dedupeKey);

      const rule: ReminderRule = {
        ...(rawId ? { id: rawId } : {}),
        type,
        offset,
        time,
        level,
        ...(rawLabel ? { label: rawLabel } : {}),
      };
      normalized.push(rule);
    }
  }

  return { ok: true, rules: normalized };
}

/**
 * Computes exact Asia/Shanghai reminder timestamps for an occurrence's deadline.
 */
export function computeRemindersForOccurrence(
  occurrenceId: string,
  deadlineDate: string,
  rules: ReminderRule[],
  holidayMap: HolidayMap
): ComputedReminder[] {
  const computed: ComputedReminder[] = [];

  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    let triggerDate: string;
    let fallbackLabel: string;

    if (r.type === 'exact_date') {
      triggerDate = r.date && isValidYmdDate(r.date) ? r.date : deadlineDate;
      fallbackLabel = '自定义定点提醒';
    } else if (r.type === 'calendar_days_before') {
      triggerDate = addDays(deadlineDate, -Math.abs(r.offset));
      fallbackLabel = `提前 ${r.offset} 天预警`;
    } else if (r.type === 'workdays_before') {
      triggerDate = subtractWorkdays(deadlineDate, Math.max(1, r.offset), holidayMap);
      fallbackLabel = `截止日前 ${r.offset} 个工作日提醒`;
    } else {
      triggerDate = deadlineDate;
      fallbackLabel = '截止日当天催办';
    }

    const time = isValidTimeHHmm(r.time) ? r.time : '09:00';
    const triggerKey =
      r.type === 'exact_date'
        ? `${occurrenceId}:exact_date:${triggerDate}:${time}`
        : `${occurrenceId}:${r.type}:${r.offset}:${triggerDate}:${time}`;

    computed.push({
      triggerKey,
      triggerDate,
      triggerTime: time,
      triggerIsoLocal: `${triggerDate}T${time}:00+08:00`,
      level: r.level,
      label: r.label || fallbackLabel,
    });
  }

  return computed.sort(
    (a, b) =>
      a.triggerIsoLocal.localeCompare(b.triggerIsoLocal) ||
      a.triggerKey.localeCompare(b.triggerKey)
  );
}
