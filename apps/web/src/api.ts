import type {
  CalendarSourceSyncReport,
  CalendarSyncConfig,
  CalendarSyncKey,
  CityProfile,
  ComputedReminder,
  CustomReviewCycle,
  FxBenchmarkConfig,
  FxCurrencyCode,
  FxDisplayConfig,
  FxPolicy,
  FxRatesData,
  HolidayEntry,
  HolidayGreetingKey,
  HolidayOriginCategory,
  HolidayParticleEffect,
  NoticeImportEntry,
  NotificationChannelType,
  OccurrenceStatus,
  OnboardingProfile,
  ResolvedHolidayGreeting,
  ReminderPreset,
  ReminderRule,
  TrackCategory,
  TransitionAction,
  WorkspaceRole,
} from '@cc/core';

export interface UserInfo {
  id: string;
  email: string;
  name: string;
  wxpusherUid: string;
  icsToken: string;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  regionCode: string;
  regionName: string;
  allowSoloMode: boolean;
  fxPolicy: FxPolicy;
  fxCustomDay: number;
  fxBenchmarks: FxBenchmarkConfig[];
  fxDisplay?: FxDisplayConfig;
  onboardingProfile?: OnboardingProfile | null;
  smtpConfigured?: boolean;
  onboardingCompleted: boolean;
  role?: WorkspaceRole;
}

export interface OnboardingCompleteResponse {
  ok: boolean;
  generatedCount: number;
  archivedHistoryCount?: number;
  fxAdded?: number;
  manualRemindersCreated?: number;
  startMonth?: string;
  packStatuses?: Array<{ year: number; status: string; regionName: string }>;
  smtpConfigured?: boolean;
  invitedMemberStatus?: 'created' | 'existing_linked';
  invitedMemberName?: string;
  invitedMemberEmail?: string;
  invitedMemberInitialPassword?: string;
}

export interface ChangeRequestRow {
  id: string;
  requesterId: string;
  requesterName: string;
  requesterRole: WorkspaceRole;
  changeType:
    | 'fx_benchmarks_update'
    | 'recurring_stats_rule'
    | 'recurring_rule_update'
    | 'notice_import'
    | 'notification_channels_update'
    | 'city_pack_install'
    | 'reminder_preset_update'
    | 'holiday_sync'
    | 'calendar_sync_config';
  title: string;
  summary: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewerName: string;
  reviewComment: string;
  createdAt: string;
  reviewedAt: string;
}

export type FeedbackCategory = 'bug' | 'feature' | 'data' | 'other';

export interface FeedbackConfigResponse {
  recipientConfigured: boolean;
  recipientEmail: string;
  smtpConfigured: boolean;
}

export interface FeedbackSubmitPayload {
  category: FeedbackCategory;
  subject: string;
  message: string;
  contactEmail?: string;
  pageContext?: string;
  workspaceId?: string;
}

export interface FeedbackSubmitResponse {
  ok: boolean;
  id: string;
  deliveryStatus: 'sent' | 'dry_run' | 'failed' | 'unconfigured';
  deliveryMessage: string;
  errorMsg?: string;
  recipientEmail: string;
  mailtoUrl: string;
  emailSubject: string;
  emailText: string;
  createdAt: string;
}

export interface HolidayGreetingMedia {
  heroUrl: string | null;
  crestUrl: string | null;
  videoUrl: string | null;
  videoWebmUrl: string | null;
  hasVideo: boolean;
  hasCustomArtwork: boolean;
}

export interface HolidayGreetingActive extends ResolvedHolidayGreeting {
  media: HolidayGreetingMedia;
}

export interface HolidayGreetingCatalogItem {
  key: HolidayGreetingKey;
  name: string;
  shortLabel: string;
  emoji: string;
  category: HolidayOriginCategory;
  effect: HolidayParticleEffect;
  holidayStartDate: string;
  holidayEndDate: string;
  holidayDays: number;
  triggerDates: string[];
  hasVideo: boolean;
  hasCustomArtwork: boolean;
}

export interface HolidayGreetingResponse {
  today: string;
  active: HolidayGreetingActive | null;
  catalog: HolidayGreetingCatalogItem[];
}

export interface HolidayYearStatusRow {
  year: number;
  holidayCount: number;
  makeupCount: number;
  totalCount: number;
  source: 'holiday_cn_official' | 'builtin_default';
  papers: string[];
  syncedAt: string;
  mirrorUrl: string;
}

export interface HolidaySyncResponse {
  synced: boolean;
  preview: boolean;
  fallbackKept: boolean;
  year: number;
  holidayCount?: number;
  makeupCount?: number;
  recalculatedCount?: number;
  keptCount?: number;
  papers?: string[];
  mirrorUrl?: string;
  syncedAt?: string;
  entries?: HolidayEntry[];
  years?: HolidayYearStatusRow[];
  message: string;
}

