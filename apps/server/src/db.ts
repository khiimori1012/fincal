import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import {
  ALL_REGION_PROFILES,
  ALL_SYSTEM_TAX_PACK_RULE_CODES,
  applyEnterpriseTaxProfileToPack,
  buildHolidayMap,
  buildRegionTaxPack,
  buildRemindersForPreset,
  buildTianjin2027DraftPack,
  DEFAULT_CN_HOLIDAYS,
  DEFAULT_FX_BENCHMARKS,
  DEFAULT_NOTE_REMINDERS,
  generateFinanceTemplateOccurrences,
  generateFxRebateOccurrences,
  generateMultiFxBenchmarkOccurrences,
  generateOccurrencesFromPack,
  generateRecurringStatsOccurrences,
  getHolidayMapForRegion,
  normalizeFxDisplayConfig,
  ONBOARDING_FINANCE_TEMPLATE_CODES,
  shanghaiNowParts,
  shanghaiTodayYmd,
  TIANJIN_2026_TAX_PACK,
  type FxBenchmarkConfig,
  type FxDisplayConfig,
  type FxRatesData,
  type HolidayEntry,
  type OnboardingFinanceTemplates,
  type OnboardingProfile,
  type PastPeriodHandling,
  type ReminderPreset,
  type TaxpayerType,
} from '@cc/core';
import { hashPassword, randomId, randomSecretToken } from './auth.js';
import { isDemoModeEnabled } from './security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type DB = Database.Database;

const AUTO_FX_BENCHMARK_RULE_CODES = new Set([
  'fx_rebate_monthly',
  'fx_cfets_first_workday',
  'fx_cfets_first_calendar_day',
  'fx_customs_third_wednesday',
  'fx_safe_month_end_usd',
  'fx_boc_custom_day',
]);

export function isAutoFxBenchmarkRuleCode(ruleCode: string): boolean {
  return AUTO_FX_BENCHMARK_RULE_CODES.has(ruleCode);
}

function getShanghaiTodayYmd(): string {
  return shanghaiTodayYmd();
}

export function resolveDatabasePath(dbPath?: string): string {
  if (dbPath) return dbPath;
  const envPath = (process.env.DB_PATH ?? '').trim();
  if (envPath) return envPath;
  return path.resolve(__dirname, '../../../data/compliance.db');
}

export function initDatabase(dbPath?: string, opts?: { seedDemo?: boolean }): DB {
  const resolved = resolveDatabasePath(dbPath);

  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }

  const db = new Database(resolved);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  createSchema(db);
  runMigrations(db);
  seedIfEmpty(db, opts);
  return db;
}

export interface DatabaseBackupResult {
  skipped: boolean;
  filePath?: string;
  fileName?: string;
  sizeBytes?: number;
  prunedCount: number;
  backedUpAt: string;
}

export async function runOnlineDatabaseBackup(
  db: DB,
  opts?: {
    backupDir?: string;
    retentionDays?: number;
    now?: Date;
  }
): Promise<DatabaseBackupResult> {
  const nowDate = opts?.now ?? new Date();
  const backedUpAt = nowDate.toISOString();
  const dbFile = db.name;
  if (!dbFile || dbFile === ':memory:') {
    return { skipped: true, prunedCount: 0, backedUpAt };
  }

  const backupDir =
    opts?.backupDir?.trim() ||
    process.env.BACKUP_DIR?.trim() ||
    path.join(path.dirname(dbFile), 'backups');
  const retentionRaw = opts?.retentionDays ?? Number(process.env.BACKUP_RETENTION_DAYS || 30);
  const retentionDays = Number.isFinite(retentionRaw) && retentionRaw > 0 ? retentionRaw : 30;

  fs.mkdirSync(backupDir, { recursive: true });
  const parts = shanghaiNowParts(nowDate);
  const stamp = parts.datetime.replace(/[-:]/g, '').replace(' ', '-');
  const fileName = `compliance-${stamp}.db`;
  const filePath = path.join(backupDir, fileName);

  await db.backup(filePath);
  const stat = fs.statSync(filePath);

  db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('last_backup_at', ?)").run(
    backedUpAt
  );

  // Prune old rolling backups beyond retentionDays
  let prunedCount = 0;
  const cutoffMs = nowDate.getTime() - retentionDays * 24 * 60 * 60 * 1000;
  const entries = fs.readdirSync(backupDir);
  for (const name of entries) {
    if (!/^compliance-\d{8}-\d{6}\.db$/.test(name)) continue;
    if (name === fileName) continue;
    const full = path.join(backupDir, name);
    try {
      const s = fs.statSync(full);
      if (s.isFile() && s.mtimeMs < cutoffMs) {
        fs.unlinkSync(full);
        prunedCount += 1;
      }
    } catch {
      // ignore single file prune error
    }
  }

  return {
    skipped: false,
    filePath,
    fileName,
    sizeBytes: stat.size,
    prunedCount,
    backedUpAt,
  };
}

