import ExcelJS from 'exceljs';
import { shanghaiTodayYmd as coreShanghaiTodayYmd, type FxRatesData } from '@cc/core';
import { randomId } from './auth.js';
import { isAutoFxBenchmarkRuleCode, type DB } from './db.js';

export interface FxHttpResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  text: () => Promise<string>;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

export type FxHttpFetcher = (input: string, init?: RequestInit) => Promise<FxHttpResponse>;

export interface CfetsFetchResult {
  ok: boolean;
  rates?: FxRatesData;
  notPublishedYet?: boolean;
  manualRequired?: boolean;
  message: string;
}

export interface BocParsedRates {
  publishDate: string; // YYYY-MM-DD
  publishTime: string;
  usd?: string; // 现汇买入价 (per 1 USD)
  usdConvert?: string; // 中行折算价 (per 1 USD)
  eur?: string;
  jpy?: string; // per 100 JPY
  hkd?: string;
  gbp?: string;
  aud?: string;
  sgd?: string;
  cad?: string;
  chf?: string;
  nzd?: string;
}

export interface CfetsDailyRecord {
  date: string;
  usd: string;
  eur?: string;
  jpy?: string;
  hkd?: string;
  gbp?: string;
  aud?: string;
  sgd?: string;
  cad?: string;
  chf?: string;
  nzd?: string;
}

export interface SafeIndexEntry {
  periodKey: string; // YYYY-MM
  date: string; // YYYY-MM-DD
  href: string; // /safe/...
  title: string;
}

export interface FxSyncSummary {
  checked: number;
  updated: number;
  skippedFuture: number;
  skippedExisting: number;
  notPublishedYet: number;
  manualRequired: number;
  failed: number;
  syncedAt: string;
  errors: string[];
}

export interface FxSyncStatusMeta {
  syncedAt: string;
  updated: number;
  checked: number;
  manualRequired?: number;
  failed: number;
  lastError?: string;
}

const CFETS_API_BASE = 'https://www.chinamoney.com.cn/ags/ms/cm-u-bk-ccpr/CcprHisNew';
const SAFE_INDEX_URL = 'https://www.safe.gov.cn/safe/gzhbdmyzslb/index.html';
const SAFE_ORIGIN = 'https://www.safe.gov.cn';
export const BOC_WHPJ_URL = 'https://www.boc.cn/sourcedb/whpj/';
export const BOC_HIST_SEARCH_URL = 'https://www.boc.cn/sourcedb/whpjSearch/index.html';

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const AUTO_SYNC_COOLDOWN_MS = 5 * 60 * 1000;

// WeakMap keyed by DB instance so isolated test DBs never share cooldown/in-flight state.
const dbSyncState = new WeakMap<
  DB,
  {
    cooldown: Map<string, number>;
    inflight: Map<string, Promise<FxSyncSummary>>;
  }
>();

function getDbSyncState(db: DB) {
  let state = dbSyncState.get(db);
  if (!state) {
    state = { cooldown: new Map(), inflight: new Map() };
    dbSyncState.set(db, state);
  }
  return state;
}

export function clearFxSyncCooldown(db: DB, workspaceId?: string): void {
  const state = dbSyncState.get(db);
  if (!state) return;
  if (!workspaceId) {
    state.cooldown.clear();
    return;
  }
  for (const key of state.cooldown.keys()) {
    if (key.startsWith(`${workspaceId}:`)) {
      state.cooldown.delete(key);
    }
  }
}

export function shanghaiTodayYmd(date?: Date): string {
  return coreShanghaiTodayYmd(date);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function endOfMonthYmd(periodKey: string): string {
  const [y, m] = periodKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m, 0));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function minYmd(a: string, b: string): string {
  return a <= b ? a : b;
}

export function isSafeRuleCode(ruleCode: string): boolean {
  return ruleCode === 'fx_safe_month_end_usd';
}

export function isBocRuleCode(ruleCode: string): boolean {
  return ruleCode === 'fx_boc_custom_day';
}

/**
 * Benchmarks whose rate published in month M actually takes effect in month M+1:
 * - Customs 3rd Wednesday rate (上月第3个周三公布，本月适用)
 * - SAFE month-end USD conversion rate (上月末最后工作日公布，本月适用)
 */
export function isPriorMonthEffectiveRuleCode(ruleCode: string): boolean {
  return ruleCode === 'fx_customs_third_wednesday' || ruleCode === 'fx_safe_month_end_usd';
}