export interface TodoOccurrenceSummary {
  id: string;
  ruleCode?: string;
  periodKey: string;
  category: TrackCategory;
  title: string;
  description?: string;
  startDate: string;
  deadlineDate: string;
  status: OccurrenceStatus;
  requireDualReview: boolean;
  preparerId: string;
  preparerName: string;
  reviewerId: string;
  reviewerName: string;
  workdaysRemaining: number;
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
    manualLockedCount?: number;
  };
}

export interface CalendarSyncRunResponse {
  ok: boolean;
  ranAt: string;
  target: CalendarSyncKey | 'all';
  holidaysSyncedYears: number[];
  taxUpdatedOccurrences: number;
  taxSkippedManualOccurrences?: number;
  taxPromotedYears: number[];
  fxUpdated: number;
  fxManualRequired: number;
  rolloverCreated: number;
  remindersCreated: number;
  remindersResolved: number;
  errors: string[];
  status: CalendarSyncStatusResponse;
}

export interface TodosResponse {
  today: string;
  myRole: WorkspaceRole;
  badgeCount: number;
  pendingReviews: TodoOccurrenceSummary[];
  upcomingDeadlines: TodoOccurrenceSummary[];
  manualUpdateReminders?: TodoOccurrenceSummary[];
  changeRequests: ChangeRequestRow[];
  pendingApprovalsCount: number;
  recentNotifications: Array<{
    id: string;
    occurrenceId: string;
    channel: string;
    title: string;
    body: string;
    status: string;
    errorMsg: string;
    sentAt: string;
  }>;
}

export type RegionOption = CityProfile;

export interface MemberItem {
  id: string;
  name: string;
  email: string;
  role: WorkspaceRole;
}

export interface OccurrenceItem {
  id: string;
  workspaceId: string;
  ruleCode: string;
  periodKey: string;
  category: TrackCategory;
  title: string;
  description: string;
  startDate: string;
  deadlineDate: string;
  requireDualReview: boolean;
  status: OccurrenceStatus;
  preparerId: string;
  preparerName: string;
  preparerCheckedAt: string;
  reviewerId: string;
  reviewerName: string;
  reviewerApprovedAt: string;
  filedById: string;
  filedByName: string;
  filedAt: string;
  receiptNo: string;
  fxRates: FxRatesData | null;
  reminders: ReminderRule[];
  computedReminders: ComputedReminder[];
  notifyEnabled: boolean;
  notifyChannels: NotificationChannelType[];
  workdaysRemaining: number;
  note: string;
  isRolloverExtended: boolean;
  rolloverReason: string;
  manualOverride?: boolean;
  manualOverrideReason?: string;
  manualOverrideAt?: string;
  manualOverrideBy?: string;
  officialDeadlineDate?: string;
}

export interface EffectiveFxCardItem {
  ruleCode: string;
  title: string;
  occurrenceId: string;
  sourcePeriodKey: string;
  effectiveDate: string;
  fromPreviousMonth: boolean;
  currentMonthPubDate?: string;
  currentMonthOccurrenceId?: string;
  fxRates: FxRatesData | null;
  occurrence: OccurrenceItem;
}

export interface CalendarMonthResponse {
  month: string;
  today: string;
  workspace: WorkspaceSummary;
  myRole: WorkspaceRole;
  pack: {
    id: string;
    packId: string;
    regionName: string;
    year: number;
    status: string;
    sourceName: string;
    verifiedAt: string;
  } | null;
  holidays: HolidayEntry[];
  occurrences: OccurrenceItem[];
  effectiveFxBenchmarks?: EffectiveFxCardItem[];
  members: MemberItem[];
  fxSyncStatus?: {
    syncedAt: string;
    updated: number;
    checked: number;
    failed: number;
    lastError?: string;
  } | null;
}

export interface AuditLogItem {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  beforeJson: string;
  afterJson: string;
  comment: string;
  createdAt: string;
}

export interface WorkspaceAuditLogItem extends AuditLogItem {
  occurrenceId: string;
  occurrenceTitle: string;
  occurrencePeriodKey: string;
  occurrenceCategory: string;
  occurrenceStatus: string;
  occurrenceExists: boolean;
}

export interface WorkspaceAuditResponse {
  logs: WorkspaceAuditLogItem[];
  total: number;
  sensitiveCount: number;
  hasMore: boolean;
}

export interface RulePackRow {
  id: string;
  packId: string;
  regionCode: string;
  regionName: string;
  category: TrackCategory;
  year: number;
  status: string;
  sourceName: string;
  sourceUrl: string;
  verifiedAt: string;
  payload: Record<string, unknown>;
}

export interface RecurringRuleRow {
  id: string;
  category: TrackCategory;
  ruleCode: string;
  title: string;
  description: string;
  requireDualReview: boolean;
  isActive: boolean;
  manualOverride?: boolean;
  updatedAt?: string;
  recurrence: {
    year?: number;
    frequency?: string;
    months?: number[];
    windowStartDay?: number;
    deadlineDay?: number;
    rolloverPolicy?: string;
  };
}

export interface NotificationChannelConfig {
  enabled: boolean;
  config: Record<string, string>;
}

