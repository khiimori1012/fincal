import {
  buildHolidayMap,
  calculateArticle109Deadline,
  daysInMonth,
  findRegionProfile,
  firstWorkdayOfMonth,
  formatYmd,
  isChinaRegionCode,
  lastWorkdayOfMonth,
  nextWorkdayOnOrAfter,
  thirdWednesdayOfMonth,
  type HolidayEntry,
} from '@cc/core';
import { randomId } from './auth.js';
import { loadHolidayEntries, type DB } from './db.js';

export const HOLIDAY_CN_MIRROR_TEMPLATES = [
  'https://fastly.jsdelivr.net/gh/NateScarlet/holiday-cn@master/{year}.json',
  'https://cdn.jsdelivr.net/gh/NateScarlet/holiday-cn@master/{year}.json',
  'https://raw.githubusercontent.com/NateScarlet/holiday-cn/master/{year}.json',
] as const;

export interface HolidayCnDayRaw {
  name?: unknown;
  date?: unknown;
  isOffDay?: unknown;
}

export interface HolidayCnPayload {
  year: number;
  papers: string[];
  entries: HolidayEntry[];
}

export interface HolidayFetchAttempt {
  url: string;
  status?: number;
  error?: string;
}

export type HolidayFetchResult =
  | {
      ok: true;
      year: number;
      mirrorUrl: string;
      papers: string[];
      entries: HolidayEntry[];
      attempts: HolidayFetchAttempt[];
    }
  | {
      ok: false;
      year: number;
      error: string;
      attempts: HolidayFetchAttempt[];
    };

export interface HolidayYearStatus {
  year: number;
  holidayCount: number;
  makeupCount: number;
  totalCount: number;
  source: 'holiday_cn_official' | 'builtin_default';
  papers: string[];
  syncedAt: string;
  mirrorUrl: string;
}

export type HolidayFetcher = (
  input: string,
  init?: RequestInit
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/**
 * Validates and maps NateScarlet/holiday-cn JSON into our normalized HolidayEntry[].
 * Mapping:
 *   isOffDay === true  -> type = 'holiday'
 *   isOffDay === false -> type = 'makeup_workday'
 */
export function parseHolidayCnPayload(raw: unknown, expectedYear: number): HolidayCnPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('上游返回的节假日数据格式无效');
  }
  const obj = raw as { year?: unknown; papers?: unknown; days?: unknown };
  const parsedYear = Number(obj.year ?? expectedYear);
  if (!Number.isInteger(parsedYear) || parsedYear !== expectedYear) {
    throw new Error(`上游年份不匹配：期望 ${expectedYear}，实际 ${String(obj.year)}`);
  }
  if (!Array.isArray(obj.days) || obj.days.length === 0) {
    throw new Error(`${expectedYear} 年节假日数据尚未包含有效日期条目`);
  }

  const papers = Array.isArray(obj.papers)
    ? obj.papers
        .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        .map((p) => p.trim())
    : [];

  const dedup = new Map<string, HolidayEntry>();
  const prefix = `${expectedYear}-`;
  for (const item of obj.days as HolidayCnDayRaw[]) {
    const date = typeof item?.date === 'string' ? item.date.trim() : '';
    const name = typeof item?.name === 'string' && item.name.trim() ? item.name.trim() : '法定节假日';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !date.startsWith(prefix)) continue;
    if (typeof item?.isOffDay !== 'boolean') continue;
    dedup.set(date, {
      date,
      year: expectedYear,
      name,
      type: item.isOffDay ? 'holiday' : 'makeup_workday',
    });
  }

  const entries = Array.from(dedup.values()).sort((a, b) => a.date.localeCompare(b.date));
  if (entries.length === 0) {
    throw new Error(`${expectedYear} 年节假日 JSON 未解析出有效日期`);
  }
  return { year: expectedYear, papers, entries };
}

/**
 * Tries domestic-friendly CDN mirrors sequentially with timeout fallback.
 */
