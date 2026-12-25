import {
  addDays,
  buildHolidayMap,
  countWorkdaysUntil,
  DEFAULT_CN_HOLIDAYS,
  findRegionProfile,
  getHolidayMapForRegion,
  isChinaRegionCode,
  lastWorkdayOfMonth,
  nextWorkdayOnOrAfter,
  pad2,
  type CalendarSourceSyncReport,
  type CalendarSyncConfig,
  type CalendarSyncKey,
  type CustomReviewCycle,
  type HolidayMap,
  type ReminderRule,
} from '@cc/core';
import { randomId } from './auth.js';
import { loadHolidayEntries, parseWorkspaceFxBenchmarks, type DB } from './db.js';
import {
  BOC_HIST_SEARCH_URL,
  BOC_WHPJ_URL,
  clearFxSyncCooldown,
  getWorkspaceFxSyncStatus,
  isBocRuleCode,
  isSafeRuleCode,
  needsAutoFxSync,
  shanghaiTodayYmd,
  syncWorkspaceFxRates,
  type FxHttpFetcher,
} from './fx.js';
import {
  autoSyncHolidaysForYears,
  getHolidayYearsStatus,
  type HolidayFetcher,
} from './holidays-sync.js';
import {
  applyOfficialTaxCalendarToWorkspace,
  ensureWorkspaceCalendarYears,
  fetchOfficialTaxCalendar,
  TIANJIN_TAX_CALENDAR_URL,
  type TaxCalendarFetcher,
} from './tax-sync.js';

export const DEFAULT_CALENDAR_SYNC_CONFIG: CalendarSyncConfig = {
  autoSyncEnabled: true,
  autoManualReminderEnabled: true,
  customCalendarReviewCycle: 'quarterly',
  staticIcsReminderEnabled: false,
};

export const MANUAL_UPDATE_REMINDER_PREFIX = 'sync_manual_';

const MANUAL_UPDATE_REMINDERS: ReminderRule[] = [
  {
    type: 'workdays_before',
    offset: 3,
    time: '09:00',
    level: 'info',
    label: '日历核验提前预警 · 距计划日 3 工作日',
  },
  {
    type: 'workdays_before',
    offset: 1,
    time: '09:00',
    level: 'warning',
    label: '日历手动更新提醒 · 前 1 工作日',
  },
  {
    type: 'on_deadline',
    offset: 0,
    time: '09:00',
    level: 'urgent',
    label: '日历手动更新催办 · 请今日核对并更新',
  },
];

export interface CalendarSyncLastRunMeta {
  lastRunAt: string;
  lastHolidayError?: string;
  lastTaxError?: string;
  lastTaxFetchedYear?: number;
  lastFxError?: string;
}

export interface ManagedManualReminderSummary {
  id: string;
  ruleCode: string;
  sourceKey: CalendarSyncKey;
  periodKey: string;
  title: string;
  description: string;
  startDate: string;
  deadlineDate: string;
  status: string;
  workdaysRemaining: number;
  note: string;
}

export interface CalendarSyncStatusResponse {
  today: string;
  config: CalendarSyncConfig;
  lastRunAt: string;
  sources: CalendarSourceSyncReport[];
  manualReminders: ManagedManualReminderSummary[];
  summary: {
    totalSources: number;
    autoSupportedCount: number;
    manualOnlyCount: number;
    syncedCount: number;
    pendingManualRemindersCount: number;
    manualLockedCount: number;
  };
}

export function getWorkspaceCalendarSyncConfig(db: DB, workspaceId: string): CalendarSyncConfig {
  const row = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get(`cal_sync_config_${workspaceId}`) as { value: string } | undefined;
  if (!row?.value) return { ...DEFAULT_CALENDAR_SYNC_CONFIG };
  try {
    const parsed = JSON.parse(row.value) as Partial<CalendarSyncConfig>;
    const cycle: CustomReviewCycle =
      parsed.customCalendarReviewCycle === 'monthly' ||
      parsed.customCalendarReviewCycle === 'quarterly' ||
      parsed.customCalendarReviewCycle === 'annual'
        ? parsed.customCalendarReviewCycle
        : DEFAULT_CALENDAR_SYNC_CONFIG.customCalendarReviewCycle;
    return {
      autoSyncEnabled:
        typeof parsed.autoSyncEnabled === 'boolean'
          ? parsed.autoSyncEnabled
          : DEFAULT_CALENDAR_SYNC_CONFIG.autoSyncEnabled,
      autoManualReminderEnabled:
        typeof parsed.autoManualReminderEnabled === 'boolean'
          ? parsed.autoManualReminderEnabled
          : DEFAULT_CALENDAR_SYNC_CONFIG.autoManualReminderEnabled,
      customCalendarReviewCycle: cycle,
      staticIcsReminderEnabled:
        typeof parsed.staticIcsReminderEnabled === 'boolean'
          ? parsed.staticIcsReminderEnabled
          : DEFAULT_CALENDAR_SYNC_CONFIG.staticIcsReminderEnabled,
    };
  } catch {
    return { ...DEFAULT_CALENDAR_SYNC_CONFIG };
  }
}

export function saveWorkspaceCalendarSyncConfig(
  db: DB,
  workspaceId: string,
  patch: Partial<CalendarSyncConfig>
): CalendarSyncConfig {
  const cur = getWorkspaceCalendarSyncConfig(db, workspaceId);
  const next: CalendarSyncConfig = {
    autoSyncEnabled:
      typeof patch.autoSyncEnabled === 'boolean' ? patch.autoSyncEnabled : cur.autoSyncEnabled,
    autoManualReminderEnabled:
      typeof patch.autoManualReminderEnabled === 'boolean'
        ? patch.autoManualReminderEnabled
        : cur.autoManualReminderEnabled,
    customCalendarReviewCycle:
      patch.customCalendarReviewCycle === 'monthly' ||
      patch.customCalendarReviewCycle === 'quarterly' ||
      patch.customCalendarReviewCycle === 'annual'
        ? patch.customCalendarReviewCycle
        : cur.customCalendarReviewCycle,
    staticIcsReminderEnabled:
      typeof patch.staticIcsReminderEnabled === 'boolean'
        ? patch.staticIcsReminderEnabled
        : cur.staticIcsReminderEnabled,
  };

  db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
    `cal_sync_config_${workspaceId}`,
    JSON.stringify(next)
  );
  return next;
}

function getLastRunMeta(db: DB, workspaceId: string): CalendarSyncLastRunMeta | null {
  const row = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get(`cal_sync_last_${workspaceId}`) as { value: string } | undefined;
  if (!row?.value) return null;
  try {
    return JSON.parse(row.value) as CalendarSyncLastRunMeta;
  } catch {
    return null;
  }
}

function saveLastRunMeta(db: DB, workspaceId: string, meta: CalendarSyncLastRunMeta): void {
  db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
    `cal_sync_last_${workspaceId}`,
    JSON.stringify(meta)
  );
}

function getPrimaryAdminUserId(db: DB, workspaceId: string): string {
  const row = db
    .prepare(
      `SELECT user_id FROM workspace_members
       WHERE workspace_id = ?
       ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'reviewer' THEN 1 WHEN 'preparer' THEN 2 ELSE 3 END
       LIMIT 1`
    )
    .get(workspaceId) as { user_id?: string } | undefined;
  return row?.user_id || '';
}

