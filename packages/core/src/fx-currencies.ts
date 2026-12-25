import type { FxCurrencyCode, FxDisplayConfig, FxRatesData } from './types.js';

export interface FxCurrencyMeta {
  code: FxCurrencyCode;
  field: 'usd' | 'eur' | 'hkd' | 'jpy' | 'gbp' | 'aud' | 'sgd' | 'cad' | 'chf' | 'nzd';
  zhName: string;
  /** Compact label on card for CFETS / Customs / BOC (quoted per CNY) */
  cfetsCardLabel: string;
  /** Full pair label for CFETS / Customs / BOC */
  cfetsPairLabel: string;
  /** Compact label on card for SAFE (quoted per USD) */
  safeCardLabel: string;
  /** Full pair label for SAFE */
  safePairLabel: string;
  /** Default example placeholder for CFETS */
  cfetsPlaceholder: string;
  /** Default example placeholder for SAFE */
  safePlaceholder: string;
}

export const FX_CURRENCY_CATALOG: readonly FxCurrencyMeta[] = [
  {
    code: 'USD',
    field: 'usd',
    zhName: '美元（外管局为人民币）',
    cfetsCardLabel: 'USD',
    cfetsPairLabel: 'USD/CNY',
    safeCardLabel: 'CNY/USD',
    safePairLabel: 'CNY/USD',
    cfetsPlaceholder: '6.7069',
    safePlaceholder: '0.149076',
  },
  {
    code: 'EUR',
    field: 'eur',
    zhName: '欧元',
    cfetsCardLabel: 'EUR',
    cfetsPairLabel: 'EUR/CNY',
    safeCardLabel: 'EUR/USD',
    safePairLabel: 'EUR/USD',
    cfetsPlaceholder: '7.2760',
    safePlaceholder: '1.089147',
  },
  {
    code: 'HKD',
    field: 'hkd',
    zhName: '港币',
    cfetsCardLabel: 'HKD',
    cfetsPairLabel: 'HKD/CNY',
    safeCardLabel: 'HKD/USD',
    safePairLabel: 'HKD/USD',
    cfetsPlaceholder: '0.85603',
    safePlaceholder: '0.127692',
  },
  {
    code: 'JPY',
    field: 'jpy',
    zhName: '日元',
    cfetsCardLabel: '100JPY',
    cfetsPairLabel: '100JPY/CNY',
    safeCardLabel: 'JPY/USD',
    safePairLabel: 'JPY/USD',
    cfetsPlaceholder: '4.1921',
    safePlaceholder: '0.006251',
  },
  {
    code: 'GBP',
    field: 'gbp',
    zhName: '英镑',
    cfetsCardLabel: 'GBP',
    cfetsPairLabel: 'GBP/CNY',
    safeCardLabel: 'GBP/USD',
    safePairLabel: 'GBP/USD',
    cfetsPlaceholder: '8.7180',
    safePlaceholder: '1.304785',
  },
  {
    code: 'AUD',
    field: 'aud',
    zhName: '澳元',
    cfetsCardLabel: 'AUD',
    cfetsPairLabel: 'AUD/CNY',
    safeCardLabel: 'AUD/USD',
    safePairLabel: 'AUD/USD',
    cfetsPlaceholder: '4.4206',
    safePlaceholder: '0.661986',
  },
  {
    code: 'SGD',
    field: 'sgd',
    zhName: '新加坡元',
    cfetsCardLabel: 'SGD',
    cfetsPairLabel: 'SGD/CNY',
    safeCardLabel: 'SGD/USD',
    safePairLabel: 'SGD/USD',
    cfetsPlaceholder: '5.1793',
    safePlaceholder: '0.772000',
  },
  {
    code: 'CAD',
    field: 'cad',
    zhName: '加元',
    cfetsCardLabel: 'CAD',
    cfetsPairLabel: 'CAD/CNY',
    safeCardLabel: 'CAD/USD',
    safePairLabel: 'CAD/USD',
    cfetsPlaceholder: '4.6788',
    safePlaceholder: '0.698807',
  },
  {
    code: 'CHF',
    field: 'chf',
    zhName: '瑞士法郎',
    cfetsCardLabel: 'CHF',
    cfetsPairLabel: 'CHF/CNY',
    safeCardLabel: 'CHF/USD',
    safePairLabel: 'CHF/USD',
    cfetsPlaceholder: '7.9502',
    safePlaceholder: '1.191667',
  },
  {
    code: 'NZD',
    field: 'nzd',
    zhName: '新西兰元',
    cfetsCardLabel: 'NZD',
    cfetsPairLabel: 'NZD/CNY',
    safeCardLabel: 'NZD/USD',
    safePairLabel: 'NZD/USD',
    cfetsPlaceholder: '3.6274',
    safePlaceholder: '0.544231',
  },
] as const;

export const FX_CURRENCY_MAP: Record<FxCurrencyCode, FxCurrencyMeta> = FX_CURRENCY_CATALOG.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<FxCurrencyCode, FxCurrencyMeta>
);

export const FX_DISPLAY_MIN_LIMIT = 1;
export const FX_DISPLAY_MAX_LIMIT = FX_CURRENCY_CATALOG.length; // 10

export const DEFAULT_FX_DISPLAY_CONFIG: FxDisplayConfig = {
  currencies: ['USD', 'EUR', 'HKD', 'JPY'],
  maxDisplay: 4,
};

const VALID_CURRENCY_SET = new Set<string>(FX_CURRENCY_CATALOG.map((c) => c.code));

export function normalizeFxDisplayConfig(raw: unknown): FxDisplayConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      currencies: [...DEFAULT_FX_DISPLAY_CONFIG.currencies],
      maxDisplay: DEFAULT_FX_DISPLAY_CONFIG.maxDisplay,
    };
  }
  const obj = raw as { currencies?: unknown; maxDisplay?: unknown };

  const dedup: FxCurrencyCode[] = [];
  if (Array.isArray(obj.currencies)) {
    for (const item of obj.currencies) {
      if (typeof item !== 'string') continue;
      const code = item.trim().toUpperCase();
      if (VALID_CURRENCY_SET.has(code) && !dedup.includes(code as FxCurrencyCode)) {
        dedup.push(code as FxCurrencyCode);
      }
    }
  }

  const currencies =
    dedup.length > 0 ? dedup : [...DEFAULT_FX_DISPLAY_CONFIG.currencies];

  const rawLimit = Number(obj.maxDisplay);
  const maxDisplay = Number.isFinite(rawLimit)
    ? Math.min(FX_DISPLAY_MAX_LIMIT, Math.max(FX_DISPLAY_MIN_LIMIT, Math.round(rawLimit)))
    : DEFAULT_FX_DISPLAY_CONFIG.maxDisplay;

  return { currencies, maxDisplay };
}

export function getFxRateValueForCurrency(
  rates: FxRatesData | null | undefined,
  code: FxCurrencyCode,
  isSafe: boolean
): string | undefined {
  if (!rates) return undefined;
  if (isSafe && code === 'USD') {
    return rates.cny;
  }
  const meta = FX_CURRENCY_MAP[code];
  if (!meta) return undefined;
  return rates[meta.field];
}