export function prevPeriodKey(periodKey: string): string {
  const [y, m] = periodKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 2, 1));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}`;
}

export function isDemoSeedRates(fx: FxRatesData | null | undefined): boolean {
  if (!fx) return false;
  if (fx.source === 'demo_seed') return true;
  // Legacy seeded demo rows written before demo_seed source tag was introduced
  if (
    fx.source === 'cfets_auto' &&
    fx.notes === '中国外汇交易中心公布的人民币汇率中间价' &&
    typeof fx.fetchedAt === 'string' &&
    fx.fetchedAt.endsWith('T09:20:00+08:00')
  ) {
    return true;
  }
  return false;
}

export function needsAutoFxSync(
  fxRatesJson: string | null | undefined,
  ruleCode: string,
  opts?: { force?: boolean; overwriteManual?: boolean }
): boolean {
  if (!fxRatesJson || !fxRatesJson.trim()) return true;
  let parsed: FxRatesData | null = null;
  try {
    parsed = JSON.parse(fxRatesJson) as FxRatesData;
  } catch {
    return true;
  }
  if (!parsed || typeof parsed !== 'object') return true;

  if (parsed.source === 'manual') {
    return Boolean(opts?.overwriteManual);
  }
  if (isDemoSeedRates(parsed)) return true;

  const hasPrimary = isSafeRuleCode(ruleCode)
    ? Boolean(parsed.cny || parsed.usd)
    : Boolean(parsed.usd);
  if (!hasPrimary) return true;

  return Boolean(opts?.force);
}

function defaultFetcher(): FxHttpFetcher {
  return (url, init) => fetch(url, init);
}

function parseCfetsRecords(payload: unknown): Map<string, CfetsDailyRecord> {
  const result = new Map<string, CfetsDailyRecord>();
  if (!payload || typeof payload !== 'object') return result;

  const data = payload as {
    records?: Array<{ date?: string; values?: string[] }>;
    data?: { searchlist?: string[]; head?: string[] };
  };
  const records = Array.isArray(data.records) ? data.records : [];
  const headers = data.data?.searchlist ?? data.data?.head ?? [];

  for (const rec of records) {
    const date = typeof rec?.date === 'string' ? rec.date.trim() : '';
    const values = Array.isArray(rec?.values) ? rec.values : [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || values.length === 0) continue;

    const map = new Map<string, string>();
    headers.forEach((h, idx) => {
      const val = typeof values[idx] === 'string' ? values[idx].trim() : '';
      if (val && val !== '---') {
        map.set(h.toUpperCase(), val);
      }
    });

    const usd = map.get('USD/CNY') ?? (values[0] && values[0] !== '---' ? values[0].trim() : '');
    if (!usd) continue;

    result.set(date, {
      date,
      usd,
      eur: map.get('EUR/CNY') ?? (values[1] && values[1] !== '---' ? values[1].trim() : undefined),
      jpy:
        map.get('100JPY/CNY') ??
        (values[2] && values[2] !== '---' ? values[2].trim() : undefined),
      hkd: map.get('HKD/CNY'),
      gbp: map.get('GBP/CNY'),
      aud: map.get('AUD/CNY'),
      sgd: map.get('SGD/CNY'),
      cad: map.get('CAD/CNY'),
      chf: map.get('CHF/CNY'),
      nzd: map.get('NZD/CNY'),
    });
  }

  return result;
}

/**
 * Fetches CFETS official RMB central parity middle rates over a bounded date range
 * (keep range <= ~45 calendar days and pageSize <= 45 to stay clear of ChinaMoney WAF limits).
 */
export async function fetchCfetsRange(
  startDate: string,
  endDate: string,
  opts?: { fetcher?: FxHttpFetcher; timeoutMs?: number }
): Promise<{ ok: boolean; records: Map<string, CfetsDailyRecord>; error?: string }> {
  const fetcher = opts?.fetcher ?? defaultFetcher();
  const timeoutMs = opts?.timeoutMs ?? 8000;
  const url = `${CFETS_API_BASE}?startDate=${encodeURIComponent(
    startDate
  )}&endDate=${encodeURIComponent(endDate)}&pageNum=1&pageSize=45`;

  try {
    const res = await fetcher(url, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'application/json, text/plain, */*',
        Referer: 'https://www.chinamoney.com.cn/chinese/bkccpr/',
      },
    });
    if (!res.ok) {
      return {
        ok: false,
        records: new Map(),
        error: `中国货币网接口返回 HTTP ${res.status}`,
      };
    }
    const payload = await res.json();
    const records = parseCfetsRecords(payload);
    return { ok: true, records };
  } catch (err) {
    return {
      ok: false,
      records: new Map(),
      error: err instanceof Error ? err.message : 'network error',
    };
  }
}

function pickCfetsRecordForTarget(
  records: Map<string, CfetsDailyRecord>,
  targetDate: string
): CfetsDailyRecord | null {
  const exact = records.get(targetDate);
  if (exact) return exact;

  // Non-trading day (weekend/holiday): roll forward to earliest published trading day within 14 days
  const maxDate = addDaysYmd(targetDate, 14);
  const dates = Array.from(records.keys())
    .filter((d) => d >= targetDate && d <= maxDate)
    .sort((a, b) => a.localeCompare(b));
  if (dates.length > 0) {
    return records.get(dates[0]) ?? null;
  }
  return null;
}

function buildCfetsNote(ruleCode: string | undefined, targetDate: string, actualDate: string): string {
  const rolled = actualDate !== targetDate;
  if (ruleCode === 'fx_customs_third_wednesday') {
    return rolled
      ? `海关计征汇率（原第 3 周三 ${targetDate} 非交易日，顺延采用 ${actualDate} CFETS 官方中间价，下月适用）`
      : `海关计征汇率（采用 ${actualDate} CFETS 官方中间价，下月报关计税适用）`;
  }
  if (ruleCode === 'fx_cfets_first_calendar_day') {
    return rolled
      ? `原每月 1 日（${targetDate}）为非交易日，已顺取 ${actualDate} CFETS 官方中间价`
      : `中国外汇交易中心（CFETS）每月 1 日官方人民币汇率中间价自动同步`;
  }
  if (ruleCode === 'fx_boc_custom_day') {
    return rolled
      ? `原指定日 ${targetDate} 为非交易日，已顺取 ${actualDate} 官方中间价（与中行折算价基准一致）`
      : `已按 ${actualDate} 官方中间价（与中行折算价基准一致）自动同步`;
  }
  return rolled
    ? `原基准日 ${targetDate} 为非交易日，已顺取 ${actualDate} CFETS 官方中间价`
    : '中国外汇交易中心（CFETS）官方人民币汇率中间价自动同步';
}

/**
 * Fetches CFETS RMB central parity middle rates for a specific YYYY-MM-DD date.
 * Automatically rolls forward across weekends/holidays to the nearest subsequent trading day.
 */
export async function fetchCfetsMiddleRates(
  targetDate: string,
  opts?: {
    ruleCode?: string;
    today?: string;
    fetcher?: FxHttpFetcher;
    timeoutMs?: number;
    preloadedRecords?: Map<string, CfetsDailyRecord>;
  }
): Promise<CfetsFetchResult> {
  const today = opts?.today ?? shanghaiTodayYmd();
  if (targetDate > today) {
    return {
      ok: false,
      notPublishedYet: true,
      message: `尚未到官方公布日（${targetDate}），届时将自动同步`,
    };
  }

  let picked = opts?.preloadedRecords
    ? pickCfetsRecordForTarget(opts.preloadedRecords, targetDate)
    : null;

  if (!picked && !opts?.preloadedRecords) {
    const rangeEnd = minYmd(addDaysYmd(targetDate, 14), today);
    const rangeRes = await fetchCfetsRange(targetDate, rangeEnd, {
      fetcher: opts?.fetcher,
      timeoutMs: opts?.timeoutMs,
    });
    if (!rangeRes.ok) {
      return {
        ok: false,
        message: `${rangeRes.error || '拉取中国货币网失败'}，已降级为手动核对录入`,
      };
    }
    picked = pickCfetsRecordForTarget(rangeRes.records, targetDate);
  }

  if (!picked) {
    return {
      ok: false,
      notPublishedYet: true,
      message: `${targetDate} 的官方中间价尚未公布（非交易日或工作日 09:15 前），公布后将自动同步`,
    };
  }

  const rolled = picked.date !== targetDate;
  return {
    ok: true,
    rates: {
      baseDate: picked.date,
      quoteUnit: 'CNY',
      usd: picked.usd,
      eur: picked.eur,
      jpy: picked.jpy,
      hkd: picked.hkd,
      gbp: picked.gbp,
      aud: picked.aud,
      sgd: picked.sgd,
      cad: picked.cad,
      chf: picked.chf,
      nzd: picked.nzd,
      source: 'cfets_auto',
      fetchedAt: new Date().toISOString(),
      notes: buildCfetsNote(opts?.ruleCode, targetDate, picked.date),
    },
    message: rolled
      ? `已顺取 ${picked.date} CFETS 官方中间价（原基准日 ${targetDate} 非交易日）`
      : `已同步 ${picked.date} CFETS 官方中间价`,
  };
}

/**
 * Parses the SAFE "各种货币对美元折算率表" index HTML for monthly release links.
 */
export function parseSafeIndexHtml(html: string): SafeIndexEntry[] {
  const entries: SafeIndexEntry[] = [];
  const seen = new Set<string>();
  const linkRegex = /<a\s+[^>]*href="(\/safe\/\d{4}\/\d{4}\/\d+\.html)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(html)) !== null) {
    const fullTag = match[0];
    const href = match[1];
    const innerText = match[2].replace(/<[^>]+>/g, '').trim();
    const titleMatch = /title="([^"]+)"/i.exec(fullTag);
    const title = (titleMatch?.[1] || innerText).trim();
    const dateMatch = /(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(title);
    if (!dateMatch) continue;

    const year = dateMatch[1];
    const month = pad2(Number(dateMatch[2]));
    const day = pad2(Number(dateMatch[3]));
    const date = `${year}-${month}-${day}`;
    const periodKey = `${year}-${month}`;
    if (seen.has(periodKey)) continue;
    seen.add(periodKey);
    entries.push({ periodKey, date, href, title });
  }
  return entries.sort((a, b) => b.date.localeCompare(a.date));
}

function extractSafeAttachmentPath(detailHtml: string): string | null {
  const m = /href="(\/safe\/file\/file\/[^"'\s]+\.xlsx)"/i.exec(detailHtml);
  return m ? m[1] : null;
}

function extractNumericCellValue(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const n = Number(val.trim());
    return Number.isFinite(n) ? n : null;
  }
  if (val && typeof val === 'object' && 'result' in val) {
    const res = (val as { result?: unknown }).result;
    return extractNumericCellValue(res);
  }
  return null;
}

/**
 * Parses SAFE official .xlsx attachment ("各种货币对美元折算率") using ExcelJS.
 * SAFE sheets arrange currencies in paired 4-column blocks: [CODE, NAME, UNIT, RATE].
 */
export async function parseSafeXlsxBuffer(
  buffer: ArrayBuffer | Buffer
): Promise<Map<string, string>> {
  const wb = new ExcelJS.Workbook();
  const nodeBuf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(new Uint8Array(buffer));
  await wb.xlsx.load(nodeBuf as unknown as Parameters<typeof wb.xlsx.load>[0]);
  const sheet = wb.worksheets[0];
  const rates = new Map<string, string>();
  if (!sheet) return rates;

  const targetCodes = new Set([
    'CNY',
    'EUR',
    'JPY',
    'HKD',
    'GBP',
    'AUD',
    'SGD',
    'CAD',
    'CHF',
    'NZD',
  ]);

  sheet.eachRow((row) => {
    const colCount = row.cellCount;
    for (let col = 1; col <= colCount; col++) {
      const raw = row.getCell(col).value;
      const code = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
      if (!targetCodes.has(code)) continue;

      // Rate sits 3 columns to the right of currency code (fallback: scan next 3 cells for numeric)
      let num: number | null = extractNumericCellValue(row.getCell(col + 3).value);
      if (num === null) {
        for (let offset = 1; offset <= 3; offset++) {
          const candidate = extractNumericCellValue(row.getCell(col + offset).value);
          if (candidate !== null && candidate > 0) {
            num = candidate;
            break;
          }
        }
      }
      if (num !== null && num > 0) {
        rates.set(code, num.toFixed(6));
      }
    }
  });

  return rates;
}

export async function fetchSafeIndex(opts?: {
  fetcher?: FxHttpFetcher;
  timeoutMs?: number;
}): Promise<{ ok: boolean; entries: SafeIndexEntry[]; error?: string }> {
  const fetcher = opts?.fetcher ?? defaultFetcher();
  const timeoutMs = opts?.timeoutMs ?? 8000;
  try {
    const res = await fetcher(SAFE_INDEX_URL, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,*/*' },
    });
    if (!res.ok) {
      return { ok: false, entries: [], error: `外管局列表页返回 HTTP ${res.status}` };
    }
    const html = await res.text();
    return { ok: true, entries: parseSafeIndexHtml(html) };
  } catch (err) {
    return {
      ok: false,
      entries: [],
      error: err instanceof Error ? err.message : 'network error',
    };
  }
}

/**
 * Fetches official SAFE month-end USD conversion rates (各种货币对美元折算率)
 * from safe.gov.cn for the given periodKey (YYYY-MM).
 */
export async function fetchSafeMonthEndRates(
  targetDate: string,
  periodKey: string,
  opts?: {
    today?: string;
    fetcher?: FxHttpFetcher;
    timeoutMs?: number;
    preloadedIndex?: SafeIndexEntry[];
  }
): Promise<CfetsFetchResult> {
  const today = opts?.today ?? shanghaiTodayYmd();
  if (targetDate > today) {
    return {
      ok: false,
      notPublishedYet: true,
      message: `尚未到外管局月末公布日（${targetDate}），届时将自动同步`,
    };
  }

  const fetcher = opts?.fetcher ?? defaultFetcher();
  const timeoutMs = opts?.timeoutMs ?? 10000;

  let entries = opts?.preloadedIndex;
  if (!entries) {
    const idx = await fetchSafeIndex({ fetcher, timeoutMs });
    if (!idx.ok) {
      return {
        ok: false,
        message: `${idx.error || '访问外管局官网失败'}，请稍后重试或手工录入`,
      };
    }
    entries = idx.entries;
  }

  const matched = entries.find((e) => e.periodKey === periodKey);
  if (!matched) {
    const isRecent = periodKey >= today.slice(0, 7);
    return {
      ok: false,
      notPublishedYet: isRecent,
      message: isRecent
        ? `外管局尚未公布 ${periodKey} 月末对美元折算率，公布后将自动同步`
        : `外管局首页列表未找到 ${periodKey} 的折算率记录，请手动核对录入`,
    };
  }

  try {
    const detailRes = await fetcher(`${SAFE_ORIGIN}${matched.href}`, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,*/*' },
    });
    if (!detailRes.ok) {
      return {
        ok: false,
        message: `外管局详情页返回 HTTP ${detailRes.status}，请稍后重试`,
      };
    }
    const detailHtml = await detailRes.text();
    const xlsxPath = extractSafeAttachmentPath(detailHtml);
    if (!xlsxPath) {
      return {
        ok: false,
        message: `未在外管局 ${matched.date} 公告页找到 Excel 折算率附件`,
      };
    }

    const xlsxRes = await fetcher(`${SAFE_ORIGIN}${xlsxPath}`, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': BROWSER_UA },
    });
    if (!xlsxRes.ok) {
      return {
        ok: false,
        message: `下载外管局折算率附件失败（HTTP ${xlsxRes.status}）`,
      };
    }
    const buf = await xlsxRes.arrayBuffer();
    const rateMap = await parseSafeXlsxBuffer(buf);
    const cny = rateMap.get('CNY');
    const eur = rateMap.get('EUR');
    if (!cny && !eur) {
      return {
        ok: false,
        message: `解析外管局 ${matched.date} 折算率附件未发现 CNY/EUR 数据`,
      };
    }

    return {
      ok: true,
      rates: {
        baseDate: matched.date,
        quoteUnit: 'USD',
        cny,
        eur,
        jpy: rateMap.get('JPY'),
        hkd: rateMap.get('HKD'),
        gbp: rateMap.get('GBP'),
        aud: rateMap.get('AUD'),
        sgd: rateMap.get('SGD'),
        cad: rateMap.get('CAD'),
        chf: rateMap.get('CHF'),
        nzd: rateMap.get('NZD'),
        source: 'safe_auto',
        fetchedAt: new Date().toISOString(),
        notes: `国家外汇管理局《${matched.title}》官方附件自动同步`,
      },
      message: `已同步外管局 ${matched.date} 对美元折算率`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `拉取外管局折算率异常（${err instanceof Error ? err.message : 'network error'}）`,
    };
  }
}

/**
 * Parses Bank of China live FX table (`https://www.boc.cn/sourcedb/whpj/`).
 * Columns: [货币名称, 现汇买入价, 现钞买入价, 现汇卖出价, 现钞卖出价, 中行折算价, 发布日期, 发布时间]
 * BOC quotes per 100 units of foreign currency: we normalize USD/EUR/HKD/GBP to per 1 unit
 * and keep 100JPY/CNY as per 100 JPY (matching CFETS display units).
 */
