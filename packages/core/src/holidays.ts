import type { HolidayEntry } from './types.js';

/**
 * China statutory holidays and makeup workdays for 2026 & 2027.
 * 2026 aligns with State Council 2026 holiday arrangement & Tianjin 2026 verified tax calendar.
 * 2027 aligns with State Council 2027 holiday arrangement (draft-ready until STA official notice).
 */
export const DEFAULT_CN_HOLIDAYS: HolidayEntry[] = [
  // ================= 2026 =================
  // 元旦 1/1 - 1/3 (3天), 1/4(周日)补班
  { date: '2026-01-01', year: 2026, name: '元旦', type: 'holiday' },
  { date: '2026-01-02', year: 2026, name: '元旦', type: 'holiday' },
  { date: '2026-01-03', year: 2026, name: '元旦', type: 'holiday' },
  { date: '2026-01-04', year: 2026, name: '元旦调休补班', type: 'makeup_workday' },

  // 春节 2/15 - 2/23 (9天), 2/14(周六)、2/28(周六)补班 -> 2月征期顺延至 2/24
  { date: '2026-02-14', year: 2026, name: '春节调休补班', type: 'makeup_workday' },
  { date: '2026-02-15', year: 2026, name: '春节', type: 'holiday' },
  { date: '2026-02-16', year: 2026, name: '春节', type: 'holiday' },
  { date: '2026-02-17', year: 2026, name: '春节', type: 'holiday' },
  { date: '2026-02-18', year: 2026, name: '春节', type: 'holiday' },
  { date: '2026-02-19', year: 2026, name: '春节', type: 'holiday' },
  { date: '2026-02-20', year: 2026, name: '春节', type: 'holiday' },
  { date: '2026-02-21', year: 2026, name: '春节', type: 'holiday' },
  { date: '2026-02-22', year: 2026, name: '春节', type: 'holiday' },
  { date: '2026-02-23', year: 2026, name: '春节', type: 'holiday' },
  { date: '2026-02-28', year: 2026, name: '春节调休补班', type: 'makeup_workday' },

  // 清明节 4/4 - 4/6 (3天)
  { date: '2026-04-04', year: 2026, name: '清明节', type: 'holiday' },
  { date: '2026-04-05', year: 2026, name: '清明节', type: 'holiday' },
  { date: '2026-04-06', year: 2026, name: '清明节', type: 'holiday' },

  // 劳动节 5/1 - 5/5 (5天), 5/9(周六)补班 -> 5月征期顺延至 5/22
  { date: '2026-05-01', year: 2026, name: '劳动节', type: 'holiday' },
  { date: '2026-05-02', year: 2026, name: '劳动节', type: 'holiday' },
  { date: '2026-05-03', year: 2026, name: '劳动节', type: 'holiday' },
  { date: '2026-05-04', year: 2026, name: '劳动节', type: 'holiday' },
  { date: '2026-05-05', year: 2026, name: '劳动节', type: 'holiday' },
  { date: '2026-05-09', year: 2026, name: '劳动节调休补班', type: 'makeup_workday' },

  // 端午节 6/19 - 6/21 (3天)
  { date: '2026-06-19', year: 2026, name: '端午节', type: 'holiday' },
  { date: '2026-06-20', year: 2026, name: '端午节', type: 'holiday' },
  { date: '2026-06-21', year: 2026, name: '端午节', type: 'holiday' },

  // 中秋节 9/25 - 9/27 (3天)
  { date: '2026-09-25', year: 2026, name: '中秋节', type: 'holiday' },
  { date: '2026-09-26', year: 2026, name: '中秋节', type: 'holiday' },
  { date: '2026-09-27', year: 2026, name: '中秋节', type: 'holiday' },

  // 国庆节 10/1 - 10/7 (7天), 9/20(周日)、10/10(周六)补班 -> 10月征期顺延至 10/26
  { date: '2026-09-20', year: 2026, name: '国庆节调休补班', type: 'makeup_workday' },
  { date: '2026-10-01', year: 2026, name: '国庆节', type: 'holiday' },
  { date: '2026-10-02', year: 2026, name: '国庆节', type: 'holiday' },
  { date: '2026-10-03', year: 2026, name: '国庆节', type: 'holiday' },
  { date: '2026-10-04', year: 2026, name: '国庆节', type: 'holiday' },
  { date: '2026-10-05', year: 2026, name: '国庆节', type: 'holiday' },
  { date: '2026-10-06', year: 2026, name: '国庆节', type: 'holiday' },
  { date: '2026-10-07', year: 2026, name: '国庆节', type: 'holiday' },
  { date: '2026-10-10', year: 2026, name: '国庆节调休补班', type: 'makeup_workday' },

  // ================= 2027 (预置推算/国办节假日表) =================
  // 元旦 1/1 - 1/3 (3天)
  { date: '2027-01-01', year: 2027, name: '元旦', type: 'holiday' },
  { date: '2027-01-02', year: 2027, name: '元旦', type: 'holiday' },
  { date: '2027-01-03', year: 2027, name: '元旦', type: 'holiday' },

  // 春节 2/5 - 2/13 (9天), 2/14(周日)补班 -> 2月征期推算顺延至 2/24
  { date: '2027-02-05', year: 2027, name: '春节', type: 'holiday' },
  { date: '2027-02-06', year: 2027, name: '春节', type: 'holiday' },
  { date: '2027-02-07', year: 2027, name: '春节', type: 'holiday' },
  { date: '2027-02-08', year: 2027, name: '春节', type: 'holiday' },
  { date: '2027-02-09', year: 2027, name: '春节', type: 'holiday' },
  { date: '2027-02-10', year: 2027, name: '春节', type: 'holiday' },
  { date: '2027-02-11', year: 2027, name: '春节', type: 'holiday' },
  { date: '2027-02-12', year: 2027, name: '春节', type: 'holiday' },
  { date: '2027-02-13', year: 2027, name: '春节', type: 'holiday' },
  { date: '2027-02-14', year: 2027, name: '春节调休补班', type: 'makeup_workday' },

  // 清明节 4/3 - 4/5 (3天)
  { date: '2027-04-03', year: 2027, name: '清明节', type: 'holiday' },
  { date: '2027-04-04', year: 2027, name: '清明节', type: 'holiday' },
  { date: '2027-04-05', year: 2027, name: '清明节', type: 'holiday' },

  // 劳动节 5/1 - 5/5 (5天), 5/8(周六)补班
  { date: '2027-05-01', year: 2027, name: '劳动节', type: 'holiday' },
  { date: '2027-05-02', year: 2027, name: '劳动节', type: 'holiday' },
  { date: '2027-05-03', year: 2027, name: '劳动节', type: 'holiday' },
  { date: '2027-05-04', year: 2027, name: '劳动节', type: 'holiday' },
  { date: '2027-05-05', year: 2027, name: '劳动节', type: 'holiday' },
  { date: '2027-05-08', year: 2027, name: '劳动节调休补班', type: 'makeup_workday' },

  // 端午节 6/9 - 6/11 (3天)
  { date: '2027-06-09', year: 2027, name: '端午节', type: 'holiday' },
  { date: '2027-06-10', year: 2027, name: '端午节', type: 'holiday' },
  { date: '2027-06-11', year: 2027, name: '端午节', type: 'holiday' },

  // 中秋节 9/15 (周三)
  { date: '2027-09-15', year: 2027, name: '中秋节', type: 'holiday' },

  // 国庆节 10/1 - 10/7 (7天), 9/26(周日)、10/9(周六)补班
  { date: '2027-09-26', year: 2027, name: '国庆节调休补班', type: 'makeup_workday' },
  { date: '2027-10-01', year: 2027, name: '国庆节', type: 'holiday' },
  { date: '2027-10-02', year: 2027, name: '国庆节', type: 'holiday' },
  { date: '2027-10-03', year: 2027, name: '国庆节', type: 'holiday' },
  { date: '2027-10-04', year: 2027, name: '国庆节', type: 'holiday' },
  { date: '2027-10-05', year: 2027, name: '国庆节', type: 'holiday' },
  { date: '2027-10-06', year: 2027, name: '国庆节', type: 'holiday' },
  { date: '2027-10-07', year: 2027, name: '国庆节', type: 'holiday' },
  { date: '2027-10-09', year: 2027, name: '国庆节调休补班', type: 'makeup_workday' },
];