function pickActionableWorkday(
  preferredYmd: string,
  today: string,
  holidayMap: HolidayMap
): string {
  const candidate = preferredYmd >= today ? preferredYmd : addDays(today, 2);
  return nextWorkdayOnOrAfter(candidate, holidayMap);
}

function inferSourceKeyFromRuleCode(ruleCode: string): CalendarSyncKey {
  if (ruleCode.startsWith('sync_manual_holidays')) return 'holidays';
  if (ruleCode.startsWith('sync_manual_tax')) return 'tax_calendar';
  if (ruleCode.startsWith('sync_manual_fx_boc')) return 'fx_boc';
  if (ruleCode.startsWith('sync_manual_fx_safe')) return 'fx_safe';
  if (ruleCode.startsWith('sync_manual_fx_')) return 'fx_cfets';
  if (ruleCode.startsWith('sync_manual_stats')) return 'stats_calendar';
  return 'custom_notes';
}

/**
 * Idempotently creates or maintains a manual-update reminder occurrence.
 * Uses `category = 'note'` and `require_dual_review = 0` so it triggers `.ics` alarms,
 * push channels, and Todo Center badges without distorting statutory filing compliance KPIs.
 * Respects user completion: if already `filed` or `voided`, never re-opens it.
 */
export function ensureManualUpdateReminder(
  db: DB,
  opts: {
    workspaceId: string;
    ruleCode: string;
    title: string;
    description: string;
    deadlineDate: string;
    startDate?: string;
    note?: string;
    reminders?: ReminderRule[];
  }
): { id: string; created: boolean; active: boolean } {
  const existing = db
    .prepare(
      `SELECT id, status, title, description, note
       FROM item_occurrences
       WHERE workspace_id = ? AND rule_code = ?
       LIMIT 1`
    )
    .get(opts.workspaceId, opts.ruleCode) as
    | { id: string; status: string; title: string; description: string; note: string }
    | undefined;

  const now = new Date().toISOString();

  if (existing) {
    const isActive = existing.status !== 'filed' && existing.status !== 'voided';
    if (isActive && (existing.title !== opts.title || existing.description !== opts.description)) {
      db.prepare(
        `UPDATE item_occurrences SET title = ?, description = ?, updated_at = ? WHERE id = ?`
      ).run(opts.title, opts.description, now, existing.id);
    }
    return { id: existing.id, created: false, active: isActive };
  }

  const ownerId = getPrimaryAdminUserId(db, opts.workspaceId);
  const id = randomId('occ');
  const startDate = opts.startDate ?? opts.deadlineDate;
  const periodKey = opts.deadlineDate.slice(0, 7);
  const reminders = opts.reminders ?? MANUAL_UPDATE_REMINDERS;

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO item_occurrences (
        id, workspace_id, item_id, rule_code, period_key, category, title, description,
        start_date, deadline_date, require_dual_review, status,
        preparer_id, reviewer_id, reminders_json, notify_enabled, notify_channels_json, note,
        created_at, updated_at
      ) VALUES (?, ?, '', ?, ?, 'note', ?, ?, ?, ?, 0, 'pending', ?, '', ?, 1, '[]', ?, ?, ?)`
    ).run(
      id,
      opts.workspaceId,
      opts.ruleCode,
      periodKey,
      opts.title,
      opts.description,
      startDate,
      opts.deadlineDate,
      ownerId,
      JSON.stringify(reminders),
      opts.note ?? '',
      now,
      now
    );

    db.prepare(
      `INSERT INTO audit_logs
       (id, workspace_id, occurrence_id, actor_id, actor_name, actor_role, action, before_json, after_json, comment, created_at)
       VALUES (?, ?, ?, 'system', '日历更新守卫引擎', 'system', 'manual_update_reminder_created', '{}', ?, ?, ?)`
    ).run(
      randomId('aud'),
      opts.workspaceId,
      id,
      JSON.stringify({
        ruleCode: opts.ruleCode,
        title: opts.title,
        deadlineDate: opts.deadlineDate,
      }),
      `自动设置手动更新提醒：${opts.title}（计划核对日 ${opts.deadlineDate}）`,
      now
    );
  });
  tx();

  return { id, created: true, active: true };
}

/**
 * Automatically resolves (marks as `filed` to silence push + `.ics` VALARM) any still-open
 * managed manual-update reminder once its calendar source has been auto-synced or manually verified.
 */
export function resolveManualUpdateReminders(
  db: DB,
  opts: {
    workspaceId: string;
    ruleCode?: string;
    ruleCodePrefix?: string;
    reason: string;
  }
): number {
  const rows = (
    opts.ruleCode
      ? db
          .prepare(
            `SELECT id, rule_code, title, note
             FROM item_occurrences
             WHERE workspace_id = ? AND rule_code = ? AND status NOT IN ('filed', 'voided')`
          )
          .all(opts.workspaceId, opts.ruleCode)
      : opts.ruleCodePrefix
        ? db
            .prepare(
              `SELECT id, rule_code, title, note
               FROM item_occurrences
               WHERE workspace_id = ? AND rule_code LIKE ? AND status NOT IN ('filed', 'voided')`
            )
            .all(opts.workspaceId, `${opts.ruleCodePrefix}%`)
        : []
  ) as Array<{ id: string; rule_code: string; title: string; note: string }>;

  if (rows.length === 0) return 0;

  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    const upd = db.prepare(
      `UPDATE item_occurrences
       SET status = 'filed', filed_by_id = 'system', filed_at = ?, note = ?, updated_at = ?
       WHERE id = ?`
    );
    const insAud = db.prepare(
      `INSERT INTO audit_logs
       (id, workspace_id, occurrence_id, actor_id, actor_name, actor_role, action, before_json, after_json, comment, created_at)
       VALUES (?, ?, ?, 'system', '日历更新守卫引擎', 'system', 'manual_update_reminder_resolved', ?, ?, ?, ?)`
    );
    for (const r of rows) {
      const nextNote = r.note ? `${r.note} | ${opts.reason}` : opts.reason;
      upd.run(now, nextNote, now, r.id);
      insAud.run(
        randomId('aud'),
        opts.workspaceId,
        r.id,
        JSON.stringify({ ruleCode: r.rule_code, title: r.title, status: 'pending' }),
        JSON.stringify({ status: 'filed', reason: opts.reason }),
        `自动办结手动更新提醒「${r.title}」：${opts.reason}`,
        now
      );
    }
  });
  tx();

  return rows.length;
}

function computeCustomCycleInfo(
  today: string,
  cycle: CustomReviewCycle,
  holidayMap: HolidayMap
): { cycleKey: string; cycleLabel: string; deadlineDate: string } {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));

  if (cycle === 'monthly') {
    const lastWork = lastWorkdayOfMonth(year, month, holidayMap);
    if (lastWork >= today) {
      return {
        cycleKey: `${year}-${pad2(month)}`,
        cycleLabel: `${year} 年 ${month} 月`,
        deadlineDate: lastWork,
      };
    }
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    return {
      cycleKey: `${nextYear}-${pad2(nextMonth)}`,
      cycleLabel: `${nextYear} 年 ${nextMonth} 月`,
      deadlineDate: lastWorkdayOfMonth(nextYear, nextMonth, holidayMap),
    };
  }

  if (cycle === 'annual') {
    const decLast = lastWorkdayOfMonth(year, 12, holidayMap);
    const targetYear = decLast >= today ? year : year + 1;
    return {
      cycleKey: `${targetYear}`,
      cycleLabel: `${targetYear} 年度`,
      deadlineDate: lastWorkdayOfMonth(targetYear, 12, holidayMap),
    };
  }

  // quarterly
  const q = Math.ceil(month / 3);
  const qEndMonth = q * 3;
  const qLast = lastWorkdayOfMonth(year, qEndMonth, holidayMap);
  if (qLast >= today) {
    return {
      cycleKey: `${year}-Q${q}`,
      cycleLabel: `${year} 年第 ${q} 季度`,
      deadlineDate: qLast,
    };
  }
  const nextQ = q === 4 ? 1 : q + 1;
  const nextYear = q === 4 ? year + 1 : year;
  return {
    cycleKey: `${nextYear}-Q${nextQ}`,
    cycleLabel: `${nextYear} 年第 ${nextQ} 季度`,
    deadlineDate: lastWorkdayOfMonth(nextYear, nextQ * 3, holidayMap),
  };
}

/**
 * Evaluates EVERY calendar source in a workspace and automatically creates, updates,
 * or resolves manual-update reminders for any source that does not support auto-update
 * or failed/missed automatic synchronization.
 */
export function reconcileWorkspaceManualUpdateReminders(
  db: DB,
  workspaceId: string,
  opts?: { today?: string }
): { created: number; resolved: number } {
  const config = getWorkspaceCalendarSyncConfig(db, workspaceId);
  if (!config.autoManualReminderEnabled) {
    return { created: 0, resolved: 0 };
  }

  const today = opts?.today ?? shanghaiTodayYmd();
  const curYear = Number(today.slice(0, 4));
  const curMonth = Number(today.slice(5, 7));
  const nextYear = curYear + 1;
  const checkNextYear = curMonth >= 11;
  const targetYears = checkNextYear ? [curYear, nextYear] : [curYear];

  const ws = db
    .prepare(
      `SELECT id, region_code, region_name, fx_benchmarks_json FROM workspaces WHERE id = ?`
    )
    .get(workspaceId) as
    | { id: string; region_code: string; region_name: string; fx_benchmarks_json: string }
    | undefined;
  if (!ws) return { created: 0, resolved: 0 };

  const cityMeta = findRegionProfile(ws.region_code);
  const isChina = isChinaRegionCode(ws.region_code);
  const holidaysAll = loadHolidayEntries(db);
  const holidayMap = getHolidayMapForRegion(ws.region_code, holidaysAll);

  let created = 0;
  let resolved = 0;

  // 1) Statutory Holidays (`holidays`) — China State Council sync applies only to CN-* workspaces
  const holidayYears = getHolidayYearsStatus(db);
  const holidayByYear = new Map(holidayYears.map((h) => [h.year, h]));
  for (const y of targetYears) {
    const hy = holidayByYear.get(y);
    const ruleCode = `sync_manual_holidays_${y}`;
    if (!isChina || (hy && hy.source === 'holiday_cn_official')) {
      resolved += resolveManualUpdateReminders(db, {
        workspaceId,
        ruleCode,
        reason: !isChina
          ? `当前为海外地区（${cityMeta.name}），已使用内置该国法定节假日表`
          : `${y} 年国务院法定节假日表已自动同步完成`,
      });
    } else {
      const preferred = y > curYear ? `${curYear}-12-18` : `${curYear}-01-05`;
      const deadline = pickActionableWorkday(preferred, today, holidayMap);
      const res = ensureManualUpdateReminder(db, {
        workspaceId,
        ruleCode,
        title: `手动核对 ${y} 年法定节假日与调休安排`,
        description: `${y} 年国务院办公厅放假安排尚未通过上游自动同步（当前使用内置表）。请查阅中国政府网官方通知 https://www.gov.cn/zhengce/xxgk/ 并在「设置 → 日历同步与规则包」点击同步或核对，完成后系统自动停催。`,
        deadlineDate: deadline,
        startDate: today <= deadline ? today : deadline,
        note: '系统检测到节假日自动同步暂未获取到官方数据，自动设置手动核对提醒',
      });
      if (res.created) created += 1;
    }
  }

  // 2) Tax Calendar (`tax_calendar`)
  const isTianjin = ws.region_code === 'CN-120000';
  for (const y of targetYears) {
    const pack = db
      .prepare(
        `SELECT id, status, source_url FROM rule_packs WHERE workspace_id = ? AND year = ? AND category = 'tax' LIMIT 1`
      )
      .get(workspaceId, y) as { id: string; status: string; source_url: string } | undefined;
    const ruleCode = `sync_manual_tax_official_${y}`;

    if (pack && pack.status === 'verified_official') {
      resolved += resolveManualUpdateReminders(db, {
        workspaceId,
        ruleCode,
        reason: `${y} 年度官方税务征期规则包已完成核验转正`,
      });
    } else {
      const preferred = y > curYear ? `${curYear}-12-22` : `${curYear}-01-06`;
      const deadline = pickActionableWorkday(preferred, today, holidayMap);
      const officialUrl = pack?.source_url || cityMeta.officialUrl || TIANJIN_TAX_CALENDAR_URL;
      const res = ensureManualUpdateReminder(db, {
        workspaceId,
        ruleCode,
        title: `手动核验 ${y} 年度官方税务征期公告（当前为推算版）`,
        description: `${cityMeta.name} ${y} 年度税务征期包尚未完成官方公告核验（国家税务总局通常在每年 12 月中下旬印发次年申报纳税期限通知）。请访问 ${officialUrl} 核对官方征期表，或复制公告全文到「设置 → 日历同步与规则包」一键解析转正。`,
        deadlineDate: deadline,
        startDate: today <= deadline ? today : deadline,
        note: '待官方年度征期公告发布后手动核验转正',
      });
      if (res.created) created += 1;
    }
  }

  // Non-Tianjin local tax windows (social security / property tax / disability fund) do NOT support auto-update
  const localTaxYear = checkNextYear ? nextYear : curYear;
  if (isTianjin) {
    resolved += resolveManualUpdateReminders(db, {
      workspaceId,
      ruleCodePrefix: 'sync_manual_tax_local_',
      reason: '当前空间为天津市官方全自动抓取口径，已自动停催地方差异手动核验提醒',
    });
  } else {
    const ruleCode = `sync_manual_tax_local_${localTaxYear}`;
    const preferred = localTaxYear > curYear ? `${curYear}-12-25` : `${curYear}-01-08`;
    const deadline = pickActionableWorkday(preferred, today, holidayMap);
    const res = ensureManualUpdateReminder(db, {
      workspaceId,
      ruleCode,
      title: `手动核对 ${cityMeta.name} ${localTaxYear} 年地方社保/房产税/残保金窗口（不支持自动更新）`,
      description: `${cityMeta.name}的按月/季主税种可跟随国家税总统一征期自动校对，但地方社保缴费窗口（${cityMeta.socialSecurityWindow}）、${cityMeta.propertyTaxNote}与${cityMeta.disabilityFundNote}无统一机器可读官方接口，不支持自动更新。请访问 ${cityMeta.officialUrl} 核对当年地方通知。`,
      deadlineDate: deadline,
      startDate: today <= deadline ? today : deadline,
      note: '地方税费专属政策口径不支持自动同步，已自动设置年度手动核对提醒',
    });
    if (res.created) created += 1;
  }

  // 3) Statistics Reporting Calendar (`stats_calendar`) — Unsupported for unified official auto-update
  const statsCount = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM calendar_items WHERE workspace_id = ? AND category = 'stats' AND is_active = 1`
      )
      .get(workspaceId) as { cnt: number }
  ).cnt;
  const statsOccCount = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM item_occurrences WHERE workspace_id = ? AND category = 'stats' AND status != 'voided'`
      )
      .get(workspaceId) as { cnt: number }
  ).cnt;

  if (statsCount > 0 || statsOccCount > 0) {
    const statsYear = checkNextYear ? nextYear : curYear;
    const ruleCode = `sync_manual_stats_${statsYear}`;
    const preferred = statsYear > curYear ? `${curYear}-12-20` : `${curYear}-01-06`;
    const deadline = pickActionableWorkday(preferred, today, holidayMap);
    const res = ensureManualUpdateReminder(db, {
      workspaceId,
      ruleCode,
      title: `手动更新 ${statsYear} 年统计联网直报/一套表日历（不支持自动更新）`,
      description: `统计申报开网与截止日期因企业行业（工业/外贸/批零/服务业）及春节停报、合并报送安排而异，无统一公共 API 支持自动更新（系统已自动完成节假日顺延与跨年续期）。请登录国家/地方统计联网直报平台 https://www.stats.gov.cn/ 核对 ${statsYear} 年统计报表制度时间表并在「设置 → 日历同步与规则包」微调。`,
      deadlineDate: deadline,
      startDate: today <= deadline ? today : deadline,
      note: '统计申报日历不支持官方自动更新，系统已自动设置年度手动核对提醒',
    });
    if (res.created) created += 1;
  }

  // 4) Official FX Benchmarks (`fx_cfets`, `fx_safe`, `fx_boc`)
  const recentCutoff = addDays(today, -90);
  const fxRows = db
    .prepare(
      `SELECT id, rule_code, period_key, title, deadline_date, fx_rates_json, status
       FROM item_occurrences
       WHERE workspace_id = ? AND category = 'fx_rebate' AND status != 'voided'
         AND deadline_date >= ? AND deadline_date <= ?
       ORDER BY deadline_date DESC`
    )
    .all(workspaceId, recentCutoff, today) as Array<{
    id: string;
    rule_code: string;
    period_key: string;
    title: string;
    deadline_date: string;
    fx_rates_json: string;
    status: string;
  }>;

  for (const r of fxRows) {
    const missing = needsAutoFxSync(r.fx_rates_json, r.rule_code);
    if (isBocRuleCode(r.rule_code)) {
      const ruleCode = `sync_manual_fx_boc_${r.period_key}`;
      if (!missing) {
        resolved += resolveManualUpdateReminders(db, {
          workspaceId,
          ruleCode,
          reason: `${r.period_key} 中国银行牌价已完成同步或手工录入`,
        });
      } else if (r.deadline_date < today) {
        // Missed historical BOC date cannot be auto-fetched (CAPTCHA on whpjSearch)
        const deadline = nextWorkdayOnOrAfter(today, holidayMap);
        const res = ensureManualUpdateReminder(db, {
          workspaceId,
          ruleCode,
          title: `手动录入 ${r.period_key} 中国银行现汇买入价（历史查询需验证码）`,
          description: `基准日 ${r.deadline_date} 已过，中国银行历史牌价查询页（${BOC_HIST_SEARCH_URL}）存在图形验证码限制，不支持自动回溯历史日期。请手工查询并打开「${r.title}」录入后即自动停催。`,
          deadlineDate: deadline,
          startDate: today,
          note: '中行历史牌价不支持自动抓取，已自动设置手动维护提醒',
        });
        if (res.created) created += 1;
      }
    } else if (isSafeRuleCode(r.rule_code)) {
      const ruleCode = `sync_manual_fx_safe_${r.period_key}`;
      if (!missing) {
        resolved += resolveManualUpdateReminders(db, {
          workspaceId,
          ruleCode,
          reason: `${r.period_key} 外管局对美元折算率已完成更新`,
        });
      } else if (r.deadline_date <= addDays(today, -3)) {
        const deadline = nextWorkdayOnOrAfter(today, holidayMap);
        const res = ensureManualUpdateReminder(db, {
          workspaceId,
          ruleCode,
          title: `手动核对 ${r.period_key} 外管局月末折算率（自动同步超时兜底）`,
          description: `外管局 ${r.period_key}（基准日 ${r.deadline_date}）对美元折算率已超过 3 天未自动同步成功。请前往国家外汇管理局官网 https://www.safe.gov.cn/safe/gzhbdmyzslb/index.html 核对并手工录入。`,
          deadlineDate: deadline,
          startDate: today,
          note: '外管局自动同步异常兜底提醒，录入或补同步成功后自动停催',
        });
        if (res.created) created += 1;
      }
    } else {
      const ruleCode = `sync_manual_fx_${r.rule_code}_${r.period_key}`;
      if (!missing) {
        resolved += resolveManualUpdateReminders(db, {
          workspaceId,
          ruleCode,
          reason: `${r.period_key} 官方 CFETS 基准汇率已完成更新`,
        });
      } else if (r.deadline_date <= addDays(today, -2)) {
        const deadline = nextWorkdayOnOrAfter(today, holidayMap);
        const res = ensureManualUpdateReminder(db, {
          workspaceId,
          ruleCode,
          title: `手动核对 ${r.period_key} CFETS 官方中间价（自动同步异常兜底）`,
          description: `「${r.title}」（基准日 ${r.deadline_date}）已超过 2 天未自动同步到官方汇率。请前往中国货币网 https://www.chinamoney.com.cn/chinese/bkccpr/ 核对并录入，完成后自动停催。`,
          deadlineDate: deadline,
          startDate: today,
          note: 'CFETS 自动同步异常兜底提醒，录入或补同步成功后自动停催',
        });
        if (res.created) created += 1;
      }
    }
  }

  // 5) Custom Notes / Manual Calendars (`custom_notes`) — Unsupported for external auto-update
  const cycleInfo = computeCustomCycleInfo(today, config.customCalendarReviewCycle, holidayMap);
  const customRuleCode = `sync_manual_custom_${cycleInfo.cycleKey}`;
  const customRes = ensureManualUpdateReminder(db, {
    workspaceId,
    ruleCode: customRuleCode,
    title: `手动核对并更新自定义日历与日常备注（${cycleInfo.cycleLabel}复核）`,
    description: `日常备注、工商/外管年检、合同付款节点等企业自定义日历不支持外部数据源自动更新。请定期检查下一周期自定义事项是否已录入并校对截止日期，确认后点击「一键办结」即自动停催。`,
    deadlineDate: cycleInfo.deadlineDate,
    startDate: today <= cycleInfo.deadlineDate ? today : cycleInfo.deadlineDate,
    note: `自定义日历定期手动更新提醒（周期：${config.customCalendarReviewCycle}）`,
  });
  if (customRes.created) created += 1;

  // 6) Optional Static .ics Re-export Reminder (for Android/offline clients without webcal auto-refresh)
  if (config.staticIcsReminderEnabled) {
    const icsMonth = today.slice(0, 7);
    const icsDeadline = lastWorkdayOfMonth(curYear, curMonth, holidayMap);
    const icsDate = icsDeadline >= today ? icsDeadline : nextWorkdayOnOrAfter(today, holidayMap);
    const icsRes = ensureManualUpdateReminder(db, {
      workspaceId,
      ruleCode: `sync_manual_static_ics_${icsMonth}`,
      title: `手动重新导出并导入 ${icsMonth} 静态 .ics 日历文件`,
      description: `已开启静态 .ics 刷新提醒（适用于不支持 URL 自动订阅刷新的安卓原生日历）。请进入「设置 → 日历与通知」点击「下载 .ics 文件」并重新导入手机日历，确保最新征期变更与停催状态生效。`,
      deadlineDate: icsDate,
      startDate: today <= icsDate ? today : icsDate,
      note: '静态 .ics 离线导入定期手动刷新提醒',
    });
    if (icsRes.created) created += 1;
  }

  return { created, resolved };
}

