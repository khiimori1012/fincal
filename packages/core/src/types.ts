export type FinanceTrackCategory =
  | 'tax'
  | 'invoice'
  | 'social_security'
  | 'treasury'
  | 'closing'
  | 'stats'
  | 'fx_rebate'
  | 'other';

export type TrackCategory = FinanceTrackCategory | 'note';

export const FINANCE_TRACK_CATEGORIES: readonly FinanceTrackCategory[] = [
  'tax',
  'invoice',
  'social_security',
  'treasury',
  'closing',
  'stats',
  'fx_rebate',
  'other',
] as const;

export const ALL_TRACK_CATEGORIES: readonly TrackCategory[] = [
  ...FINANCE_TRACK_CATEGORIES,
  'note',
] as const;

export type NotificationChannelType =
  | 'ics'
  | 'serverchan'
  | 'wxpusher'
  | 'webhook'
  | 'email'
  | 'custom_hook';

export const NOTIFICATION_CHANNEL_TYPES: readonly NotificationChannelType[] = [
  'ics',
  'serverchan',
  'wxpusher',
  'webhook',
  'email',
  'custom_hook',
] as const;

export type OccurrenceStatus =
  | 'pending'
  | 'preparer_checked'
  | 'reviewer_approved'
  | 'filed'
  | 'voided';

export type WorkspaceRole = 'admin' | 'reviewer' | 'preparer' | 'viewer';

export type FxPolicy = 'first_workday' | 'first_calendar_day' | 'custom_day';

export type FxBenchmarkCode =
  | 'cfets_first_workday'
  | 'cfets_first_calendar_day'
  | 'safe_month_end_usd'
  | 'customs_third_wednesday'
  | 'boc_custom_day';

export interface FxBenchmarkConfig {
  code: FxBenchmarkCode;
  enabled: boolean;
  label: string;
  customDay?: number;
}

export type RulePackStatus = 'verified_official' | 'draft_predicted' | 'custom';

export interface HolidayEntry {
  date: string; // YYYY-MM-DD
  year: number;
  name: string;
  type: 'holiday' | 'makeup_workday';
}

export interface ReminderRule {
  id?: string;
  type: 'calendar_days_before' | 'workdays_before' | 'on_deadline' | 'exact_date';
  offset: number;
  date?: string; // YYYY-MM-DD, used when type === 'exact_date'
  time: string; // HH:mm in Asia/Shanghai
  level: 'info' | 'warning' | 'urgent';
  label?: string;
}

export interface ComputedReminder {
  triggerKey: string;
  triggerDate: string; // YYYY-MM-DD
  triggerTime: string; // HH:mm
  triggerIsoLocal: string; // YYYY-MM-DDTHH:mm:00+08:00
  level: 'info' | 'warning' | 'urgent';
  label: string;
}

export type FxCurrencyCode =
  | 'USD'
  | 'EUR'
  | 'HKD'
  | 'JPY'
  | 'GBP'
  | 'AUD'
  | 'SGD'
  | 'CAD'
  | 'CHF'
  | 'NZD';

export interface FxDisplayConfig {
  currencies: FxCurrencyCode[];
  maxDisplay: number; // 1..10
}

export interface FxRatesData {
  baseDate: string; // YYYY-MM-DD
  quoteUnit?: 'CNY' | 'USD'; // default 'CNY' (XX/CNY); 'USD' for SAFE (XX/USD)
  usd?: string; // USD/CNY when quoteUnit is 'CNY'
  cny?: string; // CNY/USD when quoteUnit is 'USD' (SAFE)
  eur?: string; // EUR/CNY or EUR/USD
  jpy?: string; // 100JPY/CNY or JPY/USD
  hkd?: string;
  gbp?: string;
  aud?: string;
  sgd?: string;
  cad?: string;
  chf?: string;
  nzd?: string;
  source: 'cfets_auto' | 'safe_auto' | 'boc_auto' | 'manual' | 'demo_seed';
  fetchedAt?: string;
  notes?: string;
}

export type CalendarSyncKey =
  | 'holidays'
  | 'tax_calendar'
  | 'fx_cfets'
  | 'fx_safe'
  | 'fx_boc'
  | 'stats_calendar'
  | 'custom_notes';

export type CalendarSyncMode = 'auto' | 'hybrid' | 'semi_auto' | 'manual_only';

export type CalendarSyncState =
  | 'synced'
  | 'partial'
  | 'manual_required'
  | 'error'
  | 'not_enabled';

export type CustomReviewCycle = 'monthly' | 'quarterly' | 'annual';

export interface CalendarSyncConfig {
  autoSyncEnabled: boolean;
  autoManualReminderEnabled: boolean;
  customCalendarReviewCycle: CustomReviewCycle;
  staticIcsReminderEnabled: boolean;
}