export function parseBocWhpjHtml(html: string): BocParsedRates | null {
  if (!html || typeof html !== 'string') return null;

  const extractCurrency = (zhName: string) => {
    const re = new RegExp(
      `<tr[^>]*data-currency=["']${zhName}["'][^>]*>([\\s\\S]*?)<\\/tr>|<tr[^>]*>\\s*<td[^>]*>\\s*${zhName}\\s*<\\/td>([\\s\\S]*?)<\\/tr>`,
      'i'
    );
    const m = re.exec(html);
    if (!m) return null;
    const rowHtml = m[0];
    const tds = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((x) =>
      x[1].replace(/<[^>]+>/g, '').trim()
    );
    if (tds.length < 7) return null;
    const spotBuy = Number(tds[1]);
    const bocConvert = Number(tds[5]);
    const rawDate = tds[6] || '';
    const dateMatch = /(\d{4})[/-](\d{1,2})[/-](\d{1,2})/.exec(rawDate);
    const publishDate = dateMatch
      ? `${dateMatch[1]}-${pad2(Number(dateMatch[2]))}-${pad2(Number(dateMatch[3]))}`
      : '';
    const publishTime = tds[7] || rawDate.split(/\s+/)[1] || '';
    return {
      spotBuy: Number.isFinite(spotBuy) && spotBuy > 0 ? spotBuy : null,
      bocConvert: Number.isFinite(bocConvert) && bocConvert > 0 ? bocConvert : null,
      publishDate,
      publishTime,
    };
  };

  const usdRow = extractCurrency('美元');
  if (!usdRow || (!usdRow.spotBuy && !usdRow.bocConvert) || !usdRow.publishDate) {
    return null;
  }
  const eurRow = extractCurrency('欧元');
  const jpyRow = extractCurrency('日元');
  const hkdRow = extractCurrency('港币');
  const gbpRow = extractCurrency('英镑');
  const audRow = extractCurrency('澳大利亚元');
  const sgdRow = extractCurrency('新加坡元');
  const cadRow = extractCurrency('加拿大元');
  const chfRow = extractCurrency('瑞士法郎');
  const nzdRow = extractCurrency('新西兰元');

  const pickPerUnit = (row: ReturnType<typeof extractCurrency>, divideBy100: boolean) => {
    const val = row?.spotBuy ?? row?.bocConvert ?? null;
    if (val === null) return undefined;
    return (divideBy100 ? val / 100 : val).toFixed(4);
  };

  return {
    publishDate: usdRow.publishDate,
    publishTime: usdRow.publishTime,
    usd: pickPerUnit(usdRow, true),
    usdConvert: usdRow.bocConvert ? (usdRow.bocConvert / 100).toFixed(4) : undefined,
    eur: pickPerUnit(eurRow, true),
    jpy: pickPerUnit(jpyRow, false),
    hkd: pickPerUnit(hkdRow, true),
    gbp: pickPerUnit(gbpRow, true),
    aud: pickPerUnit(audRow, true),
    sgd: pickPerUnit(sgdRow, true),
    cad: pickPerUnit(cadRow, true),
    chf: pickPerUnit(chfRow, true),
    nzd: pickPerUnit(nzdRow, true),
  };
}