/**
 * Builds the complete per-category calendar sync status report for the UI and API.
 */
export function getWorkspaceCalendarSyncStatus(
  db: DB,
  workspaceId: string,
  opts?: { today?: string }
): CalendarSyncStatusResponse {
  const today = opts?.today ?? shanghaiTodayYmd();
  const curYear = Number(today.slice(0, 4));
  const curMonth = Number(today.slice(5, 7));
  const nextYear = curYear + 1;
  const checkNextYear = curMonth >= 11;
  const targetYears = checkNextYear ? [curYear, nextYear] : [curYear];

  const config = getWorkspaceCalendarSyncConfig(db, workspaceId);
  const lastMeta = getLastRunMeta(db, workspaceId);
  const holidaysAll = loadHolidayEntries(db);
  const holidayMap = buildHolidayMap(holidaysAll.length > 0 ? holidaysAll : DEFAULT_CN_HOLIDAYS);

  const ws = db
    .prepare(
      `SELECT id, region_code, region_name, fx_benchmarks_json FROM workspaces WHERE id = ?`
    )
    .get(workspaceId) as
    | { id: string; region_code: string; region_name: string; fx_benchmarks_json: string }
    | undefined;
  const cityMeta = findRegionProfile(ws?.region_code);
  const isTianjin = (ws?.region_code || 'CN-120000') === 'CN-120000';
  const benchmarks = parseWorkspaceFxBenchmarks(ws?.fx_benchmarks_json);

  // Load all active (open) managed manual-update reminders
  const openManualRows = db
    .prepare(
      `SELECT id, rule_code, period_key, title, description, start_date, deadline_date, status, note
       FROM item_occurrences
       WHERE workspace_id = ? AND rule_code LIKE 'sync_manual_%' AND status NOT IN ('filed', 'voided')
       ORDER BY deadline_date ASC`
    )
    .all(workspaceId) as Array<{
    id: string;
    rule_code: string;
    period_key: string;
    title: string;
    description: string;
    start_date: string;
    deadline_date: string;
    status: string;
    note: string;
  }>;

  const manualReminders: ManagedManualReminderSummary[] = openManualRows.map((r) => ({
    id: r.id,
    ruleCode: r.rule_code,
    sourceKey: inferSourceKeyFromRuleCode(r.rule_code),
    periodKey: r.period_key,
    title: r.title,
    description: r.description,
    startDate: r.start_date,
    deadlineDate: r.deadline_date,
    status: r.status,
    workdaysRemaining: countWorkdaysUntil(today, r.deadline_date, holidayMap),
    note: r.note,
  }));

  const bySource = (key: CalendarSyncKey) =>
    manualReminders.filter((m) => m.sourceKey === key);

  const attachReminders = (key: CalendarSyncKey) => {
    const list = bySource(key);
    return {
      autoReminderActive: list.length > 0,
      manualReminderIds: list.map((x) => x.id),
      manualReminderTitle: list[0]?.title,
      manualReminderDeadline: list[0]?.deadlineDate,
    };
  };

  const sources: CalendarSourceSyncReport[] = [];

  // 1. Holidays
  const holidayYears = getHolidayYearsStatus(db);
  const holidayMapYear = new Map(holidayYears.map((h) => [h.year, h]));
  const syncedHolidayYears = targetYears.filter(
    (y) => holidayMapYear.get(y)?.source === 'holiday_cn_official'
  );
  const missingHolidayYears = targetYears.filter(
    (y) => holidayMapYear.get(y)?.source !== 'holiday_cn_official'
  );
  const latestHolidaySync = holidayYears
    .map((h) => h.syncedAt)
    .filter(Boolean)
    .sort()
    .pop();
  const holidayRem = attachReminders('holidays');
  sources.push({
    key: 'holidays',
    name: '中国法定节假日与调休表',
    mode: 'auto',
    modeLabel: '支持全自动更新',
    supportsAutoUpdate: true,
    status:
      missingHolidayYears.length === 0
        ? 'synced'
        : lastMeta?.lastHolidayError
          ? 'error'
          : 'manual_required',
    sourceName: '国务院办公厅放假安排（holiday-cn 多镜像）',
    sourceUrl: 'https://www.gov.cn/zhengce/xxgk/',
    lastCheckedAt: lastMeta?.lastRunAt || latestHolidaySync || '',
    lastSyncedAt: latestHolidaySync || '',
    summary:
      missingHolidayYears.length === 0
        ? `${targetYears.join('、')} 年国务院法定节假日与补班日已自动同步，并联动重算全赛道顺延日`
        : `已同步 ${syncedHolidayYears.length > 0 ? syncedHolidayYears.join('、') + ' 年' : '0 年'}；${missingHolidayYears.join('、')} 年暂为本地内置表，已自动设置手动核对提醒`,
    detail: lastMeta?.lastHolidayError,
    ...holidayRem,
    nextActionHint:
      missingHolidayYears.length > 0 ? '点击「立即全面同步」重试或查看国务院公文核对' : undefined,
  });

  // 2. Tax Calendar
  const taxPacks = db
    .prepare(
      `SELECT year, status, verified_at, source_url FROM rule_packs
       WHERE workspace_id = ? AND category = 'tax' ORDER BY year ASC`
    )
    .all(workspaceId) as Array<{
    year: number;
    status: string;
    verified_at: string;
    source_url: string;
  }>;
  const packByYear = new Map(taxPacks.map((p) => [p.year, p]));
  const verifiedTaxYears = targetYears.filter(
    (y) => packByYear.get(y)?.status === 'verified_official'
  );
  const draftTaxYears = targetYears.filter(
    (y) => packByYear.get(y)?.status !== 'verified_official'
  );
  const taxRem = attachReminders('tax_calendar');
  const taxSyncMetaRow = db
    .prepare(`SELECT value FROM app_meta WHERE key LIKE ? ORDER BY key DESC LIMIT 1`)
    .get(`tax_official_sync_${workspaceId}_%`) as { value: string } | undefined;
  let lastTaxSyncedAt = '';
  if (taxSyncMetaRow?.value) {
    try {
      lastTaxSyncedAt = JSON.parse(taxSyncMetaRow.value)?.syncedAt || '';
    } catch {
      lastTaxSyncedAt = '';
    }
  }

  sources.push({
    key: 'tax_calendar',
    name: `税务征期日历（${cityMeta.name}）`,
    mode: isTianjin ? 'auto' : 'hybrid',
    modeLabel: isTianjin ? '支持官方网页自动更新' : '主税种自动 · 地方社保/房产税需手动',
    supportsAutoUpdate: true,
    status:
      draftTaxYears.length === 0 && isTianjin
        ? 'synced'
        : verifiedTaxYears.length > 0 || !isTianjin
          ? draftTaxYears.length > 0 || !isTianjin
            ? 'partial'
            : 'synced'
          : 'manual_required',
    sourceName: isTianjin
      ? '国家税务总局天津市税务局官网征期日历'
      : `国家税总统一征期自动同步 + ${cityMeta.name}地方税费政策人工核对`,
    sourceUrl: cityMeta.officialUrl || TIANJIN_TAX_CALENDAR_URL,
    lastCheckedAt: lastMeta?.lastRunAt || '',
    lastSyncedAt: lastTaxSyncedAt || packByYear.get(curYear)?.verified_at || '',
    summary:
      draftTaxYears.length === 0 && isTianjin
        ? `${targetYears.join('、')} 年度官方税务征期已全部同步并核验转正`
        : `${verifiedTaxYears.length > 0 ? `${verifiedTaxYears.join('、')} 年已官方核验；` : ''}${draftTaxYears.length > 0 ? `${draftTaxYears.join('、')} 年官方征期尚未发布（已按 109 条推算并自动设核验提醒）` : ''}${!isTianjin ? `；${cityMeta.name}地方社保/房产税/残保金窗口已自动设年度手动核对提醒` : ''}`,
    detail: lastMeta?.lastTaxError,
    ...taxRem,
    nextActionHint:
      draftTaxYears.length > 0
        ? '官网发布次年征期后将自动抓取转正，也可直接粘贴公告一键导入'
        : !isTianjin
          ? '请定期对照当地税务局官网核验地方社保与房产税窗口'
          : undefined,
  });

  // 3. FX - CFETS & Customs
  const fxSyncStatus = getWorkspaceFxSyncStatus(db, workspaceId);
  const cfetsEnabled = benchmarks.some(
    (b) =>
      b.enabled &&
      (b.code === 'cfets_first_workday' ||
        b.code === 'cfets_first_calendar_day' ||
        b.code === 'customs_third_wednesday')
  );
  const cfetsRem = attachReminders('fx_cfets');
  sources.push({
    key: 'fx_cfets',
    name: '外汇基准汇率 · CFETS 中间价 / 海关计征汇率',
    mode: 'auto',
    modeLabel: '支持每日 4 次全自动更新',
    supportsAutoUpdate: true,
    status: !cfetsEnabled
      ? 'not_enabled'
      : cfetsRem.autoReminderActive
        ? 'error'
        : 'synced',
    sourceName: '中国外汇交易中心（CFETS）官方中间价接口',
    sourceUrl: 'https://www.chinamoney.com.cn/chinese/bkccpr/',
    lastCheckedAt: fxSyncStatus?.syncedAt || lastMeta?.lastRunAt || '',
    lastSyncedAt: fxSyncStatus?.syncedAt || '',
    summary: !cfetsEnabled
      ? '当前空间未启用 CFETS / 海关计征汇率口径'
      : cfetsRem.autoReminderActive
        ? '检测到部分已公布基准日自动拉取异常，已自动设置手动核对兜底提醒'
        : '每日 09:25 / 10:25 / 14:25 / 18:25 自动拉取官方中间价（永不覆盖手工修改值）',
    detail: cfetsRem.autoReminderActive ? fxSyncStatus?.lastError : undefined,
    ...cfetsRem,
  });

  // 4. FX - SAFE
  const safeEnabled = benchmarks.some((b) => b.enabled && b.code === 'safe_month_end_usd');
  const safeRem = attachReminders('fx_safe');
  sources.push({
    key: 'fx_safe',
    name: '外汇折算率 · 外管局月末对美元折算率',
    mode: 'auto',
    modeLabel: '支持官方 Excel 附件自动解析',
    supportsAutoUpdate: true,
    status: !safeEnabled
      ? 'not_enabled'
      : safeRem.autoReminderActive
        ? 'error'
        : 'synced',
    sourceName: '国家外汇管理局官网《各种货币对美元折算率表》(.xlsx)',
    sourceUrl: 'https://www.safe.gov.cn/safe/gzhbdmyzslb/index.html',
    lastCheckedAt: fxSyncStatus?.syncedAt || lastMeta?.lastRunAt || '',
    lastSyncedAt: fxSyncStatus?.syncedAt || '',
    summary: !safeEnabled
      ? '未启用（可在「外汇中间价口径」开启）'
      : safeRem.autoReminderActive
        ? '检测到月末外管局附件超期未同步，已自动设置手动核对兜底提醒'
        : '每月末公布后自动抓取官网 Excel 附件并解析 CNY/EUR/JPY 对美元折算率',
    ...safeRem,
  });

  // 5. FX - BOC
  const bocEnabled = benchmarks.some((b) => b.enabled && b.code === 'boc_custom_day');
  const bocRem = attachReminders('fx_boc');
  sources.push({
    key: 'fx_boc',
    name: '外汇牌价 · 中国银行现汇买入 / 折算价',
    mode: 'semi_auto',
    modeLabel: '当日实时自动 · 历史需手动录入',
    supportsAutoUpdate: true,
    status: !bocEnabled
      ? 'not_enabled'
      : bocRem.autoReminderActive
        ? 'manual_required'
        : 'synced',
    sourceName: '中国银行官网实时外汇牌价表（历史检索含验证码不自动回溯）',
    sourceUrl: bocRem.autoReminderActive ? BOC_HIST_SEARCH_URL : BOC_WHPJ_URL,
    lastCheckedAt: fxSyncStatus?.syncedAt || lastMeta?.lastRunAt || '',
    lastSyncedAt: fxSyncStatus?.syncedAt || '',
    summary: !bocEnabled
      ? '未启用（可在「外汇中间价口径」开启自定义日期）'
      : bocRem.autoReminderActive
        ? '当日牌价自动抓取；发现历史遗漏日期（中行历史查询需验证码），已自动设置手动录入提醒'
        : '每月指定日当天定时自动抓取中行实时现汇买入价，错过历史日期自动设提醒手工补录',
    ...bocRem,
    nextActionHint: bocRem.autoReminderActive
      ? '前往中行历史牌价页手工查询并补录后自动停催'
      : undefined,
  });

  // 6. Statistics Reporting Calendar (`stats_calendar`) — Unsupported for auto-update
  const statsRem = attachReminders('stats_calendar');
  const statsCount = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM calendar_items WHERE workspace_id = ? AND category = 'stats' AND is_active = 1`
      )
      .get(workspaceId) as { cnt: number }
  ).cnt;
  sources.push({
    key: 'stats_calendar',
    name: '统计联网直报 / 一套表申报日历',
    mode: 'manual_only',
    modeLabel: '不支持自动更新 · 已自动设手动提醒',
    supportsAutoUpdate: false,
    status:
      statsCount === 0
        ? 'not_enabled'
        : statsRem.autoReminderActive
          ? 'manual_required'
          : 'synced',
    sourceName: '国家/地方统计局联网直报系统（各行业与春节合并报送窗口无统一公开 API）',
    sourceUrl: 'https://www.stats.gov.cn/',
    lastCheckedAt: lastMeta?.lastRunAt || '',
    summary:
      statsCount === 0
        ? '当前未配置统计周期规则'
        : statsRem.autoReminderActive
          ? `已启用 ${statsCount} 条统计周期（系统自动完成节假日顺延与跨年续期），核心报送窗口已自动设置年度手动更新提醒`
          : `已启用 ${statsCount} 条统计周期，本周期手动核对提醒已确认完成`,
    ...statsRem,
    nextActionHint: statsRem.autoReminderActive
      ? '对照企业所属行业《统计报表制度》核对开网与截止日'
      : undefined,
  });

  // 7. Custom Notes & Static ICS (`custom_notes`) — Unsupported for auto-update
  const customRem = attachReminders('custom_notes');
  const cycleZh =
    config.customCalendarReviewCycle === 'monthly'
      ? '按月'
      : config.customCalendarReviewCycle === 'annual'
        ? '按年'
        : '按季';
  sources.push({
    key: 'custom_notes',
    name: '自定义事项 / 日常备注 / 离线静态 .ics',
    mode: 'manual_only',
    modeLabel: '不支持自动更新 · 定期自动提醒核对',
    supportsAutoUpdate: false,
    status: customRem.autoReminderActive ? 'manual_required' : 'synced',
    sourceName: '企业自建合规台账与个人日常备注（无外部自动同步源）',
    lastCheckedAt: lastMeta?.lastRunAt || '',
    summary: customRem.autoReminderActive
      ? `已按「${cycleZh}」周期自动设置手动核对更新提醒${config.staticIcsReminderEnabled ? '（含静态 .ics 月度重新导出提醒）' : ''}`
      : `本周期（${cycleZh}）自定义日历手动核对已完成`,
    ...customRem,
    nextActionHint: '核对工商年报、合同节点、自建待办并归档提醒即自动停催',
  });

  const autoSupportedCount = sources.filter((s) => s.supportsAutoUpdate).length;
  const manualOnlyCount = sources.filter((s) => !s.supportsAutoUpdate).length;
  const syncedCount = sources.filter((s) => s.status === 'synced').length;
  const manualLockedCount = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM item_occurrences
         WHERE workspace_id = ? AND COALESCE(manual_override, 0) = 1
           AND status NOT IN ('filed', 'voided') AND category != 'note'`
      )
      .get(workspaceId) as { cnt: number }
  ).cnt;

  return {
    today,
    config,
    lastRunAt: lastMeta?.lastRunAt || '',
    sources,
    manualReminders,
    summary: {
      totalSources: sources.length,
      autoSupportedCount,
      manualOnlyCount,
      syncedCount,
      pendingManualRemindersCount: manualReminders.length,
      manualLockedCount,
    },
  };
}