export async function fetchHolidayCnYear(
  year: number,
  opts?: { timeoutMs?: number; fetcher?: HolidayFetcher }
): Promise<HolidayFetchResult> {
  const timeoutMs = opts?.timeoutMs ?? 6000;
  const fetcher: HolidayFetcher =
    opts?.fetcher ?? ((url, init) => fetch(url, init));
  const attempts: HolidayFetchAttempt[] = [];

  for (const template of HOLIDAY_CN_MIRROR_TEMPLATES) {
    const url = template.replace('{year}', String(year));
    try {
      const res = await fetcher(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'compliance-calendar/1.0',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        attempts.push({
          url,
          status: res.status,
          error:
            res.status === 404
              ? `尚未发布 ${year} 年数据 (HTTP 404)`
              : `HTTP ${res.status}`,
        });
        continue;
      }
      const data = await res.json();
      const parsed = parseHolidayCnPayload(data, year);
      attempts.push({ url, status: res.status });
      return {
        ok: true,
        year,
        mirrorUrl: url,
        papers: parsed.papers,
        entries: parsed.entries,
        attempts,
      };
    } catch (err) {
      attempts.push({
        url,
        error: err instanceof Error ? err.message : '网络请求异常',
      });
    }
  }

  const all404 = attempts.length > 0 && attempts.every((a) => a.status === 404);
  return {
    ok: false,
    year,
    error: all404
      ? `上游尚未发布 ${year} 年国务院办公厅放假安排（已平滑保留本地内置节假日表）`
      : `上游镜像拉取超时或不可达（已平滑保留本地内置节假日表）`,
    attempts,
  };
}

export function getHolidayYearsStatus(db: DB): HolidayYearStatus[] {
  const counts = db
    .prepare(
      `SELECT year, type, COUNT(*) as cnt
       FROM holidays
       GROUP BY year, type
       ORDER BY year ASC`
    )
    .all() as Array<{ year: number; type: string; cnt: number }>;

  const byYear = new Map<number, { holidayCount: number; makeupCount: number }>();
  for (const row of counts) {
    const cur = byYear.get(row.year) ?? { holidayCount: 0, makeupCount: 0 };
    if (row.type === 'holiday') cur.holidayCount += row.cnt;
    else if (row.type === 'makeup_workday') cur.makeupCount += row.cnt;
    byYear.set(row.year, cur);
  }

  const metaRows = db
    .prepare(`SELECT key, value FROM app_meta WHERE key LIKE 'holiday_sync_meta_%'`)
    .all() as Array<{ key: string; value: string }>;
  const metaMap = new Map<
    number,
    { source?: string; papers?: string[]; syncedAt?: string; mirrorUrl?: string }
  >();
  for (const row of metaRows) {
    const y = Number(row.key.replace('holiday_sync_meta_', ''));
    if (!Number.isInteger(y)) continue;
    try {
      metaMap.set(y, JSON.parse(row.value));
    } catch {
      // ignore malformed meta
    }
  }

  return Array.from(byYear.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, stats]) => {
      const meta = metaMap.get(year);
      return {
        year,
        holidayCount: stats.holidayCount,
        makeupCount: stats.makeupCount,
        totalCount: stats.holidayCount + stats.makeupCount,
        source: meta?.source === 'holiday_cn_official' ? 'holiday_cn_official' : 'builtin_default',
        papers: Array.isArray(meta?.papers) ? meta.papers : [],
        syncedAt: meta?.syncedAt || '',
        mirrorUrl: meta?.mirrorUrl || '',
      };
    });
}