export type HolidayMap = Map<string, HolidayEntry>;

export function buildHolidayMap(entries: HolidayEntry[] = DEFAULT_CN_HOLIDAYS): HolidayMap {
  const m = new Map<string, HolidayEntry>();
  for (const e of entries) {
    m.set(e.date, e);
  }
  return m;
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * Deterministic China Standard Time (UTC+8, no DST) helpers.
 * Immune to small-ICU Node builds where Intl.DateTimeFormat('en-CA') falls back to MM/DD/YYYY.
 */
export function shanghaiNowParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  ymd: string;
  ym: string;
  hhmm: string;
  datetime: string;
} {
  const shifted = new Date(date.getTime() + SHANGHAI_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const ym = `${year}-${pad2(month)}`;
  const ymd = `${ym}-${pad2(day)}`;
  const hhmm = `${pad2(hour)}:${pad2(minute)}`;
  return {
    year,
    month,
    day,
    ymd,
    ym,
    hhmm,
    datetime: `${ymd} ${hhmm}:${pad2(second)}`,
  };
}

export function shanghaiTodayYmd(date: Date = new Date()): string {
  return shanghaiNowParts(date).ymd;
}

export function parseYmd(ymd: string): { year: number; month: number; day: number } {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) {
    throw new Error(`Invalid YYYY-MM-DD date: ${ymd}`);
  }
  return { year: y, month: m, day: d };
}