export interface RunCalendarSyncOptions {
  target?: CalendarSyncKey | 'all';
  today?: string;
  force?: boolean;
  holidayFetcher?: HolidayFetcher;
  taxCalendarFetcher?: TaxCalendarFetcher;
  fxFetcher?: FxHttpFetcher;
  timeoutMs?: number;
  actorId?: string;
  actorName?: string;
  actorRole?: string;
}

export interface RunCalendarSyncOutcome {
  ok: true;
  ranAt: string;
  target: CalendarSyncKey | 'all';
  holidaysSyncedYears: number[];
  taxUpdatedOccurrences: number;
  taxSkippedManualOccurrences: number;
  taxPromotedYears: number[];
  fxUpdated: number;
  fxManualRequired: number;
  rolloverCreated: number;
  remindersCreated: number;
  remindersResolved: number;
  errors: string[];
  status: CalendarSyncStatusResponse;
}

/**
 * Runs a full (or single-source) effective automatic update pass for a workspace,
 * followed by automatic manual-update reminder reconciliation for every unsupported
 * or failed calendar source.
 */
export async function runWorkspaceCalendarSync(
  db: DB,
  workspaceId: string,
  opts?: RunCalendarSyncOptions
): Promise<RunCalendarSyncOutcome> {
  const ranAt = new Date().toISOString();
  const today = opts?.today ?? shanghaiTodayYmd();
  const target = opts?.target ?? 'all';
  const curYear = Number(today.slice(0, 4));
  const curMonth = Number(today.slice(5, 7));
  const nextYear = curYear + 1;
  const targetYears = curMonth >= 11 ? [curYear, nextYear] : [curYear, nextYear];
  const config = getWorkspaceCalendarSyncConfig(db, workspaceId);
  const prevMeta = getLastRunMeta(db, workspaceId);

  const errors: string[] = [];
  const holidaysSyncedYears: number[] = [];
  let taxUpdatedOccurrences = 0;
  let taxSkippedManualOccurrences = 0;
  const taxPromotedYears: number[] = [];
  let fxUpdated = 0;
  let fxManualRequired = 0;
  let rolloverCreated = 0;

  let lastHolidayError = target === 'all' || target === 'holidays' ? undefined : prevMeta?.lastHolidayError;
  let lastTaxError = target === 'all' || target === 'tax_calendar' ? undefined : prevMeta?.lastTaxError;
  let lastTaxFetchedYear = prevMeta?.lastTaxFetchedYear;
  let lastFxError =
    target === 'all' || target === 'fx_cfets' || target === 'fx_safe' || target === 'fx_boc'
      ? undefined
      : prevMeta?.lastFxError;

  // 1) Annual rollover so upcoming year never goes blank
  const roll = ensureWorkspaceCalendarYears(db, workspaceId, targetYears, today);
  rolloverCreated =
    roll.taxOccurrencesCreated + roll.statsOccurrencesCreated + roll.fxOccurrencesCreated;

  const shouldRunAuto = Boolean(opts?.force) || config.autoSyncEnabled;

  // 2) Auto-sync Statutory Holidays
  if (shouldRunAuto && (target === 'all' || target === 'holidays')) {
    const holYearsToSync = curMonth >= 11 ? [curYear, nextYear] : [curYear];
    const holResults = await autoSyncHolidaysForYears(db, holYearsToSync, {
      workspaceId,
      fetcher: opts?.holidayFetcher,
      timeoutMs: opts?.timeoutMs,
    });
    for (const hr of holResults) {
      if (hr.ok) {
        holidaysSyncedYears.push(hr.year);
      } else if (hr.error) {
        lastHolidayError = hr.error;
        errors.push(`节假日(${hr.year}): ${hr.error}`);
      }
    }
  }

  // 3) Auto-sync Official Tax Calendar
  if (shouldRunAuto && (target === 'all' || target === 'tax_calendar')) {
    const taxFetched = await fetchOfficialTaxCalendar({
      fetcher: opts?.taxCalendarFetcher,
      timeoutMs: opts?.timeoutMs,
    });
    if (taxFetched.ok) {
      lastTaxFetchedYear = taxFetched.data.year;
      const applied = applyOfficialTaxCalendarToWorkspace(db, {
        workspaceId,
        calendar: taxFetched.data,
        fetchedAt: taxFetched.fetchedAt,
        actorId: opts?.actorId,
        actorName: opts?.actorName,
        actorRole: opts?.actorRole,
      });
      taxUpdatedOccurrences += applied.updatedOccurrences;
      taxSkippedManualOccurrences += applied.skippedManualOccurrences;
      if (applied.promotedToVerified) {
        taxPromotedYears.push(applied.year);
      }
    } else {
      lastTaxError = taxFetched.error;
      errors.push(`税务征期: ${taxFetched.error}`);
    }
  }

  // 4) Auto-sync Official FX Rates (CFETS + SAFE + same-day BOC)
  if (
    shouldRunAuto &&
    (target === 'all' || target === 'fx_cfets' || target === 'fx_safe' || target === 'fx_boc')
  ) {
    if (opts?.force) {
      clearFxSyncCooldown(db, workspaceId);
    }
    const fxRes = await syncWorkspaceFxRates(db, workspaceId, {
      today,
      force: Boolean(opts?.force),
      useCooldown: false,
      actorId: opts?.actorId,
      actorName: opts?.actorName,
      actorRole: opts?.actorRole,
      fetcher: opts?.fxFetcher,
      timeoutMs: opts?.timeoutMs,
    });
    fxUpdated = fxRes.updated;
    fxManualRequired = fxRes.manualRequired;
    if (fxRes.errors.length > 0) {
      lastFxError = fxRes.errors[0];
      errors.push(...fxRes.errors);
    }
  }

  saveLastRunMeta(db, workspaceId, {
    lastRunAt: ranAt,
    ...(lastHolidayError ? { lastHolidayError } : {}),
    ...(lastTaxError ? { lastTaxError } : {}),
    ...(lastTaxFetchedYear ? { lastTaxFetchedYear } : {}),
    ...(lastFxError ? { lastFxError } : {}),
  });

  // 5) Automatically create/update/resolve manual-update reminders for unsupported or failed sources
  const rec = reconcileWorkspaceManualUpdateReminders(db, workspaceId, { today });

  const status = getWorkspaceCalendarSyncStatus(db, workspaceId, { today });

  return {
    ok: true,
    ranAt,
    target,
    holidaysSyncedYears,
    taxUpdatedOccurrences,
    taxSkippedManualOccurrences,
    taxPromotedYears,
    fxUpdated,
    fxManualRequired,
    rolloverCreated,
    remindersCreated: rec.created,
    remindersResolved: rec.resolved,
    errors,
    status,
  };
}