export interface CalendarSourceSyncReport {
  key: CalendarSyncKey;
  name: string;
  mode: CalendarSyncMode;
  modeLabel: string;
  supportsAutoUpdate: boolean;
  status: CalendarSyncState;
  sourceName: string;
  sourceUrl?: string;
  lastCheckedAt: string;
  lastSyncedAt?: string;
  summary: string;
  detail?: string;
  autoReminderActive: boolean;
  manualReminderIds: string[];
  manualReminderTitle?: string;
  manualReminderDeadline?: string;
  nextActionHint?: string;
}

export type ReminderPreset = 'escalating' | 'standard' | 'compact';

export type TaxpayerType = 'general' | 'small_scale';

export type PastPeriodHandling = 'skip' | 'mark_filed' | 'keep_pending';

export interface OnboardingFinanceTemplates {
  includeInvoiceCheck?: boolean;
  includePayroll?: boolean;
  payrollDay?: number;
  includeClosing?: boolean;
  closingDay?: number;
  includeAnnualReport?: boolean;
}

export interface OnboardingProfile {
  startMonth?: string; // YYYY-MM
  pastPeriodHandling?: PastPeriodHandling;
  taxpayerType?: TaxpayerType;
  includeSocialSecurity?: boolean;
  includePropertyTax?: boolean;
  includeDisabilityFund?: boolean;
  includeStats?: boolean;
  statsTitle?: string;
  statsFrequency?: 'monthly' | 'quarterly';
  statsStartDay?: number;
  statsDeadlineDay?: number;
  includeFx?: boolean;
  reminderPreset?: ReminderPreset;
  reminderTime?: string;
  financeTemplates?: OnboardingFinanceTemplates;
}

export interface CityProfile {
  code: string;
  name: string;
  countryCode?: string;
  countryName?: string;
  countryNameEn?: string;
  flag?: string;
  taxAuthority?: string;
  currency?: string;
  timezone?: string;
  isInternational?: boolean;
  fiscalYearNote?: string;
  highlights?: string[];
  socialSecurityWindow: string;
  socialSecurityEndDay: number;
  socialSecurityStartDay: number;
  propertyTaxMonths: number[];
  propertyTaxNote: string;
  disabilityFundMonths: [number, number]; // startMonth, endMonth
  disabilityFundNote: string;
  officialUrl: string;
  verified2026: boolean;
  note: string;
}

export interface RulePackRule {
  ruleCode: string;
  category: TrackCategory;
  title: string;
  description?: string;
  frequency: 'monthly' | 'quarterly' | 'annual';
  months?: number[]; // 1..12, defaults to all 12 for monthly, [1,4,7,10] for quarterly
  windowStartDay: number;
  defaultDeadlineDay: number; // 31 means last day of month
  deadlineOverrides?: Record<string, string>; // YYYY-MM -> YYYY-MM-DD
  windowEndOverrides?: Record<string, string>; // optional multi-month end e.g. annual settlement
  rolloverPolicy: 'none' | 'next_workday' | 'cn_tax_article_109';
  requireDualReview: boolean;
  defaultReminders: ReminderRule[];
}

export interface RulePackDefinition {
  packId: string;
  regionCode: string;
  regionName: string;
  category: TrackCategory;
  year: number;
  status: RulePackStatus;
  sourceName: string;
  sourceUrl?: string;
  verifiedAt?: string;
  notes?: string;
  rules: RulePackRule[];
}

export interface GeneratedOccurrenceDraft {
  ruleCode: string;
  periodKey: string; // YYYY-MM
  category: TrackCategory;
  title: string;
  description: string;
  startDate: string;
  deadlineDate: string;
  requireDualReview: boolean;
  reminders: ReminderRule[];
  isRolloverExtended?: boolean;
  rolloverReason?: string;
}

export type TransitionAction =
  | 'preparer_check'
  | 'reviewer_approve'
  | 'reviewer_reject'
  | 'mark_filed'
  | 'quick_complete'
  | 'reopen'
  | 'void';

export interface TransitionInput {
  currentStatus: OccurrenceStatus;
  action: TransitionAction;
  actorId: string;
  actorRole: WorkspaceRole;
  preparerCheckedById: string | null;
  requireDualReview: boolean;
  allowSoloMode: boolean;
  comment?: string;
}

export interface TransitionResult {
  ok: boolean;
  nextStatus?: OccurrenceStatus;
  errorCode?:
    | 'INVALID_TRANSITION'
    | 'FORBIDDEN_ROLE'
    | 'SELF_REVIEW_FORBIDDEN'
    | 'DUAL_REVIEW_REQUIRED'
    | 'REJECT_REASON_REQUIRED'
    | 'REASON_REQUIRED';
  errorMessage?: string;
}

export interface NoticeImportEntry {
  periodKey: string; // YYYY-MM
  title: string;
  category: TrackCategory;
  startDate: string;
  deadlineDate: string;
  description?: string;
}