/**
 * Fetches live Bank of China FX rates (`https://www.boc.cn/sourcedb/whpj/`).
 * Only supports real-time capture on the target date itself (`targetDate === today`).
 * Historical BOC queries (`whpjSearch`) are gated by an image CAPTCHA and therefore
 * honestly report `manualRequired: true` instead of spoofing or bypassing CAPTCHAs.
 */
export async function fetchBocLiveRates(
  targetDate: string,
  opts?: {
    today?: string;
    fetcher?: FxHttpFetcher;
    timeoutMs?: number;
    preloadedBoc?: BocParsedRates | null;
  }
): Promise<CfetsFetchResult> {
  const today = opts?.today ?? shanghaiTodayYmd();
  if (targetDate > today) {
    return {
      ok: false,
      notPublishedYet: true,
      message: `尚未到中行指定汇率基准日（${targetDate}），当日将自动抓取中行实时牌价`,
    };
  }
  if (targetDate < today) {
    return {
      ok: false,
      manualRequired: true,
      message: `中国银行历史牌价检索页（${targetDate}）存在图形验证码限制，不支持自动回溯历史日期，已自动设置手动核对录入提醒`,
    };
  }

  let parsed = opts?.preloadedBoc ?? null;
  if (!parsed) {
    const fetcher = opts?.fetcher ?? defaultFetcher();
    const timeoutMs = opts?.timeoutMs ?? 8000;
    try {
      const res = await fetcher(BOC_WHPJ_URL, {
        method: 'GET',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,*/*' },
      });
      if (!res.ok) {
        return {
          ok: false,
          message: `中国银行实时牌价页返回 HTTP ${res.status}，请稍后重试或手动核对录入`,
        };
      }
      const html = await res.text();
      parsed = parseBocWhpjHtml(html);
    } catch (err) {
      return {
        ok: false,
        message: `访问中国银行实时牌价页失败（${err instanceof Error ? err.message : 'network error'}）`,
      };
    }
  }

  if (!parsed || !parsed.usd) {
    return {
      ok: false,
      message: '未从中国银行实时牌价页解析到有效美元牌价，请手动核对录入',
    };
  }

  if (parsed.publishDate !== targetDate) {
    return {
      ok: false,
      notPublishedYet: parsed.publishDate < targetDate,
      manualRequired: parsed.publishDate > targetDate,
      message:
        parsed.publishDate < targetDate
          ? `中国银行尚未更新 ${targetDate} 牌价（最新为 ${parsed.publishDate}），稍后自动重试`
          : `中国银行官网已滚至 ${parsed.publishDate}，历史日 ${targetDate} 请手动核对录入`,
    };
  }

  return {
    ok: true,
    rates: {
      baseDate: parsed.publishDate,
      quoteUnit: 'CNY',
      usd: parsed.usd,
      eur: parsed.eur,
      jpy: parsed.jpy,
      hkd: parsed.hkd,
      gbp: parsed.gbp,
      aud: parsed.aud,
      sgd: parsed.sgd,
      cad: parsed.cad,
      chf: parsed.chf,
      nzd: parsed.nzd,
      source: 'boc_auto',
      fetchedAt: new Date().toISOString(),
      notes: `中国银行官网实时现汇买入价自动同步（${parsed.publishDate} ${parsed.publishTime}${parsed.usdConvert ? `，中行折算价 USD ${parsed.usdConvert}` : ''}）`,
    },
    message: `已同步 ${parsed.publishDate} 中国银行官网实时牌价（USD 现汇买入 ${parsed.usd}）`,
  };
}

/**
 * Dispatches an official FX fetch based on the occurrence's ruleCode.
 */
export async function fetchOfficialRatesForOccurrence(
  occ: { ruleCode: string; periodKey: string; deadlineDate: string },
  opts?: {
    today?: string;
    fetcher?: FxHttpFetcher;
    timeoutMs?: number;
    preloadedCfets?: Map<string, CfetsDailyRecord>;
    preloadedSafeIndex?: SafeIndexEntry[];
    preloadedBoc?: BocParsedRates | null;
  }
): Promise<CfetsFetchResult> {
  if (isSafeRuleCode(occ.ruleCode)) {
    return fetchSafeMonthEndRates(occ.deadlineDate, occ.periodKey, {
      today: opts?.today,
      fetcher: opts?.fetcher,
      timeoutMs: opts?.timeoutMs,
      preloadedIndex: opts?.preloadedSafeIndex,
    });
  }
  if (isBocRuleCode(occ.ruleCode)) {
    return fetchBocLiveRates(occ.deadlineDate, {
      today: opts?.today,
      fetcher: opts?.fetcher,
      timeoutMs: opts?.timeoutMs,
      preloadedBoc: opts?.preloadedBoc,
    });
  }
  return fetchCfetsMiddleRates(occ.deadlineDate, {
    ruleCode: occ.ruleCode,
    today: opts?.today,
    fetcher: opts?.fetcher,
    timeoutMs: opts?.timeoutMs,
    preloadedRecords: opts?.preloadedCfets,
  });
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx]);
    }
  });
  await Promise.all(workers);
}