export function applyYearHolidaysAndRecalculate(
  db: DB,
  opts: {
    workspaceId?: string;
    year: number;
    entries: HolidayEntry[];
    papers: string[];
    mirrorUrl: string;
    recalculatePending?: boolean;
  }
): {
  holidayCount: number;
  makeupCount: number;
  recalculatedCount: number;
  skippedManualCount: number;
  changed: boolean;
  syncedAt: string;
} {
  const now = new Date().toISOString();
  const holidayCount = opts.entries.filter((e) => e.type === 'holiday').length;
  const makeupCount = opts.entries.filter((e) => e.type === 'makeup_workday').length;

  // Check if holiday table or official sync state actually changed
  const prevRows = db
    .prepare('SELECT date, name, type FROM holidays WHERE year = ? ORDER BY date ASC')
    .all(opts.year) as Array<{ date: string; name: string; type: string }>;
  const prevMetaRow = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get(`holiday_sync_meta_${opts.year}`) as { value: string } | undefined;
  let wasOfficial = false;
  if (prevMetaRow?.value) {
    try {
      wasOfficial = JSON.parse(prevMetaRow.value)?.source === 'holiday_cn_official';
    } catch {
      wasOfficial = false;
    }
  }
  const prevSig = prevRows.map((r) => `${r.date}|${r.name}|${r.type}`).join('\n');
  const nextSig = opts.entries
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => `${e.date}|${e.name}|${e.type}`)
    .join('\n');
  const changed = !wasOfficial || prevSig !== nextSig;

  let recalculatedCount = 0;
  let skippedManualCount = 0;

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM holidays WHERE year = ?').run(opts.year);
    const ins = db.prepare(
      'INSERT INTO holidays (date, year, name, type) VALUES (?, ?, ?, ?)'
    );
    for (const e of opts.entries) {
      ins.run(e.date, opts.year, e.name, e.type);
    }

    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      `holiday_sync_meta_${opts.year}`,
      JSON.stringify({
        source: 'holiday_cn_official',
        papers: opts.papers,
        mirrorUrl: opts.mirrorUrl,
        syncedAt: now,
      })
    );

    if (opts.recalculatePending) {
      const updatedMap = buildHolidayMap(loadHolidayEntries(db));
      const targetWorkspaces = opts.workspaceId
        ? (db
            .prepare('SELECT id, region_code FROM workspaces WHERE id = ?')
            .all(opts.workspaceId) as Array<{ id: string; region_code: string }>)
        : (db
            .prepare('SELECT id, region_code FROM workspaces')
            .all() as Array<{ id: string; region_code: string }>);

      const updTax = db.prepare(
        `UPDATE item_occurrences
         SET deadline_date = ?, is_rollover_extended = ?, rollover_reason = ?, official_deadline_date = '', updated_at = ?
         WHERE id = ?`
      );
      const updFx = db.prepare(
        `UPDATE item_occurrences
         SET start_date = ?, deadline_date = ?, official_deadline_date = '', updated_at = ?
         WHERE id = ?`
      );
      const updOfficialHint = db.prepare(
        `UPDATE item_occurrences
         SET official_deadline_date = ?, updated_at = ?
         WHERE id = ?`
      );

      for (const ws of targetWorkspaces) {
        if (!isChinaRegionCode(ws.region_code)) continue;
        const packRow = db
          .prepare(
            `SELECT id, status FROM rule_packs WHERE workspace_id = ? AND year = ? AND category = 'tax' LIMIT 1`
          )
          .get(ws.id, opts.year) as { id: string; status: string } | undefined;
        const isVerifiedOfficialTaxPack = packRow?.status === 'verified_official';
        const cityMeta = findRegionProfile(ws.region_code);

        const pendingRows = db
          .prepare(
            `SELECT id, rule_code, period_key, category, start_date, deadline_date,
                    COALESCE(manual_override, 0) as manual_override,
                    COALESCE(official_deadline_date, '') as official_deadline_date
             FROM item_occurrences
             WHERE workspace_id = ? AND status = 'pending' AND period_key LIKE ?`
          )
          .all(ws.id, `${opts.year}-%`) as Array<{
          id: string;
          rule_code: string;
          period_key: string;
          category: string;
          start_date: string;
          deadline_date: string;
          manual_override: number;
          official_deadline_date: string;
        }>;

        const recurringItems = db
          .prepare(
            `SELECT rule_code, recurrence_json FROM calendar_items WHERE workspace_id = ?`
          )
          .all(ws.id) as Array<{ rule_code: string; recurrence_json: string }>;
        const statsRecMap = new Map<
          string,
          { windowStartDay?: number; deadlineDay?: number; rolloverPolicy?: string }
        >();
        for (const s of recurringItems) {
          try {
            statsRecMap.set(s.rule_code, JSON.parse(s.recurrence_json || '{}'));
          } catch {
            // ignore
          }
        }

        for (const r of pendingRows) {
          const monthNum = Number(r.period_key.slice(5, 7));
          if (!Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12) continue;

          if (
            (r.rule_code === 'tj_monthly_tax' ||
              r.rule_code === 'tj_quarterly_tax' ||
              r.rule_code === 'city_property_tax') &&
            !isVerifiedOfficialTaxPack
          ) {
            const calc = calculateArticle109Deadline(opts.year, monthNum, 1, 15, updatedMap);
            if (r.manual_override === 1) {
              if (calc.deadline !== r.deadline_date) {
                skippedManualCount += 1;
                if (r.official_deadline_date !== calc.deadline) {
                  updOfficialHint.run(calc.deadline, now, r.id);
                }
              }
            } else if (calc.deadline !== r.deadline_date) {
              updTax.run(calc.deadline, calc.extended ? 1 : 0, calc.reason ?? '', now, r.id);
              recalculatedCount += 1;
            }
          } else if (
            r.rule_code === 'tj_social_security' &&
            cityMeta.socialSecurityEndDay < 31
          ) {
            const maxD = daysInMonth(opts.year, monthNum);
            const nominal = formatYmd(
              opts.year,
              monthNum,
              Math.min(cityMeta.socialSecurityEndDay, maxD)
            );
            const rolled = nextWorkdayOnOrAfter(nominal, updatedMap);
            if (r.manual_override === 1) {
              if (rolled !== r.deadline_date) {
                skippedManualCount += 1;
                if (r.official_deadline_date !== rolled) {
                  updOfficialHint.run(rolled, now, r.id);
                }
              }
            } else if (rolled !== r.deadline_date) {
              updTax.run(
                rolled,
                rolled !== nominal ? 1 : 0,
                rolled !== nominal ? '社保截止日逢非工作日顺延至下一工作日' : '',
                now,
                r.id
              );
              recalculatedCount += 1;
            }
          } else if (r.category === 'fx_rebate') {
            let nextDate = '';
            if (r.rule_code === 'fx_rebate_monthly' || r.rule_code === 'fx_cfets_first_workday') {
              nextDate = firstWorkdayOfMonth(opts.year, monthNum, updatedMap);
            } else if (r.rule_code === 'fx_customs_third_wednesday') {
              nextDate = thirdWednesdayOfMonth(opts.year, monthNum, updatedMap);
            } else if (r.rule_code === 'fx_safe_month_end_usd') {
              nextDate = lastWorkdayOfMonth(opts.year, monthNum, updatedMap);
            }
            if (nextDate && nextDate !== r.deadline_date) {
              if (r.manual_override === 1) {
                skippedManualCount += 1;
                if (r.official_deadline_date !== nextDate) {
                  updOfficialHint.run(nextDate, now, r.id);
                }
              } else {
                updFx.run(nextDate, nextDate, now, r.id);
                recalculatedCount += 1;
              }
            }
          } else if (statsRecMap.has(r.rule_code)) {
            const rec = statsRecMap.get(r.rule_code);
            if (rec?.deadlineDay && rec.rolloverPolicy === 'next_workday') {
              const maxD = daysInMonth(opts.year, monthNum);
              const nominal = formatYmd(opts.year, monthNum, Math.min(rec.deadlineDay, maxD));
              const rolled = nextWorkdayOnOrAfter(nominal, updatedMap);
              if (r.manual_override === 1) {
                if (rolled !== r.deadline_date) {
                  skippedManualCount += 1;
                  if (r.official_deadline_date !== rolled) {
                    updOfficialHint.run(rolled, now, r.id);
                  }
                }
              } else if (rolled !== r.deadline_date) {
                updTax.run(
                  rolled,
                  rolled !== nominal ? 1 : 0,
                  rolled !== nominal ? '截止日逢非工作日顺延至下一工作日' : '',
                  now,
                  r.id
                );
                recalculatedCount += 1;
              }
            } else if (rec?.deadlineDay && rec.rolloverPolicy === 'cn_tax_article_109') {
              const calc = calculateArticle109Deadline(
                opts.year,
                monthNum,
                rec.windowStartDay || 1,
                rec.deadlineDay,
                updatedMap
              );
              if (r.manual_override === 1) {
                if (calc.deadline !== r.deadline_date) {
                  skippedManualCount += 1;
                  if (r.official_deadline_date !== calc.deadline) {
                    updOfficialHint.run(calc.deadline, now, r.id);
                  }
                }
              } else if (calc.deadline !== r.deadline_date) {
                updTax.run(calc.deadline, calc.extended ? 1 : 0, calc.reason ?? '', now, r.id);
                recalculatedCount += 1;
              }
            }
          }
        }
      }
    }
  });
  tx();

  return {
    holidayCount,
    makeupCount,
    recalculatedCount,
    skippedManualCount,
    changed,
    syncedAt: now,
  };
}