function runMigrations(db: DB): void {
  const cols = db.prepare('PRAGMA table_info(workspaces)').all() as Array<{ name: string }>;
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('region_name')) {
    db.exec("ALTER TABLE workspaces ADD COLUMN region_name TEXT NOT NULL DEFAULT '天津市'");
  }
  if (!names.has('onboarding_completed')) {
    db.exec('ALTER TABLE workspaces ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 1');
  }
  if (!names.has('fx_benchmarks_json')) {
    db.exec("ALTER TABLE workspaces ADD COLUMN fx_benchmarks_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!names.has('fx_display_json')) {
    db.exec("ALTER TABLE workspaces ADD COLUMN fx_display_json TEXT NOT NULL DEFAULT '{}'");
  }
  if (!names.has('onboarding_profile_json')) {
    db.exec("ALTER TABLE workspaces ADD COLUMN onboarding_profile_json TEXT NOT NULL DEFAULT '{}'");
  }

  const occCols = db.prepare('PRAGMA table_info(item_occurrences)').all() as Array<{ name: string }>;
  const occColNames = new Set(occCols.map((c) => c.name));
  if (!occColNames.has('notify_enabled')) {
    db.exec('ALTER TABLE item_occurrences ADD COLUMN notify_enabled INTEGER NOT NULL DEFAULT 1');
  }
  if (!occColNames.has('notify_channels_json')) {
    db.exec("ALTER TABLE item_occurrences ADD COLUMN notify_channels_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!occColNames.has('manual_override')) {
    db.exec('ALTER TABLE item_occurrences ADD COLUMN manual_override INTEGER NOT NULL DEFAULT 0');
  }
  if (!occColNames.has('manual_override_reason')) {
    db.exec("ALTER TABLE item_occurrences ADD COLUMN manual_override_reason TEXT NOT NULL DEFAULT ''");
  }
  if (!occColNames.has('manual_override_at')) {
    db.exec("ALTER TABLE item_occurrences ADD COLUMN manual_override_at TEXT NOT NULL DEFAULT ''");
  }
  if (!occColNames.has('manual_override_by')) {
    db.exec("ALTER TABLE item_occurrences ADD COLUMN manual_override_by TEXT NOT NULL DEFAULT ''");
  }
  if (!occColNames.has('official_deadline_date')) {
    db.exec("ALTER TABLE item_occurrences ADD COLUMN official_deadline_date TEXT NOT NULL DEFAULT ''");
  }

  const itemCols = db.prepare('PRAGMA table_info(calendar_items)').all() as Array<{ name: string }>;
  const itemColNames = new Set(itemCols.map((c) => c.name));
  if (!itemColNames.has('manual_override')) {
    db.exec('ALTER TABLE calendar_items ADD COLUMN manual_override INTEGER NOT NULL DEFAULT 0');
  }
  if (!itemColNames.has('updated_at')) {
    db.exec("ALTER TABLE calendar_items ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''");
  }

  // Migrate legacy social security occurrences from 'tax' to dedicated 'social_security' track
  db.exec(
    "UPDATE item_occurrences SET category = 'social_security' WHERE rule_code = 'tj_social_security' AND category = 'tax'"
  );
}

export function parseWorkspaceFxBenchmarks(raw: unknown): FxBenchmarkConfig[] {
  if (typeof raw === 'string' && raw.trim() && raw.trim() !== '[]') {
    try {
      const parsed = JSON.parse(raw) as FxBenchmarkConfig[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {
      // fall through
    }
  }
  return DEFAULT_FX_BENCHMARKS.map((b) => ({ ...b }));
}

export function parseWorkspaceFxDisplay(raw: unknown): FxDisplayConfig {
  if (typeof raw === 'string' && raw.trim() && raw.trim() !== '{}') {
    try {
      return normalizeFxDisplayConfig(JSON.parse(raw));
    } catch {
      // fall through
    }
  }
  return normalizeFxDisplayConfig(null);
}

export function parseWorkspaceOnboardingProfile(raw: unknown): OnboardingProfile | null {
  if (typeof raw === 'string' && raw.trim() && raw.trim() !== '{}') {
    try {
      const parsed = JSON.parse(raw) as OnboardingProfile;
      if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
        return parsed;
      }
    } catch {
      // fall through
    }
  }
  return null;
}

export function syncWorkspaceFxOccurrences(
  db: DB,
  workspaceId: string,
  ownerUserId: string,
  benchmarks: FxBenchmarkConfig[],
  years: number[] = [2026, 2027],
  todayOrOpts?:
    | string
    | {
        today?: string;
        startMonth?: string;
        pastPeriodHandling?: PastPeriodHandling;
      }
): { added: number; removed: number; archivedHistoryCount: number } {
  const now = new Date().toISOString();
  const opts = typeof todayOrOpts === 'string' ? { today: todayOrOpts } : (todayOrOpts ?? {});
  const todayYmd = opts.today || getShanghaiTodayYmd();
  const holidays = loadHolidayEntries(db);
  const holidayMap = buildHolidayMap(holidays.length > 0 ? holidays : DEFAULT_CN_HOLIDAYS);
  const validStartMonth =
    opts.startMonth && /^\d{4}-\d{2}$/.test(opts.startMonth) ? opts.startMonth : '';
  const pastHandling: PastPeriodHandling =
    opts.pastPeriodHandling ?? (validStartMonth ? 'skip' : 'mark_filed');

  const rawDrafts = years.flatMap((y) =>
    generateMultiFxBenchmarkOccurrences(y, benchmarks, holidayMap)
  );
  const drafts =
    validStartMonth && pastHandling === 'skip'
      ? rawDrafts.filter((d) => d.periodKey >= validStartMonth)
      : rawDrafts;
  const desiredKeys = new Set(drafts.map((d) => `${d.periodKey}::${d.ruleCode}`));

  let added = 0;
  let removed = 0;
  let archivedHistoryCount = 0;

  const tx = db.transaction(() => {
    const existingPending = db
      .prepare(
        `SELECT id, period_key, rule_code, COALESCE(manual_override, 0) as manual_override FROM item_occurrences
         WHERE workspace_id = ? AND category = 'fx_rebate' AND status = 'pending'`
      )
      .all(workspaceId) as Array<{
      id: string;
      period_key: string;
      rule_code: string;
      manual_override: number;
    }>;

    for (const row of existingPending) {
      if (row.manual_override === 1 || row.rule_code === 'custom_manual') continue;
      if (!desiredKeys.has(`${row.period_key}::${row.rule_code}`)) {
        db.prepare('DELETE FROM item_occurrences WHERE id = ?').run(row.id);
        removed += 1;
      }
    }

    const ins = db.prepare(
      `INSERT INTO item_occurrences (
        id, workspace_id, item_id, rule_code, period_key, category, title, description,
        start_date, deadline_date, require_dual_review, status,
        preparer_id, reviewer_id, filed_by_id, filed_at, receipt_no, reminders_json, note, created_at, updated_at
      ) VALUES (?, ?, '', ?, ?, 'fx_rebate', ?, ?, ?, ?, 0, ?, ?, '', ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const d of drafts) {
      const isBeforeStart = Boolean(validStartMonth) && d.periodKey < validStartMonth;
      const isPastDeadline = d.deadlineDate < todayYmd;
      const isHistoricalArchive =
        pastHandling !== 'keep_pending' &&
        ((isBeforeStart && pastHandling === 'mark_filed') || isPastDeadline);
      const exists = db
        .prepare(
          `SELECT id, status, COALESCE(manual_override, 0) as manual_override FROM item_occurrences
           WHERE workspace_id = ? AND period_key = ? AND rule_code = ? LIMIT 1`
        )
        .get(workspaceId, d.periodKey, d.ruleCode) as
        | { id: string; status: string; manual_override: number }
        | undefined;
      if (exists) {
        if (exists.status === 'pending' && exists.manual_override !== 1) {
          if (isHistoricalArchive) {
            db.prepare(
              `UPDATE item_occurrences
               SET start_date = ?, deadline_date = ?, title = ?, description = ?,
                   status = 'filed', filed_by_id = 'system', filed_at = ?, receipt_no = ?,
                   note = ?, updated_at = ?
               WHERE id = ?`
            ).run(
              d.startDate,
              d.deadlineDate,
              d.title,
              d.description,
              now,
              isBeforeStart ? 'HIST-INIT' : '',
              isBeforeStart
                ? '初始化时已自动标记为启用前历史期次'
                : '历史已过期期次（生成时已过基准日，自动归档为历史记录）',
              now,
              exists.id
            );
            archivedHistoryCount += 1;
          } else {
            db.prepare(
              `UPDATE item_occurrences SET start_date = ?, deadline_date = ?, title = ?, description = ?, updated_at = ? WHERE id = ?`
            ).run(d.startDate, d.deadlineDate, d.title, d.description, now, exists.id);
          }
        }
        continue;
      }
      ins.run(
        randomId('occ'),
        workspaceId,
        d.ruleCode,
        d.periodKey,
        d.title,
        d.description,
        d.startDate,
        d.deadlineDate,
        isHistoricalArchive ? 'filed' : 'pending',
        ownerUserId,
        isHistoricalArchive ? 'system' : '',
        isHistoricalArchive ? now : '',
        isBeforeStart && isHistoricalArchive ? 'HIST-INIT' : '',
        JSON.stringify(d.reminders),
        isHistoricalArchive
          ? isBeforeStart
            ? '初始化时已自动标记为启用前历史期次'
            : '历史已过期期次（生成时已过基准日，自动归档为历史记录）'
          : '',
        now,
        now
      );
      if (isHistoricalArchive) archivedHistoryCount += 1;
      else added += 1;
    }
  });
  tx();

  return { added, removed, archivedHistoryCount };
}

export const SUPPORTED_REGIONS = ALL_REGION_PROFILES;

const SYSTEM_TAX_PACK_RULE_CODES = ALL_SYSTEM_TAX_PACK_RULE_CODES;

export function populateWorkspaceForRegion(
  db: DB,
  opts: {
    workspaceId: string;
    ownerUserId: string;
    defaultReviewerId?: string;
    regionCode: string;
    regionName: string;
    fxPolicy: 'first_workday' | 'first_calendar_day' | 'custom_day';
    fxCustomDay: number;
    includeStats?: boolean;
    statsTitle?: string;
    statsFrequency?: 'monthly' | 'quarterly';
    statsStartDay?: number;
    statsDeadlineDay?: number;
    includeFx?: boolean;
    skipLegacyFx?: boolean;
    reminderPreset?: ReminderPreset;
    reminderTime?: string;
    startMonth?: string;
    pastPeriodHandling?: PastPeriodHandling;
    pruneDisabledTracks?: boolean;
    taxpayerType?: TaxpayerType;
    includeSocialSecurity?: boolean;
    includePropertyTax?: boolean;
    includeDisabilityFund?: boolean;
    financeTemplates?: OnboardingFinanceTemplates;
    years?: number[];
    today?: string;
  }
): {
  generatedCount: number;
  archivedHistoryCount: number;
  years: number[];
  packStatuses: Array<{ year: number; status: string; regionName: string }>;
} {
  const now = new Date().toISOString();
  const todayYmd = opts.today || getShanghaiTodayYmd();
  const holidays = loadHolidayEntries(db);
  const holidayMap = getHolidayMapForRegion(opts.regionCode, holidays);
  const preset: ReminderPreset = opts.reminderPreset || 'escalating';
  const remTime = /^\d{2}:\d{2}$/.test(opts.reminderTime || '') ? opts.reminderTime! : '09:00';
  const validStartMonth =
    opts.startMonth && /^\d{4}-\d{2}$/.test(opts.startMonth) ? opts.startMonth : '';
  const pastHandling: PastPeriodHandling =
    opts.pastPeriodHandling ?? (validStartMonth ? 'skip' : 'mark_filed');

  const years =
    opts.years && opts.years.length > 0
      ? opts.years
      : validStartMonth
        ? [Number(validStartMonth.slice(0, 4)), Number(validStartMonth.slice(0, 4)) + 1]
        : [2026, 2027];

  const packs = years.map((y) =>
    applyEnterpriseTaxProfileToPack(buildRegionTaxPack(opts.regionCode, y, holidayMap), {
      taxpayerType: opts.taxpayerType,
      includeSocialSecurity: opts.includeSocialSecurity,
      includePropertyTax: opts.includePropertyTax,
      includeDisabilityFund: opts.includeDisabilityFund,
    })
  );

  const statsTitle = (opts.statsTitle || '统计联网直报（一套表月报）').trim();
  const statsFreq = opts.statsFrequency || 'monthly';
  const statsStart = Math.min(28, Math.max(1, opts.statsStartDay || 1));
  const statsEnd = Math.min(31, Math.max(statsStart, opts.statsDeadlineDay || 7));

  let generatedCount = 0;
  let archivedHistoryCount = 0;

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM rule_packs WHERE workspace_id = ?').run(opts.workspaceId);

    const taxCodePlaceholders = SYSTEM_TAX_PACK_RULE_CODES.map(() => '?').join(', ');
    db.prepare(
      `DELETE FROM item_occurrences
       WHERE workspace_id = ? AND status = 'pending'
         AND COALESCE(manual_override, 0) = 0
         AND rule_code IN (${taxCodePlaceholders})`
    ).run(opts.workspaceId, ...SYSTEM_TAX_PACK_RULE_CODES);

    if (opts.includeStats !== false || opts.pruneDisabledTracks) {
      db.prepare(
        "DELETE FROM calendar_items WHERE workspace_id = ? AND rule_code = 'stats_monthly_trade' AND COALESCE(manual_override, 0) = 0"
      ).run(opts.workspaceId);
      db.prepare(
        "DELETE FROM item_occurrences WHERE workspace_id = ? AND category = 'stats' AND status = 'pending' AND COALESCE(manual_override, 0) = 0 AND rule_code = 'stats_monthly_trade'"
      ).run(opts.workspaceId);
    }

    if ((opts.includeFx !== false && !opts.skipLegacyFx) || (opts.pruneDisabledTracks && opts.includeFx === false)) {
      db.prepare(
        "DELETE FROM item_occurrences WHERE workspace_id = ? AND category = 'fx_rebate' AND status = 'pending' AND COALESCE(manual_override, 0) = 0 AND rule_code != 'custom_manual' AND rule_code != 'custom_note'"
      ).run(opts.workspaceId);
    }

    if (opts.pruneDisabledTracks || opts.financeTemplates) {
      const tplPlaceholders = ONBOARDING_FINANCE_TEMPLATE_CODES.map(() => '?').join(', ');
      db.prepare(
        `DELETE FROM item_occurrences
         WHERE workspace_id = ? AND status = 'pending'
           AND COALESCE(manual_override, 0) = 0
           AND rule_code IN (${tplPlaceholders})`
      ).run(opts.workspaceId, ...ONBOARDING_FINANCE_TEMPLATE_CODES);
    }

    const insertPack = db.prepare(
      `INSERT INTO rule_packs
       (id, workspace_id, pack_id, region_code, region_name, category, year, status, source_name, source_url, verified_at, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const pack of packs) {
      const isVerified = pack.status === 'verified_official';
      insertPack.run(
        randomId('rp'),
        opts.workspaceId,
        pack.packId,
        pack.regionCode,
        pack.regionName,
        pack.category,
        pack.year,
        pack.status,
        pack.sourceName,
        pack.sourceUrl ?? '',
        isVerified ? (pack.verifiedAt ?? '') : '',
        JSON.stringify(pack),
        now
      );
    }

    if (opts.includeStats !== false) {
      const existingStatsRule = db
        .prepare(
          "SELECT id FROM calendar_items WHERE workspace_id = ? AND rule_code = 'stats_monthly_trade' LIMIT 1"
        )
        .get(opts.workspaceId);
      if (!existingStatsRule) {
        db.prepare(
          `INSERT INTO calendar_items
           (id, workspace_id, category, rule_code, title, description, recurrence_json, require_dual_review, default_preparer_id, default_reviewer_id, reminder_rules_json, is_active, created_at)
           VALUES (?, ?, 'stats', 'stats_monthly_trade', ?, ?, ?, 1, ?, ?, ?, 1, ?)`
        ).run(
          randomId('item'),
          opts.workspaceId,
          statsTitle,
          `每期 ${statsStart} 日至 ${statsEnd} 日（遇休假日自动顺延）`,
          JSON.stringify({ frequency: statsFreq, windowStartDay: statsStart, deadlineDay: statsEnd, rolloverPolicy: 'next_workday' }),
          opts.ownerUserId,
          opts.defaultReviewerId || '',
          JSON.stringify(buildRemindersForPreset('stats', preset, remTime)),
          now
        );
      }
    }

    const drafts = [
      ...packs.flatMap((pack) => generateOccurrencesFromPack(pack, holidayMap)),
      ...(opts.includeStats !== false
        ? years.flatMap((y) =>
            generateRecurringStatsOccurrences(
              y,
              {
                ruleCode: 'stats_monthly_trade',
                title: statsTitle,
                description: `${y} 年度每期 ${statsStart} 日至 ${statsEnd} 日完成统计报送（遇节假日自动顺延）。`,
                frequency: statsFreq,
                windowStartDay: statsStart,
                deadlineDay: statsEnd,
                rolloverPolicy: 'next_workday',
                requireDualReview: true,
              },
              holidayMap
            )
          )
        : []),
      ...(opts.includeFx !== false && !opts.skipLegacyFx
        ? years.flatMap((y) =>
            generateFxRebateOccurrences(y, opts.fxPolicy, opts.fxCustomDay, holidayMap)
          )
        : []),
      ...(opts.financeTemplates
        ? years.flatMap((y) =>
            generateFinanceTemplateOccurrences(y, opts.financeTemplates, holidayMap)
          )
        : []),
    ];

    const insertOcc = db.prepare(
      `INSERT INTO item_occurrences (
        id, workspace_id, item_id, rule_code, period_key, category, title, description,
        start_date, deadline_date, require_dual_review, status,
        preparer_id, reviewer_id, filed_by_id, filed_at, receipt_no, reminders_json, note,
        is_rollover_extended, rollover_reason, created_at, updated_at
      ) VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const d of drafts) {
      const isBeforeStart = Boolean(validStartMonth) && d.periodKey < validStartMonth;
      if (isBeforeStart && pastHandling === 'skip') {
        continue;
      }

      const exists = db
        .prepare(
          'SELECT id FROM item_occurrences WHERE workspace_id = ? AND period_key = ? AND rule_code = ? LIMIT 1'
        )
        .get(opts.workspaceId, d.periodKey, d.ruleCode);
      if (exists) continue;

      const isPastDeadline = d.deadlineDate < todayYmd;
      const isHistoricalArchive =
        pastHandling !== 'keep_pending' &&
        ((isBeforeStart && pastHandling === 'mark_filed') || isPastDeadline);
      const finalReminders = buildRemindersForPreset(d.category, preset, remTime);
      insertOcc.run(
        randomId('occ'),
        opts.workspaceId,
        d.ruleCode,
        d.periodKey,
        d.category,
        d.title,
        d.description,
        d.startDate,
        d.deadlineDate,
        d.requireDualReview ? 1 : 0,
        isHistoricalArchive ? 'filed' : 'pending',
        opts.ownerUserId,
        d.requireDualReview ? (opts.defaultReviewerId || '') : '',
        isHistoricalArchive ? 'system' : '',
        isHistoricalArchive ? now : '',
        isBeforeStart && isHistoricalArchive ? 'HIST-INIT' : '',
        JSON.stringify(finalReminders),
        isHistoricalArchive
          ? isBeforeStart
            ? '初始化时已自动标记为启用前历史期次'
            : '历史已过期期次（初始化时已过截止日，自动归档为历史记录）'
          : '',
        d.isRolloverExtended ? 1 : 0,
        d.rolloverReason ?? '',
        now,
        now
      );
      if (isHistoricalArchive) archivedHistoryCount += 1;
      else generatedCount += 1;
    }
  });

  tx();
  return {
    generatedCount,
    archivedHistoryCount,
    years,
    packStatuses: packs.map((p) => ({ year: p.year, status: p.status, regionName: p.regionName })),
  };
}

function createSchema(db: DB): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      wxpusher_uid TEXT DEFAULT '',
      ics_token TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      region_code TEXT NOT NULL DEFAULT 'CN-120000',
      region_name TEXT NOT NULL DEFAULT '天津市',
      allow_solo_mode INTEGER NOT NULL DEFAULT 0,
      fx_policy TEXT NOT NULL DEFAULT 'first_workday',
      fx_custom_day INTEGER NOT NULL DEFAULT 1,
      fx_benchmarks_json TEXT NOT NULL DEFAULT '[]',
      fx_display_json TEXT NOT NULL DEFAULT '{}',
      onboarding_profile_json TEXT NOT NULL DEFAULT '{}',
      onboarding_completed INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspace_members (
      workspace_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (workspace_id, user_id),
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS holidays (
      date TEXT PRIMARY KEY,
      year INTEGER NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rule_packs (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      pack_id TEXT NOT NULL,
      region_code TEXT NOT NULL,
      region_name TEXT NOT NULL,
      category TEXT NOT NULL,
      year INTEGER NOT NULL,
      status TEXT NOT NULL,
      source_name TEXT NOT NULL,
      source_url TEXT DEFAULT '',
      verified_at TEXT DEFAULT '',
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS calendar_items (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      category TEXT NOT NULL,
      rule_code TEXT DEFAULT '',
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      recurrence_json TEXT DEFAULT '{}',
      require_dual_review INTEGER NOT NULL DEFAULT 1,
      default_preparer_id TEXT DEFAULT '',
      default_reviewer_id TEXT DEFAULT '',
      reminder_rules_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      manual_override INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS item_occurrences (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      item_id TEXT DEFAULT '',
      rule_code TEXT DEFAULT '',
      period_key TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      start_date TEXT NOT NULL,
      deadline_date TEXT NOT NULL,
      require_dual_review INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'pending',
      preparer_id TEXT DEFAULT '',
      preparer_checked_at TEXT DEFAULT '',
      reviewer_id TEXT DEFAULT '',
      reviewer_approved_at TEXT DEFAULT '',
      filed_by_id TEXT DEFAULT '',
      filed_at TEXT DEFAULT '',
      receipt_no TEXT DEFAULT '',
      fx_rates_json TEXT DEFAULT '',
      reminders_json TEXT NOT NULL DEFAULT '[]',
      notify_enabled INTEGER NOT NULL DEFAULT 1,
      notify_channels_json TEXT NOT NULL DEFAULT '[]',
      note TEXT DEFAULT '',
      is_rollover_extended INTEGER NOT NULL DEFAULT 0,
      rollover_reason TEXT DEFAULT '',
      manual_override INTEGER NOT NULL DEFAULT 0,
      manual_override_reason TEXT NOT NULL DEFAULT '',
      manual_override_at TEXT NOT NULL DEFAULT '',
      manual_override_by TEXT NOT NULL DEFAULT '',
      official_deadline_date TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_occ_ws_period ON item_occurrences(workspace_id, period_key);
    CREATE INDEX IF NOT EXISTS idx_occ_ws_deadline ON item_occurrences(workspace_id, deadline_date);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      occurrence_id TEXT DEFAULT '',
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      before_json TEXT DEFAULT '{}',
      after_json TEXT DEFAULT '{}',
      comment TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_audit_ws_occ ON audit_logs(workspace_id, occurrence_id);

    CREATE TABLE IF NOT EXISTS notification_channels (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      channel_type TEXT NOT NULL,
      config_json TEXT NOT NULL DEFAULT '{}',
      is_enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(workspace_id, user_id, channel_type),
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notification_logs (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      occurrence_id TEXT DEFAULT '',
      user_id TEXT DEFAULT '',
      trigger_key TEXT UNIQUE NOT NULL,
      channel TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL,
      error_msg TEXT DEFAULT '',
      sent_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS change_requests (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      requester_id TEXT NOT NULL,
      requester_name TEXT NOT NULL,
      requester_role TEXT NOT NULL,
      change_type TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT DEFAULT '',
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      reviewer_id TEXT DEFAULT '',
      reviewer_name TEXT DEFAULT '',
      review_comment TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      reviewed_at TEXT DEFAULT '',
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_cr_ws_status ON change_requests(workspace_id, status);

    CREATE TABLE IF NOT EXISTS feedback_submissions (
      id TEXT PRIMARY KEY,
      workspace_id TEXT DEFAULT '',
      workspace_name TEXT DEFAULT '',
      user_id TEXT DEFAULT '',
      user_name TEXT DEFAULT '',
      user_email TEXT DEFAULT '',
      category TEXT NOT NULL DEFAULT 'feature',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      contact_email TEXT DEFAULT '',
      page_context TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      recipient_email TEXT DEFAULT '',
      delivery_status TEXT NOT NULL DEFAULT 'unconfigured',
      delivery_error TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_feedback_created_at ON feedback_submissions(created_at DESC);
  `);
}

export function getOrCreateSessionSecret(db: DB): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const row = db
    .prepare("SELECT value FROM app_meta WHERE key = 'session_secret'")
    .get() as { value: string } | undefined;
  if (row) return row.value;
  const secret = crypto.randomBytes(32).toString('hex');
  db.prepare("INSERT INTO app_meta (key, value) VALUES ('session_secret', ?)").run(secret);
  return secret;
}

export function loadHolidayEntries(db: DB): HolidayEntry[] {
  return db
    .prepare('SELECT date, year, name, type FROM holidays ORDER BY date ASC')
    .all() as HolidayEntry[];
}

function seedIfEmpty(db: DB, opts?: { seedDemo?: boolean }): void {
  // Always ensure built-in China statutory holidays exist on an empty holidays table
  const holidayCount = (db.prepare('SELECT COUNT(*) as c FROM holidays').get() as { c: number }).c;
  if (holidayCount === 0) {
    const insertHoliday = db.prepare(
      'INSERT OR REPLACE INTO holidays (date, year, name, type) VALUES (?, ?, ?, ?)'
    );
    const seedHolidaysTx = db.transaction(() => {
      for (const h of DEFAULT_CN_HOLIDAYS) {
        insertHoliday.run(h.date, h.year, h.name, h.type);
      }
    });
    seedHolidaysTx();
  }

  // Never seed demo accounts/workspace when DEMO_MODE=false (production)
  const shouldSeedDemo = opts?.seedDemo !== undefined ? opts.seedDemo : isDemoModeEnabled();
  if (!shouldSeedDemo) return;

  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (userCount > 0) return;

  const now = '2026-12-10T09:00:00+08:00';

  const insertHoliday = db.prepare(
    'INSERT OR REPLACE INTO holidays (date, year, name, type) VALUES (?, ?, ?, ?)'
  );
  const seedTx = db.transaction(() => {
    for (const h of DEFAULT_CN_HOLIDAYS) {
      insertHoliday.run(h.date, h.year, h.name, h.type);
    }

    const demoPass = hashPassword('demo123456');
    const linId = 'u_lin_demo';
    const wangId = 'u_wang_demo';

    db.prepare(
      'INSERT INTO users (id, email, password_hash, name, wxpusher_uid, ics_token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(linId, 'lin@trade-demo.example.com', demoPass, '林会计', '', randomSecretToken('ics'), now);
    db.prepare(
      'INSERT INTO users (id, email, password_hash, name, wxpusher_uid, ics_token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(wangId, 'wang@trade-demo.example.com', demoPass, '王经理', '', randomSecretToken('ics'), now);

    const wsId = 'ws_tj_trade_demo';
    db.prepare(
      'INSERT INTO workspaces (id, name, region_code, region_name, allow_solo_mode, fx_policy, fx_custom_day, onboarding_completed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(wsId, '天津外贸示范空间', 'CN-120000', '天津市', 0, 'first_workday', 1, 1, now);

    db.prepare(
      'INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?)'
    ).run(wsId, linId, 'preparer', now);
    db.prepare(
      'INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?)'
    ).run(wsId, wangId, 'admin', now);

    const holidayMap = buildHolidayMap(DEFAULT_CN_HOLIDAYS);
    const pack2026 = TIANJIN_2026_TAX_PACK;
    const pack2027 = buildTianjin2027DraftPack(holidayMap);

    const insertPack = db.prepare(
      `INSERT INTO rule_packs
       (id, workspace_id, pack_id, region_code, region_name, category, year, status, source_name, source_url, verified_at, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertPack.run(
      randomId('rp'),
      wsId,
      pack2026.packId,
      pack2026.regionCode,
      pack2026.regionName,
      pack2026.category,
      pack2026.year,
      pack2026.status,
      pack2026.sourceName,
      pack2026.sourceUrl ?? '',
      pack2026.verifiedAt ?? '',
      JSON.stringify(pack2026),
      now
    );
    insertPack.run(
      randomId('rp'),
      wsId,
      pack2027.packId,
      pack2027.regionCode,
      pack2027.regionName,
      pack2027.category,
      pack2027.year,
      pack2027.status,
      pack2027.sourceName,
      pack2027.sourceUrl ?? '',
      '',
      JSON.stringify(pack2027),
      now
    );

    // Custom recurring stats rules stored in calendar_items
    const insertItem = db.prepare(
      `INSERT INTO calendar_items
       (id, workspace_id, category, rule_code, title, description, recurrence_json, require_dual_review, default_preparer_id, default_reviewer_id, reminder_rules_json, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    );
    insertItem.run(
      'item_stats_monthly',
      wsId,
      'stats',
      'stats_monthly_trade',
      '统计联网直报（外贸一套表月报）',
      '每月 1 日至 7 日报送统计局联网直报平台，遇法定节假日顺延至下一工作日。',
      JSON.stringify({ frequency: 'monthly', windowStartDay: 1, deadlineDay: 7, rolloverPolicy: 'next_workday' }),
      1,
      linId,
      wangId,
      JSON.stringify([
        { type: 'calendar_days_before', offset: 5, time: '09:00', level: 'info', label: '统计月报窗口开启预警' },
        { type: 'workdays_before', offset: 1, time: '09:00', level: 'warning', label: '统计截止前 1 工作日提醒' },
        { type: 'on_deadline', offset: 0, time: '09:00', level: 'urgent', label: '统计截止日当天催办' },
      ]),
      now
    );

    const sampleFx2026: Record<string, { usd: string; eur: string; jpy: string }> = {
      '2026-01': { usd: '7.1890', eur: '7.4620', jpy: '4.5910' },
      '2026-02': { usd: '7.1765', eur: '7.4890', jpy: '4.6340' },
      '2026-03': { usd: '7.1698', eur: '7.5230', jpy: '4.6610' },
      '2026-04': { usd: '7.1740', eur: '7.5410', jpy: '4.6520' },
      '2026-05': { usd: '7.1620', eur: '7.5820', jpy: '4.6780' },
      '2026-06': { usd: '7.1585', eur: '7.6010', jpy: '4.6950' },
      '2026-07': { usd: '7.1490', eur: '7.6190', jpy: '4.7120' },
      '2026-08': { usd: '7.1415', eur: '7.6450', jpy: '4.7260' },
      '2026-09': { usd: '7.1340', eur: '7.6720', jpy: '4.7080' },
      '2026-10': { usd: '7.1260', eur: '7.6890', jpy: '4.6940' },
      '2026-11': { usd: '7.1680', eur: '7.5940', jpy: '4.6710' },
      '2026-12': { usd: '7.1842', eur: '7.5610', jpy: '4.6820' },
    };

    const drafts = [
      ...generateOccurrencesFromPack(pack2026, holidayMap),
      ...generateRecurringStatsOccurrences(
        2026,
        {
          ruleCode: 'stats_monthly_trade',
          title: '统计联网直报（外贸一套表月报）',
          description: '每月 1 日至 7 日完成统计局一套表月度数据报送（遇休假日自动顺延）。',
          frequency: 'monthly',
          windowStartDay: 1,
          deadlineDay: 7,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
        },
        holidayMap
      ),
      ...generateFxRebateOccurrences(2026, 'first_workday', 1, holidayMap),
      // 2027 predicted draft occurrences so cross-year works right out of the box
      ...generateOccurrencesFromPack(pack2027, holidayMap),
      ...generateRecurringStatsOccurrences(
        2027,
        {
          ruleCode: 'stats_monthly_trade',
          title: '统计联网直报（外贸一套表月报）',
          description: '2027 年度每月 1 日至 7 日（遇节假日自动顺延）。',
          frequency: 'monthly',
          windowStartDay: 1,
          deadlineDay: 7,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
        },
        holidayMap
      ),
      ...generateFxRebateOccurrences(2027, 'first_workday', 1, holidayMap),
    ];

    const insertOcc = db.prepare(
      `INSERT INTO item_occurrences (
        id, workspace_id, item_id, rule_code, period_key, category, title, description,
        start_date, deadline_date, require_dual_review, status,
        preparer_id, preparer_checked_at, reviewer_id, reviewer_approved_at,
        filed_by_id, filed_at, receipt_no, fx_rates_json, reminders_json, note,
        is_rollover_extended, rollover_reason, created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?
      )`
    );

    const insertAudit = db.prepare(
      `INSERT INTO audit_logs
       (id, workspace_id, occurrence_id, actor_id, actor_name, actor_role, action, before_json, after_json, comment, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const d of drafts) {
      const occId = randomId('occ');
      let status = 'pending';
      let prepId = linId;
      let prepAt = '';
      let revId = wangId;
      let revAt = '';
      let filedBy = '';
      let filedAt = '';
      let receipt = '';
      let fxJson = '';

      if (d.category === 'fx_rebate' && sampleFx2026[d.periodKey]) {
        const rates = sampleFx2026[d.periodKey];
        const fxObj: FxRatesData = {
          baseDate: d.deadlineDate,
          quoteUnit: 'CNY',
          usd: rates.usd,
          eur: rates.eur,
          jpy: rates.jpy,
          source: 'demo_seed',
          fetchedAt: `${d.deadlineDate}T09:20:00+08:00`,
          notes: '演示初始占位汇率，联网后自动替换为中国外汇交易中心官方中间价',
        };
        fxJson = JSON.stringify(fxObj);
      }

      // Past periods in 2026 (Jan..Nov) are realistically filed on time with maker-checker trail
      if (d.periodKey < '2026-12') {
        status = 'filed';
        prepAt = `${d.startDate.slice(0, 7)}-06T10:30:00+08:00`;
        revAt = `${d.startDate.slice(0, 7)}-06T15:10:00+08:00`;
        filedBy = linId;
        filedAt = `${d.deadlineDate}T11:00:00+08:00`;
        receipt = `TJ${d.periodKey.replace('-', '')}-${occId.slice(-4).toUpperCase()}`;
      } else if (d.periodKey === '2026-12') {
        if (d.ruleCode === 'tj_monthly_tax') {
          // Submitted by preparer 林会计, waiting for 王经理 to review!
          status = 'preparer_checked';
          prepAt = '2026-12-10T10:12:08+08:00';
        } else if (d.ruleCode === 'stats_monthly_trade') {
          status = 'filed';
          prepAt = '2026-12-03T14:20:00+08:00';
          revAt = '2026-12-03T16:05:00+08:00';
          filedBy = linId;
          filedAt = '2026-12-04T09:30:00+08:00';
          receipt = 'STATS-202612-0084';
        } else if (d.ruleCode === 'fx_rebate_monthly') {
          status = 'filed';
          prepAt = '2026-12-01T09:45:00+08:00';
          filedBy = linId;
          filedAt = '2026-12-01T09:45:00+08:00';
        }
      }

      insertOcc.run(
        occId,
        wsId,
        d.category === 'stats' ? 'item_stats_monthly' : '',
        d.ruleCode,
        d.periodKey,
        d.category,
        d.title,
        d.description,
        d.startDate,
        d.deadlineDate,
        d.requireDualReview ? 1 : 0,
        status,
        prepId,
        prepAt,
        d.requireDualReview ? revId : '',
        revAt,
        filedBy,
        filedAt,
        receipt,
        fxJson,
        JSON.stringify(d.reminders),
        '',
        d.isRolloverExtended ? 1 : 0,
        d.rolloverReason ?? '',
        now,
        now
      );

      // Detailed audit trail for Dec 2026 items
      if (d.periodKey === '2026-12' && d.ruleCode === 'tj_monthly_tax') {
        insertAudit.run(
          randomId('aud'),
          wsId,
          occId,
          'system',
          '规则包引擎',
          'system',
          'generated',
          '{}',
          JSON.stringify({ status: 'pending', deadlineDate: d.deadlineDate }),
          '按天津市 2026 官方已核验规则包生成本月征期事项',
          '2026-12-01T00:01:00+08:00'
        );
        insertAudit.run(
          randomId('aud'),
          wsId,
          occId,
          linId,
          '林会计',
          'preparer',
          'preparer_check',
          JSON.stringify({ status: 'pending' }),
          JSON.stringify({ status: 'preparer_checked' }),
          '已完成销项/进项认证、个税扣缴与退税汇率 7.1842 折算核对，提交王经理复核',
          '2026-12-10T10:12:08+08:00'
        );
      } else if (d.periodKey === '2026-12' && d.ruleCode === 'stats_monthly_trade') {
        insertAudit.run(
          randomId('aud'),
          wsId,
          occId,
          linId,
          '林会计',
          'preparer',
          'preparer_check',
          JSON.stringify({ status: 'pending' }),
          JSON.stringify({ status: 'preparer_checked' }),
          '完成 11 月出口额与产销存数据核对',
          '2026-12-03T14:20:00+08:00'
        );
        insertAudit.run(
          randomId('aud'),
          wsId,
          occId,
          wangId,
          '王经理',
          'admin',
          'reviewer_approve',
          JSON.stringify({ status: 'preparer_checked' }),
          JSON.stringify({ status: 'reviewer_approved' }),
          '交叉核对统计报表与财务账面一致，同意报送',
          '2026-12-03T16:05:00+08:00'
        );
        insertAudit.run(
          randomId('aud'),
          wsId,
          occId,
          linId,
          '林会计',
          'preparer',
          'mark_filed',
          JSON.stringify({ status: 'reviewer_approved' }),
          JSON.stringify({ status: 'filed', receiptNo: 'STATS-202612-0084' }),
          '已于统计联网直报平台提交归档，剩余催办提醒已自动停催',
          '2026-12-04T09:30:00+08:00'
        );
      } else if (d.periodKey === '2026-10' && d.ruleCode === 'tj_monthly_tax') {
        insertAudit.run(
          randomId('aud'),
          wsId,
          occId,
          wangId,
          '王经理',
          'admin',
          'reviewer_approve',
          JSON.stringify({ status: 'preparer_checked' }),
          JSON.stringify({ status: 'reviewer_approved' }),
          '国庆长假顺延征期核对无误，批准申报',
          '2026-10-21T15:00:00+08:00'
        );
      }
    }

    // Add 1 sample personal note on 2026-12-18
    const noteId = randomId('occ');
    insertOcc.run(
      noteId,
      wsId,
      '',
      'custom_note',
      '2026-12',
      'note',
      '核对 Q4 进项发票与外贸出口退税单证归集',
      '个人工作备注：整理 10-12 月报关单、提单与供应商专票，便于次月申报出口退税。',
      '2026-12-18',
      '2026-12-18',
      0,
      'pending',
      linId,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      JSON.stringify(DEFAULT_NOTE_REMINDERS),
      '重点核查 A 供应商 2 张 11 月专票认证状态',
      0,
      '',
      now,
      now
    );

    // Default notification channel entries (ready to fill UID / SMTP)
    db.prepare(
      `INSERT INTO notification_channels (id, workspace_id, user_id, channel_type, config_json, is_enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      randomId('ch'),
      wsId,
      linId,
      'wxpusher',
      JSON.stringify({ appToken: '', uid: '' }),
      1,
      now,
      now
    );
    db.prepare(
      `INSERT INTO notification_channels (id, workspace_id, user_id, channel_type, config_json, is_enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      randomId('ch'),
      wsId,
      linId,
      'email',
      JSON.stringify({ to: 'lin@trade-demo.example.com' }),
      1,
      now,
      now
    );
  });

  seedTx();
}