export interface NotificationLogRow {
  id: string;
  channel: string;
  title: string;
  status: string;
  errorMsg: string;
  sentAt: string;
}

const TOKEN_KEY = 'cc_session_token';

export function getStoredToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setStoredToken(token: string): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  errorCode?: string;
  constructor(message: string, status: number, errorCode?: string) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (init.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, { ...init, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  if (!res.ok) {
    throw new ApiError(
      (data.error as string) || `请求失败 (HTTP ${res.status})`,
      res.status,
      data.errorCode as string | undefined
    );
  }
  return data as T;
}

export const api = {
  getPublicConfig: () =>
    request<{ demoMode: boolean; registrationMode: 'open' | 'invite' | 'closed' }>('/api/config'),

  getRegions: () => request<{ regions: RegionOption[] }>('/api/regions'),

  login: (email: string, password: string) =>
    request<{ token: string; user: UserInfo; workspaces: WorkspaceSummary[] }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: {
    email: string;
    password: string;
    name: string;
    workspaceName?: string;
    inviteCode?: string;
  }) =>
    request<{ token: string; user: UserInfo; workspaces: WorkspaceSummary[] }>(
      '/api/auth/register',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  demoSwitch: (email: string) =>
    request<{ token: string; user: UserInfo; workspaces: WorkspaceSummary[] }>(
      '/api/auth/demo-switch',
      { method: 'POST', body: JSON.stringify({ email }) }
    ),

  me: () =>
    request<{ user: UserInfo; workspaces: WorkspaceSummary[]; demoMode: boolean }>('/api/me'),

  resetIcsToken: () =>
    request<{ icsToken: string }>('/api/me/ics-token/reset', { method: 'POST' }),

  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    request<{ ok: boolean }>('/api/me/password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  completeOnboarding: (wsId: string, payload: Record<string, unknown>) =>
    request<OnboardingCompleteResponse>(
      `/api/workspaces/${wsId}/onboarding/complete`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  getCalendar: (wsId: string, month: string, today?: string) => {
    const qs = new URLSearchParams({ month });
    if (today) qs.set('today', today);
    return request<CalendarMonthResponse>(`/api/workspaces/${wsId}/calendar?${qs.toString()}`);
  },

  searchOccurrences: (
    wsId: string,
    params: { q: string; category?: string; status?: string }
  ) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    return request<{
      results: Array<{
        id: string;
        periodKey: string;
        category: TrackCategory;
        title: string;
        description: string;
        startDate: string;
        deadlineDate: string;
        status: OccurrenceStatus;
        note: string;
        receiptNo: string;
        fxRates: FxRatesData | null;
        preparerName: string;
        reviewerName: string;
      }>;
    }>(`/api/workspaces/${wsId}/occurrences/search?${qs.toString()}`);
  },

  createOccurrence: (wsId: string, payload: Record<string, unknown>) =>
    request<{ id: string }>(`/api/workspaces/${wsId}/occurrences`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOccurrence: (wsId: string, occId: string, payload: Record<string, unknown>) =>
    request<{ ok: boolean }>(`/api/workspaces/${wsId}/occurrences/${occId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteOccurrence: (wsId: string, occId: string, reason?: string) =>
    request<{ ok: boolean }>(`/api/workspaces/${wsId}/occurrences/${occId}`, {
      method: 'DELETE',
      body: reason !== undefined ? JSON.stringify({ reason }) : undefined,
    }),

  transitionOccurrence: (
    wsId: string,
    occId: string,
    payload: { action: TransitionAction; comment?: string; receiptNo?: string }
  ) =>
    request<{
      ok: boolean;
      status: OccurrenceStatus;
      notifiedReviewer: boolean;
      silencedReminders: boolean;
    }>(`/api/workspaces/${wsId}/occurrences/${occId}/transition`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAuditLogs: (wsId: string, occId: string) =>
    request<{ logs: AuditLogItem[] }>(`/api/workspaces/${wsId}/occurrences/${occId}/audit`),

  getWorkspaceAuditLogs: (
    wsId: string,
    params?: {
      scope?: 'all' | 'sensitive' | 'workflow' | 'item' | 'config';
      action?: string;
      year?: string;
      q?: string;
      limit?: number;
      offset?: number;
    }
  ) => {
    const qs = new URLSearchParams();
    if (params?.scope && params.scope !== 'all') qs.set('scope', params.scope);
    if (params?.action) qs.set('action', params.action);
    if (params?.year && params.year !== 'all') qs.set('year', params.year);
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.offset) qs.set('offset', String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<WorkspaceAuditResponse>(`/api/workspaces/${wsId}/audit${suffix}`);
  },

  fetchFx: (wsId: string, occId: string) =>
    request<{ ok: boolean; rates?: FxRatesData; notPublishedYet?: boolean; message: string }>(
      `/api/workspaces/${wsId}/occurrences/${occId}/fetch-fx`,
      { method: 'POST' }
    ),

  syncFx: (wsId: string, payload?: { month?: string; force?: boolean }) =>
    request<{
      ok: boolean;
      checked: number;
      updated: number;
      skippedFuture: number;
      skippedExisting: number;
      notPublishedYet: number;
      failed: number;
      syncedAt: string;
      errors: string[];
    }>(`/api/workspaces/${wsId}/fx/sync`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),

  updateFxDisplay: (
    wsId: string,
    payload: { currencies: FxCurrencyCode[]; maxDisplay: number }
  ) =>
    request<{ ok: boolean; fxDisplay: FxDisplayConfig }>(
      `/api/workspaces/${wsId}/fx/display`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  getRulePacks: (wsId: string) =>
    request<{ packs: RulePackRow[]; recurringRules: RecurringRuleRow[] }>(
      `/api/workspaces/${wsId}/rule-packs`
    ),

  verifyRulePack: (wsId: string, id: string) =>
    request<{ ok: boolean; status: string; verifiedAt: string }>(
      `/api/workspaces/${wsId}/rule-packs/${id}/verify`,
      { method: 'POST' }
    ),

  installCityPack: (wsId: string, regionCode: string) =>
    request<{ ok: boolean; regionCode: string; regionName: string; generatedCount: number }>(
      `/api/workspaces/${wsId}/rule-packs/install`,
      { method: 'POST', body: JSON.stringify({ regionCode }) }
    ),

  applyReminderPreset: (wsId: string, payload: { preset: ReminderPreset; baseTime: string }) =>
    request<{ ok: boolean; updatedCount: number; skippedCustomCount?: number }>(
      `/api/workspaces/${wsId}/reminders/preset`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  createRecurringRule: (wsId: string, payload: Record<string, unknown>) =>
    request<{ ok: boolean; itemId: string; generatedCount: number }>(
      `/api/workspaces/${wsId}/rules/recurring`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  updateRecurringRule: (wsId: string, itemId: string, payload: Record<string, unknown>) =>
    request<{
      ok: boolean;
      updatedCount: number;
      insertedCount: number;
      skippedManualCount: number;
    }>(`/api/workspaces/${wsId}/rules/recurring/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteRecurringRule: (wsId: string, itemId: string) =>
    request<{ ok: boolean; removedPending: number }>(
      `/api/workspaces/${wsId}/rules/recurring/${itemId}`,
      { method: 'DELETE' }
    ),

  previewImport: (
    wsId: string,
    payload: { rawText: string; year: number; defaultCategory: TrackCategory }
  ) =>
    request<{ entries: NoticeImportEntry[] }>(`/api/workspaces/${wsId}/import/preview`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  applyImport: (
    wsId: string,
    payload: { entries: NoticeImportEntry[]; updateExistingTax: boolean }
  ) =>
    request<{ ok: boolean; inserted: number; updated: number }>(
      `/api/workspaces/${wsId}/import/apply`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  updateWorkspace: (wsId: string, payload: Record<string, unknown>) =>
    request<WorkspaceSummary & { regionPackGeneratedCount?: number }>(`/api/workspaces/${wsId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  addMember: (
    wsId: string,
    payload: { name: string; email: string; password?: string; role: WorkspaceRole }
  ) =>
    request<MemberItem & { initialPassword?: string }>(`/api/workspaces/${wsId}/members`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetMemberPassword: (wsId: string, userId: string, payload?: { newPassword?: string }) =>
    request<{
      ok: boolean;
      userId: string;
      email: string;
      name: string;
      temporaryPassword: string;
    }>(`/api/workspaces/${wsId}/members/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),

  getNotificationSettings: (wsId: string) =>
    request<{
      channels: Record<string, NotificationChannelConfig>;
      logs: NotificationLogRow[];
      smtpConfigured?: boolean;
    }>(`/api/workspaces/${wsId}/notifications/settings`),

  saveNotificationSettings: (
    wsId: string,
    channels: Record<string, NotificationChannelConfig>
  ) =>
    request<{ ok: boolean }>(`/api/workspaces/${wsId}/notifications/settings`, {
      method: 'PUT',
      body: JSON.stringify({ channels }),
    }),

  testNotification: (wsId: string) =>
    request<{
      ok: boolean;
      outcomes: Array<{ channel: string; status: string; errorMsg?: string }>;
    }>(`/api/workspaces/${wsId}/notifications/test`, { method: 'POST' }),

  getExportSummary: (wsId: string, year: number) =>
    request<{
      workspaceName: string;
      year: number;
      summary: {
        totalItems: number;
        filedCount: number;
        voidedCount: number;
        sensitiveAuditCount: number;
        onTimeRate: number;
        dualReviewRate: number;
        exportedAt: string;
      };
      auditCount: number;
    }>(`/api/workspaces/${wsId}/export/summary?year=${year}`),

  downloadComplianceExcel: async (wsId: string, year: number): Promise<Blob> => {
    const token = getStoredToken();
    const res = await fetch(`/api/workspaces/${wsId}/export/excel?year=${year}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      let msg = `导出失败 (HTTP ${res.status})`;
      try {
        const j = (await res.json()) as { error?: string };
        if (j?.error) msg = j.error;
      } catch {
        // ignore
      }
      throw new ApiError(msg, res.status);
    }
    return res.blob();
  },

  fetchComplianceReportHtml: async (wsId: string, year: number): Promise<string> => {
    const token = getStoredToken();
    const res = await fetch(`/api/workspaces/${wsId}/export/report?year=${year}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      let msg = `加载打印件失败 (HTTP ${res.status})`;
      try {
        const j = (await res.json()) as { error?: string };
        if (j?.error) msg = j.error;
      } catch {
        // ignore
      }
      throw new ApiError(msg, res.status);
    }
    return res.text();
  },

  getHolidayStatus: (wsId: string) =>
    request<{ years: HolidayYearStatusRow[]; upstreamRepo: string }>(
      `/api/workspaces/${wsId}/holidays/status`
    ),

  getHolidayGreeting: (
    wsId: string,
    opts?: { holiday?: HolidayGreetingKey; date?: string }
  ) => {
    const qs = new URLSearchParams();
    if (opts?.holiday) qs.set('holiday', opts.holiday);
    if (opts?.date) qs.set('date', opts.date);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<HolidayGreetingResponse>(
      `/api/workspaces/${wsId}/holiday-greeting${suffix}`
    );
  },

  syncHolidays: (
    wsId: string,
    payload: { year: number; recalculatePending?: boolean; previewOnly?: boolean }
  ) =>
    request<HolidaySyncResponse>(`/api/workspaces/${wsId}/holidays/sync`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getCalendarSyncStatus: (wsId: string) =>
    request<CalendarSyncStatusResponse>(`/api/workspaces/${wsId}/calendar-sync/status`),

  runCalendarSync: (
    wsId: string,
    payload?: { target?: CalendarSyncKey | 'all'; force?: boolean }
  ) =>
    request<CalendarSyncRunResponse>(`/api/workspaces/${wsId}/calendar-sync/run`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),

  updateCalendarSyncConfig: (
    wsId: string,
    payload: Partial<CalendarSyncConfig> & { customCalendarReviewCycle?: CustomReviewCycle }
  ) =>
    request<{
      ok: boolean;
      config: CalendarSyncConfig;
      remindersCreated: number;
      remindersResolved: number;
      status: CalendarSyncStatusResponse;
    }>(`/api/workspaces/${wsId}/calendar-sync/config`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getTodos: (wsId: string) => request<TodosResponse>(`/api/workspaces/${wsId}/todos`),

  getChangeRequests: (wsId: string) =>
    request<{ requests: ChangeRequestRow[] }>(`/api/workspaces/${wsId}/change-requests`),

  submitChangeRequest: (
    wsId: string,
    payload: {
      changeType:
        | 'fx_benchmarks_update'
        | 'recurring_stats_rule'
        | 'recurring_rule_update'
        | 'notice_import'
        | 'notification_channels_update'
        | 'city_pack_install'
        | 'reminder_preset_update'
        | 'holiday_sync'
        | 'calendar_sync_config';
      title: string;
      summary: string;
      payload: Record<string, unknown>;
    }
  ) =>
    request<{ ok: boolean; id: string }>(`/api/workspaces/${wsId}/change-requests`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  reviewChangeRequest: (
    wsId: string,
    reqId: string,
    payload: { decision: 'approve' | 'reject'; comment?: string }
  ) =>
    request<{ ok: boolean; status: string; applySummary?: string }>(
      `/api/workspaces/${wsId}/change-requests/${reqId}/review`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  getFeedbackConfig: () => request<FeedbackConfigResponse>('/api/feedback/config'),

  submitFeedback: (payload: FeedbackSubmitPayload) =>
    request<FeedbackSubmitResponse>('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export interface IcsUrlEnv {
  origin: string;
  protocol: string;
  hostname: string;
  port?: string;
  userAgent?: string;
  maxTouchPoints?: number;
}

export interface IcsUrlInfo {
  /** Direct https:// or http:// feed URL (also used with ?download=1 for static .ics download) */
  httpUrl: string;
  /** webcal:// URL recognized by iOS Calendar for one-tap subscription */
  webcalUrl: string;
  /** Copyable subscription URL: webcal:// on standard-port HTTPS, https:// on custom-port TLS, http:// on non-TLS */
  recommendedUrl: string;
  isHttps: boolean;
  isLocalhost: boolean;
  hasCustomPort: boolean;
  isIos: boolean;
  isIpad: boolean;
  isIosInAppBrowser: boolean;
  /** True when iOS Safari/system browser can one-tap launch Apple Calendar via webcal:// */
  canOneTapIosSubscribe: boolean;
}

/**
 * Resolve .ics subscription URLs and iOS one-tap launch capability.
 * - Uses `webcal://` (the scheme registered by iOS Calendar; `webcals://` is rejected by Safari).
 * - Only enables iOS one-tap launch on HTTPS non-localhost non-in-app-browser contexts.
 * - Preserves `https://` for copyable manual subscription on non-standard HTTPS ports (e.g. :8443).
 */
export function resolveIcsUrlInfo(icsToken: string, env: IcsUrlEnv): IcsUrlInfo {
  const isHttps = env.protocol === 'https:';
  const httpUrl = `${env.origin}/api/ics/${icsToken}.ics`;
  const webcalUrl = httpUrl.replace(/^https?:\/\//, 'webcal://');
  const port = env.port ?? '';
  const hasCustomPort = Boolean(
    port && !((isHttps && port === '443') || (!isHttps && port === '80'))
  );
  const recommendedUrl = isHttps && !hasCustomPort ? webcalUrl : httpUrl;
  const host = env.hostname.toLowerCase();
  const isLocalhost =
    host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';

  const ua = env.userAgent ?? '';
  const maxTouchPoints = env.maxTouchPoints ?? 0;
  const isIpad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1);
  const isIos = /iPhone|iPod/i.test(ua) || isIpad;
  const isIosInAppBrowser =
    isIos &&
    /MicroMessenger|wxwork|DingTalk|Lark|Feishu|AlipayClient|Weibo|\bQQ\//i.test(ua);
  const canOneTapIosSubscribe = isIos && isHttps && !isLocalhost && !isIosInAppBrowser;

  return {
    httpUrl,
    webcalUrl,
    recommendedUrl,
    isHttps,
    isLocalhost,
    hasCustomPort,
    isIos,
    isIpad,
    isIosInAppBrowser,
    canOneTapIosSubscribe,
  };
}

/** Build the right subscription URL & iOS one-tap capability for the current browser environment */
export function buildIcsUrls(icsToken: string): IcsUrlInfo {
  return resolveIcsUrlInfo(icsToken, {
    origin: window.location.origin,
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    port: window.location.port,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
  });
}

/** Clipboard helper with iOS Safari / non-secure-context fallback */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to legacy copy path below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/* Apple iOS Calendar semantic color tokens (7 high-frequency finance categories + standalone daily note) */
export const CATEGORY_STYLE: Record<
  TrackCategory,
  {
    label: string;
    short: string;
    dot: string;
    pill: string;
    eventStrip: string;
    bar: string;
  }
> = {
  tax: {
    label: '税务申报',
    short: '税务',
    dot: 'bg-[#FF3B30]',
    pill: 'bg-[#FF3B30]/10 text-[#C41E15]',
    eventStrip: 'bg-[#FF3B30]/10 text-[#B91C1C] border-l-2 border-l-[#FF3B30]',
    bar: 'bg-[#FF3B30]',
  },
  invoice: {
    label: '发票管理',
    short: '发票',
    dot: 'bg-[#AF52DE]',
    pill: 'bg-[#AF52DE]/12 text-[#7E22CE]',
    eventStrip: 'bg-[#AF52DE]/12 text-[#7E22CE] border-l-2 border-l-[#AF52DE]',
    bar: 'bg-[#AF52DE]',
  },
  social_security: {
    label: '社保公积金',
    short: '社保',
    dot: 'bg-[#5856D6]',
    pill: 'bg-[#5856D6]/12 text-[#4338CA]',
    eventStrip: 'bg-[#5856D6]/12 text-[#4338CA] border-l-2 border-l-[#5856D6]',
    bar: 'bg-[#5856D6]',
  },
  treasury: {
    label: '资金/发薪',
    short: '资金',
    dot: 'bg-[#0D9488]',
    pill: 'bg-[#0D9488]/12 text-[#0F766E]',
    eventStrip: 'bg-[#0D9488]/12 text-[#0F766E] border-l-2 border-l-[#0D9488]',
    bar: 'bg-[#0D9488]',
  },
  closing: {
    label: '结账/年报',
    short: '结账',
    dot: 'bg-[#B45309]',
    pill: 'bg-[#B45309]/12 text-[#92400E]',
    eventStrip: 'bg-[#B45309]/12 text-[#92400E] border-l-2 border-l-[#B45309]',
    bar: 'bg-[#B45309]',
  },
  stats: {
    label: '统计申报',
    short: '统计',
    dot: 'bg-[#007AFF]',
    pill: 'bg-[#007AFF]/10 text-[#0055B3]',
    eventStrip: 'bg-[#007AFF]/10 text-[#0055B3] border-l-2 border-l-[#007AFF]',
    bar: 'bg-[#007AFF]',
  },
  fx_rebate: {
    label: '外汇/退税',
    short: '外汇',
    dot: 'bg-[#FF9500]',
    pill: 'bg-[#FF9500]/12 text-[#A85500]',
    eventStrip: 'bg-[#FF9500]/12 text-[#9A4E00] border-l-2 border-l-[#FF9500]',
    bar: 'bg-[#FF9500]',
  },
  other: {
    label: '其他待办',
    short: '其他',
    dot: 'bg-[#64748B]',
    pill: 'bg-[#64748B]/12 text-[#475569]',
    eventStrip: 'bg-[#64748B]/12 text-[#334155] border-l-2 border-l-[#64748B]',
    bar: 'bg-[#64748B]',
  },
  note: {
    label: '日常备注',
    short: '备注',
    dot: 'bg-[#34C759]',
    pill: 'bg-[#34C759]/12 text-[#1D7A36]',
    eventStrip: 'bg-[#34C759]/12 text-[#1D7A36] border-l-2 border-l-[#34C759]',
    bar: 'bg-[#34C759]',
  },
};

export const STATUS_STYLE: Record<OccurrenceStatus, { label: string; pill: string }> = {
  pending: {
    label: '待经办核对',
    pill: 'bg-black/[0.05] text-[#6E6E73]',
  },
  preparer_checked: {
    label: '待复核确认',
    pill: 'bg-[#FF9500]/12 text-[#A85500]',
  },
  reviewer_approved: {
    label: '复核通过·待报',
    pill: 'bg-[#007AFF]/10 text-[#0055B3]',
  },
  filed: {
    label: '已申报归档',
    pill: 'bg-[#34C759]/14 text-[#1D7A36]',
  },
  voided: {
    label: '已作废',
    pill: 'bg-black/[0.07] text-[#71717A] line-through',
  },
};

export const AUDIT_ACTION_META: Record<
  string,
  { label: string; pill: string; sensitive?: boolean }
> = {
  deleted: {
    label: '物理删除',
    pill: 'bg-[#FF3B30]/12 text-[#C41E15]',
    sensitive: true,
  },
  void: {
    label: '作废留痕',
    pill: 'bg-[#52525B]/12 text-[#3F3F46]',
    sensitive: true,
  },
  reopen: {
    label: '重新打开',
    pill: 'bg-[#FF9500]/14 text-[#9A4E00]',
    sensitive: true,
  },
  created: {
    label: '新增事项',
    pill: 'bg-[#007AFF]/10 text-[#0055B3]',
  },
  updated: {
    label: '编辑事项',
    pill: 'bg-black/[0.06] text-[#52525B]',
  },
  manual_override_locked: {
    label: '手工锁定防刷',
    pill: 'bg-[#5856D6]/12 text-[#4338CA]',
  },
  manual_override_released: {
    label: '解除手工锁定',
    pill: 'bg-[#007AFF]/10 text-[#0055B3]',
  },
  preparer_check: {
    label: '经办核对',
    pill: 'bg-[#FF9500]/12 text-[#A85500]',
  },
  reviewer_approve: {
    label: '复核放行',
    pill: 'bg-[#007AFF]/10 text-[#0055B3]',
  },
  reviewer_reject: {
    label: '退回修改',
    pill: 'bg-[#FF3B30]/10 text-[#C41E15]',
  },
  mark_filed: {
    label: '申报归档',
    pill: 'bg-[#34C759]/14 text-[#1D7A36]',
  },
  quick_complete: {
    label: '一键办结',
    pill: 'bg-[#34C759]/14 text-[#1D7A36]',
  },
  fx_rate_updated: {
    label: '维护汇率',
    pill: 'bg-[#FF9500]/12 text-[#9A4E00]',
  },
  fx_rate_fetched: {
    label: '同步汇率',
    pill: 'bg-[#FF9500]/12 text-[#9A4E00]',
  },
  fx_rate_auto_synced: {
    label: '自动同步汇率',
    pill: 'bg-[#34C759]/14 text-[#1D7A36]',
  },
  tax_calendar_auto_synced: {
    label: '自动同步征期',
    pill: 'bg-[#34C759]/14 text-[#1D7A36]',
  },
  calendar_sync_config_updated: {
    label: '日历同步策略',
    pill: 'bg-[#5856D6]/10 text-[#4338CA]',
  },
  manual_update_reminder_created: {
    label: '自动设手动提醒',
    pill: 'bg-[#FF9500]/14 text-[#9A4E00]',
  },
  manual_update_reminder_resolved: {
    label: '提醒自动停催',
    pill: 'bg-[#34C759]/14 text-[#1D7A36]',
  },
  workspace_update: {
    label: '空间配置',
    pill: 'bg-[#5856D6]/10 text-[#4338CA]',
  },
  onboarding_completed: {
    label: '空间初始化',
    pill: 'bg-[#5856D6]/10 text-[#4338CA]',
  },
  rule_pack_verified: {
    label: '规则包核验',
    pill: 'bg-[#34C759]/14 text-[#1D7A36]',
  },
  city_pack_installed: {
    label: '城市规则包',
    pill: 'bg-[#5856D6]/10 text-[#4338CA]',
  },
  holidays_synced: {
    label: '节假日同步',
    pill: 'bg-[#007AFF]/10 text-[#0055B3]',
  },
  reminder_preset_updated: {
    label: '提醒策略',
    pill: 'bg-[#5856D6]/10 text-[#4338CA]',
  },
  recurring_rule_created: {
    label: '新增周期规则',
    pill: 'bg-[#007AFF]/10 text-[#0055B3]',
  },
  recurring_rule_updated: {
    label: '修改周期规则',
    pill: 'bg-[#5856D6]/12 text-[#4338CA]',
  },
  recurring_rule_deleted: {
    label: '删除周期规则',
    pill: 'bg-[#FF3B30]/10 text-[#C41E15]',
  },
  notice_imported: {
    label: '批量导入',
    pill: 'bg-[#007AFF]/10 text-[#0055B3]',
  },
  change_request_submitted: {
    label: '提交审批',
    pill: 'bg-[#FF9500]/12 text-[#A85500]',
  },
  change_request_approved: {
    label: '审批通过',
    pill: 'bg-[#34C759]/14 text-[#1D7A36]',
  },
  change_request_rejected: {
    label: '审批驳回',
    pill: 'bg-[#FF3B30]/10 text-[#C41E15]',
  },
};

export function getAuditActionMeta(action: string): {
  label: string;
  pill: string;
  sensitive?: boolean;
} {
  return (
    AUDIT_ACTION_META[action] ?? {
      label: action,
      pill: 'bg-black/[0.06] text-[#52525B]',
    }
  );
}

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
  admin: '管理员',
  reviewer: '复核人',
  preparer: '经办人',
  viewer: '只读访客',
};

export interface NotificationChannelOption {
  id: NotificationChannelType;
  label: string;
  shortLabel: string;
  desc: string;
  workspaceEnabled: boolean;
}

export function getNotificationChannelOptions(
  workspaceChannels?: Record<string, NotificationChannelConfig>
): NotificationChannelOption[] {
  const vendor = workspaceChannels?.webhook?.config?.vendor;
  const webhookLabel =
    vendor === 'dingtalk'
      ? '钉钉群机器人'
      : vendor === 'feishu'
        ? '飞书群机器人'
        : vendor === 'wecom'
          ? '企业微信群机器人'
          : '办公群机器人';
  return [
    {
      id: 'ics',
      label: '系统日历 (.ics)',
      shortLabel: '系统日历',
      desc: '手机/电脑原生弹窗闹钟',
      workspaceEnabled: true,
    },
    {
      id: 'email',
      label: '邮件通知',
      shortLabel: '邮件',
      desc: workspaceChannels?.email?.config?.to || 'SMTP 邮件兜底提醒',
      workspaceEnabled: Boolean(workspaceChannels?.email?.enabled ?? true),
    },
    {
      id: 'serverchan',
      label: 'Server酱微信',
      shortLabel: 'Server酱',
      desc: '微信需关注方糖服务号',
      workspaceEnabled: Boolean(workspaceChannels?.serverchan?.enabled),
    },
    {
      id: 'wxpusher',
      label: 'WxPusher 微信',
      shortLabel: 'WxPusher',
      desc: '微信实时弹窗推送',
      workspaceEnabled: Boolean(workspaceChannels?.wxpusher?.enabled),
    },
    {
      id: 'webhook',
      label: webhookLabel,
      shortLabel: webhookLabel.replace('群机器人', ''),
      desc: '办公群机器人强提醒',
      workspaceEnabled: Boolean(workspaceChannels?.webhook?.enabled),
    },
    {
      id: 'custom_hook',
      label: '自建 HTTP Hook',
      shortLabel: 'HTTP Hook',
      desc: 'Bark / ntfy / 自建接口',
      workspaceEnabled: Boolean(workspaceChannels?.custom_hook?.enabled),
    },
  ];
}

export function getDefaultEnabledChannelIds(
  workspaceChannels?: Record<string, NotificationChannelConfig>
): NotificationChannelType[] {
  return getNotificationChannelOptions(workspaceChannels)
    .filter((ch) => ch.workspaceEnabled)
    .map((ch) => ch.id);
}

export function getFxBenchmarkMeta(
  ruleCode: string,
  title?: string
): { short: string; source: string } {
  switch (ruleCode) {
    case 'fx_rebate_monthly':
    case 'fx_cfets_first_workday':
      return {
        short: 'CFETS 首日',
        source: '中国外汇交易中心中间价（每月首个工作日）',
      };
    case 'fx_cfets_first_calendar_day':
      return {
        short: 'CFETS 1日',
        source: '中国外汇交易中心中间价（每月 1 日）',
      };
    case 'fx_customs_third_wednesday':
      return {
        short: '海关第3周三',
        source: '海关总署计征汇率（每月第 3 个星期三，次月适用）',
      };
    case 'fx_safe_month_end_usd':
      return {
        short: '外管月末率',
        source: '国家外汇管理局各种货币对美元折算率（月末最后工作日）',
      };
    case 'fx_boc_custom_day':
      return {
        short: '中行自定义',
        source: '中国银行现汇买入/折算价（企业自定义日期）',
      };
    default:
      return {
        short: '汇率基准',
        source: title || '官方外汇基准汇率',
      };
  }
}
