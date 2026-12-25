import {
  buildHolidayMap,
  buildRegionTaxPack,
  buildRemindersForPreset,
  DEFAULT_CN_HOLIDAYS,
  daysInMonth,
  findRegionProfile,
  formatYmd,
  generateOccurrencesFromPack,
  generateRecurringStatsOccurrences,
  getHolidayMapForRegion,
  isChinaRegionCode,
  pad2,
  shanghaiTodayYmd,
  type RulePackDefinition,
  type TrackCategory,
} from '@cc/core';
import { randomId } from './auth.js';
import {
  loadHolidayEntries,
  parseWorkspaceFxBenchmarks,
  syncWorkspaceFxOccurrences,
  type DB,
} from './db.js';

export const TIANJIN_TAX_CALENDAR_URL = 'https://tianjin.chinatax.gov.cn/Calendar.shtml';

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export type TaxCalendarFetcher = (
  input: string,
  init?: RequestInit
) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

export interface ParsedOfficialTaxCalendar {
  year: number;
  monthlyDeadlines: Record<string, string>; // YYYY-MM -> YYYY-MM-DD
  quarterlyDeadlines: Record<string, string>; // YYYY-MM -> YYYY-MM-DD
  sourceName: string;
  sourceUrl: string;
}

export type TaxCalendarFetchResult =
  | {
      ok: true;
      data: ParsedOfficialTaxCalendar;
      fetchedAt: string;
    }
  | {
      ok: false;
      error: string;
      fetchedAt: string;
    };

function parseMonthDayZh(year: number, text: string, fallbackMonth: number): string | null {
  const m = /(\d{1,2})\s*月\s*(\d{1,2})\s*日/.exec(text);
  if (!m) return null;
  const mon = Number(m[1]) || fallbackMonth;
  const day = Number(m[2]);
  if (mon < 1 || mon > 12 || day < 1 || day > 31) return null;
  return formatYmd(year, mon, Math.min(day, daysInMonth(year, mon)));
}

/**
 * Parses the official Tianjin Municipal Tax Bureau Calendar HTML
 * (`https://tianjin.chinatax.gov.cn/Calendar.shtml`).
 *
 * Since China STA (`国家税务总局办公厅关于明确年度申报纳税期限的通知`) sets nationwide
 * 15-day monthly/quarterly filing deadlines uniformly across all provinces, all 12 months
 * extracted from this official page represent authoritative national monthly/quarterly deadlines
 * as well as Tianjin's official tax calendar.
 */
export function parseTianjinOfficialTaxCalendarHtml(
  html: string,
  sourceUrl = TIANJIN_TAX_CALENDAR_URL
): ParsedOfficialTaxCalendar | null {
  if (!html || typeof html !== 'string') return null;

  const headerRegex = /(20\d{2})\s*年\s*(\d{1,2})\s*月\s*征期日历/g;
  const headers: Array<{ year: number; month: number; index: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = headerRegex.exec(html)) !== null) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (year >= 2020 && year <= 2040 && month >= 1 && month <= 12) {
      headers.push({ year, month, index: match.index });
    }
  }
  if (headers.length < 12) return null;

  // Group by dominant year (usually all 12 headers belong to one calendar year)
  const yearCounts = new Map<number, number>();
  for (const h of headers) {
    yearCounts.set(h.year, (yearCounts.get(h.year) ?? 0) + 1);
  }
  const bestYear = Array.from(yearCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!bestYear) return null;

  const yearHeaders = headers.filter((h) => h.year === bestYear);
  const monthlyDeadlines: Record<string, string> = {};
  const quarterlyDeadlines: Record<string, string> = {};

  for (let i = 0; i < yearHeaders.length; i++) {
    const cur = yearHeaders[i];
    const nextIdx =
      i + 1 < yearHeaders.length ? yearHeaders[i + 1].index : Math.min(html.length, cur.index + 8000);
    const block = html.slice(cur.index, nextIdx);
    const periodKey = `${bestYear}-${pad2(cur.month)}`;

    const rowRegex =
      /征收项目<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>[\s\S]{0,400}?申报期起<\/td>\s*<td[^>]*>([^<]+)<\/td>\s*<td[^>]*>申报期止<\/td>\s*<td[^>]*>([^<]+)<\/td>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = rowRegex.exec(block)) !== null) {
      const projText = rm[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      const endDate = parseMonthDayZh(bestYear, rm[3], cur.month);
      if (!endDate) continue;

      if (projText.includes('按季')) {
        if (!quarterlyDeadlines[periodKey]) {
          quarterlyDeadlines[periodKey] = endDate;
        }
      } else if (projText.includes('按月') || !monthlyDeadlines[periodKey]) {
        if (!monthlyDeadlines[periodKey]) {
          monthlyDeadlines[periodKey] = endDate;
        }
      }
    }
  }

  // Require full 12-month coverage before treating the parsed calendar as authoritative
  if (Object.keys(monthlyDeadlines).length < 12) {
    return null;
  }

  // Ensure standard quarterly months (1, 4, 7, 10) always fall back to monthly deadline if omitted
  for (const qm of [1, 4, 7, 10]) {
    const pk = `${bestYear}-${pad2(qm)}`;
    if (!quarterlyDeadlines[pk] && monthlyDeadlines[pk]) {
      quarterlyDeadlines[pk] = monthlyDeadlines[pk];
    }
  }

  return {
    year: bestYear,
    monthlyDeadlines,
    quarterlyDeadlines,
    sourceName: `国家税务总局 / 天津市税务局 ${bestYear} 官方征期日历`,
    sourceUrl,
  };
}