/**
 * Runs scheduled automatic sync + manual-update reminder reconciliation across ALL workspaces.
 * Fetches shared global upstream calendars (holidays + official STA/Tianjin tax calendar) once,
 * then applies updates and reconciles reminders per workspace.
 */
export async function runGlobalCalendarSync(
  db: DB,
  opts?: {
    today?: string;
    holidayFetcher?: HolidayFetcher;
    taxCalendarFetcher?: TaxCalendarFetcher;
    fxFetcher?: FxHttpFetcher;
    timeoutMs?: number;
  }
): Promise<{
  workspaces: number;
  holidaysSyncedYears: number[];
  taxUpdatedOccurrences: number;
  fxUpdated: number;
  remindersCreated: number;
  remindersResolved: number;
}> {
  const today = opts?.today ?? shanghaiTodayYmd();
  const curYear = Number(today.slice(0, 4));
  const curMonth = Number(today.slice(5, 7));
  const nextYear = curYear + 1;
  const targetYears = [curYear, nextYear];
  const ranAt = new Date().toISOString();

  const wsRows = db.prepare('SELECT id FROM workspaces').all() as Array<{ id: string }>;
  if (wsRows.length === 0) {
    return {
      workspaces: 0,
      holidaysSyncedYears: [],
      taxUpdatedOccurrences: 0,
      fxUpdated: 0,
      remindersCreated: 0,
      remindersResolved: 0,
    };
  }

  // Only fetch shared upstreams if at least one workspace has autoSyncEnabled
  const anyAuto = wsRows.some((w) => getWorkspaceCalendarSyncConfig(db, w.id).autoSyncEnabled);

  const holidaysSyncedYears: number[] = [];
  let lastHolidayError: string | undefined;
  let taxFetchedResult: Awaited<ReturnType<typeof fetchOfficialTaxCalendar>> | null = null;

  if (anyAuto) {
    const holYears = curMonth >= 11 ? [curYear, nextYear] : [curYear];
    const holResults = await autoSyncHolidaysForYears(db, holYears, {
      fetcher: opts?.holidayFetcher,
      timeoutMs: opts?.timeoutMs,
    });
    for (const hr of holResults) {
      if (hr.ok) holidaysSyncedYears.push(hr.year);
      else if (hr.error) lastHolidayError = hr.error;
    }

    taxFetchedResult = await fetchOfficialTaxCalendar({
      fetcher: opts?.taxCalendarFetcher,
      timeoutMs: opts?.timeoutMs,
    });
  }

  let taxUpdatedOccurrences = 0;
  let fxUpdated = 0;
  let remindersCreated = 0;
  let remindersResolved = 0;

  for (const ws of wsRows) {
    const cfg = getWorkspaceCalendarSyncConfig(db, ws.id);
    ensureWorkspaceCalendarYears(db, ws.id, targetYears, today);

    let lastFxError: string | undefined;
    if (cfg.autoSyncEnabled) {
      if (taxFetchedResult?.ok) {
        const applied = applyOfficialTaxCalendarToWorkspace(db, {
          workspaceId: ws.id,
          calendar: taxFetchedResult.data,
          fetchedAt: taxFetchedResult.fetchedAt,
        });
        taxUpdatedOccurrences += applied.updatedOccurrences;
      }

      const fxRes = await syncWorkspaceFxRates(db, ws.id, {
        today,
        useCooldown: false,
        fetcher: opts?.fxFetcher,
        timeoutMs: opts?.timeoutMs,
      });
      fxUpdated += fxRes.updated;
      if (fxRes.errors.length > 0) {
        lastFxError = fxRes.errors[0];
      }
    }

    saveLastRunMeta(db, ws.id, {
      lastRunAt: ranAt,
      ...(lastHolidayError ? { lastHolidayError } : {}),
      ...(taxFetchedResult && !taxFetchedResult.ok ? { lastTaxError: taxFetchedResult.error } : {}),
      ...(taxFetchedResult?.ok ? { lastTaxFetchedYear: taxFetchedResult.data.year } : {}),
      ...(lastFxError ? { lastFxError } : {}),
    });

    const rec = reconcileWorkspaceManualUpdateReminders(db, ws.id, { today });
    remindersCreated += rec.created;
    remindersResolved += rec.resolved;
  }

  return {
    workspaces: wsRows.length,
    holidaysSyncedYears,
    taxUpdatedOccurrences,
    fxUpdated,
    remindersCreated,
    remindersResolved,
  };
}