export function getWorkspaceFxSyncStatus(db: DB, workspaceId: string): FxSyncStatusMeta | null {
  const row = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get(`fx_auto_sync_last_${workspaceId}`) as { value: string } | undefined;
  if (!row?.value) return null;
  try {
    return JSON.parse(row.value) as FxSyncStatusMeta;
  } catch {
    return null;
  }
}

interface FxOccurrenceRow {
  id: string;
  rule_code: string;
  period_key: string;
  deadline_date: string;
  fx_rates_json: string;
  status: string;
}

/**
 * Synchronizes due FX benchmark occurrences for a workspace (either a single YYYY-MM month
 * or all due months <= today). Deduplicates concurrent calls, honors per-scope cooldown on
 * passive triggers, shares fetched month maps across same-month benchmarks, and NEVER
 * overwrites manually edited rates (`source === 'manual'`).
 */
export async function syncWorkspaceFxRates(
  db: DB,
  workspaceId: string,
  opts?: {
    month?: string;
    today?: string;
    force?: boolean;
    useCooldown?: boolean;
    actorId?: string;
    actorName?: string;
    actorRole?: string;
    fetcher?: FxHttpFetcher;
    timeoutMs?: number;
  }
): Promise<FxSyncSummary> {
  const today = opts?.today ?? shanghaiTodayYmd();
  const scopeKey = `${workspaceId}:${opts?.month || 'all'}`;
  const state = getDbSyncState(db);

  if (opts?.useCooldown && !opts.force) {
    const lastTs = state.cooldown.get(scopeKey);
    if (lastTs && Date.now() - lastTs < AUTO_SYNC_COOLDOWN_MS) {
      return {
        checked: 0,
        updated: 0,
        skippedFuture: 0,
        skippedExisting: 0,
        notPublishedYet: 0,
        manualRequired: 0,
        failed: 0,
        syncedAt: new Date(lastTs).toISOString(),
        errors: [],
      };
    }
  }

  const existingPromise = state.inflight.get(scopeKey);
  if (existingPromise && !opts?.force) {
    return existingPromise;
  }

  const task = (async (): Promise<FxSyncSummary> => {
    const startedIso = new Date().toISOString();
    const rows = (
      opts?.month
        ? db
            .prepare(
              `SELECT id, rule_code, period_key, deadline_date, fx_rates_json, status
               FROM item_occurrences
               WHERE workspace_id = ? AND category = 'fx_rebate'
                 AND (
                   period_key = ?
                   OR (period_key = ? AND rule_code IN ('fx_customs_third_wednesday', 'fx_safe_month_end_usd'))
                 )
               ORDER BY deadline_date ASC`
            )
            .all(workspaceId, opts.month, prevPeriodKey(opts.month))
        : db
            .prepare(
              `SELECT id, rule_code, period_key, deadline_date, fx_rates_json, status
               FROM item_occurrences
               WHERE workspace_id = ? AND category = 'fx_rebate'
               ORDER BY deadline_date ASC`
            )
            .all(workspaceId)
    ) as FxOccurrenceRow[];

    let skippedFuture = 0;
    let skippedExisting = 0;
    const toSync: FxOccurrenceRow[] = [];

    for (const r of rows) {
      if (r.deadline_date > today) {
        skippedFuture += 1;
        continue;
      }
      if (!needsAutoFxSync(r.fx_rates_json, r.rule_code, { force: opts?.force })) {
        skippedExisting += 1;
        continue;
      }
      toSync.push(r);
    }

    if (toSync.length === 0) {
      state.cooldown.set(scopeKey, Date.now());
      return {
        checked: rows.length,
        updated: 0,
        skippedFuture,
        skippedExisting,
        notPublishedYet: 0,
        manualRequired: 0,
        failed: 0,
        syncedAt: startedIso,
        errors: [],
      };
    }

    // 1) Batch-fetch CFETS rates by month (1 HTTP call per distinct month)
    const cfetsRows = toSync.filter(
      (r) => !isSafeRuleCode(r.rule_code) && !isBocRuleCode(r.rule_code)
    );
    const safeRows = toSync.filter((r) => isSafeRuleCode(r.rule_code));
    const bocRows = toSync.filter((r) => isBocRuleCode(r.rule_code));

    const cfetsMonths = Array.from(new Set(cfetsRows.map((r) => r.period_key)));
    const cfetsRecords = new Map<string, CfetsDailyRecord>();
    const failedCfetsMonths = new Set<string>();
    const errors: string[] = [];

    await runWithConcurrency(cfetsMonths, 3, async (periodKey) => {
      const start = `${periodKey}-01`;
      const end = minYmd(addDaysYmd(endOfMonthYmd(periodKey), 14), today);
      const rangeRes = await fetchCfetsRange(start, end, {
        fetcher: opts?.fetcher,
        timeoutMs: opts?.timeoutMs,
      });
      if (rangeRes.ok) {
        for (const [date, rec] of rangeRes.records.entries()) {
          cfetsRecords.set(date, rec);
        }
      } else {
        failedCfetsMonths.add(periodKey);
        if (rangeRes.error) {
          errors.push(`CFETS(${periodKey}): ${rangeRes.error}`);
        }
      }
    });

    // 2) Fetch SAFE index once if any SAFE rows are due
    let safeIndex: SafeIndexEntry[] | undefined;
    if (safeRows.length > 0) {
      const idxRes = await fetchSafeIndex({
        fetcher: opts?.fetcher,
        timeoutMs: opts?.timeoutMs,
      });
      if (idxRes.ok) {
        safeIndex = idxRes.entries;
      } else if (idxRes.error) {
        errors.push(`SAFE(index): ${idxRes.error}`);
      }
    }

    // 2.5) Preload live BOC table once if any BOC row falls on today
    let bocLive: BocParsedRates | null = null;
    let bocFetchError: string | undefined;
    const hasTodayBoc = bocRows.some((r) => r.deadline_date === today);
    if (hasTodayBoc) {
      const fetcher = opts?.fetcher ?? defaultFetcher();
      const timeoutMs = opts?.timeoutMs ?? 8000;
      try {
        const res = await fetcher(BOC_WHPJ_URL, {
          method: 'GET',
          signal: AbortSignal.timeout(timeoutMs),
          headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,*/*' },
        });
        if (res.ok) {
          bocLive = parseBocWhpjHtml(await res.text());
          if (!bocLive) bocFetchError = '中行实时牌价页未解析到美元数据';
        } else {
          bocFetchError = `中行实时牌价页返回 HTTP ${res.status}`;
        }
      } catch (err) {
        bocFetchError = err instanceof Error ? err.message : 'network error';
      }
      if (bocFetchError) {
        errors.push(`BOC(live): ${bocFetchError}`);
      }
    }

    // 3) Resolve each due occurrence
    const updates: Array<{ row: FxOccurrenceRow; rates: FxRatesData; message: string }> = [];
    let notPublishedYet = 0;
    let manualRequired = 0;
    let failed = 0;

    for (const r of cfetsRows) {
      if (failedCfetsMonths.has(r.period_key)) {
        failed += 1;
        continue;
      }
      const res = await fetchCfetsMiddleRates(r.deadline_date, {
        ruleCode: r.rule_code,
        today,
        preloadedRecords: cfetsRecords,
      });
      if (res.ok && res.rates) {
        updates.push({ row: r, rates: res.rates, message: res.message });
      } else if (res.notPublishedYet) {
        notPublishedYet += 1;
      } else {
        failed += 1;
        errors.push(`${r.period_key}/${r.rule_code}: ${res.message}`);
      }
    }

    if (safeIndex) {
      await runWithConcurrency(safeRows, 3, async (r) => {
        const res = await fetchSafeMonthEndRates(r.deadline_date, r.period_key, {
          today,
          fetcher: opts?.fetcher,
          timeoutMs: opts?.timeoutMs,
          preloadedIndex: safeIndex,
        });
        if (res.ok && res.rates) {
          updates.push({ row: r, rates: res.rates, message: res.message });
        } else if (res.notPublishedYet) {
          notPublishedYet += 1;
        } else {
          failed += 1;
          errors.push(`${r.period_key}/${r.rule_code}: ${res.message}`);
        }
      });
    } else if (safeRows.length > 0) {
      failed += safeRows.length;
    }

    for (const r of bocRows) {
      if (r.deadline_date < today) {
        // Historical BOC lookup requires CAPTCHA -> explicitly flag for manual reminder
        manualRequired += 1;
        continue;
      }
      if (bocFetchError) {
        failed += 1;
        continue;
      }
      const res = await fetchBocLiveRates(r.deadline_date, {
        today,
        preloadedBoc: bocLive,
      });
      if (res.ok && res.rates) {
        updates.push({ row: r, rates: res.rates, message: res.message });
      } else if (res.notPublishedYet) {
        notPublishedYet += 1;
      } else if (res.manualRequired) {
        manualRequired += 1;
      } else {
        failed += 1;
        errors.push(`${r.period_key}/${r.rule_code}: ${res.message}`);
      }
    }

    // 4) Persist updates atomically with immutable audit logs
    const nowIso = new Date().toISOString();
    const actorId = opts?.actorId ?? 'system';
    const actorName = opts?.actorName ?? '汇率自动同步引擎';
    const actorRole = opts?.actorRole ?? 'system';

    const persistTx = db.transaction(() => {
      const updStmt = db.prepare(
        'UPDATE item_occurrences SET fx_rates_json = ?, updated_at = ? WHERE id = ?'
      );
      const updAndArchiveStmt = db.prepare(
        `UPDATE item_occurrences
         SET fx_rates_json = ?, status = 'filed', filed_by_id = ?, filed_at = ?, updated_at = ?
         WHERE id = ? AND status = 'pending'`
      );
      const audStmt = db.prepare(
        `INSERT INTO audit_logs
         (id, workspace_id, occurrence_id, actor_id, actor_name, actor_role, action, before_json, after_json, comment, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const u of updates) {
        if (u.row.status === 'pending' && isAutoFxBenchmarkRuleCode(u.row.rule_code)) {
          updAndArchiveStmt.run(JSON.stringify(u.rates), actorId, nowIso, nowIso, u.row.id);
        } else {
          updStmt.run(JSON.stringify(u.rates), nowIso, u.row.id);
        }
        audStmt.run(
          randomId('aud'),
          workspaceId,
          u.row.id,
          actorId,
          actorName,
          actorRole,
          'fx_rate_auto_synced',
          u.row.fx_rates_json || '{}',
          JSON.stringify(u.rates),
          u.message,
          nowIso
        );
      }

      const meta: FxSyncStatusMeta = {
        syncedAt: nowIso,
        updated: updates.length,
        checked: rows.length,
        manualRequired,
        failed,
        ...(errors.length > 0 ? { lastError: errors[0] } : {}),
      };
      db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
        `fx_auto_sync_last_${workspaceId}`,
        JSON.stringify(meta)
      );
    });
    persistTx();

    state.cooldown.set(scopeKey, Date.now());
    return {
      checked: rows.length,
      updated: updates.length,
      skippedFuture,
      skippedExisting,
      notPublishedYet,
      manualRequired,
      failed,
      syncedAt: nowIso,
      errors,
    };
  })();

  state.inflight.set(scopeKey, task);
  try {
    return await task;
  } finally {
    if (state.inflight.get(scopeKey) === task) {
      state.inflight.delete(scopeKey);
    }
  }
}

/**
 * Runs automatic FX synchronization across all workspaces (invoked on startup and daily cron).
 */
export async function runGlobalFxAutoSync(
  db: DB,
  opts?: { today?: string; fetcher?: FxHttpFetcher; timeoutMs?: number }
): Promise<{ workspaces: number; totalUpdated: number; totalFailed: number }> {
  const wsRows = db.prepare('SELECT id FROM workspaces').all() as Array<{ id: string }>;
  let totalUpdated = 0;
  let totalFailed = 0;

  for (const ws of wsRows) {
    const res = await syncWorkspaceFxRates(db, ws.id, {
      today: opts?.today,
      useCooldown: false,
      fetcher: opts?.fetcher,
      timeoutMs: opts?.timeoutMs,
    });
    totalUpdated += res.updated;
    totalFailed += res.failed;
  }

  return { workspaces: wsRows.length, totalUpdated, totalFailed };
}

/**
 * Fetches & caches an official rate for a prior boundary month that has no row in item_occurrences
 * (for example, viewing 2026-01 when Customs/SAFE effective rates were published in 2025-12).
 */
export async function resolveBoundaryPrevMonthFxRate(
  db: DB,
  opts: {
    ruleCode: string;
    periodKey: string;
    deadlineDate: string;
    today: string;
    allowFetch: boolean;
    fetcher?: FxHttpFetcher;
    timeoutMs?: number;
  }
): Promise<FxRatesData | null> {
  const metaKey = `fx_boundary_${opts.ruleCode}_${opts.periodKey}`;
  const cached = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get(metaKey) as { value: string } | undefined;
  if (cached?.value) {
    try {
      const parsed = JSON.parse(cached.value) as FxRatesData;
      if (parsed && (parsed.usd || parsed.cny)) return parsed;
    } catch {
      // ignore corrupted cache
    }
  }
  if (!opts.allowFetch || opts.deadlineDate > opts.today) {
    return null;
  }

  const fetched = await fetchOfficialRatesForOccurrence(
    {
      ruleCode: opts.ruleCode,
      periodKey: opts.periodKey,
      deadlineDate: opts.deadlineDate,
    },
    {
      today: opts.today,
      fetcher: opts.fetcher,
      timeoutMs: opts.timeoutMs ?? 4500,
    }
  );
  if (fetched.ok && fetched.rates) {
    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      metaKey,
      JSON.stringify(fetched.rates)
    );
    return fetched.rates;
  }
  return null;
}