/**
 * Fetches the official tax calendar from Tianjin Tax Bureau (`Calendar.shtml`).
 */
export async function fetchOfficialTaxCalendar(opts?: {
  fetcher?: TaxCalendarFetcher;
  timeoutMs?: number;
}): Promise<TaxCalendarFetchResult> {
  const fetcher: TaxCalendarFetcher = opts?.fetcher ?? ((url, init) => fetch(url, init));
  const timeoutMs = opts?.timeoutMs ?? 8000;
  const fetchedAt = new Date().toISOString();

  try {
    const res = await fetcher(TIANJIN_TAX_CALENDAR_URL, {
      method: 'GET',
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,*/*',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return {
        ok: false,
        error: `税务局官网征期日历返回 HTTP ${res.status}`,
        fetchedAt,
      };
    }
    const html = await res.text();
    const parsed = parseTianjinOfficialTaxCalendarHtml(html, TIANJIN_TAX_CALENDAR_URL);
    if (!parsed) {
      return {
        ok: false,
        error: '税务局官网征期日历页面结构未识别出完整 12 个月征期数据',
        fetchedAt,
      };
    }
    return { ok: true, data: parsed, fetchedAt };
  } catch (err) {
    return {
      ok: false,
      error: `访问税务局官网征期日历失败（${err instanceof Error ? err.message : 'network error'}）`,
      fetchedAt,
    };
  }
}

/**
 * Applies fetched official monthly & quarterly tax deadlines to a workspace's target year.
 * - Never modifies already-filed, voided, or manually locked (`manual_override = 1`) occurrences.
 * - For manually locked occurrences whose official deadline differs, records `official_deadline_date`
 *   for user comparison without overwriting `deadline_date`.
 * - Updates pending unlocked `tj_monthly_tax` and `tj_quarterly_tax` deadlines when changed.
 * - Updates `rule_packs.payload_json`; promotes Tianjin (`CN-120000`) packs to `verified_official`.
 * - Idempotent: only writes audit log when deadlines or verification status actually changed.
 */
export function applyOfficialTaxCalendarToWorkspace(
  db: DB,
  opts: {
    workspaceId: string;
    calendar: ParsedOfficialTaxCalendar;
    fetchedAt?: string;
    actorId?: string;
    actorName?: string;
    actorRole?: string;
  }
): {
  year: number;
  updatedOccurrences: number;
  skippedManualOccurrences: number;
  promotedToVerified: boolean;
  packMatched: boolean;
} {
  const now = opts.fetchedAt ?? new Date().toISOString();
  const ymd = now.slice(0, 10);
  const { year, monthlyDeadlines, quarterlyDeadlines, sourceName, sourceUrl } = opts.calendar;

  const packRow = db
    .prepare(
      `SELECT id, region_code, region_name, status, payload_json
       FROM rule_packs
       WHERE workspace_id = ? AND year = ? AND category = 'tax'
       LIMIT 1`
    )
    .get(opts.workspaceId, year) as
    | {
        id: string;
        region_code: string;
        region_name: string;
        status: string;
        payload_json: string;
      }
    | undefined;

  if (!packRow || !isChinaRegionCode(packRow.region_code)) {
    return {
      year,
      updatedOccurrences: 0,
      skippedManualOccurrences: 0,
      promotedToVerified: false,
      packMatched: false,
    };
  }

  let updatedOccurrences = 0;
  let skippedManualOccurrences = 0;
  let promotedToVerified = false;
  const isTianjin = packRow.region_code === 'CN-120000';

  const tx = db.transaction(() => {
    const pendingRows = db
      .prepare(
        `SELECT id, rule_code, period_key, deadline_date,
                COALESCE(manual_override, 0) as manual_override,
                COALESCE(official_deadline_date, '') as official_deadline_date
         FROM item_occurrences
         WHERE workspace_id = ? AND status = 'pending' AND category = 'tax'
           AND period_key LIKE ? AND rule_code IN ('tj_monthly_tax', 'tj_quarterly_tax')`
      )
      .all(opts.workspaceId, `${year}-%`) as Array<{
      id: string;
      rule_code: string;
      period_key: string;
      deadline_date: string;
      manual_override: number;
      official_deadline_date: string;
    }>;

    const updOcc = db.prepare(
      `UPDATE item_occurrences
       SET deadline_date = ?, is_rollover_extended = ?, rollover_reason = ?, official_deadline_date = '', updated_at = ?
       WHERE id = ?`
    );
    const updOfficialHint = db.prepare(
      `UPDATE item_occurrences
       SET official_deadline_date = ?, updated_at = ?
       WHERE id = ?`
    );

    for (const r of pendingRows) {
      const officialDate =
        r.rule_code === 'tj_quarterly_tax'
          ? (quarterlyDeadlines[r.period_key] ?? monthlyDeadlines[r.period_key])
          : monthlyDeadlines[r.period_key];
      if (!officialDate) continue;

      if (r.manual_override === 1) {
        if (officialDate !== r.deadline_date) {
          skippedManualOccurrences += 1;
          if (r.official_deadline_date !== officialDate) {
            updOfficialHint.run(officialDate, now, r.id);
          }
        } else if (r.official_deadline_date) {
          updOfficialHint.run('', now, r.id);
        }
        continue;
      }

      if (officialDate === r.deadline_date) {
        if (r.official_deadline_date) {
          updOfficialHint.run('', now, r.id);
        }
        continue;
      }

      const nominalDate = `${r.period_key}-15`;
      const extended = officialDate !== nominalDate;
      updOcc.run(
        officialDate,
        extended ? 1 : 0,
        extended ? '官方征期公告顺延（自动同步）' : '',
        now,
        r.id
      );
      updatedOccurrences += 1;
    }

    // Update rule_packs payload overrides
    let payloadObj: RulePackDefinition | null = null;
    try {
      payloadObj = JSON.parse(packRow.payload_json) as RulePackDefinition;
    } catch {
      payloadObj = null;
    }

    if (payloadObj && Array.isArray(payloadObj.rules)) {
      for (const rule of payloadObj.rules) {
        if (rule.ruleCode === 'tj_monthly_tax') {
          rule.deadlineOverrides = { ...monthlyDeadlines };
        } else if (rule.ruleCode === 'tj_quarterly_tax') {
          rule.deadlineOverrides = { ...quarterlyDeadlines };
        }
      }
      if (isTianjin) {
        payloadObj.status = 'verified_official';
        payloadObj.verifiedAt = ymd;
        payloadObj.sourceName = sourceName;
        payloadObj.sourceUrl = sourceUrl;
      }
    }

    if (isTianjin && packRow.status !== 'verified_official') {
      promotedToVerified = true;
      db.prepare(
        `UPDATE rule_packs
         SET status = 'verified_official', verified_at = ?, source_name = ?, source_url = ?, payload_json = ?
         WHERE id = ?`
      ).run(
        ymd,
        `${sourceName}（${ymd} 自动同步核验）`,
        sourceUrl,
        payloadObj ? JSON.stringify(payloadObj) : packRow.payload_json,
        packRow.id
      );
    } else if (updatedOccurrences > 0 && payloadObj) {
      const nextSource = isTianjin
        ? `${sourceName}（${ymd} 自动校对）`
        : `${packRow.region_name} ${year} 征期包（国家税总按月/季统一征期已于 ${ymd} 自动同步；地方社保/房产税仍需对照地方公告核验）`;
      db.prepare(
        `UPDATE rule_packs SET source_name = ?, payload_json = ? WHERE id = ?`
      ).run(nextSource, JSON.stringify(payloadObj), packRow.id);
    }

    if (updatedOccurrences > 0 || promotedToVerified) {
      db.prepare(
        `INSERT INTO audit_logs
         (id, workspace_id, occurrence_id, actor_id, actor_name, actor_role, action, before_json, after_json, comment, created_at)
         VALUES (?, ?, '', ?, ?, ?, 'tax_calendar_auto_synced', ?, ?, ?, ?)`
      ).run(
        randomId('aud'),
        opts.workspaceId,
        opts.actorId ?? 'system',
        opts.actorName ?? '官方征期自动同步引擎',
        opts.actorRole ?? 'system',
        JSON.stringify({ year, status: packRow.status }),
        JSON.stringify({
          year,
          updatedOccurrences,
          skippedManualOccurrences,
          promotedToVerified,
          sourceUrl,
        }),
        `自动同步 ${year} 年度官方税务征期（更新 ${updatedOccurrences} 条未归档截止日${skippedManualOccurrences > 0 ? `，保留 ${skippedManualOccurrences} 条手工锁定事项未被覆盖` : ''}${promotedToVerified ? '，并将规则包转正为官方已核验' : ''}）`,
        now
      );
    }

    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      `tax_official_sync_${opts.workspaceId}_${year}`,
      JSON.stringify({
        year,
        syncedAt: now,
        sourceName,
        sourceUrl,
        updatedOccurrences,
        skippedManualOccurrences,
        promotedToVerified,
        isTianjin,
      })
    );
  });
  tx();

  return {
    year,
    updatedOccurrences,
    skippedManualOccurrences,
    promotedToVerified,
    packMatched: true,
  };
}

/**
 * Ensures a workspace has tax rule packs, enabled FX benchmarks, and active recurring stats
 * occurrences generated for all target years (e.g., [currentYear, nextYear]).
 * Safe and idempotent: never overwrites existing occurrences.
 */
export function ensureWorkspaceCalendarYears(
  db: DB,
  workspaceId: string,
  targetYears: number[],
  today?: string
): {
  yearsChecked: number[];
  packsCreated: number;
  taxOccurrencesCreated: number;
  statsOccurrencesCreated: number;
  fxOccurrencesCreated: number;
} {
  const ws = db
    .prepare(
      `SELECT id, region_code, region_name, fx_benchmarks_json FROM workspaces WHERE id = ?`
    )
    .get(workspaceId) as
    | { id: string; region_code: string; region_name: string; fx_benchmarks_json: string }
    | undefined;
  if (!ws) {
    return {
      yearsChecked: targetYears,
      packsCreated: 0,
      taxOccurrencesCreated: 0,
      statsOccurrencesCreated: 0,
      fxOccurrencesCreated: 0,
    };
  }

  const adminRow = db
    .prepare(
      `SELECT user_id FROM workspace_members WHERE workspace_id = ? ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'preparer' THEN 1 ELSE 2 END LIMIT 1`
    )
    .get(workspaceId) as { user_id?: string } | undefined;
  const preparerRow = db
    .prepare(
      `SELECT user_id FROM workspace_members WHERE workspace_id = ? ORDER BY CASE role WHEN 'preparer' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END LIMIT 1`
    )
    .get(workspaceId) as { user_id?: string } | undefined;
  const reviewerRow = db
    .prepare(
      `SELECT user_id FROM workspace_members WHERE workspace_id = ? AND role IN ('admin', 'reviewer') ORDER BY CASE role WHEN 'reviewer' THEN 0 ELSE 1 END LIMIT 1`
    )
    .get(workspaceId) as { user_id?: string } | undefined;

  const ownerId = preparerRow?.user_id || adminRow?.user_id || '';
  const reviewerId = reviewerRow?.user_id || adminRow?.user_id || '';
  const holidays = loadHolidayEntries(db);
  const holidayMap = buildHolidayMap(holidays.length > 0 ? holidays : DEFAULT_CN_HOLIDAYS);
  const now = new Date().toISOString();
  const todayYmd = today || shanghaiTodayYmd();

  let packsCreated = 0;
  let taxOccurrencesCreated = 0;
  let statsOccurrencesCreated = 0;

  const tx = db.transaction(() => {
    const insertPack = db.prepare(
      `INSERT INTO rule_packs
       (id, workspace_id, pack_id, region_code, region_name, category, year, status, source_name, source_url, verified_at, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertOcc = db.prepare(
      `INSERT INTO item_occurrences (
        id, workspace_id, item_id, rule_code, period_key, category, title, description,
        start_date, deadline_date, require_dual_review, status,
        preparer_id, reviewer_id, filed_by_id, filed_at, reminders_json, note, is_rollover_extended, rollover_reason, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const existsOcc = db.prepare(
      `SELECT id FROM item_occurrences WHERE workspace_id = ? AND period_key = ? AND rule_code = ? LIMIT 1`
    );

    const regionMeta = findRegionProfile(ws.region_code);
    const regionHolidayMap = getHolidayMapForRegion(regionMeta.code, holidays);

    for (const year of targetYears) {
      // 1. Tax rule pack + occurrences
      const existingPack = db
        .prepare(
          `SELECT id FROM rule_packs WHERE workspace_id = ? AND year = ? AND category = 'tax' LIMIT 1`
        )
        .get(workspaceId, year) as { id: string } | undefined;

      if (!existingPack) {
        const pack = buildRegionTaxPack(regionMeta.code, year, regionHolidayMap);
        insertPack.run(
          randomId('rp'),
          workspaceId,
          pack.packId,
          pack.regionCode,
          pack.regionName,
          pack.category,
          pack.year,
          pack.status,
          pack.sourceName,
          pack.sourceUrl ?? '',
          pack.status === 'verified_official' ? (pack.verifiedAt ?? '') : '',
          JSON.stringify(pack),
          now
        );
        packsCreated += 1;

        const drafts = generateOccurrencesFromPack(pack, holidayMap);
        for (const d of drafts) {
          if (existsOcc.get(workspaceId, d.periodKey, d.ruleCode)) continue;
          const isPast = d.deadlineDate < todayYmd;
          insertOcc.run(
            randomId('occ'),
            workspaceId,
            '',
            d.ruleCode,
            d.periodKey,
            d.category,
            d.title,
            d.description,
            d.startDate,
            d.deadlineDate,
            d.requireDualReview ? 1 : 0,
            isPast ? 'filed' : 'pending',
            ownerId,
            d.requireDualReview ? reviewerId : '',
            isPast ? 'system' : '',
            isPast ? now : '',
            JSON.stringify(buildRemindersForPreset(d.category, 'escalating')),
            isPast ? '历史已过期期次（自动续期时已过截止日，自动归档为历史记录）' : '',
            d.isRolloverExtended ? 1 : 0,
            d.rolloverReason ?? '',
            now,
            now
          );
          taxOccurrencesCreated += 1;
        }
      }

      // 2. Active recurring rules rollover into target year (stats + custom rules of any category)
      const recurringItems = db
        .prepare(
          `SELECT id, category, rule_code, title, description, recurrence_json, require_dual_review,
                  default_preparer_id, default_reviewer_id, reminder_rules_json
           FROM calendar_items
           WHERE workspace_id = ? AND is_active = 1`
        )
        .all(workspaceId) as Array<{
        id: string;
        category: TrackCategory;
        rule_code: string;
        title: string;
        description: string;
        recurrence_json: string;
        require_dual_review: number;
        default_preparer_id: string;
        default_reviewer_id: string;
        reminder_rules_json: string;
      }>;

      for (const item of recurringItems) {
        const alreadyHasYear = db
          .prepare(
            `SELECT id FROM item_occurrences WHERE workspace_id = ? AND rule_code = ? AND period_key LIKE ? LIMIT 1`
          )
          .get(workspaceId, item.rule_code, `${year}-%`);
        if (alreadyHasYear) continue;

        let rec: {
          frequency?: 'monthly' | 'quarterly' | 'annual';
          months?: number[];
          windowStartDay?: number;
          deadlineDay?: number;
          rolloverPolicy?: 'none' | 'next_workday' | 'cn_tax_article_109';
        } = {};
        try {
          rec = JSON.parse(item.recurrence_json || '{}');
        } catch {
          rec = {};
        }

        const itemCat: TrackCategory = item.category || 'stats';
        const drafts = generateRecurringStatsOccurrences(
          year,
          {
            ruleCode: item.rule_code,
            category: itemCat,
            title: item.title,
            description:
              item.description ||
              (itemCat === 'stats'
                ? `${year} 年度统计申报周期（系统跨年自动续期，请对照最新统计报表制度核验）`
                : `${year} 年度自定义周期规则（系统跨年自动续期）`),
            frequency:
              rec.frequency === 'quarterly' || rec.frequency === 'annual'
                ? rec.frequency
                : 'monthly',
            months: Array.isArray(rec.months) ? rec.months : undefined,
            windowStartDay: rec.windowStartDay || 1,
            deadlineDay: rec.deadlineDay || 7,
            rolloverPolicy: rec.rolloverPolicy || 'next_workday',
            requireDualReview: Boolean(item.require_dual_review),
          },
          holidayMap
        );

        for (const d of drafts) {
          if (existsOcc.get(workspaceId, d.periodKey, d.ruleCode)) continue;
          const isPast = d.deadlineDate < todayYmd;
          insertOcc.run(
            randomId('occ'),
            workspaceId,
            item.id,
            d.ruleCode,
            d.periodKey,
            itemCat,
            d.title,
            d.description,
            d.startDate,
            d.deadlineDate,
            d.requireDualReview ? 1 : 0,
            isPast ? 'filed' : 'pending',
            item.default_preparer_id || ownerId,
            item.default_reviewer_id || (d.requireDualReview ? reviewerId : ''),
            isPast ? 'system' : '',
            isPast ? now : '',
            item.reminder_rules_json && item.reminder_rules_json !== '[]'
              ? item.reminder_rules_json
              : JSON.stringify(buildRemindersForPreset(itemCat, 'escalating')),
            isPast ? '历史已过期期次（自动续期时已过截止日，自动归档为历史记录）' : '',
            d.isRolloverExtended ? 1 : 0,
            d.rolloverReason ?? '',
            now,
            now
          );
          statsOccurrencesCreated += 1;
        }
      }
    }
  });
  tx();

  // 3. Enabled FX benchmarks for missing future years (only add missing years, never delete existing years!)
  const benchmarks = parseWorkspaceFxBenchmarks(ws.fx_benchmarks_json);
  const existingFxYears = new Set(
    (
      db
        .prepare(
          `SELECT DISTINCT substr(period_key, 1, 4) as y
           FROM item_occurrences
           WHERE workspace_id = ? AND category = 'fx_rebate'`
        )
        .all(workspaceId) as Array<{ y: string }>
    )
      .map((r) => Number(r.y))
      .filter((y) => Number.isInteger(y) && y >= 2020)
  );
  const missingFxYears = targetYears.filter((y) => !existingFxYears.has(y));
  let fxOccurrencesCreated = 0;
  if (missingFxYears.length > 0 && benchmarks.some((b) => b.enabled)) {
    const allYears = Array.from(new Set([...existingFxYears, ...targetYears])).sort((a, b) => a - b);
    const fxRes = syncWorkspaceFxOccurrences(db, workspaceId, ownerId, benchmarks, allYears, {
      today: todayYmd,
    });
    fxOccurrencesCreated = fxRes.added;
  }

  return {
    yearsChecked: targetYears,
    packsCreated,
    taxOccurrencesCreated,
    statsOccurrencesCreated,
    fxOccurrencesCreated,
  };
}