export interface AutoHolidaySyncYearResult {
  year: number;
  ok: boolean;
  changed: boolean;
  holidayCount: number;
  makeupCount: number;
  recalculatedCount: number;
  error?: string;
  papers?: string[];
  mirrorUrl?: string;
}

/**
 * Automatically fetches & applies official State Council holidays for the requested years
 * across all workspaces (or a specific workspace). Writes audit logs only when data changed.
 */
export async function autoSyncHolidaysForYears(
  db: DB,
  years: number[],
  opts?: {
    workspaceId?: string;
    fetcher?: HolidayFetcher;
    timeoutMs?: number;
  }
): Promise<AutoHolidaySyncYearResult[]> {
  const results: AutoHolidaySyncYearResult[] = [];
  const wsIds = opts?.workspaceId
    ? [opts.workspaceId]
    : (db.prepare('SELECT id FROM workspaces').all() as Array<{ id: string }>).map((r) => r.id);

  for (const year of years) {
    const fetched = await fetchHolidayCnYear(year, {
      fetcher: opts?.fetcher,
      timeoutMs: opts?.timeoutMs,
    });
    if (!fetched.ok) {
      results.push({
        year,
        ok: false,
        changed: false,
        holidayCount: 0,
        makeupCount: 0,
        recalculatedCount: 0,
        error: fetched.error,
      });
      continue;
    }

    const applied = applyYearHolidaysAndRecalculate(db, {
      workspaceId: opts?.workspaceId,
      year,
      entries: fetched.entries,
      papers: fetched.papers,
      mirrorUrl: fetched.mirrorUrl,
      recalculatePending: true,
    });

    if (applied.changed || applied.recalculatedCount > 0) {
      const now = applied.syncedAt;
      const insAud = db.prepare(
        `INSERT INTO audit_logs
         (id, workspace_id, occurrence_id, actor_id, actor_name, actor_role, action, before_json, after_json, comment, created_at)
         VALUES (?, ?, '', 'system', '法定节假日自动同步引擎', 'system', 'holidays_synced', '{}', ?, ?, ?)`
      );
      for (const wsId of wsIds) {
        insAud.run(
          randomId('aud'),
          wsId,
          JSON.stringify({
            year,
            holidayCount: applied.holidayCount,
            makeupCount: applied.makeupCount,
            recalculatedCount: applied.recalculatedCount,
            papers: fetched.papers,
            mirrorUrl: fetched.mirrorUrl,
          }),
          `自动同步 ${year} 年国务院法定节假日与调休表（放假 ${applied.holidayCount} 天、补班 ${applied.makeupCount} 天${applied.recalculatedCount > 0 ? `，重算 ${applied.recalculatedCount} 条未归档顺延日期` : ''}）`,
          now
        );
      }
    }

    results.push({
      year,
      ok: true,
      changed: applied.changed,
      holidayCount: applied.holidayCount,
      makeupCount: applied.makeupCount,
      recalculatedCount: applied.recalculatedCount,
      papers: fetched.papers,
      mirrorUrl: fetched.mirrorUrl,
    });
  }

  return results;
}