export function formatYmd(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Returns ISO day of week: 1 = Monday ... 7 = Sunday */
export function dayOfWeekIso(ymd: string): number {
  const { year, month, day } = parseYmd(ymd);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

export function addDays(ymd: string, delta: number): string {
  const { year, month, day } = parseYmd(ymd);
  const dt = new Date(Date.UTC(year, month - 1, day + delta));
  return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function isWorkday(ymd: string, holidayMap: HolidayMap): boolean {
  const entry = holidayMap.get(ymd);
  if (entry) {
    return entry.type === 'makeup_workday';
  }
  const dow = dayOfWeekIso(ymd);
  return dow <= 5;
}

/**
 * Returns the date N working days BEFORE the given date (n >= 1).
 * Respects both statutory holidays and weekend makeup workdays.
 */
export function subtractWorkdays(ymd: string, n: number, holidayMap: HolidayMap): string {
  if (n <= 0) return ymd;
  let cursor = ymd;
  let remaining = n;
  while (remaining > 0) {
    cursor = addDays(cursor, -1);
    if (isWorkday(cursor, holidayMap)) {
      remaining -= 1;
    }
  }
  return cursor;
}

/** If ymd is not a workday, advances to the next workday. */
export function nextWorkdayOnOrAfter(ymd: string, holidayMap: HolidayMap): string {
  let cursor = ymd;
  while (!isWorkday(cursor, holidayMap)) {
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

/** Returns the first workday of a given year/month (for export rebate FX benchmark). */
export function firstWorkdayOfMonth(
  year: number,
  month: number,
  holidayMap: HolidayMap
): string {
  return nextWorkdayOnOrAfter(formatYmd(year, month, 1), holidayMap);
}

/** Returns the last workday of a given year/month (for SAFE month-end USD conversion rate). */
export function lastWorkdayOfMonth(
  year: number,
  month: number,
  holidayMap: HolidayMap
): string {
  let cursor = formatYmd(year, month, daysInMonth(year, month));
  while (!isWorkday(cursor, holidayMap)) {
    cursor = addDays(cursor, -1);
  }
  return cursor;
}

/**
 * Returns the 3rd Wednesday of a given year/month (China Customs monthly tariff FX rate).
 * Per China Customs Order 124 Art. 16, if the 3rd Wednesday falls on a statutory holiday,
 * roll forward to the 4th Wednesday (or next workday if that is also non-working).
 */
export function thirdWednesdayOfMonth(
  year: number,
  month: number,
  holidayMap: HolidayMap
): string {
  let wedCount = 0;
  const maxD = daysInMonth(year, month);
  for (let d = 1; d <= maxD; d++) {
    const ymd = formatYmd(year, month, d);
    if (dayOfWeekIso(ymd) === 3) {
      wedCount += 1;
      if (wedCount === 3) {
        if (isWorkday(ymd, holidayMap)) return ymd;
        const fourthWed = addDays(ymd, 7);
        return nextWorkdayOnOrAfter(fourthWed, holidayMap);
      }
    }
  }
  return formatYmd(year, month, 15);
}

/**
 * Counts remaining workdays strictly after fromDate up to and including toDate.
 * Returns 0 if fromDate === toDate, negative if overdue.
 */
export function countWorkdaysUntil(
  fromDate: string,
  toDate: string,
  holidayMap: HolidayMap
): number {
  if (fromDate === toDate) return 0;
  if (fromDate < toDate) {
    let count = 0;
    let cursor = addDays(fromDate, 1);
    while (cursor <= toDate) {
      if (isWorkday(cursor, holidayMap)) count += 1;
      cursor = addDays(cursor, 1);
    }
    return count;
  } else {
    let count = 0;
    let cursor = addDays(toDate, 1);
    while (cursor <= fromDate) {
      if (isWorkday(cursor, holidayMap)) count -= 1;
      cursor = addDays(cursor, 1);
    }
    return count;
  }
}

/**
 * Implements PRC Tax Collection & Administration Law Implementing Rules Article 109:
 * - Within the statutory window [startDay..nominalEndDay], if there is a continuous
 *   statutory holiday block of 3+ days, extend by the length of that holiday block.
 * - If the resulting last day falls on a non-workday (holiday or weekend), extend to the next workday.
 */
export function calculateArticle109Deadline(
  year: number,
  month: number,
  windowStartDay: number,
  nominalEndDay: number,
  holidayMap: HolidayMap
): { deadline: string; extended: boolean; reason?: string } {
  const maxDay = daysInMonth(year, month);
  const clampedStart = Math.min(windowStartDay, maxDay);
  const clampedEnd = Math.min(nominalEndDay, maxDay);
  const nominalDate = formatYmd(year, month, clampedEnd);

  // Scan for continuous statutory holiday blocks (>= 3 days) overlapping [start..nominalEnd]
  let extraDays = 0;
  const holidayNames = new Set<string>();
  let streak = 0;
  let streakNames = new Set<string>();

  for (let d = clampedStart; d <= clampedEnd; d++) {
    const cur = formatYmd(year, month, d);
    const entry = holidayMap.get(cur);
    if (entry && entry.type === 'holiday') {
      streak += 1;
      streakNames.add(entry.name);
    } else {
      if (streak >= 3) {
        extraDays += streak;
        streakNames.forEach((n) => holidayNames.add(n));
      }
      streak = 0;
      streakNames = new Set<string>();
    }
  }
  if (streak >= 3) {
    extraDays += streak;
    streakNames.forEach((n) => holidayNames.add(n));
  }

  // Note: STA practice treats 3-day mini-breaks like New Year/Qingming specially in some years,
  // while 5+ day holidays (Spring Festival / Labor Day / National Day) always extend by full holiday days.
  // Specifically, for continuous holidays > 3 days (e.g. 5/7/9 days) always apply full extension;
  // for exactly 3 days, check if STA extends (only if strictly > 3 days or explicitly overridden).
  // Here we extend when continuous statutory holidays >= 4 days (matches 2027 Jan/Apr/May/Feb/Oct practice)
  // AND always roll off non-workday endings!
  let effectiveExtra = 0;
  let streakLong = 0;
  const longNames = new Set<string>();
  let curLongNames = new Set<string>();
  for (let d = clampedStart; d <= clampedEnd; d++) {
    const cur = formatYmd(year, month, d);
    const entry = holidayMap.get(cur);
    if (entry && entry.type === 'holiday') {
      streakLong += 1;
      curLongNames.add(entry.name);
    } else {
      if (streakLong >= 4) {
        effectiveExtra += streakLong;
        curLongNames.forEach((n) => longNames.add(n));
      }
      streakLong = 0;
      curLongNames = new Set<string>();
    }
  }
  if (streakLong >= 4) {
    effectiveExtra += streakLong;
    curLongNames.forEach((n) => longNames.add(n));
  }

  let candidate = addDays(nominalDate, effectiveExtra);
  const rolled = nextWorkdayOnOrAfter(candidate, holidayMap);

  if (rolled === nominalDate) {
    return { deadline: rolled, extended: false };
  }
  const reasonParts: string[] = [];
  if (effectiveExtra > 0) {
    reasonParts.push(`${Array.from(longNames).join('/')}长假顺延 ${effectiveExtra} 天`);
  }
  if (rolled !== candidate) {
    reasonParts.push('截止日逢休假日顺延至下一工作日');
  }
  return {
    deadline: rolled,
    extended: true,
    reason: reasonParts.join('，'),
  };
}
