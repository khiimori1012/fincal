import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono, type Context, type Next } from 'hono';
import { cors } from 'hono/cors';
import {
  ALL_HOLIDAY_GREETING_KEYS,
  ALL_TRACK_CATEGORIES,
  buildHolidayMap,
  buildRemindersForPreset,
  buildScheduledHolidayWindows,
  computeRemindersForOccurrence,
  countWorkdaysUntil,
  DEFAULT_FX_REMINDERS,
  DEFAULT_NOTE_REMINDERS,
  DEFAULT_STATS_REMINDERS,
  DEFAULT_TAX_REMINDERS,
  generateFxRebateOccurrences,
  generateRecurringStatsOccurrences,
  generateStrongPassword,
  GLOBAL_COUNTRY_GROUPS,
  hasCustomExactReminders,
  HOLIDAY_GREETING_THEMES,
  isValidYmdDate,
  lastWorkdayOfMonth,
  normalizeFxDisplayConfig,
  parseNoticeOrCsv,
  resolveActiveHolidayGreeting,
  shanghaiNowParts,
  shanghaiTodayYmd as coreShanghaiTodayYmd,
  thirdWednesdayOfMonth,
  type CalendarSyncConfig,
  type CalendarSyncKey,
  type FxBenchmarkConfig,
  type FxDisplayConfig,
  type FxPolicy,
  type FxRatesData,
  type HolidayGreetingKey,
  type NotificationChannelType,
  type OccurrenceStatus,
  type OnboardingFinanceTemplates,
  type OnboardingProfile,
  type PastPeriodHandling,
  type ReminderPreset,
  type ReminderRule,
  type ScheduledHolidayWindow,
  type TaxpayerType,
  type TrackCategory,
  type TransitionAction,
  type WorkspaceRole,
  validateAndNormalizeReminderRules,
  validateStrongPassword,
  validateTransition,
} from '@cc/core';
import {
  hashPassword,
  randomId,
  randomSecretToken,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type SessionPayload,
} from './auth.js';
import {
  getOrCreateSessionSecret,
  isAutoFxBenchmarkRuleCode,
  loadHolidayEntries,
  parseWorkspaceFxBenchmarks,
  parseWorkspaceFxDisplay,
  parseWorkspaceOnboardingProfile,
  populateWorkspaceForRegion,
  SUPPORTED_REGIONS,
  syncWorkspaceFxOccurrences,
  type DB,
} from './db.js';
import {
  buildComplianceExcelBuffer,
  buildCompliancePrintableHtml,
  loadComplianceReportData,
} from './exports.js';
import {
  clearFxSyncCooldown,
  fetchOfficialRatesForOccurrence,
  getWorkspaceFxSyncStatus,
  isBocRuleCode,
  isPriorMonthEffectiveRuleCode,
  isSafeRuleCode,
  prevPeriodKey,
  resolveBoundaryPrevMonthFxRate,
  syncWorkspaceFxRates,
  type FxHttpFetcher,
} from './fx.js';
import {
  applyYearHolidaysAndRecalculate,
  fetchHolidayCnYear,
  getHolidayYearsStatus,
  type HolidayFetcher,
} from './holidays-sync.js';
import {
  getWorkspaceCalendarSyncStatus,
  MANUAL_UPDATE_REMINDER_PREFIX,
  reconcileWorkspaceManualUpdateReminders,
  resolveManualUpdateReminders,
  runWorkspaceCalendarSync,
  saveWorkspaceCalendarSyncConfig,
} from './calendar-sync.js';
import type { TaxCalendarFetcher } from './tax-sync.js';
import { generateIcsFeed, type IcsOccurrenceRow } from './ics.js';
import {
  dispatchToUserChannels,
  isSmtpConfigured,
  parseNotifyChannels,
  runReminderSweep,
  sendFeedbackEmail,
  type FeedbackEmailSender,
} from './notifications.js';
import {
  extractClientIp,
  isDemoModeEnabled,
  matchCorsOrigin,
  resolveRegistrationMode,
  SlidingWindowRateLimiter,
  verifyInviteCode,
} from './security.js';

type Variables = {
  user: SessionPayload;
};

interface MemberRow {
  role: WorkspaceRole;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  wxpusher_uid: string;
  ics_token: string;
}

function defaultRemindersForCategory(category: TrackCategory): ReminderRule[] {
  if (category === 'tax') return DEFAULT_TAX_REMINDERS;
  if (category === 'fx_rebate') return DEFAULT_FX_REMINDERS;
  if (category === 'note') return DEFAULT_NOTE_REMINDERS;
  return DEFAULT_STATS_REMINDERS;
}

function shanghaiTodayYmd(): string {
  return coreShanghaiTodayYmd();
}

const STATUS_LABEL_ZH: Record<string, string> = {
  pending: '待经办核对',
  preparer_checked: '待复核确认',
  reviewer_approved: '复核通过·待申报',
  filed: '已申报归档',
  voided: '已作废（留痕）',
};

const SENSITIVE_AUDIT_ACTIONS = ['deleted', 'void', 'reopen'] as const;

const AUDIT_SCOPE_ACTIONS: Record<string, readonly string[]> = {
  sensitive: SENSITIVE_AUDIT_ACTIONS,
  workflow: [
    'preparer_check',
    'reviewer_approve',
    'reviewer_reject',
    'mark_filed',
    'quick_complete',
    'reopen',
    'void',
  ],
  item: [
    'created',
    'updated',
    'deleted',
    'manual_override_locked',
    'manual_override_released',
    'fx_rate_updated',
    'fx_rate_fetched',
    'fx_rate_auto_synced',
  ],
  config: [
    'workspace_update',
    'onboarding_completed',
    'rule_pack_verified',
    'city_pack_installed',
    'holidays_synced',
    'tax_calendar_auto_synced',
    'calendar_sync_config_updated',
    'manual_update_reminder_created',
    'manual_update_reminder_resolved',
    'reminder_preset_updated',
    'recurring_rule_created',
    'recurring_rule_updated',
    'recurring_rule_deleted',
    'notice_imported',
    'change_request_submitted',
    'change_request_approved',
    'change_request_rejected',
    'member_password_reset',
    'ops_password_reset',
  ],
};

function buildOccurrenceAuditSnapshot(row: Record<string, unknown>): Record<string, unknown> {
  let fxRates: unknown = null;
  if (typeof row.fx_rates_json === 'string' && row.fx_rates_json.trim()) {
    try {
      fxRates = JSON.parse(row.fx_rates_json);
    } catch {
      fxRates = row.fx_rates_json;
    }
  }
  return {
    id: row.id ?? '',
    itemId: row.item_id ?? '',
    ruleCode: row.rule_code ?? '',
    periodKey: row.period_key ?? '',
    category: row.category ?? '',
    title: row.title ?? '',
    description: row.description ?? '',
    startDate: row.start_date ?? '',
    deadlineDate: row.deadline_date ?? '',
    requireDualReview: Boolean(row.require_dual_review),
    status: row.status ?? '',
    preparerId: row.preparer_id ?? '',
    preparerCheckedAt: row.preparer_checked_at ?? '',
    reviewerId: row.reviewer_id ?? '',
    reviewerApprovedAt: row.reviewer_approved_at ?? '',
    filedById: row.filed_by_id ?? '',
    filedAt: row.filed_at ?? '',
    receiptNo: row.receipt_no ?? '',
    fxRates,
    note: row.note ?? '',
    isRolloverExtended: Boolean(row.is_rollover_extended),
    rolloverReason: row.rollover_reason ?? '',
    createdAt: row.created_at ?? '',
    updatedAt: row.updated_at ?? '',
  };
}

export function createApp(
  db: DB,
  opts?: {
    staticDir?: string;
    holidayFetcher?: HolidayFetcher;
    taxCalendarFetcher?: TaxCalendarFetcher;
    fxFetcher?: FxHttpFetcher;
    autoSyncFx?: boolean;
    feedbackToEmail?: string;
    feedbackSender?: FeedbackEmailSender;
    feedbackRateLimitMax?: number;
    loginRateLimitMax?: number;
    registerRateLimitMax?: number;
    demoMode?: boolean;
    allowRegistration?: boolean;
    inviteCodes?: string[];
    publicBaseUrl?: string;
    corsOrigins?: string;
  }
) {
  const app = new Hono<{ Variables: Variables }>();
  const sessionSecret = getOrCreateSessionSecret(db);
  const startedAt = Date.now();
  const autoSyncFxEnabled = Boolean(opts?.autoSyncFx || opts?.fxFetcher);

  function getDemoMode(): boolean {
    return isDemoModeEnabled(opts?.demoMode);
  }

  function getRegPolicy() {
    return resolveRegistrationMode({
      allowRegistration: opts?.allowRegistration,
      inviteCodes: opts?.inviteCodes,
    });
  }

  function getRequestClientIp(c: Context): string {
    return extractClientIp({
      cfConnectingIp: c.req.header('cf-connecting-ip'),
      realIp: c.req.header('x-real-ip'),
      forwardedFor: c.req.header('x-forwarded-for'),
    });
  }

  async function autoSyncAfterBenchmarkChange(wsId: string): Promise<void> {
    if (!autoSyncFxEnabled) return;
    clearFxSyncCooldown(db, wsId);
    const today = shanghaiTodayYmd();
    if (opts?.fxFetcher) {
      await syncWorkspaceFxRates(db, wsId, {
        today,
        useCooldown: false,
        fetcher: opts.fxFetcher,
      }).catch(() => null);
      return;
    }
    const curMonth = today.slice(0, 7);
    await syncWorkspaceFxRates(db, wsId, {
      month: curMonth,
      today,
      useCooldown: false,
      timeoutMs: 4500,
    }).catch(() => null);
    void syncWorkspaceFxRates(db, wsId, {
      today,
      useCooldown: false,
      timeoutMs: 8000,
    }).catch(() => null);
  }

  // Global security response headers
  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    const forwardedProto = (c.req.header('x-forwarded-proto') || '').toLowerCase();
    const baseUrl = (opts?.publicBaseUrl ?? process.env.PUBLIC_BASE_URL ?? '').trim();
    if (forwardedProto === 'https' || baseUrl.startsWith('https://')) {
      c.header('Strict-Transport-Security', 'max-age=15552000');
    }
  });

  // Restricted CORS for API endpoints (same-origin requests pass normally without CORS)
  app.use(
    '/api/*',
    cors({
      origin: (origin) =>
        matchCorsOrigin(origin, {
          publicBaseUrl: opts?.publicBaseUrl,
          corsOrigins: opts?.corsOrigins,
          demoMode: opts?.demoMode,
        }),
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'],
      allowHeaders: ['Authorization', 'Content-Type'],
      maxAge: 600,
    })
  );

  // ---------------- Health Check (for Gatus / Ops) ----------------
  app.get('/api/health', (c) => {
    const dbCheck = db.prepare('SELECT 1 as ok').get() as { ok: number };
    const mem = process.memoryUsage();
    const backupRow = db
      .prepare("SELECT value FROM app_meta WHERE key = 'last_backup_at'")
      .get() as { value?: string } | undefined;
    return c.json({
      status: 'ok',
      dbOk: dbCheck?.ok === 1,
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      rssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
      ...(backupRow?.value ? { lastBackupAt: backupRow.value } : {}),
      timestamp: new Date().toISOString(),
    });
  });

  // ---------------- Public Runtime Config (Safe, No Secrets) ----------------
  app.get('/api/config', (c) => {
    const { mode } = getRegPolicy();
    return c.json({
      demoMode: getDemoMode(),
      registrationMode: mode,
    });
  });

  app.get('/api/regions', (c) =>
    c.json({ regions: SUPPORTED_REGIONS, countries: GLOBAL_COUNTRY_GROUPS })
  );

  // ---------------- Developer Feedback (Public + Optional Auth) ----------------
  const FEEDBACK_CATEGORY_LABELS: Record<string, string> = {
    bug: '问题反馈',
    feature: '功能建议',
    data: '数据纠错',
    other: '其他咨询',
  };
  const FEEDBACK_RATE_WINDOW_MS = 10 * 60 * 1000;
  const feedbackRateLimiter = new SlidingWindowRateLimiter({
    windowMs: FEEDBACK_RATE_WINDOW_MS,
    maxRequests: opts?.feedbackRateLimitMax ?? 8,
  });
  const loginIpRateLimiter = new SlidingWindowRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: opts?.loginRateLimitMax ?? 25,
  });
  const loginEmailRateLimiter = new SlidingWindowRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: opts?.loginRateLimitMax ?? 12,
  });
  const registerIpRateLimiter = new SlidingWindowRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: opts?.registerRateLimitMax ?? 10,
  });

  function resolveFeedbackRecipient(): string {
    const raw =
      opts?.feedbackToEmail !== undefined
        ? opts.feedbackToEmail
        : (process.env.FEEDBACK_TO_EMAIL ?? '');
    return raw.replace(/[\r\n]+/g, '').trim();
  }

  function buildFeedbackMailtoUrl(to: string, subject: string, body: string): string {
    const maxBodyLen = 1200;
    const trimmedBody =
      body.length > maxBodyLen
        ? `${body.slice(0, maxBodyLen)}\n\n……（正文较长，已截断，可在反馈弹窗中点击“复制反馈内容”粘贴完整信息）`
        : body;
    return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(trimmedBody)}`;
  }

  function formatShanghaiDateTime(date: Date): string {
    return shanghaiNowParts(date).datetime;
  }

  app.get('/api/feedback/config', (c) => {
    const recipientEmail = resolveFeedbackRecipient();
    const smtpConfigured = Boolean(opts?.feedbackSender) || isSmtpConfigured();
    // Avoid exposing developer email plaintext to public scrapers when server SMTP delivery is active
    const exposedRecipient = recipientEmail && !smtpConfigured ? recipientEmail : '';
    return c.json({
      recipientConfigured: Boolean(recipientEmail),
      recipientEmail: exposedRecipient,
      smtpConfigured,
    });
  });

  app.post('/api/feedback', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      category?: string;
      subject?: string;
      message?: string;
      contactEmail?: string;
      pageContext?: string;
      workspaceId?: string;
    };

    // Optional authentication to enrich feedback context if user is logged in
    const authHeader = c.req.header('Authorization') || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = bearer ? verifySessionToken(bearer, sessionSecret) : null;

    // Bounded per-client sliding-window rate limit
    const clientKey = session?.sub || getRequestClientIp(c);
    const rateCheck = feedbackRateLimiter.isLimited(clientKey);
    if (rateCheck.limited) {
      c.header('Retry-After', String(rateCheck.retryAfterSec));
      return c.json({ error: '提交过于频繁，请稍后再试' }, 429);
    }

    const rawCategory = (body.category || 'feature').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(FEEDBACK_CATEGORY_LABELS, rawCategory)) {
      return c.json({ error: '不支持的反馈类型' }, 400);
    }
    const category = rawCategory;
    const categoryLabel = FEEDBACK_CATEGORY_LABELS[category];

    const subject = (body.subject || '').replace(/[\r\n]+/g, ' ').trim();
    const message = (body.message || '').trim();
    const contactEmail = (body.contactEmail || '').replace(/[\r\n]+/g, '').trim();
    const pageContext = (body.pageContext || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
    const requestedWsId = (body.workspaceId || '').trim();

    if (subject.length < 2 || subject.length > 120) {
      return c.json({ error: '反馈主题需在 2 至 120 字之间' }, 400);
    }
    if (message.length < 5 || message.length > 3000) {
      return c.json({ error: '详细说明需在 5 至 3000 字之间' }, 400);
    }
    if (!session && !contactEmail) {
      return c.json({ error: '未登录时请填写您的工作邮箱，以便开发者识别所属公司并回复' }, 400);
    }
    if (contactEmail && (contactEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))) {
      return c.json({ error: session ? '请填写有效的联系邮箱，或留空提交' : '请填写有效的工作邮箱' }, 400);
    }

    feedbackRateLimiter.record(clientKey);

    let workspaceId = '';
    let workspaceShortName = '';
    let workspaceName = '';
    let userId = '';
    let userName = '';
    let userEmail = '';
    let matchedGuestNote = '';
    let matchedGuestSubjectTag = '';

    if (session) {
      const userRow = db
        .prepare('SELECT id, name, email FROM users WHERE id = ?')
        .get(session.sub) as { id: string; name: string; email: string } | undefined;
      if (userRow) {
        userId = userRow.id;
        userName = userRow.name;
        userEmail = userRow.email;
      }
      let wsRow: { id: string; name: string; region_name: string } | undefined;
      if (requestedWsId && getMembership(requestedWsId, session.sub)) {
        wsRow = db
          .prepare('SELECT id, name, region_name FROM workspaces WHERE id = ?')
          .get(requestedWsId) as { id: string; name: string; region_name: string } | undefined;
      } else {
        wsRow = db
          .prepare(
            `SELECT w.id, w.name, w.region_name
             FROM workspaces w
             JOIN workspace_members m ON m.workspace_id = w.id
             WHERE m.user_id = ?
             ORDER BY w.created_at ASC
             LIMIT 1`
          )
          .get(session.sub) as { id: string; name: string; region_name: string } | undefined;
      }
      if (wsRow) {
        workspaceId = wsRow.id;
        workspaceShortName = wsRow.name;
        workspaceName = `${wsRow.name}（${wsRow.region_name || '天津市'}）`;
      }
    } else if (contactEmail) {
      // Server-side-only company/account match by submitted email (never echoed back to unauthenticated client)
      const matchedUser = db
        .prepare('SELECT id, name, email FROM users WHERE lower(email) = lower(?) LIMIT 1')
        .get(contactEmail) as { id: string; name: string; email: string } | undefined;
      if (matchedUser) {
        const matchedWs = db
          .prepare(
            `SELECT w.id, w.name, w.region_name
             FROM workspaces w
             JOIN workspace_members m ON m.workspace_id = w.id
             WHERE m.user_id = ?
             ORDER BY w.created_at ASC
             LIMIT 1`
          )
          .get(matchedUser.id) as { id: string; name: string; region_name: string } | undefined;
        workspaceId = matchedWs?.id ?? '';
        workspaceName = matchedWs ? `${matchedWs.name}（${matchedWs.region_name || '天津市'}）` : '';
        userId = matchedUser.id;
        userName = matchedUser.name;
        userEmail = matchedUser.email;
        matchedGuestNote = matchedWs
          ? `${matchedUser.name} / ${matchedWs.name}（${matchedWs.region_name || '天津市'}）`
          : matchedUser.name;
        matchedGuestSubjectTag = matchedWs
          ? `关联公司:${matchedWs.name}·${matchedUser.name}`
          : `关联账号:${matchedUser.name}`;
      }
    }

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const feedbackId = randomId('fb');
    const recipientEmail = resolveFeedbackRecipient();
    const userAgent = (c.req.header('user-agent') || '').slice(0, 240);
    const replyTo =
      contactEmail || (userEmail && !userEmail.endsWith('@trade-demo.example.com') ? userEmail : '');

    const authSubjectTag =
      session && (workspaceShortName || userName)
        ? ` [${[workspaceShortName, userName].filter(Boolean).join(' · ')}]`
        : '';
    const clientEmailSubject = `[财历 FinCal 反馈 · ${categoryLabel}]${authSubjectTag} ${subject}`;
    const serverEmailSubject =
      !session && matchedGuestSubjectTag
        ? `[财历 FinCal 反馈 · ${categoryLabel}] [${matchedGuestSubjectTag}] ${subject}`
        : clientEmailSubject;

    const buildBodyLines = (includeServerMatch: boolean): string => {
      const lines = [
        `反馈编号：${feedbackId}`,
        `反馈类型：${categoryLabel}`,
        `提交时间：${formatShanghaiDateTime(nowDate)} (Asia/Shanghai)`,
        `反馈主题：${subject}`,
        session
          ? `提交账号：${userName || '已登录用户'}${userEmail ? ` <${userEmail}>` : ''}`
          : '提交账号：未登录访客',
        contactEmail ? `回复邮箱：${contactEmail}` : '',
        session && workspaceName ? `所属公司/空间：${workspaceName}` : '',
        includeServerMatch && matchedGuestNote
          ? `邮箱匹配系统账号（未登录态）：${matchedGuestNote}`
          : '',
        pageContext ? `页面上下文：${pageContext}` : '',
        '',
        '---------------- 反馈内容 ----------------',
        message,
      ].filter((line, idx, arr) => {
        if (line !== '') return true;
        return arr[idx + 1]?.startsWith('----');
      });
      return lines.join('\n');
    };

    const clientEmailText = buildBodyLines(false);
    const serverEmailText = buildBodyLines(true);

    db.prepare(
      `INSERT INTO feedback_submissions (
        id, workspace_id, workspace_name, user_id, user_name, user_email,
        category, subject, message, contact_email, page_context, user_agent,
        recipient_email, delivery_status, delivery_error, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      feedbackId,
      workspaceId,
      workspaceName,
      userId,
      userName,
      userEmail,
      category,
      subject,
      message,
      contactEmail,
      pageContext,
      userAgent,
      recipientEmail,
      recipientEmail ? 'pending' : 'unconfigured',
      '',
      nowIso
    );

    let deliveryStatus: 'sent' | 'dry_run' | 'failed' | 'unconfigured' = 'unconfigured';
    let deliveryError = '';
    let deliveryMessage = '反馈已保存至系统记录；当前环境未配置开发者邮箱（FEEDBACK_TO_EMAIL）。';

    if (recipientEmail) {
      const sender = opts?.feedbackSender ?? sendFeedbackEmail;
      const outcome = await sender({
        to: recipientEmail,
        subject: serverEmailSubject,
        text: serverEmailText,
        replyTo: replyTo || undefined,
      });
      deliveryStatus = outcome.status;
      deliveryError = outcome.errorMsg ?? '';
      if (deliveryStatus === 'sent') {
        deliveryMessage = '反馈邮件已发送至开发者邮箱，感谢你的宝贵建议！';
      } else if (deliveryStatus === 'dry_run') {
        deliveryMessage =
          '反馈已保存至本地记录，但当前服务端未配置 SMTP 发信，可点击下方按钮调起本机邮件客户端直接发送。';
      } else {
        deliveryMessage = session
          ? '反馈已保存至本地记录，但服务端邮件投递失败，可点击下方按钮通过本机邮件客户端发送。'
          : '反馈已保存至系统记录，开发者将尽快查看处理。';
      }
      db.prepare(
        'UPDATE feedback_submissions SET delivery_status = ?, delivery_error = ? WHERE id = ?'
      ).run(deliveryStatus, deliveryError, feedbackId);
    } else {
      deliveryError = '未配置 FEEDBACK_TO_EMAIL 环境变量';
      db.prepare('UPDATE feedback_submissions SET delivery_error = ? WHERE id = ?').run(
        deliveryError,
        feedbackId
      );
    }

    // Only expose plaintext recipientEmail / mailtoUrl when fallback is genuinely needed
    // (unconfigured SMTP dry_run, or authenticated user after SMTP failure)
    const shouldExposeFallbackRecipient =
      Boolean(recipientEmail) &&
      (deliveryStatus === 'dry_run' || (deliveryStatus === 'failed' && Boolean(session)));
    const exposedRecipientEmail = shouldExposeFallbackRecipient ? recipientEmail : '';
    const mailtoUrl = shouldExposeFallbackRecipient
      ? buildFeedbackMailtoUrl(recipientEmail, clientEmailSubject, clientEmailText)
      : '';

    return c.json(
      {
        ok: true,
        id: feedbackId,
        deliveryStatus,
        deliveryMessage,
        errorMsg: deliveryStatus === 'failed' ? deliveryError : undefined,
        recipientEmail: exposedRecipientEmail,
        mailtoUrl,
        emailSubject: clientEmailSubject,
        emailText: clientEmailText,
        createdAt: nowIso,
      },
      201
    );
  });

  // ---------------- Public Secret-Token .ics Subscription Feed ----------------
  app.options('/api/ics/:tokenFile', (c) => {
    return new Response(null, {
      status: 204,
      headers: {
        Allow: 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      },
    });
  });

  app.on(['GET', 'HEAD'], '/api/ics/:tokenFile', (c) => {
    const rawParam = c.req.param('tokenFile');
    const token = rawParam.endsWith('.ics') ? rawParam.slice(0, -4) : rawParam;
    const user = db
      .prepare('SELECT id, name FROM users WHERE ics_token = ?')
      .get(token) as { id: string; name: string } | undefined;

    if (!user) {
      return c.text('Invalid calendar subscription token', 404);
    }

    const wsRows = db
      .prepare(
        `SELECT w.id, w.name FROM workspaces w
         JOIN workspace_members m ON m.workspace_id = w.id
         WHERE m.user_id = ?`
      )
      .all(user.id) as Array<{ id: string; name: string }>;

    const wsIds = wsRows.map((w) => w.id);
    const holidays = loadHolidayEntries(db);
    let occurrences: IcsOccurrenceRow[] = [];
    if (wsIds.length > 0) {
      const placeholders = wsIds.map(() => '?').join(',');
      occurrences = db
        .prepare(
          `SELECT id, category, title, description, start_date, deadline_date,
                  status, reminders_json, notify_enabled, notify_channels_json, fx_rates_json, note, updated_at
           FROM item_occurrences
           WHERE workspace_id IN (${placeholders})
           ORDER BY deadline_date ASC`
        )
        .all(...wsIds) as IcsOccurrenceRow[];
    }

    const singleWsName = wsRows.length === 1 ? wsRows[0].name.trim() : '';
    const calName =
      wsRows.length === 1
        ? singleWsName
          ? `财历 FinCal · ${singleWsName}`
          : '财历 FinCal'
        : user.name.trim()
          ? `财历 FinCal (${user.name.trim()})`
          : '财历 FinCal';

    const ics = generateIcsFeed({
      calendarName: calName,
      occurrences,
      holidays,
    });

    const headers: Record<string, string> = {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'no-cache, max-age=300',
      Allow: 'GET, HEAD, OPTIONS',
      'X-Content-Type-Options': 'nosniff',
    };
    if (c.req.query('download') === '1') {
      headers['Content-Disposition'] = 'attachment; filename="fincal.ics"';
    }
    if (c.req.method === 'HEAD') {
      headers['Content-Length'] = String(Buffer.byteLength(ics, 'utf8'));
      return new Response(null, { status: 200, headers });
    }
    return new Response(ics, { status: 200, headers });
  });

  // ---------------- Auth Routes (Public) ----------------
  function buildAuthResponse(user: UserRow) {
    const token = signSessionToken(
      { sub: user.id, email: user.email, name: user.name },
      sessionSecret
    );
    const workspaces = db
      .prepare(
        `SELECT w.id, w.name, w.region_code as regionCode, w.region_name as regionName,
                w.allow_solo_mode as allowSoloMode, w.fx_policy as fxPolicy,
                w.fx_custom_day as fxCustomDay, w.fx_benchmarks_json as fxBenchmarksJson,
                w.fx_display_json as fxDisplayJson,
                w.onboarding_profile_json as onboardingProfileJson,
                w.onboarding_completed as onboardingCompleted, m.role
         FROM workspaces w
         JOIN workspace_members m ON m.workspace_id = w.id
         WHERE m.user_id = ?
         ORDER BY w.created_at ASC`
      )
      .all(user.id) as Array<Record<string, unknown>>;

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        wxpusherUid: user.wxpusher_uid,
        icsToken: user.ics_token,
      },
      workspaces: workspaces.map((w) => ({
        ...w,
        allowSoloMode: Boolean(w.allowSoloMode),
        onboardingCompleted: Boolean(w.onboardingCompleted),
        fxBenchmarks: parseWorkspaceFxBenchmarks(w.fxBenchmarksJson),
        fxDisplay: parseWorkspaceFxDisplay(w.fxDisplayJson),
        onboardingProfile: parseWorkspaceOnboardingProfile(w.onboardingProfileJson),
        smtpConfigured: isSmtpConfigured(),
      })),
    };
  }

  app.post('/api/auth/login', async (c) => {
    const clientIp = getRequestClientIp(c);
    const ipLimit = loginIpRateLimiter.isLimited(`ip:${clientIp}`);
    if (ipLimit.limited) {
      c.header('Retry-After', String(ipLimit.retryAfterSec));
      return c.json({ error: '登录尝试过于频繁，请稍后再试' }, 429);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      email?: string;
      password?: string;
    };
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    if (!email || !password) {
      return c.json({ error: '请输入邮箱和密码' }, 400);
    }

    const emailLimit = loginEmailRateLimiter.isLimited(`email:${email}`);
    if (emailLimit.limited) {
      c.header('Retry-After', String(emailLimit.retryAfterSec));
      return c.json({ error: '该账号登录失败次数过多，请 15 分钟后再试' }, 429);
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as
      | UserRow
      | undefined;
    if (!user || !verifyPassword(password, user.password_hash)) {
      loginIpRateLimiter.record(`ip:${clientIp}`);
      loginEmailRateLimiter.record(`email:${email}`);
      return c.json({ error: '邮箱或密码错误' }, 401);
    }
    return c.json(buildAuthResponse(user));
  });

  app.post('/api/auth/register', async (c) => {
    const clientIp = getRequestClientIp(c);
    const regLimit = registerIpRateLimiter.isLimited(`reg:${clientIp}`);
    if (regLimit.limited) {
      c.header('Retry-After', String(regLimit.retryAfterSec));
      return c.json({ error: '注册尝试过于频繁，请稍后再试' }, 429);
    }

    const { mode: regMode, inviteCodes } = getRegPolicy();
    if (regMode === 'closed') {
      return c.json({ error: '当前系统已关闭公开注册，请联系管理员开户' }, 403);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      email?: string;
      password?: string;
      name?: string;
      workspaceName?: string;
      inviteCode?: string;
    };

    if (regMode === 'invite') {
      const candidateCode = (body.inviteCode || '').trim();
      if (!verifyInviteCode(candidateCode, inviteCodes)) {
        registerIpRateLimiter.record(`reg:${clientIp}`);
        return c.json(
          { error: '内测邀请码无效或已停用，请向管理员获取有效邀请码', errorCode: 'INVALID_INVITE_CODE' },
          403
        );
      }
    }

    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    const name = (body.name || '').trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) {
      return c.json({ error: '请提供有效的工作邮箱与姓名' }, 400);
    }
    const pwCheck = validateStrongPassword(password);
    if (!pwCheck.valid) {
      return c.json({ error: pwCheck.message, errorCode: 'WEAK_PASSWORD' }, 400);
    }
    const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (exists) {
      registerIpRateLimiter.record(`reg:${clientIp}`);
      return c.json({ error: '该邮箱已注册' }, 409);
    }

    registerIpRateLimiter.record(`reg:${clientIp}`);

    const now = new Date().toISOString();
    const userId = randomId('u');
    const wsId = randomId('ws');
    const icsToken = randomSecretToken('ics');
    const passHash = hashPassword(password);

    const tx = db.transaction(() => {
      db.prepare(
        'INSERT INTO users (id, email, password_hash, name, wxpusher_uid, ics_token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(userId, email, passHash, name, '', icsToken, now);
      db.prepare(
        'INSERT INTO workspaces (id, name, region_code, region_name, allow_solo_mode, fx_policy, fx_custom_day, onboarding_completed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)'
      ).run(
        wsId,
        (body.workspaceName || `${name}的合规空间`).trim(),
        'CN-120000',
        '天津市',
        1,
        'first_workday',
        1,
        now
      );
      db.prepare(
        'INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?)'
      ).run(wsId, userId, 'admin', now);
    });
    tx();

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow;
    return c.json(buildAuthResponse(user), 201);
  });

  // Demo quick-switch for localhost evaluation (disabled if DEMO_MODE=false)
  app.post('/api/auth/demo-switch', async (c) => {
    if (!getDemoMode()) {
      return c.json({ error: '演示快捷切换已关闭' }, 403);
    }
    const body = (await c.req.json().catch(() => ({}))) as { email?: string };
    const email = (body.email || 'lin@trade-demo.example.com').trim().toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as
      | UserRow
      | undefined;
    if (!user) {
      return c.json({ error: '演示账号不存在' }, 404);
    }
    return c.json(buildAuthResponse(user));
  });

  // ---------------- Authenticated Middleware ----------------
  app.use('/api/me*', authMiddleware);
  app.use('/api/workspaces/*', authMiddleware);

  async function authMiddleware(c: Context<{ Variables: Variables }>, next: Next) {
    const authHeader = c.req.header('Authorization') || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const payload = bearer ? verifySessionToken(bearer, sessionSecret) : null;
    if (!payload) {
      return c.json({ error: '未登录或会话已过期' }, 401);
    }
    c.set('user', payload);
    await next();
  }

  function getMembership(workspaceId: string, userId: string): MemberRow | undefined {
    return db
      .prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?')
      .get(workspaceId, userId) as MemberRow | undefined;
  }

  function appendAudit(params: {
    workspaceId: string;
    occurrenceId?: string;
    actorId: string;
    actorName: string;
    actorRole: string;
    action: string;
    before?: unknown;
    after?: unknown;
    comment?: string;
  }) {
    db.prepare(
      `INSERT INTO audit_logs
       (id, workspace_id, occurrence_id, actor_id, actor_name, actor_role, action, before_json, after_json, comment, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      randomId('aud'),
      params.workspaceId,
      params.occurrenceId ?? '',
      params.actorId,
      params.actorName,
      params.actorRole,
      params.action,
      JSON.stringify(params.before ?? {}),
      JSON.stringify(params.after ?? {}),
      params.comment ?? '',
      new Date().toISOString()
    );
  }

  // ---------------- Current User ----------------
  app.get('/api/me', (c) => {
    const session = c.get('user');
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(session.sub) as
      | UserRow
      | undefined;
    if (!user) return c.json({ error: '用户不存在' }, 404);
    const data = buildAuthResponse(user);
    return c.json({
      user: data.user,
      workspaces: data.workspaces,
      demoMode: getDemoMode(),
    });
  });

  app.post('/api/me/ics-token/reset', (c) => {
    const session = c.get('user');
    const nextToken = randomSecretToken('ics');
    db.prepare('UPDATE users SET ics_token = ? WHERE id = ?').run(nextToken, session.sub);
    return c.json({ icsToken: nextToken });
  });

  app.post('/api/me/password', async (c) => {
    const session = c.get('user');
    const body = (await c.req.json().catch(() => ({}))) as {
      currentPassword?: string;
      newPassword?: string;
    };
    const currentPassword = body.currentPassword || '';
    const newPassword = body.newPassword || '';
    if (!currentPassword) {
      return c.json({ error: '请输入当前密码' }, 400);
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(session.sub) as
      | UserRow
      | undefined;
    if (!user) return c.json({ error: '用户不存在' }, 404);
    if (!verifyPassword(currentPassword, user.password_hash)) {
      return c.json({ error: '当前密码不正确' }, 400);
    }
    const pwCheck = validateStrongPassword(newPassword);
    if (!pwCheck.valid) {
      return c.json({ error: pwCheck.message, errorCode: 'WEAK_PASSWORD' }, 400);
    }
    if (newPassword === currentPassword) {
      return c.json({ error: '新密码不能与当前密码相同' }, 400);
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(newPassword),
      user.id
    );
    return c.json({ ok: true });
  });

  // ---------------- Workspace Settings & Members ----------------
  app.patch('/api/workspaces/:wsId', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member) return c.json({ error: '无权访问该空间' }, 403);
    if (member.role !== 'admin') {
      return c.json({ error: '仅管理员可修改空间合规与系统设置' }, 403);
    }

    const current = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(wsId) as
      | Record<string, unknown>
      | undefined;
    if (!current) return c.json({ error: '空间不存在' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as {
      name?: string;
      regionCode?: string;
      regionName?: string;
      allowSoloMode?: boolean;
      fxPolicy?: FxPolicy;
      fxCustomDay?: number;
      fxBenchmarks?: FxBenchmarkConfig[];
      fxDisplay?: FxDisplayConfig;
      regenerateFutureFx?: boolean;
      syncRegionPack?: boolean;
    };

    const prevRegionCode = (current.region_code as string) || 'CN-120000';
    const nextName = body.name?.trim() || (current.name as string);
    const nextRegionCode = body.regionCode || prevRegionCode;
    const regionMeta = SUPPORTED_REGIONS.find((r) => r.code === nextRegionCode);
    const nextRegionName =
      body.regionName || regionMeta?.name || (current.region_name as string) || '天津市';
    const nextSolo =
      typeof body.allowSoloMode === 'boolean'
        ? body.allowSoloMode
          ? 1
          : 0
        : (current.allow_solo_mode as number);
    const nextFxPolicy: FxPolicy = body.fxPolicy || (current.fx_policy as FxPolicy);
    const nextFxDay =
      typeof body.fxCustomDay === 'number'
        ? Math.min(28, Math.max(1, body.fxCustomDay))
        : (current.fx_custom_day as number);
    const nextBenchmarks =
      body.fxBenchmarks && Array.isArray(body.fxBenchmarks) && body.fxBenchmarks.length > 0
        ? body.fxBenchmarks
        : parseWorkspaceFxBenchmarks(current.fx_benchmarks_json);
    const nextFxDisplay = body.fxDisplay
      ? normalizeFxDisplayConfig(body.fxDisplay)
      : parseWorkspaceFxDisplay(current.fx_display_json);

    db.prepare(
      'UPDATE workspaces SET name = ?, region_code = ?, region_name = ?, allow_solo_mode = ?, fx_policy = ?, fx_custom_day = ?, fx_benchmarks_json = ?, fx_display_json = ? WHERE id = ?'
    ).run(
      nextName,
      nextRegionCode,
      nextRegionName,
      nextSolo,
      nextFxPolicy,
      nextFxDay,
      JSON.stringify(nextBenchmarks),
      JSON.stringify(nextFxDisplay),
      wsId
    );

    let regionPackGeneratedCount: number | undefined;
    if (body.syncRegionPack && nextRegionCode !== prevRegionCode && regionMeta) {
      const populated = populateWorkspaceForRegion(db, {
        workspaceId: wsId,
        ownerUserId: session.sub,
        regionCode: regionMeta.code,
        regionName: regionMeta.name,
        fxPolicy: nextFxPolicy,
        fxCustomDay: nextFxDay,
        includeStats: false,
        includeFx: false,
        reminderPreset: 'escalating',
      });
      regionPackGeneratedCount = populated.generatedCount;
      reconcileWorkspaceManualUpdateReminders(db, wsId);
    }

    if (body.fxBenchmarks) {
      syncWorkspaceFxOccurrences(db, wsId, session.sub, nextBenchmarks, [2026, 2027]);
      await autoSyncAfterBenchmarkChange(wsId);
    } else if (body.regenerateFutureFx) {
      const holidayMap = buildHolidayMap(loadHolidayEntries(db));
      const pendingFx = db
        .prepare(
          `SELECT id, period_key FROM item_occurrences
           WHERE workspace_id = ? AND category = 'fx_rebate' AND status = 'pending'
             AND COALESCE(manual_override, 0) = 0`
        )
        .all(wsId) as Array<{ id: string; period_key: string }>;

      const years = new Set(pendingFx.map((p) => Number(p.period_key.slice(0, 4))));
      const byPeriod = new Map<string, string>();
      for (const y of years) {
        for (const d of generateFxRebateOccurrences(y, nextFxPolicy, nextFxDay, holidayMap)) {
          byPeriod.set(d.periodKey, d.deadlineDate);
        }
      }
      const upd = db.prepare(
        'UPDATE item_occurrences SET start_date = ?, deadline_date = ?, updated_at = ? WHERE id = ?'
      );
      const now = new Date().toISOString();
      for (const p of pendingFx) {
        const dt = byPeriod.get(p.period_key);
        if (dt) upd.run(dt, dt, now, p.id);
      }
    }

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'workspace_update',
      before: {
        allowSoloMode: Boolean(current.allow_solo_mode),
        fxPolicy: current.fx_policy,
      },
      after: { allowSoloMode: Boolean(nextSolo), fxPolicy: nextFxPolicy },
      comment: `更新空间配置（单人试用模式=${Boolean(nextSolo) ? '开启' : '关闭'}，汇率口径=${nextFxPolicy}）`,
    });

    return c.json({
      id: wsId,
      name: nextName,
      regionCode: nextRegionCode,
      ...(typeof regionPackGeneratedCount === 'number'
        ? { regionPackGeneratedCount }
        : {}),
      regionName: nextRegionName,
      allowSoloMode: Boolean(nextSolo),
      fxPolicy: nextFxPolicy,
      fxCustomDay: nextFxDay,
      fxBenchmarks: nextBenchmarks,
      fxDisplay: nextFxDisplay,
    });
  });

  // ---------------- First-Time Registration Onboarding Wizard ----------------
  app.post('/api/workspaces/:wsId/onboarding/complete', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role !== 'admin') {
      return c.json({ error: '仅管理员可执行空间初始化配置' }, 403);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      workspaceName?: string;
      regionCode?: string;
      allowSoloMode?: boolean;
      startMonth?: string;
      pastPeriodHandling?: PastPeriodHandling;
      taxpayerType?: TaxpayerType;
      includeSocialSecurity?: boolean;
      includePropertyTax?: boolean;
      includeDisabilityFund?: boolean;
      financeTemplates?: OnboardingFinanceTemplates;
      fxPolicy?: FxPolicy;
      fxCustomDay?: number;
      includeStats?: boolean;
      statsTitle?: string;
      statsFrequency?: 'monthly' | 'quarterly';
      statsStartDay?: number;
      statsDeadlineDay?: number;
      includeFx?: boolean;
      fxBenchmarks?: FxBenchmarkConfig[];
      fxDisplay?: FxDisplayConfig;
      reminderPreset?: ReminderPreset;
      reminderTime?: string;
      inviteMember?: { name?: string; email?: string; role?: WorkspaceRole; password?: string };
      channels?: Record<string, { enabled: boolean; config: Record<string, string> }>;
    };

    const regionCode = body.regionCode || 'CN-120000';
    const regionMeta =
      SUPPORTED_REGIONS.find((r) => r.code === regionCode) ?? SUPPORTED_REGIONS[0];
    const allowSolo = Boolean(body.allowSoloMode);
    const fxPolicy: FxPolicy = body.fxPolicy || 'first_workday';
    const fxCustomDay = Math.min(28, Math.max(1, body.fxCustomDay || 1));
    const now = new Date().toISOString();
    const todayYmd = shanghaiTodayYmd();
    const currentMonth = todayYmd.slice(0, 7);
    const startMonth =
      body.startMonth && /^\d{4}-\d{2}$/.test(body.startMonth) ? body.startMonth : currentMonth;
    const pastPeriodHandling: PastPeriodHandling =
      body.pastPeriodHandling === 'mark_filed' ||
      body.pastPeriodHandling === 'keep_pending' ||
      body.pastPeriodHandling === 'skip'
        ? body.pastPeriodHandling
        : 'skip';
    const taxpayerType: TaxpayerType =
      body.taxpayerType === 'small_scale' ? 'small_scale' : 'general';
    const includeSocialSecurity = body.includeSocialSecurity ?? true;
    const includePropertyTax = body.includePropertyTax ?? true;
    const includeDisabilityFund = body.includeDisabilityFund ?? true;
    const includeStats = body.includeStats ?? true;
    const includeFx = body.includeFx ?? true;
    const reminderPreset: ReminderPreset =
      body.reminderPreset === 'standard' || body.reminderPreset === 'compact'
        ? body.reminderPreset
        : 'escalating';
    const reminderTime = /^\d{2}:\d{2}$/.test(body.reminderTime || '')
      ? body.reminderTime!
      : '09:00';
    const financeTemplates: OnboardingFinanceTemplates = {
      includeInvoiceCheck: Boolean(body.financeTemplates?.includeInvoiceCheck),
      includePayroll: Boolean(body.financeTemplates?.includePayroll),
      payrollDay: Math.min(28, Math.max(1, Math.round(body.financeTemplates?.payrollDay || 15))),
      includeClosing: Boolean(body.financeTemplates?.includeClosing),
      closingDay: Math.min(31, Math.max(1, Math.round(body.financeTemplates?.closingDay || 28))),
      includeAnnualReport: Boolean(body.financeTemplates?.includeAnnualReport),
    };

    // Validate partial invite fields explicitly instead of silently ignoring
    const inviteName = (body.inviteMember?.name || '').trim();
    const inviteEmailRaw = (body.inviteMember?.email || '').trim().toLowerCase();
    if (!allowSolo && (inviteName || inviteEmailRaw)) {
      if (!inviteName || !inviteEmailRaw) {
        return c.json({ error: '邀请复核人时请同时填写姓名与有效邮箱，或将两项留空' }, 400);
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmailRaw)) {
        return c.json({ error: '复核人邮箱格式不正确' }, 400);
      }
      if (inviteEmailRaw === session.email.toLowerCase()) {
        return c.json({ error: '复核人不能填写自己的邮箱，请填写同事邮箱或切换单人模式' }, 400);
      }
    }

    const providedInvitePassword = body.inviteMember?.password ?? '';
    if (!allowSolo && inviteName && inviteEmailRaw && providedInvitePassword) {
      const pwCheck = validateStrongPassword(providedInvitePassword);
      if (!pwCheck.valid) {
        return c.json(
          { error: `复核人初始${pwCheck.message}`, errorCode: 'WEAK_PASSWORD' },
          400
        );
      }
    }

    const onboardingProfile: OnboardingProfile = {
      startMonth,
      pastPeriodHandling,
      taxpayerType,
      includeSocialSecurity,
      includePropertyTax,
      includeDisabilityFund,
      includeStats,
      statsTitle: (body.statsTitle || '统计联网直报（一套表月报）').trim(),
      statsFrequency: body.statsFrequency === 'quarterly' ? 'quarterly' : 'monthly',
      statsStartDay: Math.min(28, Math.max(1, body.statsStartDay || 1)),
      statsDeadlineDay: Math.min(31, Math.max(1, body.statsDeadlineDay || 7)),
      includeFx,
      reminderPreset,
      reminderTime,
      financeTemplates,
    };

    const nextFxDisplay = body.fxDisplay ? normalizeFxDisplayConfig(body.fxDisplay) : null;

    db.prepare(
      `UPDATE workspaces
       SET name = COALESCE(NULLIF(?, ''), name),
           region_code = ?, region_name = ?, allow_solo_mode = ?,
           fx_policy = ?, fx_custom_day = ?, onboarding_profile_json = ?,
           fx_display_json = COALESCE(?, fx_display_json),
           onboarding_completed = 1
       WHERE id = ?`
    ).run(
      (body.workspaceName || '').trim(),
      regionMeta.code,
      regionMeta.name,
      allowSolo ? 1 : 0,
      fxPolicy,
      fxCustomDay,
      JSON.stringify(onboardingProfile),
      nextFxDisplay ? JSON.stringify(nextFxDisplay) : null,
      wsId
    );

    // Optional invite teammate during onboarding (e.g. finance manager reviewer)
    let invitedReviewerId = '';
    let invitedMemberInitialPassword: string | undefined;
    let invitedMemberStatus: 'created' | 'existing_linked' | undefined;
    if (!allowSolo && inviteName && inviteEmailRaw) {
      let inviteUser = db
        .prepare('SELECT * FROM users WHERE email = ?')
        .get(inviteEmailRaw) as UserRow | undefined;
      if (!inviteUser) {
        let invitePassword = providedInvitePassword;
        if (!invitePassword) {
          invitePassword = generateStrongPassword(14);
          invitedMemberInitialPassword = invitePassword;
        }
        const uid = randomId('u');
        db.prepare(
          'INSERT INTO users (id, email, password_hash, name, wxpusher_uid, ics_token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(
          uid,
          inviteEmailRaw,
          hashPassword(invitePassword),
          inviteName,
          '',
          randomSecretToken('ics'),
          now
        );
        inviteUser = db.prepare('SELECT * FROM users WHERE id = ?').get(uid) as UserRow;
        invitedMemberStatus = 'created';
      } else {
        invitedMemberStatus = 'existing_linked';
      }
      db.prepare(
        'INSERT OR REPLACE INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?)'
      ).run(wsId, inviteUser.id, body.inviteMember?.role || 'reviewer', now);
      invitedReviewerId = inviteUser.id;
    }

    const hasExplicitBenchmarks =
      Array.isArray(body.fxBenchmarks) && body.fxBenchmarks.length > 0;
    const sanitizedBenchmarks: FxBenchmarkConfig[] | null = hasExplicitBenchmarks
      ? body.fxBenchmarks!.map((bm) => ({
          ...bm,
          enabled: includeFx ? Boolean(bm.enabled) : false,
          ...(bm.code === 'boc_custom_day'
            ? { customDay: Math.min(28, Math.max(1, Math.round(bm.customDay || 1))) }
            : {}),
        }))
      : null;

    const populated = populateWorkspaceForRegion(db, {
      workspaceId: wsId,
      ownerUserId: session.sub,
      defaultReviewerId: invitedReviewerId,
      regionCode: regionMeta.code,
      regionName: regionMeta.name,
      fxPolicy,
      fxCustomDay,
      includeStats,
      statsTitle: onboardingProfile.statsTitle,
      statsFrequency: onboardingProfile.statsFrequency,
      statsStartDay: onboardingProfile.statsStartDay,
      statsDeadlineDay: onboardingProfile.statsDeadlineDay,
      includeFx,
      skipLegacyFx: Boolean(sanitizedBenchmarks),
      reminderPreset,
      reminderTime,
      startMonth,
      pastPeriodHandling,
      pruneDisabledTracks: true,
      taxpayerType,
      includeSocialSecurity,
      includePropertyTax,
      includeDisabilityFund,
      financeTemplates,
      today: todayYmd,
    });

    let fxAdded = 0;
    let fxArchivedHistory = 0;
    if (sanitizedBenchmarks) {
      db.prepare('UPDATE workspaces SET fx_benchmarks_json = ? WHERE id = ?').run(
        JSON.stringify(sanitizedBenchmarks),
        wsId
      );
      const fxSyncRes = syncWorkspaceFxOccurrences(
        db,
        wsId,
        session.sub,
        sanitizedBenchmarks,
        populated.years,
        { today: todayYmd, startMonth, pastPeriodHandling }
      );
      fxAdded = fxSyncRes.added;
      fxArchivedHistory = fxSyncRes.archivedHistoryCount;
      if (includeFx && sanitizedBenchmarks.some((b) => b.enabled)) {
        await autoSyncAfterBenchmarkChange(wsId);
      }
    }

    // Save notification channels from Step 3 (only update explicitly provided channels so rerun preserves untouched ones)
    const existingEmailChannel = db
      .prepare(
        "SELECT id FROM notification_channels WHERE workspace_id = ? AND channel_type = 'email' LIMIT 1"
      )
      .get(wsId);
    const channelsToSave: Record<string, { enabled: boolean; config: Record<string, string> }> = {
      ...(!existingEmailChannel && !body.channels?.email
        ? { email: { enabled: true, config: { to: session.email } } }
        : {}),
      ...(body.channels || {}),
    };
    const upsert = db.prepare(
      `INSERT INTO notification_channels (id, workspace_id, user_id, channel_type, config_json, is_enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(workspace_id, user_id, channel_type)
       DO UPDATE SET config_json = excluded.config_json, is_enabled = excluded.is_enabled, updated_at = excluded.updated_at`
    );
    for (const [chType, entry] of Object.entries(channelsToSave)) {
      if (!['serverchan', 'custom_hook', 'wxpusher', 'email', 'webhook'].includes(chType)) {
        continue;
      }
      upsert.run(
        randomId('ch'),
        wsId,
        session.sub,
        chType,
        JSON.stringify(entry.config || {}),
        entry.enabled ? 1 : 0,
        now,
        now
      );
      if (chType === 'wxpusher' && entry.config?.uid !== undefined) {
        db.prepare('UPDATE users SET wxpusher_uid = ? WHERE id = ?').run(
          entry.config.uid,
          session.sub
        );
      }
    }

    // Reconcile manual-update reminders immediately so non-auto sources (draft city packs, stats, etc.) are covered from day 1
    const manualRec = reconcileWorkspaceManualUpdateReminders(db, wsId, { today: todayYmd });

    const totalGeneratedCount = populated.generatedCount + fxAdded;
    const totalArchivedHistoryCount = populated.archivedHistoryCount + fxArchivedHistory;
    const smtpConfigured = isSmtpConfigured(channelsToSave.email?.config);

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'onboarding_completed',
      after: {
        region: regionMeta.name,
        allowSoloMode: allowSolo,
        startMonth,
        pastPeriodHandling,
        taxpayerType,
        fxPolicy,
        reminderPreset,
        generatedCount: totalGeneratedCount,
        archivedHistoryCount: totalArchivedHistoryCount,
        manualRemindersCreated: manualRec.created,
      },
      comment: `完成空间初始化：城市=${regionMeta.name}，启用月=${startMonth}，纳税人=${taxpayerType === 'small_scale' ? '小规模' : '一般纳税人'}，模式=${allowSolo ? '单人' : '双人复核'}，已生成 ${totalGeneratedCount} 条开箱可用事项`,
    });

    return c.json({
      ok: true,
      generatedCount: totalGeneratedCount,
      archivedHistoryCount: totalArchivedHistoryCount,
      fxAdded,
      manualRemindersCreated: manualRec.created,
      startMonth,
      packStatuses: populated.packStatuses,
      smtpConfigured,
      ...(invitedMemberStatus
        ? {
            invitedMemberStatus,
            invitedMemberName: inviteName,
            invitedMemberEmail: inviteEmailRaw,
          }
        : {}),
      ...(invitedMemberInitialPassword ? { invitedMemberInitialPassword } : {}),
    });
  });

  app.post('/api/workspaces/:wsId/members', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role !== 'admin') {
      return c.json({ error: '仅管理员可添加团队成员' }, 403);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      email?: string;
      name?: string;
      password?: string;
      role?: WorkspaceRole;
    };
    const email = (body.email || '').trim().toLowerCase();
    const name = (body.name || '').trim();
    const role: WorkspaceRole = body.role || 'preparer';
    if (!email || !name) {
      return c.json({ error: '请填写成员姓名和邮箱' }, 400);
    }

    const now = new Date().toISOString();
    let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
    let initialPassword: string | undefined;
    if (!user) {
      const providedPassword = body.password ?? '';
      let finalPassword = providedPassword;
      if (providedPassword) {
        const pwCheck = validateStrongPassword(providedPassword);
        if (!pwCheck.valid) {
          return c.json({ error: pwCheck.message, errorCode: 'WEAK_PASSWORD' }, 400);
        }
      } else {
        finalPassword = generateStrongPassword(14);
        initialPassword = finalPassword;
      }
      const uid = randomId('u');
      db.prepare(
        'INSERT INTO users (id, email, password_hash, name, wxpusher_uid, ics_token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(uid, email, hashPassword(finalPassword), name, '', randomSecretToken('ics'), now);
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(uid) as UserRow;
    }

    db.prepare(
      'INSERT OR REPLACE INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?)'
    ).run(wsId, user.id, role, now);

    return c.json(
      {
        id: user.id,
        email: user.email,
        name: user.name,
        role,
        ...(initialPassword ? { initialPassword } : {}),
      },
      201
    );
  });

  app.post('/api/workspaces/:wsId/members/:userId/reset-password', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const targetUserId = c.req.param('userId');
    const actorMember = getMembership(wsId, session.sub);
    if (!actorMember || actorMember.role !== 'admin') {
      return c.json({ error: '仅空间管理员可重置成员密码' }, 403);
    }
    if (targetUserId === session.sub) {
      return c.json({ error: '请前往「设置 → 个人与偏好」修改自己的登录密码' }, 400);
    }

    const targetMembership = getMembership(wsId, targetUserId);
    if (!targetMembership) {
      return c.json({ error: '该成员不属于当前企业空间' }, 404);
    }

    // Multi-tenant isolation guardrail: disallow resetting a shared account that belongs to other workspaces
    const otherWsCount = (
      db
        .prepare('SELECT COUNT(*) as c FROM workspace_members WHERE user_id = ? AND workspace_id != ?')
        .get(targetUserId, wsId) as { c: number }
    ).c;
    if (otherWsCount > 0) {
      return c.json(
        {
          error:
            '该账号同时属于其他企业空间，无法由当前空间管理员直接重置密码，请联系系统运维协助处理',
        },
        403
      );
    }

    const targetUser = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId) as
      | UserRow
      | undefined;
    if (!targetUser) {
      return c.json({ error: '目标成员账号不存在' }, 404);
    }

    const body = (await c.req.json().catch(() => ({}))) as { newPassword?: string };
    const provided = body.newPassword ?? '';
    let temporaryPassword: string;
    if (provided) {
      const pwCheck = validateStrongPassword(provided);
      if (!pwCheck.valid) {
        return c.json({ error: pwCheck.message, errorCode: 'WEAK_PASSWORD' }, 400);
      }
      temporaryPassword = provided;
    } else {
      temporaryPassword = generateStrongPassword(14);
    }

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(temporaryPassword),
      targetUser.id
    );

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: actorMember.role,
      action: 'member_password_reset',
      before: { targetUserId: targetUser.id, targetEmail: targetUser.email },
      after: { targetUserId: targetUser.id, targetEmail: targetUser.email, resetByAdmin: true },
      comment: `管理员重置成员 ${targetUser.name}（${targetUser.email}）登录密码`,
    });

    return c.json({
      ok: true,
      userId: targetUser.id,
      email: targetUser.email,
      name: targetUser.name,
      temporaryPassword,
    });
  });

  // ---------------- Calendar Month View ----------------
  app.get('/api/workspaces/:wsId/calendar', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member) return c.json({ error: '无权访问该空间' }, 403);

    const month = c.req.query('month') || shanghaiTodayYmd().slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) {
      return c.json({ error: 'month 参数格式应为 YYYY-MM' }, 400);
    }
    const year = Number(month.slice(0, 4));
    const today = c.req.query('today') || shanghaiTodayYmd();

    if (autoSyncFxEnabled) {
      await syncWorkspaceFxRates(db, wsId, {
        month,
        today,
        useCooldown: true,
        timeoutMs: 4500,
        fetcher: opts?.fxFetcher,
      }).catch(() => null);
    }

    const holidaysAll = loadHolidayEntries(db);
    const holidayMap = buildHolidayMap(holidaysAll);
    const monthHolidays = holidaysAll.filter((h) => h.date.startsWith(month));

    const pack = db
      .prepare(
        `SELECT id, pack_id as packId, region_name as regionName, year, status, source_name as sourceName, verified_at as verifiedAt
         FROM rule_packs WHERE workspace_id = ? AND year = ? AND category = 'tax' LIMIT 1`
      )
      .get(wsId, year) as Record<string, unknown> | undefined;

    const rows = db
      .prepare(
        `SELECT o.*,
                up.name as preparer_name,
                ur.name as reviewer_name,
                uf.name as filed_by_name
         FROM item_occurrences o
         LEFT JOIN users up ON up.id = o.preparer_id
         LEFT JOIN users ur ON ur.id = o.reviewer_id
         LEFT JOIN users uf ON uf.id = o.filed_by_id
         WHERE o.workspace_id = ? AND o.period_key = ?
         ORDER BY o.deadline_date ASC, o.category ASC`
      )
      .all(wsId, month) as Array<Record<string, unknown>>;

    const mapOccurrenceRow = (r: Record<string, unknown>) => {
      let reminders: ReminderRule[] = [];
      let fxRates: FxRatesData | null = null;
      try {
        reminders = JSON.parse((r.reminders_json as string) || '[]');
      } catch {
        reminders = [];
      }
      try {
        fxRates = r.fx_rates_json ? (JSON.parse(r.fx_rates_json as string) as FxRatesData) : null;
      } catch {
        fxRates = null;
      }
      const computedReminders = computeRemindersForOccurrence(
        r.id as string,
        r.deadline_date as string,
        reminders,
        holidayMap
      );
      const workdaysRemaining = countWorkdaysUntil(today, r.deadline_date as string, holidayMap);

      return {
        id: r.id as string,
        workspaceId: r.workspace_id as string,
        ruleCode: r.rule_code as string,
        periodKey: r.period_key as string,
        category: r.category as string,
        title: r.title as string,
        description: r.description as string,
        startDate: r.start_date as string,
        deadlineDate: r.deadline_date as string,
        requireDualReview: Boolean(r.require_dual_review),
        status: r.status as string,
        preparerId: r.preparer_id as string,
        preparerName: (r.preparer_name as string) || '',
        preparerCheckedAt: r.preparer_checked_at as string,
        reviewerId: r.reviewer_id as string,
        reviewerName: (r.reviewer_name as string) || '',
        reviewerApprovedAt: r.reviewer_approved_at as string,
        filedById: r.filed_by_id as string,
        filedByName: (r.filed_by_name as string) || '',
        filedAt: r.filed_at as string,
        receiptNo: r.receipt_no as string,
        fxRates,
        reminders,
        computedReminders,
        notifyEnabled: r.notify_enabled === undefined ? true : Boolean(r.notify_enabled),
        notifyChannels: parseNotifyChannels(r.notify_channels_json),
        workdaysRemaining,
        note: r.note as string,
        isRolloverExtended: Boolean(r.is_rollover_extended),
        rolloverReason: r.rollover_reason as string,
        manualOverride: Boolean(r.manual_override),
        manualOverrideReason: (r.manual_override_reason as string) || '',
        manualOverrideAt: (r.manual_override_at as string) || '',
        manualOverrideBy: (r.manual_override_by as string) || '',
        officialDeadlineDate: (r.official_deadline_date as string) || '',
      };
    };

    const occurrences = rows.map(mapOccurrenceRow);

    // Resolve effective FX benchmarks for this calendar month:
    // - CFETS & BOC benchmarks apply in the month they are published
    // - Customs 3rd-Wednesday & SAFE month-end rates published in prevMonth take effect in this month
    const prevMonth = prevPeriodKey(month);
    const prevFxRows = db
      .prepare(
        `SELECT o.*,
                up.name as preparer_name,
                ur.name as reviewer_name,
                uf.name as filed_by_name
         FROM item_occurrences o
         LEFT JOIN users up ON up.id = o.preparer_id
         LEFT JOIN users ur ON ur.id = o.reviewer_id
         LEFT JOIN users uf ON uf.id = o.filed_by_id
         WHERE o.workspace_id = ? AND o.period_key = ?
           AND o.category = 'fx_rebate' AND o.status != 'voided'
           AND o.rule_code IN ('fx_customs_third_wednesday', 'fx_safe_month_end_usd')
         ORDER BY o.deadline_date ASC`
      )
      .all(wsId, prevMonth) as Array<Record<string, unknown>>;
    const prevFxByRule = new Map(
      prevFxRows.map((r) => {
        const mapped = mapOccurrenceRow(r);
        return [mapped.ruleCode, mapped] as const;
      })
    );

    const fxRuleOrder: Record<string, number> = {
      fx_rebate_monthly: 1,
      fx_cfets_first_workday: 1,
      fx_cfets_first_calendar_day: 2,
      fx_customs_third_wednesday: 3,
      fx_safe_month_end_usd: 4,
      fx_boc_custom_day: 5,
    };

    const activeMonthFx = occurrences
      .filter((o) => o.category === 'fx_rebate' && o.status !== 'voided')
      .sort((a, b) => (fxRuleOrder[a.ruleCode] ?? 99) - (fxRuleOrder[b.ruleCode] ?? 99));

    const [prevYearNum, prevMonthNum] = prevMonth.split('-').map(Number);
    const effectiveFxBenchmarks = await Promise.all(
      activeMonthFx.map(async (occ) => {
        if (!isPriorMonthEffectiveRuleCode(occ.ruleCode)) {
          return {
            ruleCode: occ.ruleCode,
            title: occ.title,
            occurrenceId: occ.id,
            sourcePeriodKey: month,
            effectiveDate: occ.deadlineDate,
            fromPreviousMonth: false,
            fxRates: occ.fxRates,
            occurrence: occ,
          };
        }

        const prevOcc = prevFxByRule.get(occ.ruleCode);
        if (prevOcc) {
          return {
            ruleCode: occ.ruleCode,
            title: prevOcc.title,
            occurrenceId: prevOcc.id,
            sourcePeriodKey: prevMonth,
            effectiveDate: prevOcc.deadlineDate,
            fromPreviousMonth: true,
            currentMonthPubDate: occ.deadlineDate,
            currentMonthOccurrenceId: occ.id,
            fxRates: prevOcc.fxRates,
            occurrence: prevOcc,
          };
        }

        // Boundary month (e.g. 2026-01 -> prior month 2025-12 has no row in item_occurrences)
        const boundaryDate =
          occ.ruleCode === 'fx_safe_month_end_usd'
            ? lastWorkdayOfMonth(prevYearNum, prevMonthNum, holidayMap)
            : thirdWednesdayOfMonth(prevYearNum, prevMonthNum, holidayMap);
        const boundaryRates = await resolveBoundaryPrevMonthFxRate(db, {
          ruleCode: occ.ruleCode,
          periodKey: prevMonth,
          deadlineDate: boundaryDate,
          today,
          allowFetch: autoSyncFxEnabled,
          fetcher: opts?.fxFetcher,
          timeoutMs: 4500,
        }).catch(() => null);

        return {
          ruleCode: occ.ruleCode,
          title: occ.title,
          occurrenceId: occ.id,
          sourcePeriodKey: prevMonth,
          effectiveDate: boundaryDate,
          fromPreviousMonth: true,
          currentMonthPubDate: occ.deadlineDate,
          currentMonthOccurrenceId: occ.id,
          fxRates: boundaryRates,
          occurrence: occ,
        };
      })
    );

    const members = db
      .prepare(
        `SELECT u.id, u.name, u.email, m.role
         FROM workspace_members m
         JOIN users u ON u.id = m.user_id
         WHERE m.workspace_id = ?
         ORDER BY m.role ASC`
      )
      .all(wsId);

    const workspace = db
      .prepare(
        `SELECT id, name, region_code as regionCode, region_name as regionName,
                allow_solo_mode as allowSoloMode, fx_policy as fxPolicy,
                fx_custom_day as fxCustomDay, fx_benchmarks_json as fxBenchmarksJson,
                fx_display_json as fxDisplayJson,
                onboarding_profile_json as onboardingProfileJson,
                onboarding_completed as onboardingCompleted
         FROM workspaces WHERE id = ?`
      )
      .get(wsId) as Record<string, unknown>;

    return c.json({
      month,
      today,
      workspace: {
        ...workspace,
        allowSoloMode: Boolean(workspace.allowSoloMode),
        onboardingCompleted: Boolean(workspace.onboardingCompleted),
        fxBenchmarks: parseWorkspaceFxBenchmarks(workspace.fxBenchmarksJson),
        fxDisplay: parseWorkspaceFxDisplay(workspace.fxDisplayJson),
        onboardingProfile: parseWorkspaceOnboardingProfile(workspace.onboardingProfileJson),
        smtpConfigured: isSmtpConfigured(),
      },
      myRole: member.role,
      pack: pack ?? null,
      holidays: monthHolidays,
      occurrences,
      effectiveFxBenchmarks,
      members,
      fxSyncStatus: getWorkspaceFxSyncStatus(db, wsId),
    });
  });

  // ---------------- Cross-Year Event Search ----------------
  app.get('/api/workspaces/:wsId/occurrences/search', (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);

    const q = (c.req.query('q') || '').trim();
    const category = (c.req.query('category') || '').trim();
    const status = (c.req.query('status') || '').trim();

    const conditions = ['o.workspace_id = ?'];
    const params: unknown[] = [wsId];

    if (q) {
      const like = `%${q}%`;
      conditions.push(
        '(o.title LIKE ? OR o.description LIKE ? OR o.note LIKE ? OR o.receipt_no LIKE ? OR o.deadline_date LIKE ? OR o.period_key LIKE ? OR o.fx_rates_json LIKE ?)'
      );
      params.push(like, like, like, like, like, like, like);
    }
    if (category && category !== 'all') {
      conditions.push('o.category = ?');
      params.push(category);
    }
    if (status === 'open') {
      conditions.push("o.status NOT IN ('filed', 'voided')");
    } else if (status === 'filed') {
      conditions.push("o.status = 'filed'");
    } else if (status === 'voided') {
      conditions.push("o.status = 'voided'");
    }

    const rows = db
      .prepare(
        `SELECT o.id, o.period_key as periodKey, o.category, o.title, o.description,
                o.start_date as startDate, o.deadline_date as deadlineDate,
                o.status, o.note, o.receipt_no as receiptNo, o.fx_rates_json as fxRatesJson,
                up.name as preparerName, ur.name as reviewerName
         FROM item_occurrences o
         LEFT JOIN users up ON up.id = o.preparer_id
         LEFT JOIN users ur ON ur.id = o.reviewer_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY o.deadline_date DESC
         LIMIT 50`
      )
      .all(...params) as Array<Record<string, unknown>>;

    return c.json({
      results: rows.map((r) => ({
        ...r,
        fxRates: r.fxRatesJson ? JSON.parse(r.fxRatesJson as string) : null,
      })),
    });
  });

  // ---------------- Create / Update / Delete Occurrence ----------------
  app.post('/api/workspaces/:wsId/occurrences', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role === 'viewer') {
      return c.json({ error: '无权新增事项' }, 403);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      category?: TrackCategory;
      title?: string;
      description?: string;
      startDate?: string;
      deadlineDate?: string;
      requireDualReview?: boolean;
      preparerId?: string;
      reviewerId?: string;
      reminders?: ReminderRule[];
      notifyEnabled?: boolean;
      notifyChannels?: NotificationChannelType[];
      fxRates?: FxRatesData | null;
      note?: string;
    };

    if (body.category && !ALL_TRACK_CATEGORIES.includes(body.category)) {
      return c.json({ error: '无效的事项类型' }, 400);
    }
    const category: TrackCategory = body.category || 'note';
    const title = (body.title || '').trim();
    const deadlineDate = body.deadlineDate || '';
    const startDate = body.startDate || deadlineDate;
    if (!title || !isValidYmdDate(deadlineDate) || !isValidYmdDate(startDate)) {
      return c.json({ error: '请填写事项标题与有效截止日期 (YYYY-MM-DD)' }, 400);
    }

    let reminders: ReminderRule[];
    if (body.reminders !== undefined) {
      const validated = validateAndNormalizeReminderRules(body.reminders, {
        requireQuarterHour: true,
      });
      if (!validated.ok) {
        return c.json({ error: validated.error }, 400);
      }
      reminders = validated.rules;
    } else {
      reminders = defaultRemindersForCategory(category);
    }

    const occId = randomId('occ');
    const now = new Date().toISOString();
    const requireDual =
      typeof body.requireDualReview === 'boolean'
        ? body.requireDualReview
        : category === 'tax' ||
          category === 'stats' ||
          category === 'social_security' ||
          category === 'treasury';
    const notifyEnabled =
      typeof body.notifyEnabled === 'boolean' ? body.notifyEnabled : true;
    const notifyChannels = notifyEnabled ? parseNotifyChannels(body.notifyChannels) : [];
    const isCustomReminders = hasCustomExactReminders(reminders);

    db.prepare(
      `INSERT INTO item_occurrences (
        id, workspace_id, item_id, rule_code, period_key, category, title, description,
        start_date, deadline_date, require_dual_review, status,
        preparer_id, reviewer_id, fx_rates_json, reminders_json,
        notify_enabled, notify_channels_json, note,
        manual_override, manual_override_reason, manual_override_at, manual_override_by,
        created_at, updated_at
      ) VALUES (?, ?, '', 'custom_manual', ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
    ).run(
      occId,
      wsId,
      deadlineDate.slice(0, 7),
      category,
      title,
      body.description ?? '',
      startDate,
      deadlineDate,
      requireDual ? 1 : 0,
      body.preparerId || session.sub,
      body.reviewerId || '',
      body.fxRates ? JSON.stringify(body.fxRates) : '',
      JSON.stringify(reminders),
      notifyEnabled ? 1 : 0,
      JSON.stringify(notifyChannels),
      body.note ?? '',
      category === 'note' ? '手工新增备注' : '手工新增事项（防自动刷新覆盖）',
      now,
      session.name,
      now,
      now
    );

    const auditExtraNotes: string[] = [];
    if (!notifyEnabled) {
      auditExtraNotes.push('已关闭通知');
    } else {
      if (notifyChannels.length > 0) {
        auditExtraNotes.push(`通知通道：${notifyChannels.join(', ')}`);
      }
      if (isCustomReminders) {
        auditExtraNotes.push(`自定义提醒 ${reminders.length} 条`);
      }
    }

    appendAudit({
      workspaceId: wsId,
      occurrenceId: occId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'created',
      after: {
        title,
        category,
        startDate,
        deadlineDate,
        requireDual,
        notifyEnabled,
        notifyChannels,
        reminders,
        manualOverride: true,
      },
      comment: `新增${category === 'note' ? '日常备注' : '自定义财务事项'}：${title}${auditExtraNotes.length > 0 ? `（${auditExtraNotes.join('；')}）` : ''}`,
    });

    return c.json({ id: occId }, 201);
  });

  app.patch('/api/workspaces/:wsId/occurrences/:occId', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const occId = c.req.param('occId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role === 'viewer') {
      return c.json({ error: '无权编辑事项' }, 403);
    }

    const existing = db
      .prepare('SELECT * FROM item_occurrences WHERE id = ? AND workspace_id = ?')
      .get(occId, wsId) as Record<string, unknown> | undefined;
    if (!existing) return c.json({ error: '事项不存在' }, 404);
    if (existing.status === 'voided') {
      return c.json({ error: '已作废事项不可编辑，请先执行「重新打开」恢复后再修改' }, 400);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      title?: string;
      description?: string;
      startDate?: string;
      deadlineDate?: string;
      note?: string;
      receiptNo?: string;
      requireDualReview?: boolean;
      preparerId?: string;
      reviewerId?: string;
      reminders?: ReminderRule[];
      notifyEnabled?: boolean;
      notifyChannels?: NotificationChannelType[];
      fxRates?: FxRatesData | null;
      manualOverride?: boolean;
      manualOverrideReason?: string;
      adoptOfficialDeadline?: boolean;
    };

    if (body.deadlineDate !== undefined && !isValidYmdDate(body.deadlineDate)) {
      return c.json({ error: '请填写有效的截止日期 (YYYY-MM-DD)' }, 400);
    }
    if (body.startDate !== undefined && !isValidYmdDate(body.startDate)) {
      return c.json({ error: '请填写有效的开始日期 (YYYY-MM-DD)' }, 400);
    }

    let prevReminders: ReminderRule[] | undefined;
    let validatedReminders: ReminderRule[] | undefined;
    if (body.reminders !== undefined) {
      const validated = validateAndNormalizeReminderRules(body.reminders, {
        requireQuarterHour: true,
      });
      if (!validated.ok) {
        return c.json({ error: validated.error }, 400);
      }
      validatedReminders = validated.rules;
      try {
        prevReminders = JSON.parse(String(existing.reminders_json || '[]'));
      } catch {
        prevReminders = [];
      }
    }

    const existingOfficialDeadline = String(existing.official_deadline_date || '');
    const adoptingOfficial =
      body.adoptOfficialDeadline === true && isValidYmdDate(existingOfficialDeadline);

    const nextTitle = body.title?.trim() ?? (existing.title as string);
    const nextDescription = body.description ?? (existing.description as string);
    const nextDeadline = adoptingOfficial
      ? existingOfficialDeadline
      : body.deadlineDate || (existing.deadline_date as string);
    const nextStart = body.startDate || (existing.start_date as string);
    const nextPeriod = nextDeadline.slice(0, 7);
    const now = new Date().toISOString();
    const prevNotifyEnabled =
      existing.notify_enabled === undefined ? true : Boolean(existing.notify_enabled);
    const prevNotifyChannels = parseNotifyChannels(existing.notify_channels_json);
    const nextNotifyEnabled =
      typeof body.notifyEnabled === 'boolean' ? body.notifyEnabled : prevNotifyEnabled;
    const nextNotifyChannels =
      body.notifyChannels !== undefined
        ? parseNotifyChannels(body.notifyChannels)
        : prevNotifyChannels;

    const prevManualOverride = Boolean(existing.manual_override);
    const coreFieldChanged =
      !adoptingOfficial &&
      (nextTitle !== existing.title ||
        nextDescription !== existing.description ||
        nextStart !== existing.start_date ||
        nextDeadline !== existing.deadline_date);

    let nextManualOverride = prevManualOverride;
    let nextManualReason = String(existing.manual_override_reason || '');
    let nextManualAt = String(existing.manual_override_at || '');
    let nextManualBy = String(existing.manual_override_by || '');
    let nextOfficialDeadline = existingOfficialDeadline;

    if (adoptingOfficial || body.manualOverride === false) {
      nextManualOverride = false;
      nextManualReason = '';
      nextManualAt = '';
      nextManualBy = '';
      if (adoptingOfficial) {
        nextOfficialDeadline = '';
      }
    } else if (body.manualOverride === true || coreFieldChanged) {
      nextManualOverride = true;
      nextManualReason =
        body.manualOverrideReason?.trim() ||
        nextManualReason ||
        (nextDeadline !== existing.deadline_date || nextStart !== existing.start_date
          ? '手工调整日期（防自动刷新覆盖）'
          : '手工修改内容（防自动刷新覆盖）');
      nextManualAt = now;
      nextManualBy = session.name;
      if (nextOfficialDeadline && nextDeadline === nextOfficialDeadline) {
        nextOfficialDeadline = '';
      }
    } else if (body.manualOverrideReason !== undefined && nextManualOverride) {
      nextManualReason = body.manualOverrideReason.trim();
    }

    const shouldAutoArchiveFx =
      existing.category === 'fx_rebate' &&
      isAutoFxBenchmarkRuleCode(String(existing.rule_code || '')) &&
      existing.status === 'pending' &&
      Boolean(body.fxRates && (body.fxRates.usd || body.fxRates.cny));

    db.prepare(
      `UPDATE item_occurrences
       SET title = ?, description = ?, period_key = ?, start_date = ?, deadline_date = ?,
           note = ?, receipt_no = ?, require_dual_review = ?, preparer_id = ?, reviewer_id = ?,
           reminders_json = ?, notify_enabled = ?, notify_channels_json = ?, fx_rates_json = ?,
           status = ?, filed_by_id = ?, filed_at = ?,
           manual_override = ?, manual_override_reason = ?, manual_override_at = ?, manual_override_by = ?,
           official_deadline_date = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`
    ).run(
      nextTitle,
      nextDescription,
      nextPeriod,
      nextStart,
      nextDeadline,
      body.note ?? existing.note,
      body.receiptNo ?? existing.receipt_no,
      typeof body.requireDualReview === 'boolean'
        ? body.requireDualReview
          ? 1
          : 0
        : existing.require_dual_review,
      body.preparerId ?? existing.preparer_id,
      body.reviewerId ?? existing.reviewer_id,
      validatedReminders ? JSON.stringify(validatedReminders) : existing.reminders_json,
      nextNotifyEnabled ? 1 : 0,
      JSON.stringify(nextNotifyChannels),
      body.fxRates !== undefined
        ? body.fxRates
          ? JSON.stringify(body.fxRates)
          : ''
        : existing.fx_rates_json,
      shouldAutoArchiveFx ? 'filed' : existing.status,
      shouldAutoArchiveFx ? session.sub : existing.filed_by_id,
      shouldAutoArchiveFx ? now : existing.filed_at,
      nextManualOverride ? 1 : 0,
      nextManualReason,
      nextManualAt,
      nextManualBy,
      nextOfficialDeadline,
      now,
      occId,
      wsId
    );

    const auditAction =
      body.fxRates !== undefined
        ? 'fx_rate_updated'
        : adoptingOfficial || (prevManualOverride && !nextManualOverride)
          ? 'manual_override_released'
          : (!prevManualOverride && nextManualOverride) || coreFieldChanged
            ? 'manual_override_locked'
            : 'updated';

    const auditNotes: string[] = [];
    if (body.fxRates !== undefined) {
      auditNotes.push(
        body.fxRates?.quoteUnit === 'USD'
          ? `更新外管局折算率：CNY/USD ${body.fxRates?.cny ?? '-'} / EUR/USD ${body.fxRates?.eur ?? '-'}`
          : `更新出口退税汇率：USD ${body.fxRates?.usd ?? '-'} / EUR ${body.fxRates?.eur ?? '-'}`
      );
    }
    if (adoptingOfficial) {
      auditNotes.push(`采纳官方同步截止日 ${nextDeadline} 并解除手工锁定（恢复自动刷新）`);
    } else if (prevManualOverride && !nextManualOverride) {
      auditNotes.push('解除手工锁定，恢复跟随官方/规则自动同步');
    } else if (nextManualOverride && (coreFieldChanged || !prevManualOverride)) {
      auditNotes.push(
        `手工调整并锁定防自动刷新覆盖（${nextStart} 至 ${nextDeadline}${nextManualReason ? ` · ${nextManualReason}` : ''}）`
      );
    }
    if (validatedReminders) {
      auditNotes.push(
        hasCustomExactReminders(validatedReminders)
          ? `更新事项提醒时间（共 ${validatedReminders.length} 条）`
          : `更新事项提醒时间（已恢复默认策略，共 ${validatedReminders.length} 条）`
      );
    }

    appendAudit({
      workspaceId: wsId,
      occurrenceId: occId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: auditAction,
      before: {
        title: existing.title,
        periodKey: existing.period_key,
        category: existing.category,
        status: existing.status,
        startDate: existing.start_date,
        deadlineDate: existing.deadline_date,
        note: existing.note,
        notifyEnabled: prevNotifyEnabled,
        notifyChannels: prevNotifyChannels,
        reminders: prevReminders,
        fxRates: existing.fx_rates_json,
        manualOverride: prevManualOverride,
      },
      after: {
        title: nextTitle,
        startDate: nextStart,
        deadlineDate: nextDeadline,
        note: body.note ?? existing.note,
        notifyEnabled: nextNotifyEnabled,
        notifyChannels: nextNotifyChannels,
        reminders: validatedReminders,
        fxRates: body.fxRates ?? undefined,
        manualOverride: nextManualOverride,
        manualOverrideReason: nextManualReason,
      },
      comment: auditNotes.join('；') || '更新事项日期、备注或提醒配置',
    });

    if (body.fxRates && (body.fxRates.usd || body.fxRates.cny)) {
      const ruleCode = String(existing.rule_code || '');
      const periodKey = String(existing.period_key || nextPeriod);
      const reminderRuleCode = isBocRuleCode(ruleCode)
        ? `sync_manual_fx_boc_${periodKey}`
        : isSafeRuleCode(ruleCode)
          ? `sync_manual_fx_safe_${periodKey}`
          : `sync_manual_fx_${ruleCode}_${periodKey}`;
      resolveManualUpdateReminders(db, {
        workspaceId: wsId,
        ruleCode: reminderRuleCode,
        reason: `用户 ${session.name} 已手工核对并录入 ${periodKey} 汇率`,
      });
    }

    return c.json({ ok: true });
  });

  app.delete('/api/workspaces/:wsId/occurrences/:occId', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const occId = c.req.param('occId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role === 'viewer') return c.json({ error: '无权删除' }, 403);

    const existing = db
      .prepare('SELECT * FROM item_occurrences WHERE id = ? AND workspace_id = ?')
      .get(occId, wsId) as Record<string, unknown> | undefined;
    if (!existing) return c.json({ error: '事项不存在' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as { reason?: string };
    const reason = (body.reason ?? c.req.query('reason') ?? '').trim();
    const isComplianceItem = existing.category !== 'note';
    const currentStatus = String(existing.status || 'pending');

    // Tiered internal control delete guardrails:
    // 1. Filed or voided compliance items (tax/stats/fx_rebate) are strictly non-deletable even for admins.
    if (isComplianceItem && (currentStatus === 'filed' || currentStatus === 'voided')) {
      return c.json(
        {
          error:
            currentStatus === 'filed'
              ? '已申报归档的合规事项禁止物理删除，以保障审计台账与指标真实完整；如需撤回请使用「作废」或「重新打开」。'
              : '已作废的合规事项已留痕归档，禁止物理删除；如需恢复请执行「重新打开」。',
          errorCode: 'FILED_COMPLIANCE_DELETE_FORBIDDEN',
        },
        403
      );
    }

    // 2. Filed personal notes still require admin role.
    if (!isComplianceItem && currentStatus === 'filed' && member.role !== 'admin') {
      return c.json({ error: '已归档备注仅管理员可删除' }, 403);
    }

    // 3. Compliance items already in maker-checker review can only be deleted by admin.
    if (
      isComplianceItem &&
      (currentStatus === 'preparer_checked' || currentStatus === 'reviewer_approved') &&
      member.role !== 'admin'
    ) {
      return c.json(
        {
          error: '已进入复核流程的合规事项仅管理员可删除',
          errorCode: 'FORBIDDEN_ROLE',
        },
        403
      );
    }

    // 4. Deleting any compliance item requires an explicit reason for the immutable audit trail.
    if (isComplianceItem && !reason) {
      return c.json(
        {
          error: '删除合规事项必须填写删除原因，以便写入不可篡改审计留痕',
          errorCode: 'DELETE_REASON_REQUIRED',
        },
        400
      );
    }

    const snapshot = buildOccurrenceAuditSnapshot(existing);
    const statusZh = STATUS_LABEL_ZH[currentStatus] ?? currentStatus;

    db.prepare('DELETE FROM item_occurrences WHERE id = ? AND workspace_id = ?').run(occId, wsId);
    appendAudit({
      workspaceId: wsId,
      occurrenceId: occId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'deleted',
      before: snapshot,
      after: { deleted: true, reason },
      comment: `物理删除事项「${existing.title as string}」（原状态：${statusZh}）${reason ? `｜原因：${reason}` : ''}`,
    });
    return c.json({ ok: true });
  });

  // ---------------- Maker-Checker Workflow Transition ----------------
  app.post('/api/workspaces/:wsId/occurrences/:occId/transition', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const occId = c.req.param('occId');
    const member = getMembership(wsId, session.sub);
    if (!member) return c.json({ error: '无权访问该空间' }, 403);

    const ws = db
      .prepare('SELECT allow_solo_mode FROM workspaces WHERE id = ?')
      .get(wsId) as { allow_solo_mode: number } | undefined;
    const occ = db
      .prepare('SELECT * FROM item_occurrences WHERE id = ? AND workspace_id = ?')
      .get(occId, wsId) as Record<string, unknown> | undefined;
    if (!ws || !occ) return c.json({ error: '事项不存在' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as {
      action?: TransitionAction;
      comment?: string;
      receiptNo?: string;
    };
    if (!body.action) return c.json({ error: '缺少 action 参数' }, 400);

    const result = validateTransition({
      currentStatus: occ.status as OccurrenceStatus,
      action: body.action,
      actorId: session.sub,
      actorRole: member.role,
      preparerCheckedById: (occ.preparer_id as string) || null,
      requireDualReview: Boolean(occ.require_dual_review),
      allowSoloMode: Boolean(ws.allow_solo_mode),
      comment: body.comment,
    });

    if (!result.ok || !result.nextStatus) {
      const code =
        result.errorCode === 'SELF_REVIEW_FORBIDDEN' ||
        result.errorCode === 'FORBIDDEN_ROLE' ||
        result.errorCode === 'DUAL_REVIEW_REQUIRED'
          ? 403
          : 400;
      return c.json({ error: result.errorMessage, errorCode: result.errorCode }, code);
    }

    const now = new Date().toISOString();
    let prepId = occ.preparer_id as string;
    let prepAt = occ.preparer_checked_at as string;
    let revId = occ.reviewer_id as string;
    let revAt = occ.reviewer_approved_at as string;
    let filedBy = occ.filed_by_id as string;
    let filedAt = occ.filed_at as string;
    let receiptNo = body.receiptNo?.trim() || (occ.receipt_no as string);

    if (body.action === 'preparer_check') {
      prepId = session.sub;
      prepAt = now;
    } else if (body.action === 'reviewer_approve') {
      revId = session.sub;
      revAt = now;
    } else if (body.action === 'reviewer_reject') {
      revAt = '';
    } else if (body.action === 'mark_filed' || body.action === 'quick_complete') {
      filedBy = session.sub;
      filedAt = now;
    } else if (body.action === 'reopen') {
      prepAt = '';
      revAt = '';
      filedBy = '';
      filedAt = '';
    }

    db.prepare(
      `UPDATE item_occurrences
       SET status = ?, preparer_id = ?, preparer_checked_at = ?,
           reviewer_id = ?, reviewer_approved_at = ?,
           filed_by_id = ?, filed_at = ?, receipt_no = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`
    ).run(
      result.nextStatus,
      prepId,
      prepAt,
      revId,
      revAt,
      filedBy,
      filedAt,
      receiptNo,
      now,
      occId,
      wsId
    );

    const defaultComments: Record<TransitionAction, string> = {
      preparer_check: '经办核对无误，已提交复核人交叉核对',
      reviewer_approve: '复核确认无误，批准申报',
      reviewer_reject: '退回经办修改',
      mark_filed: '已完成申报归档，自动停止剩余微信推送并移除 .ics 闹钟',
      quick_complete: '一键办结归档，自动停止剩余提醒',
      reopen: '重新打开事项以便补充核对',
      void: '作废事项并自动停止剩余提醒',
    };

    const trimmedComment = body.comment?.trim() || '';
    const prevStatusZh = STATUS_LABEL_ZH[String(occ.status)] ?? String(occ.status);
    const isSensitiveTransition = body.action === 'void' || body.action === 'reopen';
    const auditComment =
      body.action === 'void'
        ? `作废事项「${occ.title as string}」（原状态：${prevStatusZh}）｜原因：${trimmedComment}`
        : body.action === 'reopen'
          ? `重新打开事项「${occ.title as string}」（原状态：${prevStatusZh}）${trimmedComment ? `｜原因：${trimmedComment}` : ''}`
          : trimmedComment || defaultComments[body.action];

    appendAudit({
      workspaceId: wsId,
      occurrenceId: occId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: body.action,
      before: isSensitiveTransition
        ? buildOccurrenceAuditSnapshot(occ)
        : { status: occ.status, title: occ.title, periodKey: occ.period_key, category: occ.category },
      after:
        body.action === 'void'
          ? { status: result.nextStatus, reason: trimmedComment }
          : { status: result.nextStatus, receiptNo },
      comment: auditComment,
    });

    // Notify reviewer immediately when preparer submits for review (respecting event notification settings)
    let notifiedReviewer = false;
    const occNotifyEnabled = occ.notify_enabled === undefined ? true : Boolean(occ.notify_enabled);
    const occNotifyChannels = parseNotifyChannels(occ.notify_channels_json);
    if (body.action === 'preparer_check' && occNotifyEnabled) {
      const targetReviewerId =
        (occ.reviewer_id as string) ||
        (
          db
            .prepare(
              `SELECT user_id FROM workspace_members
               WHERE workspace_id = ? AND role IN ('admin', 'reviewer') AND user_id != ? LIMIT 1`
            )
            .get(wsId, session.sub) as { user_id?: string } | undefined
        )?.user_id;

      if (targetReviewerId) {
        const outcomes = await dispatchToUserChannels(db, {
          workspaceId: wsId,
          userId: targetReviewerId,
          occurrenceId: occId,
          triggerKey: `review_req:${occId}:${now}`,
          allowedChannels: occNotifyChannels.length > 0 ? occNotifyChannels : undefined,
          msg: {
            title: `[待您复核] ${session.name}已提交：${occ.title as string}`,
            body: `经办人 ${session.name} 已完成核对并提交交叉复核。\n截止日期：${occ.deadline_date as string}\n备注：${body.comment?.trim() || '数据核对无误'}`,
            url: process.env.PUBLIC_BASE_URL || 'http://localhost:8085',
          },
        });
        notifiedReviewer = outcomes.length > 0;
      }
    }

    return c.json({
      ok: true,
      status: result.nextStatus,
      notifiedReviewer,
      silencedReminders: result.nextStatus === 'filed' || result.nextStatus === 'voided',
    });
  });

  app.get('/api/workspaces/:wsId/audit', (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);

    const scope = (c.req.query('scope') || 'all').trim();
    const action = (c.req.query('action') || '').trim();
    const year = (c.req.query('year') || '').trim();
    const q = (c.req.query('q') || '').trim();
    const limit = Math.min(200, Math.max(1, Number(c.req.query('limit') || 50) || 50));
    const offset = Math.max(0, Number(c.req.query('offset') || 0) || 0);

    const conditions = ['a.workspace_id = ?'];
    const params: unknown[] = [wsId];

    if (action) {
      conditions.push('a.action = ?');
      params.push(action);
    } else if (scope !== 'all' && AUDIT_SCOPE_ACTIONS[scope]) {
      const actions = AUDIT_SCOPE_ACTIONS[scope];
      const placeholders = actions.map(() => '?').join(',');
      conditions.push(`a.action IN (${placeholders})`);
      params.push(...actions);
    }

    if (/^\d{4}$/.test(year)) {
      conditions.push('a.created_at LIKE ?');
      params.push(`${year}-%`);
    }

    if (q) {
      const like = `%${q}%`;
      conditions.push(
        '(a.comment LIKE ? OR a.actor_name LIKE ? OR a.action LIKE ? OR a.occurrence_id LIKE ? OR a.before_json LIKE ? OR a.after_json LIKE ? OR COALESCE(o.title, \'\') LIKE ?)'
      );
      params.push(like, like, like, like, like, like, like);
    }

    const whereClause = conditions.join(' AND ');

    const totalRow = db
      .prepare(
        `SELECT COUNT(*) as cnt
         FROM audit_logs a
         LEFT JOIN item_occurrences o ON o.id = a.occurrence_id AND o.workspace_id = a.workspace_id
         WHERE ${whereClause}`
      )
      .get(...params) as { cnt: number };

    const sensitiveConditions = [
      'workspace_id = ?',
      `action IN (${SENSITIVE_AUDIT_ACTIONS.map(() => '?').join(',')})`,
    ];
    const sensitiveParams: unknown[] = [wsId, ...SENSITIVE_AUDIT_ACTIONS];
    if (/^\d{4}$/.test(year)) {
      sensitiveConditions.push('created_at LIKE ?');
      sensitiveParams.push(`${year}-%`);
    }
    const sensitiveRow = db
      .prepare(`SELECT COUNT(*) as cnt FROM audit_logs WHERE ${sensitiveConditions.join(' AND ')}`)
      .get(...sensitiveParams) as { cnt: number };

    const rows = db
      .prepare(
        `SELECT a.id, a.occurrence_id as occurrenceId, a.actor_id as actorId,
                a.actor_name as actorName, a.actor_role as actorRole,
                a.action, a.before_json as beforeJson, a.after_json as afterJson,
                a.comment, a.created_at as createdAt,
                o.id as liveOccId, o.title as liveTitle, o.period_key as livePeriodKey,
                o.category as liveCategory, o.status as liveStatus
         FROM audit_logs a
         LEFT JOIN item_occurrences o ON o.id = a.occurrence_id AND o.workspace_id = a.workspace_id
         WHERE ${whereClause}
         ORDER BY a.created_at DESC, a.rowid DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as Array<Record<string, unknown>>;

    const logs = rows.map((r) => {
      let beforeObj: Record<string, unknown> = {};
      let afterObj: Record<string, unknown> = {};
      try {
        beforeObj = JSON.parse((r.beforeJson as string) || '{}') as Record<string, unknown>;
      } catch {
        beforeObj = {};
      }
      try {
        afterObj = JSON.parse((r.afterJson as string) || '{}') as Record<string, unknown>;
      } catch {
        afterObj = {};
      }

      const occId = (r.occurrenceId as string) || '';
      const occurrenceExists = Boolean(r.liveOccId);
      const fallbackTitle =
        (typeof beforeObj.title === 'string' && beforeObj.title) ||
        (typeof afterObj.title === 'string' && afterObj.title) ||
        '';
      const fallbackPeriod =
        (typeof beforeObj.periodKey === 'string' && beforeObj.periodKey) ||
        (typeof beforeObj.deadlineDate === 'string' && beforeObj.deadlineDate.slice(0, 7)) ||
        (typeof afterObj.deadlineDate === 'string' && afterObj.deadlineDate.slice(0, 7)) ||
        '';
      const fallbackCategory =
        (typeof beforeObj.category === 'string' && beforeObj.category) ||
        (typeof afterObj.category === 'string' && afterObj.category) ||
        '';

      return {
        id: r.id as string,
        occurrenceId: occId,
        occurrenceTitle: (r.liveTitle as string) || fallbackTitle,
        occurrencePeriodKey: (r.livePeriodKey as string) || fallbackPeriod,
        occurrenceCategory: (r.liveCategory as string) || fallbackCategory,
        occurrenceStatus: (r.liveStatus as string) || '',
        occurrenceExists,
        actorId: r.actorId as string,
        actorName: r.actorName as string,
        actorRole: r.actorRole as string,
        action: r.action as string,
        beforeJson: (r.beforeJson as string) || '{}',
        afterJson: (r.afterJson as string) || '{}',
        comment: (r.comment as string) || '',
        createdAt: r.createdAt as string,
      };
    });

    return c.json({
      logs,
      total: totalRow.cnt,
      sensitiveCount: sensitiveRow.cnt,
      hasMore: offset + logs.length < totalRow.cnt,
    });
  });

  app.get('/api/workspaces/:wsId/occurrences/:occId/audit', (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const occId = c.req.param('occId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);

    const logs = db
      .prepare(
        `SELECT id, actor_id as actorId, actor_name as actorName, actor_role as actorRole,
                action, before_json as beforeJson, after_json as afterJson, comment, created_at as createdAt
         FROM audit_logs
         WHERE workspace_id = ? AND occurrence_id = ?
         ORDER BY created_at DESC`
      )
      .all(wsId, occId);

    return c.json({ logs });
  });

  // ---------------- Official FX Rate Auto & Manual Sync (CFETS + SAFE) ----------------
  app.post('/api/workspaces/:wsId/occurrences/:occId/fetch-fx', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const occId = c.req.param('occId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role === 'viewer') return c.json({ error: '无权操作' }, 403);

    const occ = db
      .prepare(
        'SELECT id, rule_code, period_key, deadline_date, status FROM item_occurrences WHERE id = ? AND workspace_id = ?'
      )
      .get(occId, wsId) as
      | { id: string; rule_code: string; period_key: string; deadline_date: string; status: string }
      | undefined;
    if (!occ) return c.json({ error: '事项不存在' }, 404);

    const fetched = await fetchOfficialRatesForOccurrence(
      {
        ruleCode: occ.rule_code,
        periodKey: occ.period_key,
        deadlineDate: occ.deadline_date,
      },
      { fetcher: opts?.fxFetcher }
    );
    if (fetched.ok && fetched.rates) {
      const nowIso = new Date().toISOString();
      if (occ.status === 'pending' && isAutoFxBenchmarkRuleCode(occ.rule_code)) {
        db.prepare(
          `UPDATE item_occurrences
           SET fx_rates_json = ?, status = 'filed', filed_by_id = ?, filed_at = ?, updated_at = ?
           WHERE id = ?`
        ).run(JSON.stringify(fetched.rates), session.sub, nowIso, nowIso, occId);
      } else {
        db.prepare(
          'UPDATE item_occurrences SET fx_rates_json = ?, updated_at = ? WHERE id = ?'
        ).run(JSON.stringify(fetched.rates), nowIso, occId);
      }

      appendAudit({
        workspaceId: wsId,
        occurrenceId: occId,
        actorId: session.sub,
        actorName: session.name,
        actorRole: member.role,
        action: 'fx_rate_fetched',
        after: fetched.rates,
        comment: fetched.message,
      });

      const reminderRuleCode = isBocRuleCode(occ.rule_code)
        ? `sync_manual_fx_boc_${occ.period_key}`
        : isSafeRuleCode(occ.rule_code)
          ? `sync_manual_fx_safe_${occ.period_key}`
          : `sync_manual_fx_${occ.rule_code}_${occ.period_key}`;
      resolveManualUpdateReminders(db, {
        workspaceId: wsId,
        ruleCode: reminderRuleCode,
        reason: `已同步 ${occ.period_key} 官方汇率`,
      });
    }
    return c.json(fetched);
  });

  app.post('/api/workspaces/:wsId/fx/sync', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role === 'viewer') return c.json({ error: '无权操作' }, 403);

    const body = (await c.req.json().catch(() => ({}))) as {
      month?: string;
      force?: boolean;
      today?: string;
    };
    const month = body.month && /^\d{4}-\d{2}$/.test(body.month) ? body.month : undefined;
    const today = body.today && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : undefined;

    clearFxSyncCooldown(db, wsId);
    if (body.force !== false) {
      db.prepare("DELETE FROM app_meta WHERE key LIKE 'fx_boundary_%'").run();
    }
    const summary = await syncWorkspaceFxRates(db, wsId, {
      month,
      today,
      force: body.force ?? true,
      useCooldown: false,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      fetcher: opts?.fxFetcher,
    });
    if (summary.updated > 0 || summary.manualRequired > 0 || summary.failed > 0) {
      reconcileWorkspaceManualUpdateReminders(db, wsId, { today });
    }

    return c.json({
      ok: true,
      ...summary,
      status: getWorkspaceFxSyncStatus(db, wsId),
    });
  });

  // ---------------- Unified Calendar Auto-Sync & Manual-Update Reminders ----------------
  app.get('/api/workspaces/:wsId/calendar-sync/status', (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);
    const today = c.req.query('today') || undefined;
    return c.json(getWorkspaceCalendarSyncStatus(db, wsId, { today }));
  });

  app.post('/api/workspaces/:wsId/calendar-sync/run', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role === 'viewer') {
      return c.json({ error: '无权触发日历同步与核验' }, 403);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      target?: CalendarSyncKey | 'all';
      today?: string;
      force?: boolean;
    };
    const today = body.today && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : undefined;

    const outcome = await runWorkspaceCalendarSync(db, wsId, {
      target: body.target ?? 'all',
      today,
      force: body.force ?? true,
      holidayFetcher: opts?.holidayFetcher,
      taxCalendarFetcher: opts?.taxCalendarFetcher,
      fxFetcher: opts?.fxFetcher,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
    });

    return c.json(outcome);
  });

  app.put('/api/workspaces/:wsId/calendar-sync/config', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role !== 'admin') {
      return c.json({ error: '仅管理员可直接修改日历自动同步与手动提醒策略' }, 403);
    }

    const body = (await c.req.json().catch(() => ({}))) as Partial<CalendarSyncConfig> & {
      today?: string;
    };
    const nextConfig = saveWorkspaceCalendarSyncConfig(db, wsId, body);
    const today = body.today && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : undefined;
    const rec = reconcileWorkspaceManualUpdateReminders(db, wsId, { today });

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'calendar_sync_config_updated',
      after: { ...nextConfig, remindersCreated: rec.created, remindersResolved: rec.resolved },
      comment: `更新日历自动更新策略（自动同步=${nextConfig.autoSyncEnabled ? '开启' : '关闭'}，不支持自动更新自动设提醒=${nextConfig.autoManualReminderEnabled ? '开启' : '关闭'}，自定义复核周期=${nextConfig.customCalendarReviewCycle}）`,
    });

    return c.json({
      ok: true,
      config: nextConfig,
      remindersCreated: rec.created,
      remindersResolved: rec.resolved,
      status: getWorkspaceCalendarSyncStatus(db, wsId, { today }),
    });
  });

  app.patch('/api/workspaces/:wsId/fx/display', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role === 'viewer') return c.json({ error: '无权修改汇率展示配置' }, 403);

    const current = db
      .prepare('SELECT fx_display_json FROM workspaces WHERE id = ?')
      .get(wsId) as { fx_display_json?: string } | undefined;
    if (!current) return c.json({ error: '空间不存在' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as {
      currencies?: unknown;
      maxDisplay?: unknown;
    };
    const before = parseWorkspaceFxDisplay(current.fx_display_json);
    const next = normalizeFxDisplayConfig({
      currencies: body.currencies ?? before.currencies,
      maxDisplay: body.maxDisplay ?? before.maxDisplay,
    });

    db.prepare('UPDATE workspaces SET fx_display_json = ? WHERE id = ?').run(
      JSON.stringify(next),
      wsId
    );

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'fx_display_updated',
      before,
      after: next,
      comment: `更新汇率卡片展示币种（${next.currencies.join(' / ')}，显示上限 ${next.maxDisplay} 个）`,
    });

    return c.json({ ok: true, fxDisplay: next });
  });

  // ---------------- Rule Packs & Custom Recurring Rules & Importer ----------------
  app.get('/api/workspaces/:wsId/rule-packs', (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);

    const packs = db
      .prepare(
        `SELECT id, pack_id as packId, region_code as regionCode, region_name as regionName,
                category, year, status, source_name as sourceName, source_url as sourceUrl,
                verified_at as verifiedAt, payload_json as payloadJson
         FROM rule_packs WHERE workspace_id = ? ORDER BY year DESC, category ASC`
      )
      .all(wsId) as Array<Record<string, unknown>>;

    const recurring = db
      .prepare(
        `SELECT id, category, rule_code as ruleCode, title, description,
                recurrence_json as recurrenceJson, require_dual_review as requireDualReview,
                is_active as isActive, COALESCE(manual_override, 0) as manualOverride,
                COALESCE(updated_at, '') as updatedAt
         FROM calendar_items WHERE workspace_id = ? ORDER BY created_at DESC`
      )
      .all(wsId) as Array<Record<string, unknown>>;

    return c.json({
      packs: packs.map((p) => ({
        ...p,
        payload: JSON.parse((p.payloadJson as string) || '{}'),
      })),
      recurringRules: recurring.map((r) => ({
        ...r,
        requireDualReview: Boolean(r.requireDualReview),
        isActive: Boolean(r.isActive),
        manualOverride: Boolean(r.manualOverride),
        updatedAt: (r.updatedAt as string) || '',
        recurrence: JSON.parse((r.recurrenceJson as string) || '{}'),
      })),
    });
  });

  app.post('/api/workspaces/:wsId/rule-packs/:id/verify', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const id = c.req.param('id');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role !== 'admin') {
      return c.json({ error: '仅管理员可核验转正官方规则包' }, 403);
    }

    const pack = db
      .prepare('SELECT * FROM rule_packs WHERE id = ? AND workspace_id = ?')
      .get(id, wsId) as Record<string, unknown> | undefined;
    if (!pack) return c.json({ error: '规则包不存在' }, 404);

    const now = new Date().toISOString();
    const cleanSource = `${pack.region_name as string} ${pack.year as number} 官方征期日历（已于 ${now.slice(0, 10)} 人工核对正式公告确认）`;
    db.prepare(
      `UPDATE rule_packs SET status = 'verified_official', verified_at = ?, source_name = ? WHERE id = ?`
    ).run(now.slice(0, 10), cleanSource, id);

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'rule_pack_verified',
      before: { packId: pack.pack_id, status: pack.status },
      after: { packId: pack.pack_id, status: 'verified_official', verifiedAt: now.slice(0, 10) },
      comment: `人工核对官方公告后，将 ${pack.region_name as string} ${pack.year as number} 规则包切换为官方已核验状态`,
    });

    resolveManualUpdateReminders(db, {
      workspaceId: wsId,
      ruleCode: `sync_manual_tax_official_${pack.year as number}`,
      reason: `管理员 ${session.name} 已完成 ${pack.year as number} 年度官方征期核验转正`,
    });

    return c.json({ ok: true, status: 'verified_official', verifiedAt: now.slice(0, 10) });
  });

  app.post('/api/workspaces/:wsId/rule-packs/install', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role !== 'admin') {
      return c.json({ error: '仅管理员可直接切换安装城市规则包' }, 403);
    }
    const body = (await c.req.json().catch(() => ({}))) as { regionCode?: string };
    const regionMeta =
      SUPPORTED_REGIONS.find((r) => r.code === body.regionCode) ?? SUPPORTED_REGIONS[0];
    const ws = db.prepare('SELECT fx_policy, fx_custom_day FROM workspaces WHERE id = ?').get(wsId) as {
      fx_policy: FxPolicy;
      fx_custom_day: number;
    };

    db.prepare('UPDATE workspaces SET region_code = ?, region_name = ? WHERE id = ?').run(
      regionMeta.code,
      regionMeta.name,
      wsId
    );
    const populated = populateWorkspaceForRegion(db, {
      workspaceId: wsId,
      ownerUserId: session.sub,
      regionCode: regionMeta.code,
      regionName: regionMeta.name,
      fxPolicy: ws.fx_policy,
      fxCustomDay: ws.fx_custom_day,
      includeStats: false,
      includeFx: false,
      reminderPreset: 'escalating',
    });

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'city_pack_installed',
      after: { regionCode: regionMeta.code, regionName: regionMeta.name, generatedCount: populated.generatedCount },
      comment: `切换并安装「${regionMeta.name}」2026–2027 税务与社保规则包（含地方社保/房产税/残保金差异口径）`,
    });

    reconcileWorkspaceManualUpdateReminders(db, wsId);

    return c.json({
      ok: true,
      regionCode: regionMeta.code,
      regionName: regionMeta.name,
      generatedCount: populated.generatedCount,
    });
  });

  // ---------------- Official China Holidays Sync (NateScarlet/holiday-cn) ----------------
  app.get('/api/workspaces/:wsId/holidays/status', (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);

    return c.json({
      years: getHolidayYearsStatus(db),
      upstreamRepo: 'https://github.com/NateScarlet/holiday-cn',
    });
  });

  // ---------------- Domestic & International Holiday Welcome Greeting ----------------
  const serverDir = path.dirname(fileURLToPath(import.meta.url));
  const holidayAssetRoots = Array.from(
    new Set(
      [
        opts?.staticDir ? path.resolve(opts.staticDir, 'holidays') : '',
        path.resolve(serverDir, '../../web/public/holidays'),
      ].filter(Boolean)
    )
  );

  function resolveHolidayMedia(key: HolidayGreetingKey): {
    heroUrl: string | null;
    crestUrl: string | null;
    videoUrl: string | null;
    videoWebmUrl: string | null;
    hasVideo: boolean;
    hasCustomArtwork: boolean;
  } {
    const findFile = (candidates: string[]): string | null => {
      for (const root of holidayAssetRoots) {
        const dir = path.join(root, key);
        for (const name of candidates) {
          const full = path.join(dir, name);
          if (fs.existsSync(full) && fs.statSync(full).isFile()) {
            const mtime = Math.floor(fs.statSync(full).mtimeMs / 1000);
            return `/holidays/${key}/${name}?v=${mtime}`;
          }
        }
      }
      return null;
    };

    const heroUrl = findFile(['hero.webp', 'hero.jpg', 'hero.png']);
    const crestUrl = findFile(['crest.webp', 'crest.png']);
    const videoUrl = findFile(['hero.mp4']);
    const videoWebmUrl = findFile(['hero.webm']);
    return {
      heroUrl,
      crestUrl,
      videoUrl,
      videoWebmUrl,
      hasVideo: Boolean(videoUrl || videoWebmUrl),
      hasCustomArtwork: Boolean(heroUrl || crestUrl || videoUrl || videoWebmUrl),
    };
  }

  app.get('/api/workspaces/:wsId/holiday-greeting', (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);

    const dateQuery = c.req.query('date')?.trim();
    const today = dateQuery && /^\d{4}-\d{2}-\d{2}$/.test(dateQuery) ? dateQuery : shanghaiTodayYmd();
    const holidayParam = c.req.query('holiday')?.trim() as HolidayGreetingKey | undefined;
    const previewKey =
      holidayParam && (ALL_HOLIDAY_GREETING_KEYS as readonly string[]).includes(holidayParam)
        ? holidayParam
        : null;

    const holidaysAll = loadHolidayEntries(db);

    const buildWorkspaceBusinessTip = (win: ScheduledHolidayWindow): string | undefined => {
      const theme = HOLIDAY_GREETING_THEMES[win.key];
      if (theme.category === 'cn_statutory') {
        const periodKey = win.holidayStartDate.slice(0, 7);
        const rolloverRow = db
          .prepare(
            `SELECT title, deadline_date, rollover_reason
             FROM item_occurrences
             WHERE workspace_id = ? AND period_key = ? AND category = 'tax' AND is_rollover_extended = 1 AND status != 'voided'
             ORDER BY deadline_date ASC
             LIMIT 1`
          )
          .get(wsId, periodKey) as
          | { title: string; deadline_date: string; rollover_reason: string }
          | undefined;

        const rangeStr =
          win.holidayStartDate === win.holidayEndDate
            ? win.holidayStartDate.slice(5).replace('-', '月') + '日'
            : `${win.holidayStartDate.slice(5).replace('-', '月')}日–${win.holidayEndDate.slice(5).replace('-', '月')}日`;
        if (rolloverRow) {
          const dlStr = rolloverRow.deadline_date.slice(5).replace('-', '月') + '日';
          return `${win.year}年${theme.name}放假 ${rangeStr}（共${win.holidayDays}天），本工作空间 ${Number(periodKey.slice(5, 7))} 月「${rolloverRow.title}」已按法定顺延至 ${dlStr}。`;
        }
        return `${win.year}年${theme.name}放假 ${rangeStr}（共${win.holidayDays}天），法定假期不计入工作日提醒，建议节前完成待复核事项归档。`;
      }
      return undefined;
    };

    const active = resolveActiveHolidayGreeting({
      today,
      holidays: holidaysAll,
      previewKey,
      businessTipResolver: buildWorkspaceBusinessTip,
    });

    const yearNum = Number(today.slice(0, 4));
    const windows = buildScheduledHolidayWindows(yearNum, holidaysAll);
    const catalog = ALL_HOLIDAY_GREETING_KEYS.map((k) => {
      const theme = HOLIDAY_GREETING_THEMES[k];
      const win =
        windows.find((w) => w.key === k && w.year === yearNum) ??
        windows.find((w) => w.key === k);
      const media = resolveHolidayMedia(k);
      return {
        key: k,
        name: theme.name,
        shortLabel: theme.shortLabel,
        emoji: theme.emoji,
        category: theme.category,
        effect: theme.effect,
        holidayStartDate: win?.holidayStartDate ?? '',
        holidayEndDate: win?.holidayEndDate ?? '',
        holidayDays: win?.holidayDays ?? 1,
        triggerDates: win?.triggerDates ?? [],
        hasVideo: media.hasVideo,
        hasCustomArtwork: media.hasCustomArtwork,
      };
    });

    return c.json({
      today,
      active: active
        ? {
            ...active,
            media: resolveHolidayMedia(active.key),
          }
        : null,
      catalog,
    });
  });

  app.post('/api/workspaces/:wsId/holidays/sync', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role === 'viewer') {
      return c.json({ error: '无权操作节假日同步' }, 403);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      year?: number;
      recalculatePending?: boolean;
      previewOnly?: boolean;
    };
    const year = Number(body.year || new Date().getFullYear());
    if (!Number.isInteger(year) || year < 2020 || year > 2035) {
      return c.json({ error: '请填写有效的年份（2020–2035）' }, 400);
    }

    const previewOnly = Boolean(body.previewOnly);
    if (!previewOnly && member.role !== 'admin') {
      return c.json({ error: '仅管理员可直接写入法定节假日表，经办人请先预览或提交管理员审批' }, 403);
    }

    const fetched = await fetchHolidayCnYear(year, {
      fetcher: opts?.holidayFetcher,
    });

    const existingCountRow = db
      .prepare('SELECT COUNT(*) as cnt FROM holidays WHERE year = ?')
      .get(year) as { cnt: number };
    const keptCount = existingCountRow?.cnt ?? 0;

    if (!fetched.ok) {
      return c.json({
        synced: false,
        preview: previewOnly,
        fallbackKept: true,
        year,
        message: fetched.error,
        keptCount,
        attempts: fetched.attempts,
        years: getHolidayYearsStatus(db),
      });
    }

    const holidayCount = fetched.entries.filter((e) => e.type === 'holiday').length;
    const makeupCount = fetched.entries.filter((e) => e.type === 'makeup_workday').length;

    if (previewOnly) {
      return c.json({
        synced: false,
        preview: true,
        fallbackKept: false,
        year,
        holidayCount,
        makeupCount,
        papers: fetched.papers,
        mirrorUrl: fetched.mirrorUrl,
        entries: fetched.entries,
        message: `已获取 ${year} 年国务院公告节假日数据（放假 ${holidayCount} 天、调休补班 ${makeupCount} 天）`,
      });
    }

    const recalculatePending = body.recalculatePending !== false;
    const applied = applyYearHolidaysAndRecalculate(db, {
      workspaceId: wsId,
      year,
      entries: fetched.entries,
      papers: fetched.papers,
      mirrorUrl: fetched.mirrorUrl,
      recalculatePending,
    });

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'holidays_synced',
      after: {
        year,
        holidayCount: applied.holidayCount,
        makeupCount: applied.makeupCount,
        recalculatedCount: applied.recalculatedCount,
        skippedManualCount: applied.skippedManualCount,
        papers: fetched.papers,
        mirrorUrl: fetched.mirrorUrl,
      },
      comment: `从国务院节假日数据源（holiday-cn）同步 ${year} 年节假日：放假 ${applied.holidayCount} 天、调休补班 ${applied.makeupCount} 天${applied.recalculatedCount > 0 ? `，自动重算 ${applied.recalculatedCount} 条未归档顺延日期` : ''}${applied.skippedManualCount > 0 ? `，保留 ${applied.skippedManualCount} 条手工锁定事项未被覆盖` : ''}`,
    });

    resolveManualUpdateReminders(db, {
      workspaceId: wsId,
      ruleCode: `sync_manual_holidays_${year}`,
      reason: `已同步 ${year} 年国务院官方节假日表`,
    });

    return c.json({
      synced: true,
      preview: false,
      fallbackKept: false,
      year,
      holidayCount: applied.holidayCount,
      makeupCount: applied.makeupCount,
      recalculatedCount: applied.recalculatedCount,
      skippedManualCount: applied.skippedManualCount,
      papers: fetched.papers,
      mirrorUrl: fetched.mirrorUrl,
      syncedAt: applied.syncedAt,
      years: getHolidayYearsStatus(db),
      message: `已同步 ${year} 年法定节假日（放假 ${applied.holidayCount} 天、调休补班 ${applied.makeupCount} 天）${applied.recalculatedCount > 0 ? `，并重算 ${applied.recalculatedCount} 条待办顺延日期` : ''}`,
    });
  });

  app.post('/api/workspaces/:wsId/reminders/preset', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role !== 'admin') {
      return c.json({ error: '仅管理员可直接修改全局提醒频次策略' }, 403);
    }
    const body = (await c.req.json().catch(() => ({}))) as {
      preset?: ReminderPreset;
      baseTime?: string;
    };
    const preset: ReminderPreset = body.preset || 'escalating';
    const baseTime = body.baseTime || '09:00';
    const openRows = db
      .prepare("SELECT id, category, reminders_json FROM item_occurrences WHERE workspace_id = ? AND status NOT IN ('filed', 'voided')")
      .all(wsId) as Array<{ id: string; category: TrackCategory; reminders_json: string }>;

    const upd = db.prepare('UPDATE item_occurrences SET reminders_json = ?, updated_at = ? WHERE id = ?');
    const now = new Date().toISOString();
    let updatedCount = 0;
    let skippedCustomCount = 0;
    const tx = db.transaction(() => {
      for (const r of openRows) {
        let parsedRules: ReminderRule[] = [];
        try {
          parsedRules = JSON.parse(r.reminders_json || '[]');
        } catch {
          parsedRules = [];
        }
        if (hasCustomExactReminders(parsedRules)) {
          skippedCustomCount += 1;
          continue;
        }
        const rules = buildRemindersForPreset(r.category, preset, baseTime);
        upd.run(JSON.stringify(rules), now, r.id);
        updatedCount += 1;
      }
    });
    tx();

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'reminder_preset_updated',
      after: { preset, baseTime, updatedCount, skippedCustomCount },
      comment: `更新全局多级递增提醒策略为「${preset}」（基准时刻 ${baseTime}），已应用至 ${updatedCount} 条未归档事项${skippedCustomCount > 0 ? `（已保留 ${skippedCustomCount} 条单独自定义提醒事项）` : ''}`,
    });

    return c.json({ ok: true, updatedCount, skippedCustomCount });
  });

  app.post('/api/workspaces/:wsId/rules/recurring', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role !== 'admin') return c.json({ error: '仅管理员可创建周期规则' }, 403);

    const body = (await c.req.json().catch(() => ({}))) as {
      year?: number;
      category?: TrackCategory;
      title?: string;
      description?: string;
      frequency?: 'monthly' | 'quarterly' | 'annual';
      months?: number[];
      windowStartDay?: number;
      deadlineDay?: number;
      rolloverPolicy?: 'none' | 'next_workday' | 'cn_tax_article_109';
      requireDualReview?: boolean;
    };
    const title = (body.title || '').trim();
    const year = Number(body.year) || Number(shanghaiTodayYmd().slice(0, 4));
    const category: TrackCategory =
      body.category && ALL_TRACK_CATEGORIES.includes(body.category) ? body.category : 'stats';
    const frequency: 'monthly' | 'quarterly' | 'annual' =
      body.frequency === 'quarterly' || body.frequency === 'annual' ? body.frequency : 'monthly';
    const windowStartDay = Math.min(28, Math.max(1, Number(body.windowStartDay) || 1));
    const deadlineDay = Math.min(31, Math.max(1, Number(body.deadlineDay) || 7));
    const rolloverPolicy: 'none' | 'next_workday' | 'cn_tax_article_109' =
      body.rolloverPolicy === 'none' || body.rolloverPolicy === 'cn_tax_article_109'
        ? body.rolloverPolicy
        : 'next_workday';
    const months =
      Array.isArray(body.months) && body.months.length > 0
        ? body.months.filter((m) => Number.isInteger(m) && m >= 1 && m <= 12)
        : undefined;
    if (!title) return c.json({ error: '请填写周期规则名称' }, 400);

    const ruleCode = randomId(category === 'stats' ? 'stats' : `rule_${category}`);
    const itemId = randomId('item');
    const now = new Date().toISOString();
    const holidayMap = buildHolidayMap(loadHolidayEntries(db));
    const requireDual = body.requireDualReview ?? (category !== 'note' && category !== 'fx_rebate');

    const generated = generateRecurringStatsOccurrences(
      year,
      {
        ruleCode,
        category,
        title,
        description: body.description,
        frequency,
        months,
        windowStartDay,
        deadlineDay,
        rolloverPolicy,
        requireDualReview: requireDual,
      },
      holidayMap
    );

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO calendar_items
         (id, workspace_id, category, rule_code, title, description, recurrence_json, require_dual_review, default_preparer_id, default_reviewer_id, reminder_rules_json, is_active, manual_override, updated_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, 1, 1, ?, ?)`
      ).run(
        itemId,
        wsId,
        category,
        ruleCode,
        title,
        body.description ?? '',
        JSON.stringify({
          year,
          frequency,
          ...(months ? { months } : {}),
          windowStartDay,
          deadlineDay,
          rolloverPolicy,
        }),
        requireDual ? 1 : 0,
        session.sub,
        JSON.stringify(
          category === 'stats' ? DEFAULT_STATS_REMINDERS : defaultRemindersForCategory(category)
        ),
        now,
        now
      );

      const todayYmd = shanghaiTodayYmd();
      const ins = db.prepare(
        `INSERT INTO item_occurrences (
          id, workspace_id, item_id, rule_code, period_key, category, title, description,
          start_date, deadline_date, require_dual_review, status, preparer_id,
          filed_by_id, filed_at, reminders_json, note, is_rollover_extended, rollover_reason, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const g of generated) {
        const isPast = g.deadlineDate < todayYmd;
        ins.run(
          randomId('occ'),
          wsId,
          itemId,
          g.ruleCode,
          g.periodKey,
          category,
          g.title,
          g.description,
          g.startDate,
          g.deadlineDate,
          g.requireDualReview ? 1 : 0,
          isPast ? 'filed' : 'pending',
          session.sub,
          isPast ? 'system' : '',
          isPast ? now : '',
          JSON.stringify(g.reminders),
          isPast ? '历史已过期期次（新增周期规则时已过截止日，自动归档为历史记录）' : '',
          g.isRolloverExtended ? 1 : 0,
          g.rolloverReason ?? '',
          now,
          now
        );
      }
    });
    tx();

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'recurring_rule_created',
      after: { itemId, category, title, year, frequency, windowStartDay, deadlineDay, rolloverPolicy, count: generated.length },
      comment: `新增自定义周期规则「${title}」，已生成 ${year} 年 ${generated.length} 期日历（已标记手工规则防覆盖）`,
    });

    return c.json({ ok: true, itemId, generatedCount: generated.length }, 201);
  });

  app.patch('/api/workspaces/:wsId/rules/recurring/:itemId', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const itemId = c.req.param('itemId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role !== 'admin') return c.json({ error: '仅管理员可修改周期规则' }, 403);

    const existing = db
      .prepare('SELECT * FROM calendar_items WHERE id = ? AND workspace_id = ?')
      .get(itemId, wsId) as Record<string, unknown> | undefined;
    if (!existing) return c.json({ error: '周期规则不存在' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as {
      year?: number;
      category?: TrackCategory;
      title?: string;
      description?: string;
      frequency?: 'monthly' | 'quarterly' | 'annual';
      months?: number[];
      windowStartDay?: number;
      deadlineDay?: number;
      rolloverPolicy?: 'none' | 'next_workday' | 'cn_tax_article_109';
      requireDualReview?: boolean;
      isActive?: boolean;
      syncPendingOccurrences?: boolean;
    };

    let prevRec: {
      year?: number;
      frequency?: 'monthly' | 'quarterly' | 'annual';
      months?: number[];
      windowStartDay?: number;
      deadlineDay?: number;
      rolloverPolicy?: 'none' | 'next_workday' | 'cn_tax_article_109';
    } = {};
    try {
      prevRec = JSON.parse((existing.recurrence_json as string) || '{}');
    } catch {
      prevRec = {};
    }

    const nextTitle = (body.title ?? (existing.title as string)).trim();
    if (!nextTitle) return c.json({ error: '规则名称不能为空' }, 400);
    const nextCategory: TrackCategory =
      body.category && ALL_TRACK_CATEGORIES.includes(body.category)
        ? body.category
        : ((existing.category as TrackCategory) || 'stats');
    const nextDescription = body.description ?? (existing.description as string) ?? '';
    const nextYear = Number(body.year) || Number(prevRec.year) || Number(shanghaiTodayYmd().slice(0, 4));
    const nextFrequency: 'monthly' | 'quarterly' | 'annual' =
      body.frequency === 'monthly' || body.frequency === 'quarterly' || body.frequency === 'annual'
        ? body.frequency
        : prevRec.frequency === 'quarterly' || prevRec.frequency === 'annual'
          ? prevRec.frequency
          : 'monthly';
    const nextMonths =
      body.months !== undefined
        ? body.months.filter((m) => Number.isInteger(m) && m >= 1 && m <= 12)
        : prevRec.months;
    const nextStartDay = Math.min(28, Math.max(1, Number(body.windowStartDay ?? prevRec.windowStartDay) || 1));
    const nextDeadlineDay = Math.min(31, Math.max(1, Number(body.deadlineDay ?? prevRec.deadlineDay) || 7));
    const nextRollover: 'none' | 'next_workday' | 'cn_tax_article_109' =
      body.rolloverPolicy === 'none' ||
      body.rolloverPolicy === 'next_workday' ||
      body.rolloverPolicy === 'cn_tax_article_109'
        ? body.rolloverPolicy
        : prevRec.rolloverPolicy || 'next_workday';
    const nextRequireDual =
      typeof body.requireDualReview === 'boolean'
        ? body.requireDualReview
        : Boolean(existing.require_dual_review);
    const nextIsActive =
      typeof body.isActive === 'boolean' ? body.isActive : Boolean(existing.is_active);
    const syncPending = body.syncPendingOccurrences !== false;

    const now = new Date().toISOString();
    const ruleCode = String(existing.rule_code || '');
    const holidayMap = buildHolidayMap(loadHolidayEntries(db));
    let updatedCount = 0;
    let insertedCount = 0;
    let skippedManualCount = 0;

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE calendar_items
         SET category = ?, title = ?, description = ?, recurrence_json = ?,
             require_dual_review = ?, is_active = ?, manual_override = 1, updated_at = ?
         WHERE id = ? AND workspace_id = ?`
      ).run(
        nextCategory,
        nextTitle,
        nextDescription,
        JSON.stringify({
          year: nextYear,
          frequency: nextFrequency,
          ...(nextMonths && nextMonths.length > 0 ? { months: nextMonths } : {}),
          windowStartDay: nextStartDay,
          deadlineDay: nextDeadlineDay,
          rolloverPolicy: nextRollover,
        }),
        nextRequireDual ? 1 : 0,
        nextIsActive ? 1 : 0,
        now,
        itemId,
        wsId
      );

      if (syncPending && ruleCode) {
        const drafts = generateRecurringStatsOccurrences(
          nextYear,
          {
            ruleCode,
            category: nextCategory,
            title: nextTitle,
            description: nextDescription || undefined,
            frequency: nextFrequency,
            months: nextMonths && nextMonths.length > 0 ? nextMonths : undefined,
            windowStartDay: nextStartDay,
            deadlineDay: nextDeadlineDay,
            rolloverPolicy: nextRollover,
            requireDualReview: nextRequireDual,
          },
          holidayMap
        );
        const draftByPeriod = new Map(drafts.map((d) => [d.periodKey, d]));
        const existingYearRows = db
          .prepare(
            `SELECT id, period_key, status, COALESCE(manual_override, 0) as manual_override
             FROM item_occurrences
             WHERE workspace_id = ? AND rule_code = ? AND period_key LIKE ?`
          )
          .all(wsId, ruleCode, `${nextYear}-%`) as Array<{
          id: string;
          period_key: string;
          status: string;
          manual_override: number;
        }>;
        const existingByPeriod = new Map(existingYearRows.map((r) => [r.period_key, r]));

        // Remove unlocked pending periods that no longer exist in the updated frequency
        for (const r of existingYearRows) {
          if (!draftByPeriod.has(r.period_key)) {
            if (r.status === 'pending' && r.manual_override !== 1) {
              db.prepare('DELETE FROM item_occurrences WHERE id = ?').run(r.id);
            } else if (r.manual_override === 1) {
              skippedManualCount += 1;
            }
          }
        }

        const updOcc = db.prepare(
          `UPDATE item_occurrences
           SET category = ?, title = ?, description = ?, start_date = ?, deadline_date = ?,
               require_dual_review = ?, is_rollover_extended = ?, rollover_reason = ?,
               official_deadline_date = '', updated_at = ?
           WHERE id = ?`
        );
        const insOcc = db.prepare(
          `INSERT INTO item_occurrences (
            id, workspace_id, item_id, rule_code, period_key, category, title, description,
            start_date, deadline_date, require_dual_review, status, preparer_id,
            filed_by_id, filed_at, reminders_json, note, is_rollover_extended, rollover_reason, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        const todayYmd = shanghaiTodayYmd();

        for (const d of drafts) {
          const ex = existingByPeriod.get(d.periodKey);
          if (ex) {
            if (ex.status === 'pending') {
              if (ex.manual_override === 1) {
                skippedManualCount += 1;
              } else {
                updOcc.run(
                  nextCategory,
                  d.title,
                  d.description,
                  d.startDate,
                  d.deadlineDate,
                  d.requireDualReview ? 1 : 0,
                  d.isRolloverExtended ? 1 : 0,
                  d.rolloverReason ?? '',
                  now,
                  ex.id
                );
                updatedCount += 1;
              }
            }
          } else {
            const isPast = d.deadlineDate < todayYmd;
            insOcc.run(
              randomId('occ'),
              wsId,
              itemId,
              ruleCode,
              d.periodKey,
              nextCategory,
              d.title,
              d.description,
              d.startDate,
              d.deadlineDate,
              d.requireDualReview ? 1 : 0,
              isPast ? 'filed' : 'pending',
              (existing.default_preparer_id as string) || session.sub,
              isPast ? 'system' : '',
              isPast ? now : '',
              JSON.stringify(d.reminders),
              isPast ? '历史已过期期次（更新周期规则时已过截止日，自动归档为历史记录）' : '',
              d.isRolloverExtended ? 1 : 0,
              d.rolloverReason ?? '',
              now,
              now
            );
            insertedCount += 1;
          }
        }
      }
    });
    tx();

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'recurring_rule_updated',
      before: { title: existing.title, category: existing.category, recurrence: prevRec, isActive: Boolean(existing.is_active) },
      after: {
        title: nextTitle,
        category: nextCategory,
        year: nextYear,
        frequency: nextFrequency,
        windowStartDay: nextStartDay,
        deadlineDay: nextDeadlineDay,
        rolloverPolicy: nextRollover,
        isActive: nextIsActive,
        updatedCount,
        insertedCount,
        skippedManualCount,
      },
      comment: `修改周期规则「${nextTitle}」（已标记手工修改防覆盖；更新 ${updatedCount} 期、新增 ${insertedCount} 期${skippedManualCount > 0 ? `，保留 ${skippedManualCount} 期单期手工锁定` : ''}）`,
    });

    return c.json({ ok: true, updatedCount, insertedCount, skippedManualCount });
  });

  app.delete('/api/workspaces/:wsId/rules/recurring/:itemId', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const itemId = c.req.param('itemId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role !== 'admin') return c.json({ error: '仅管理员可删除周期规则' }, 403);

    const existing = db
      .prepare('SELECT * FROM calendar_items WHERE id = ? AND workspace_id = ?')
      .get(itemId, wsId) as Record<string, unknown> | undefined;
    if (!existing) return c.json({ error: '周期规则不存在' }, 404);

    const ruleCode = String(existing.rule_code || '');
    let removedPending = 0;

    const tx = db.transaction(() => {
      if (ruleCode) {
        const res = db
          .prepare(
            `DELETE FROM item_occurrences
             WHERE workspace_id = ? AND rule_code = ? AND status = 'pending' AND COALESCE(manual_override, 0) = 0`
          )
          .run(wsId, ruleCode);
        removedPending = res.changes;
      }
      db.prepare('DELETE FROM calendar_items WHERE id = ? AND workspace_id = ?').run(itemId, wsId);
    });
    tx();

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'recurring_rule_deleted',
      before: { id: itemId, title: existing.title, ruleCode },
      comment: `删除周期规则「${existing.title as string}」（清理 ${removedPending} 条未归档且未锁定的待办期次，已归档与手工锁定事项保留）`,
    });

    return c.json({ ok: true, removedPending });
  });

  app.post('/api/workspaces/:wsId/import/preview', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);

    const body = (await c.req.json().catch(() => ({}))) as {
      rawText?: string;
      year?: number;
      defaultCategory?: TrackCategory;
    };
    const entries = parseNoticeOrCsv(
      body.rawText || '',
      body.year || 2027,
      body.defaultCategory || 'tax'
    );
    return c.json({ entries });
  });

  app.post('/api/workspaces/:wsId/import/apply', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role !== 'admin') return c.json({ error: '仅管理员可批量导入规则' }, 403);

    const body = (await c.req.json().catch(() => ({}))) as {
      entries?: Array<{
        periodKey: string;
        category: TrackCategory;
        title: string;
        startDate: string;
        deadlineDate: string;
        description?: string;
      }>;
      updateExistingTax?: boolean;
    };

    const entries = body.entries ?? [];
    if (entries.length === 0) return c.json({ error: '没有可导入的条目' }, 400);

    const now = new Date().toISOString();
    let inserted = 0;
    let updated = 0;

    const tx = db.transaction(() => {
      for (const e of entries) {
        if (body.updateExistingTax && e.category === 'tax') {
          const existingRows = db
            .prepare(
              `SELECT id FROM item_occurrences
               WHERE workspace_id = ? AND period_key = ?
                 AND rule_code IN ('tj_monthly_tax', 'tj_quarterly_tax')
                 AND status NOT IN ('filed', 'voided')`
            )
            .all(wsId, e.periodKey) as Array<{ id: string }>;
          if (existingRows.length > 0) {
            const updTax = db.prepare(
              `UPDATE item_occurrences
               SET start_date = ?, deadline_date = ?, description = ?,
                   manual_override = 1, manual_override_reason = ?, manual_override_at = ?,
                   manual_override_by = ?, official_deadline_date = '', updated_at = ?
               WHERE id = ?`
            );
            for (const row of existingRows) {
              updTax.run(
                e.startDate,
                e.deadlineDate,
                e.description || '',
                '公告/CSV 批量导入覆写（防自动刷新覆盖）',
                now,
                session.name,
                now,
                row.id
              );
              updated += 1;
            }
            continue;
          }
        }

        const isPast = e.deadlineDate < shanghaiTodayYmd();
        db.prepare(
          `INSERT INTO item_occurrences (
            id, workspace_id, item_id, rule_code, period_key, category, title, description,
            start_date, deadline_date, require_dual_review, status, preparer_id,
            filed_by_id, filed_at, reminders_json, note,
            manual_override, manual_override_reason, manual_override_at, manual_override_by,
            created_at, updated_at
          ) VALUES (?, ?, '', 'imported', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
        ).run(
          randomId('occ'),
          wsId,
          e.periodKey,
          e.category,
          e.title,
          e.description || '',
          e.startDate,
          e.deadlineDate,
          e.category === 'tax' || e.category === 'stats' ? 1 : 0,
          isPast ? 'filed' : 'pending',
          session.sub,
          isPast ? 'system' : '',
          isPast ? now : '',
          JSON.stringify(defaultRemindersForCategory(e.category)),
          isPast ? '历史已过期期次（批量导入时已过截止日，自动归档为历史记录）' : '',
          '公告/CSV 批量导入（防自动刷新覆盖）',
          now,
          session.name,
          now,
          now
        );
        inserted += 1;
      }
    });
    tx();

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'notice_imported',
      after: { inserted, updated },
      comment: `批量导入公告/CSV：新增 ${inserted} 条，更新 ${updated} 条`,
    });

    const taxYears = new Set(
      entries.filter((e) => e.category === 'tax').map((e) => Number(e.periodKey.slice(0, 4)))
    );
    for (const y of taxYears) {
      if (Number.isInteger(y)) {
        resolveManualUpdateReminders(db, {
          workspaceId: wsId,
          ruleCode: `sync_manual_tax_official_${y}`,
          reason: `已通过公告/CSV 导入更新 ${y} 年度税务征期`,
        });
      }
    }
    const statsYears = new Set(
      entries.filter((e) => e.category === 'stats').map((e) => Number(e.periodKey.slice(0, 4)))
    );
    for (const y of statsYears) {
      if (Number.isInteger(y)) {
        resolveManualUpdateReminders(db, {
          workspaceId: wsId,
          ruleCode: `sync_manual_stats_${y}`,
          reason: `已通过公告/CSV 导入更新 ${y} 年度统计申报日历`,
        });
      }
    }

    return c.json({ ok: true, inserted, updated });
  });

  // ---------------- Notification Channels & Test Push ----------------
  app.get('/api/workspaces/:wsId/notifications/settings', (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);

    const rows = db
      .prepare(
        `SELECT channel_type as channelType, config_json as configJson, is_enabled as isEnabled
         FROM notification_channels WHERE workspace_id = ?
         ORDER BY updated_at DESC`
      )
      .all(wsId) as Array<{
      channelType: string;
      configJson: string;
      isEnabled: number;
    }>;

    const logs = db
      .prepare(
        `SELECT id, channel, title, status, error_msg as errorMsg, sent_at as sentAt
         FROM notification_logs WHERE workspace_id = ? ORDER BY sent_at DESC LIMIT 20`
      )
      .all(wsId);

    const map: Record<string, { enabled: boolean; config: Record<string, string> }> = {
      serverchan: { enabled: false, config: { sendKey: '' } },
      custom_hook: {
        enabled: false,
        config: {
          url: '',
          method: 'POST',
          authHeader: '',
          bodyTemplate: '{"title":"{{title}}","body":"{{body}}","deadline":"{{deadline}}"}',
        },
      },
      wxpusher: { enabled: false, config: { appToken: '', uid: '' } },
      email: { enabled: true, config: { to: session.email } },
      webhook: { enabled: false, config: { vendor: 'wecom', webhookUrl: '' } },
    };
    const seen = new Set<string>();
    for (const r of rows) {
      if (seen.has(r.channelType)) continue;
      seen.add(r.channelType);
      map[r.channelType] = {
        enabled: Boolean(r.isEnabled),
        config: JSON.parse(r.configJson || '{}'),
      };
    }

    return c.json({
      channels: map,
      logs,
      smtpConfigured: isSmtpConfigured(map.email?.config),
    });
  });

  app.put('/api/workspaces/:wsId/notifications/settings', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role !== 'admin') {
      return c.json({ error: '仅管理员可修改通知通道配置' }, 403);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      channels?: Record<string, { enabled: boolean; config: Record<string, string> }>;
    };
    const channels = body.channels ?? {};
    const now = new Date().toISOString();

    const upsert = db.prepare(
      `INSERT INTO notification_channels (id, workspace_id, user_id, channel_type, config_json, is_enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(workspace_id, user_id, channel_type)
       DO UPDATE SET config_json = excluded.config_json, is_enabled = excluded.is_enabled, updated_at = excluded.updated_at`
    );

    for (const [chType, entry] of Object.entries(channels)) {
      if (!['serverchan', 'custom_hook', 'wxpusher', 'email', 'webhook'].includes(chType)) {
        continue;
      }
      upsert.run(
        randomId('ch'),
        wsId,
        session.sub,
        chType,
        JSON.stringify(entry.config || {}),
        entry.enabled ? 1 : 0,
        now,
        now
      );
      if (chType === 'wxpusher' && entry.config?.uid !== undefined) {
        db.prepare('UPDATE users SET wxpusher_uid = ? WHERE id = ?').run(
          entry.config.uid,
          session.sub
        );
      }
    }

    return c.json({ ok: true });
  });

  app.post('/api/workspaces/:wsId/notifications/test', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);

    const outcomes = await dispatchToUserChannels(db, {
      workspaceId: wsId,
      userId: session.sub,
      triggerKey: `test:${session.sub}:${Date.now()}`,
      msg: {
        title: '[测试提醒] 财历 FinCal 推送通道连通验证',
        body: `操作人：${session.name}\n如您在微信或邮箱收到此消息，说明截止日前 1 个工作日及当天 09:00 推送已就绪。`,
        url: process.env.PUBLIC_BASE_URL || 'http://localhost:8085',
      },
    });
    return c.json({ ok: true, outcomes });
  });

  app.post('/api/workspaces/:wsId/notifications/sweep', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);
    const res = await runReminderSweep(db);
    return c.json({ ok: true, ...res });
  });

  // ---------------- Business Config Change Requests (Preparer -> Admin Approval) ----------------
  app.get('/api/workspaces/:wsId/change-requests', (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);

    const rows = db
      .prepare(
        `SELECT id, requester_id as requesterId, requester_name as requesterName,
                requester_role as requesterRole, change_type as changeType,
                title, summary, payload_json as payloadJson, status,
                reviewer_id as reviewerId, reviewer_name as reviewerName,
                review_comment as reviewComment, created_at as createdAt, reviewed_at as reviewedAt
         FROM change_requests
         WHERE workspace_id = ?
         ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC
         LIMIT 50`
      )
      .all(wsId) as Array<Record<string, unknown>>;

    return c.json({
      requests: rows.map((r) => ({
        ...r,
        payload: JSON.parse((r.payloadJson as string) || '{}'),
      })),
    });
  });

  app.post('/api/workspaces/:wsId/change-requests', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role === 'viewer') {
      return c.json({ error: '只读访客不可提交变更申请' }, 403);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      changeType?:
        | 'fx_benchmarks_update'
        | 'recurring_stats_rule'
        | 'notice_import'
        | 'notification_channels_update'
        | 'city_pack_install'
        | 'reminder_preset_update';
      title?: string;
      summary?: string;
      payload?: Record<string, unknown>;
    };
    const allowedTypes = [
      'fx_benchmarks_update',
      'recurring_stats_rule',
      'recurring_rule_update',
      'notice_import',
      'notification_channels_update',
      'city_pack_install',
      'reminder_preset_update',
      'holiday_sync',
      'calendar_sync_config',
    ];
    if (!body.changeType || !allowedTypes.includes(body.changeType) || !body.title?.trim()) {
      return c.json({ error: '缺少有效的业务变更类型或申请标题' }, 400);
    }

    const reqId = randomId('cr');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO change_requests
       (id, workspace_id, requester_id, requester_name, requester_role, change_type, title, summary, payload_json, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    ).run(
      reqId,
      wsId,
      session.sub,
      session.name,
      member.role,
      body.changeType,
      body.title.trim(),
      body.summary?.trim() || '',
      JSON.stringify(body.payload ?? {}),
      now
    );

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: 'change_request_submitted',
      after: { reqId, changeType: body.changeType, title: body.title.trim() },
      comment: `提交业务配置变更审批申请：${body.title.trim()}`,
    });

    const adminRow = db
      .prepare(
        `SELECT user_id FROM workspace_members WHERE workspace_id = ? AND role = 'admin' LIMIT 1`
      )
      .get(wsId) as { user_id?: string } | undefined;
    if (adminRow?.user_id) {
      await dispatchToUserChannels(db, {
        workspaceId: wsId,
        userId: adminRow.user_id,
        triggerKey: `cr_new:${reqId}`,
        msg: {
          title: `[待审批申请] ${session.name}提交：${body.title.trim()}`,
          body: `变更摘要：${body.summary?.trim() || body.title.trim()}\n请登录系统进入“待办通知中心”审核批准或驳回。`,
          url: `${process.env.PUBLIC_BASE_URL || 'http://localhost:8085'}/?view=todos`,
        },
      });
    }

    return c.json({ ok: true, id: reqId }, 201);
  });

  app.post('/api/workspaces/:wsId/change-requests/:reqId/review', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const reqId = c.req.param('reqId');
    const member = getMembership(wsId, session.sub);
    if (!member || member.role !== 'admin') {
      return c.json({ error: '仅管理员可审批业务配置变更申请' }, 403);
    }

    const reqRow = db
      .prepare('SELECT * FROM change_requests WHERE id = ? AND workspace_id = ?')
      .get(reqId, wsId) as Record<string, unknown> | undefined;
    if (!reqRow) return c.json({ error: '审批申请不存在' }, 404);
    if (reqRow.status !== 'pending') {
      return c.json({ error: '该申请已处理，不可重复审批' }, 400);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      decision?: 'approve' | 'reject';
      comment?: string;
    };
    if (body.decision !== 'approve' && body.decision !== 'reject') {
      return c.json({ error: 'decision 必须为 approve 或 reject' }, 400);
    }

    const now = new Date().toISOString();
    const payload = JSON.parse((reqRow.payload_json as string) || '{}') as Record<string, unknown>;
    let applySummary = '';

    if (body.decision === 'approve') {
      const changeType = reqRow.change_type as string;
      if (changeType === 'fx_benchmarks_update') {
        const benchmarks = (payload.fxBenchmarks as FxBenchmarkConfig[]) || [];
        db.prepare('UPDATE workspaces SET fx_benchmarks_json = ? WHERE id = ?').run(
          JSON.stringify(benchmarks),
          wsId
        );
        const synced = syncWorkspaceFxOccurrences(db, wsId, session.sub, benchmarks, [2026, 2027]);
        await autoSyncAfterBenchmarkChange(wsId);
        applySummary = `已生效多口径外汇配置（新增 ${synced.added} 条、清理 ${synced.removed} 条待办汇率日，已自动同步到期官方汇率）`;
      } else if (changeType === 'recurring_stats_rule') {
        const holidayMap = buildHolidayMap(loadHolidayEntries(db));
        const year = Number(payload.year || 2027);
        const category: TrackCategory =
          typeof payload.category === 'string' &&
          ALL_TRACK_CATEGORIES.includes(payload.category as TrackCategory)
            ? (payload.category as TrackCategory)
            : 'stats';
        const title = String(payload.title || '统计申报');
        const ruleCode = randomId(category === 'stats' ? 'stats' : `rule_${category}`);
        const itemId = randomId('item');
        const frequency =
          payload.frequency === 'quarterly' || payload.frequency === 'annual'
            ? payload.frequency
            : 'monthly';
        const generated = generateRecurringStatsOccurrences(
          year,
          {
            ruleCode,
            category,
            title,
            description: String(payload.description || ''),
            frequency,
            months: Array.isArray(payload.months) ? (payload.months as number[]) : undefined,
            windowStartDay: Number(payload.windowStartDay || 1),
            deadlineDay: Number(payload.deadlineDay || 7),
            rolloverPolicy:
              (payload.rolloverPolicy as 'none' | 'next_workday' | 'cn_tax_article_109') ||
              'next_workday',
            requireDualReview: Boolean(payload.requireDualReview ?? true),
          },
          holidayMap
        );
        const tx = db.transaction(() => {
          db.prepare(
            `INSERT INTO calendar_items
             (id, workspace_id, category, rule_code, title, description, recurrence_json, require_dual_review, default_preparer_id, default_reviewer_id, reminder_rules_json, is_active, manual_override, updated_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`
          ).run(
            itemId,
            wsId,
            category,
            ruleCode,
            title,
            String(payload.description || ''),
            JSON.stringify(payload),
            Boolean(payload.requireDualReview ?? true) ? 1 : 0,
            reqRow.requester_id as string,
            session.sub,
            JSON.stringify(
              category === 'stats' ? DEFAULT_STATS_REMINDERS : defaultRemindersForCategory(category)
            ),
            now,
            now
          );
          const todayYmd = shanghaiTodayYmd();
          const ins = db.prepare(
            `INSERT INTO item_occurrences (
              id, workspace_id, item_id, rule_code, period_key, category, title, description,
              start_date, deadline_date, require_dual_review, status, preparer_id, reviewer_id,
              filed_by_id, filed_at, reminders_json, note, is_rollover_extended, rollover_reason, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          );
          for (const g of generated) {
            const isPast = g.deadlineDate < todayYmd;
            ins.run(
              randomId('occ'),
              wsId,
              itemId,
              g.ruleCode,
              g.periodKey,
              category,
              g.title,
              g.description,
              g.startDate,
              g.deadlineDate,
              g.requireDualReview ? 1 : 0,
              isPast ? 'filed' : 'pending',
              reqRow.requester_id as string,
              session.sub,
              isPast ? 'system' : '',
              isPast ? now : '',
              JSON.stringify(g.reminders),
              isPast ? '历史已过期期次（新增周期规则时已过截止日，自动归档为历史记录）' : '',
              g.isRolloverExtended ? 1 : 0,
              g.rolloverReason ?? '',
              now,
              now
            );
          }
        });
        tx();
        applySummary = `已生效自定义周期规则「${title}」，生成 ${generated.length} 期日历`;
      } else if (changeType === 'recurring_rule_update') {
        const itemId = String(payload.itemId || '');
        const existing = db
          .prepare('SELECT * FROM calendar_items WHERE id = ? AND workspace_id = ?')
          .get(itemId, wsId) as Record<string, unknown> | undefined;
        if (existing) {
          const nextCategory: TrackCategory =
            typeof payload.category === 'string' &&
            ALL_TRACK_CATEGORIES.includes(payload.category as TrackCategory)
              ? (payload.category as TrackCategory)
              : ((existing.category as TrackCategory) || 'stats');
          const nextTitle = String(payload.title || existing.title || '').trim();
          const nextYear = Number(payload.year) || Number(shanghaiTodayYmd().slice(0, 4));
          const nextFreq =
            payload.frequency === 'quarterly' || payload.frequency === 'annual'
              ? payload.frequency
              : 'monthly';
          const nextStart = Math.min(28, Math.max(1, Number(payload.windowStartDay || 1)));
          const nextDeadline = Math.min(31, Math.max(1, Number(payload.deadlineDay || 7)));
          const nextRollover =
            payload.rolloverPolicy === 'none' || payload.rolloverPolicy === 'cn_tax_article_109'
              ? payload.rolloverPolicy
              : 'next_workday';
          const holidayMap = buildHolidayMap(loadHolidayEntries(db));
          const ruleCode = String(existing.rule_code || '');
          const drafts = generateRecurringStatsOccurrences(
            nextYear,
            {
              ruleCode,
              category: nextCategory,
              title: nextTitle,
              description: String(payload.description || ''),
              frequency: nextFreq,
              months: Array.isArray(payload.months) ? (payload.months as number[]) : undefined,
              windowStartDay: nextStart,
              deadlineDay: nextDeadline,
              rolloverPolicy: nextRollover,
              requireDualReview: Boolean(payload.requireDualReview ?? existing.require_dual_review),
            },
            holidayMap
          );
          let updatedCount = 0;
          const tx = db.transaction(() => {
            db.prepare(
              `UPDATE calendar_items
               SET category = ?, title = ?, description = ?, recurrence_json = ?,
                   manual_override = 1, updated_at = ?
               WHERE id = ? AND workspace_id = ?`
            ).run(
              nextCategory,
              nextTitle,
              String(payload.description || ''),
              JSON.stringify({
                year: nextYear,
                frequency: nextFreq,
                windowStartDay: nextStart,
                deadlineDay: nextDeadline,
                rolloverPolicy: nextRollover,
              }),
              now,
              itemId,
              wsId
            );
            for (const d of drafts) {
              const ex = db
                .prepare(
                  `SELECT id, status, COALESCE(manual_override, 0) as manual_override
                   FROM item_occurrences
                   WHERE workspace_id = ? AND rule_code = ? AND period_key = ? LIMIT 1`
                )
                .get(wsId, ruleCode, d.periodKey) as
                | { id: string; status: string; manual_override: number }
                | undefined;
              if (ex && ex.status === 'pending' && ex.manual_override !== 1) {
                db.prepare(
                  `UPDATE item_occurrences
                   SET category = ?, title = ?, start_date = ?, deadline_date = ?,
                       is_rollover_extended = ?, rollover_reason = ?, official_deadline_date = '', updated_at = ?
                   WHERE id = ?`
                ).run(
                  nextCategory,
                  d.title,
                  d.startDate,
                  d.deadlineDate,
                  d.isRolloverExtended ? 1 : 0,
                  d.rolloverReason ?? '',
                  now,
                  ex.id
                );
                updatedCount += 1;
              }
            }
          });
          tx();
          applySummary = `已生效周期规则修改「${nextTitle}」（更新 ${updatedCount} 期未锁定待办）`;
        } else {
          applySummary = '对应周期规则已被删除，无需变更';
        }
      } else if (changeType === 'notice_import') {
        const entries = (payload.entries as Array<{
          periodKey: string;
          category: TrackCategory;
          title: string;
          startDate: string;
          deadlineDate: string;
          description?: string;
        }>) || [];
        let updated = 0;
        let inserted = 0;
        const tx = db.transaction(() => {
          for (const e of entries) {
            if (payload.updateExistingTax && e.category === 'tax') {
              const existingRows = db
                .prepare(
                  `SELECT id FROM item_occurrences
                   WHERE workspace_id = ? AND period_key = ?
                     AND rule_code IN ('tj_monthly_tax', 'tj_quarterly_tax')
                     AND status NOT IN ('filed', 'voided')`
                )
                .all(wsId, e.periodKey) as Array<{ id: string }>;
              if (existingRows.length > 0) {
                const updTax = db.prepare(
                  `UPDATE item_occurrences
                   SET start_date = ?, deadline_date = ?, description = ?,
                       manual_override = 1, manual_override_reason = ?, manual_override_at = ?,
                       manual_override_by = ?, official_deadline_date = '', updated_at = ?
                   WHERE id = ?`
                );
                for (const row of existingRows) {
                  updTax.run(
                    e.startDate,
                    e.deadlineDate,
                    e.description || '',
                    '公告/CSV 批量导入覆写（防自动刷新覆盖）',
                    now,
                    session.name,
                    now,
                    row.id
                  );
                  updated += 1;
                }
                continue;
              }
            }
            const isPast = e.deadlineDate < shanghaiTodayYmd();
            db.prepare(
              `INSERT INTO item_occurrences (
                id, workspace_id, item_id, rule_code, period_key, category, title, description,
                start_date, deadline_date, require_dual_review, status, preparer_id,
                filed_by_id, filed_at, reminders_json, note,
                manual_override, manual_override_reason, manual_override_at, manual_override_by,
                created_at, updated_at
              ) VALUES (?, ?, '', 'imported', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
            ).run(
              randomId('occ'),
              wsId,
              e.periodKey,
              e.category,
              e.title,
              e.description || '',
              e.startDate,
              e.deadlineDate,
              e.category === 'tax' || e.category === 'stats' ? 1 : 0,
              isPast ? 'filed' : 'pending',
              reqRow.requester_id as string,
              isPast ? 'system' : '',
              isPast ? now : '',
              JSON.stringify(defaultRemindersForCategory(e.category)),
              isPast ? '历史已过期期次（批量导入时已过截止日，自动归档为历史记录）' : '',
              '公告/CSV 批量导入（防自动刷新覆盖）',
              now,
              session.name,
              now,
              now
            );
            inserted += 1;
          }
        });
        tx();
        for (const y of new Set(
          entries.filter((e) => e.category === 'tax').map((e) => Number(e.periodKey.slice(0, 4)))
        )) {
          if (Number.isInteger(y)) {
            resolveManualUpdateReminders(db, {
              workspaceId: wsId,
              ruleCode: `sync_manual_tax_official_${y}`,
              reason: `管理员批准批量导入 ${y} 年度税务征期`,
            });
          }
        }
        for (const y of new Set(
          entries.filter((e) => e.category === 'stats').map((e) => Number(e.periodKey.slice(0, 4)))
        )) {
          if (Number.isInteger(y)) {
            resolveManualUpdateReminders(db, {
              workspaceId: wsId,
              ruleCode: `sync_manual_stats_${y}`,
              reason: `管理员批准批量导入 ${y} 年度统计申报日历`,
            });
          }
        }
        applySummary = `已执行批量导入（新增 ${inserted} 条，更新 ${updated} 条）`;
      } else if (changeType === 'notification_channels_update') {
        const channels =
          (payload.channels as Record<
            string,
            { enabled: boolean; config: Record<string, string> }
          >) || {};
        const upsert = db.prepare(
          `INSERT INTO notification_channels (id, workspace_id, user_id, channel_type, config_json, is_enabled, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(workspace_id, user_id, channel_type)
           DO UPDATE SET config_json = excluded.config_json, is_enabled = excluded.is_enabled, updated_at = excluded.updated_at`
        );
        for (const [chType, entry] of Object.entries(channels)) {
          if (!['serverchan', 'custom_hook', 'wxpusher', 'email', 'webhook'].includes(chType)) {
            continue;
          }
          upsert.run(
            randomId('ch'),
            wsId,
            session.sub,
            chType,
            JSON.stringify(entry.config || {}),
            entry.enabled ? 1 : 0,
            now,
            now
          );
        }
        applySummary = '已生效通知推送通道配置';
      } else if (changeType === 'city_pack_install') {
        const regionMeta =
          SUPPORTED_REGIONS.find((r) => r.code === payload.regionCode) ?? SUPPORTED_REGIONS[0];
        const ws = db.prepare('SELECT fx_policy, fx_custom_day FROM workspaces WHERE id = ?').get(wsId) as {
          fx_policy: FxPolicy;
          fx_custom_day: number;
        };
        db.prepare('UPDATE workspaces SET region_code = ?, region_name = ? WHERE id = ?').run(
          regionMeta.code,
          regionMeta.name,
          wsId
        );
        const pop = populateWorkspaceForRegion(db, {
          workspaceId: wsId,
          ownerUserId: session.sub,
          regionCode: regionMeta.code,
          regionName: regionMeta.name,
          fxPolicy: ws.fx_policy,
          fxCustomDay: ws.fx_custom_day,
          includeStats: false,
          includeFx: false,
          reminderPreset: 'escalating',
        });
        reconcileWorkspaceManualUpdateReminders(db, wsId);
        applySummary = `已切换并安装「${regionMeta.name}」规则包（生成 ${pop.generatedCount} 条事项）`;
      } else if (changeType === 'reminder_preset_update') {
        const preset = (payload.preset as ReminderPreset) || 'escalating';
        const baseTime = String(payload.baseTime || '09:00');
        const openRows = db
          .prepare("SELECT id, category, reminders_json FROM item_occurrences WHERE workspace_id = ? AND status NOT IN ('filed', 'voided')")
          .all(wsId) as Array<{ id: string; category: TrackCategory; reminders_json: string }>;
        const upd = db.prepare('UPDATE item_occurrences SET reminders_json = ?, updated_at = ? WHERE id = ?');
        let updatedCount = 0;
        let skippedCustomCount = 0;
        const tx = db.transaction(() => {
          for (const r of openRows) {
            let parsedRules: ReminderRule[] = [];
            try {
              parsedRules = JSON.parse(r.reminders_json || '[]');
            } catch {
              parsedRules = [];
            }
            if (hasCustomExactReminders(parsedRules)) {
              skippedCustomCount += 1;
              continue;
            }
            upd.run(JSON.stringify(buildRemindersForPreset(r.category, preset, baseTime)), now, r.id);
            updatedCount += 1;
          }
        });
        tx();
        applySummary = `已生效递增提醒策略（${preset} / ${baseTime}），更新 ${updatedCount} 条事项${skippedCustomCount > 0 ? `（已保留 ${skippedCustomCount} 条单独自定义提醒事项）` : ''}`;
      } else if (changeType === 'holiday_sync') {
        const year = Number(payload.year || new Date().getFullYear());
        const recalculatePending = payload.recalculatePending !== false;
        const fetched = await fetchHolidayCnYear(year, {
          fetcher: opts?.holidayFetcher,
        });
        if (!fetched.ok) {
          return c.json({ error: fetched.error }, 502);
        }
        const applied = applyYearHolidaysAndRecalculate(db, {
          workspaceId: wsId,
          year,
          entries: fetched.entries,
          papers: fetched.papers,
          mirrorUrl: fetched.mirrorUrl,
          recalculatePending,
        });
        resolveManualUpdateReminders(db, {
          workspaceId: wsId,
          ruleCode: `sync_manual_holidays_${year}`,
          reason: `管理员批准并同步了 ${year} 年法定节假日`,
        });
        applySummary = `已同步 ${year} 年法定节假日（放假 ${applied.holidayCount} 天、补班 ${applied.makeupCount} 天${applied.recalculatedCount > 0 ? `，重算 ${applied.recalculatedCount} 条待办` : ''}）`;
      } else if (changeType === 'calendar_sync_config') {
        const nextCfg = saveWorkspaceCalendarSyncConfig(
          db,
          wsId,
          payload as Partial<CalendarSyncConfig>
        );
        const rec = reconcileWorkspaceManualUpdateReminders(db, wsId);
        applySummary = `已生效日历自动同步策略（自动更新=${nextCfg.autoSyncEnabled ? '开启' : '关闭'}，不支持自动更新自动设提醒=${nextCfg.autoManualReminderEnabled ? '开启' : '关闭'}，新增 ${rec.created} 条提醒）`;
      }
    }

    const nextStatus = body.decision === 'approve' ? 'approved' : 'rejected';
    db.prepare(
      `UPDATE change_requests
       SET status = ?, reviewer_id = ?, reviewer_name = ?, review_comment = ?, reviewed_at = ?
       WHERE id = ?`
    ).run(
      nextStatus,
      session.sub,
      session.name,
      body.comment?.trim() || applySummary || (nextStatus === 'approved' ? '同意生效' : '已驳回'),
      now,
      reqId
    );

    appendAudit({
      workspaceId: wsId,
      actorId: session.sub,
      actorName: session.name,
      actorRole: member.role,
      action: `change_request_${nextStatus}`,
      after: { reqId, nextStatus, applySummary },
      comment: `${nextStatus === 'approved' ? '批准并生效' : '驳回'}「${reqRow.title as string}」：${body.comment?.trim() || applySummary}`,
    });

    return c.json({ ok: true, status: nextStatus, applySummary });
  });

  // ---------------- Todo & Notification Center Aggregation ----------------
  app.get('/api/workspaces/:wsId/todos', (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    const member = getMembership(wsId, session.sub);
    if (!member) return c.json({ error: '无权访问' }, 403);

    const today = c.req.query('today') || shanghaiTodayYmd();
    const holidaysAll = loadHolidayEntries(db);
    const holidayMap = buildHolidayMap(holidaysAll);

    const openRows = db
      .prepare(
        `SELECT o.*, up.name as preparer_name, ur.name as reviewer_name
         FROM item_occurrences o
         LEFT JOIN users up ON up.id = o.preparer_id
         LEFT JOIN users ur ON ur.id = o.reviewer_id
         WHERE o.workspace_id = ? AND o.status NOT IN ('filed', 'voided')
         ORDER BY o.deadline_date ASC
         LIMIT 60`
      )
      .all(wsId) as Array<Record<string, unknown>>;

    const enriched = openRows.map((r) => {
      const workdaysRemaining = countWorkdaysUntil(today, r.deadline_date as string, holidayMap);
      return {
        id: r.id as string,
        ruleCode: (r.rule_code as string) || '',
        periodKey: r.period_key as string,
        category: r.category as TrackCategory,
        title: r.title as string,
        description: (r.description as string) || '',
        startDate: r.start_date as string,
        deadlineDate: r.deadline_date as string,
        status: r.status as OccurrenceStatus,
        requireDualReview: Boolean(r.require_dual_review),
        preparerId: r.preparer_id as string,
        preparerName: (r.preparer_name as string) || '',
        reviewerId: r.reviewer_id as string,
        reviewerName: (r.reviewer_name as string) || '',
        workdaysRemaining,
      };
    });

    const manualUpdateReminders = enriched.filter((o) =>
      o.ruleCode.startsWith(MANUAL_UPDATE_REMINDER_PREFIX)
    );
    const regularOpen = enriched.filter(
      (o) =>
        !o.ruleCode.startsWith(MANUAL_UPDATE_REMINDER_PREFIX) &&
        !(o.category === 'fx_rebate' && isAutoFxBenchmarkRuleCode(o.ruleCode))
    );
    const pendingReviews = regularOpen.filter((o) => o.status === 'preparer_checked');
    const upcomingDeadlines = regularOpen.filter((o) => o.workdaysRemaining <= 15);

    const changeRequests = db
      .prepare(
        `SELECT id, requester_id as requesterId, requester_name as requesterName,
                requester_role as requesterRole, change_type as changeType,
                title, summary, status, reviewer_name as reviewerName,
                review_comment as reviewComment, created_at as createdAt, reviewed_at as reviewedAt
         FROM change_requests
         WHERE workspace_id = ?
         ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC
         LIMIT 20`
      )
      .all(wsId) as Array<Record<string, unknown>>;

    const pendingApprovals = changeRequests.filter((cr) => cr.status === 'pending');

    const recentNotifications = db
      .prepare(
        `SELECT id, occurrence_id as occurrenceId, channel, title, body, status, error_msg as errorMsg, sent_at as sentAt
         FROM notification_logs
         WHERE workspace_id = ?
         ORDER BY sent_at DESC
         LIMIT 15`
      )
      .all(wsId);

    const urgentUpcoming = upcomingDeadlines.filter((o) => o.workdaysRemaining <= 5);
    const urgentManual = manualUpdateReminders.filter((o) => o.workdaysRemaining <= 5);
    const readyToFile = regularOpen.filter((o) => o.status === 'reviewer_approved');
    const actionableForMe =
      member.role === 'admin'
        ? new Set([
            ...pendingReviews.map((o) => o.id),
            ...urgentUpcoming.map((o) => o.id),
            ...urgentManual.map((o) => o.id),
          ]).size + pendingApprovals.length
        : member.role === 'reviewer'
          ? new Set([
              ...pendingReviews.map((o) => o.id),
              ...urgentUpcoming.map((o) => o.id),
            ]).size
          : new Set([
              ...urgentUpcoming.map((o) => o.id),
              ...readyToFile.map((o) => o.id),
            ]).size;

    return c.json({
      today,
      myRole: member.role,
      badgeCount: actionableForMe,
      pendingReviews,
      upcomingDeadlines,
      manualUpdateReminders,
      changeRequests,
      pendingApprovalsCount: pendingApprovals.length,
      recentNotifications,
    });
  });

  // ---------------- Compliance Audit Exports ----------------
  app.get('/api/workspaces/:wsId/export/summary', (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);
    const defaultYear = shanghaiNowParts().year;
    const year = Number(c.req.query('year') || defaultYear);
    const data = loadComplianceReportData(db, wsId, year);
    return c.json({
      workspaceName: data.workspaceName,
      year: data.year,
      summary: data.summary,
      auditCount: data.audits.length,
    });
  });

  app.get('/api/workspaces/:wsId/export/excel', async (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);
    const defaultYear = shanghaiNowParts().year;
    const year = Number(c.req.query('year') || defaultYear);
    const buf = await buildComplianceExcelBuffer(db, wsId, year);
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="compliance-audit-${year}.xlsx"`,
      },
    });
  });

  app.get('/api/workspaces/:wsId/export/report', (c) => {
    const session = c.get('user');
    const wsId = c.req.param('wsId');
    if (!getMembership(wsId, session.sub)) return c.json({ error: '无权访问' }, 403);
    const defaultYear = shanghaiNowParts().year;
    const year = Number(c.req.query('year') || defaultYear);
    const html = buildCompliancePrintableHtml(db, wsId, year);
    return c.html(html);
  });

  // ---------------- Static Frontend Serving (Single-Process Prod) ----------------
  if (opts?.staticDir && fs.existsSync(opts.staticDir)) {
    const resolvedRoot = path.resolve(opts.staticDir);
    const MIME: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.avif': 'image/avif',
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.ico': 'image/x-icon',
      '.woff2': 'font/woff2',
    };
    app.get('*', (c) => {
      const reqPath = c.req.path === '/' ? '/index.html' : c.req.path;
      const safeRel = reqPath.replace(/^\/+/, '');
      const fullPath = path.resolve(resolvedRoot, safeRel);
      if (
        fullPath.startsWith(resolvedRoot + path.sep) &&
        fs.existsSync(fullPath) &&
        fs.statSync(fullPath).isFile()
      ) {
        const ext = path.extname(fullPath).toLowerCase();
        const contentType = MIME[ext] || 'application/octet-stream';
        const isHolidayAsset = reqPath.startsWith('/holidays/');
        const cacheControl =
          ext === '.html'
            ? 'no-cache'
            : isHolidayAsset
              ? 'public, max-age=86400, stale-while-revalidate=604800'
              : 'public, max-age=31536000, immutable';

        const stat = fs.statSync(fullPath);
        const total = stat.size;
        const rangeHeader = c.req.header('range');

        // Support HTTP 206 Partial Content byte ranges (required for iOS Safari inline <video>)
        if (rangeHeader && (ext === '.mp4' || ext === '.webm')) {
          const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
          if (match) {
            const start = match[1] ? Number(match[1]) : 0;
            const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
            if (start >= 0 && end >= start && end < total) {
              const chunkSize = end - start + 1;
              const buf = Buffer.alloc(chunkSize);
              const fd = fs.openSync(fullPath, 'r');
              try {
                fs.readSync(fd, buf, 0, chunkSize, start);
              } finally {
                fs.closeSync(fd);
              }
              return new Response(new Uint8Array(buf), {
                status: 206,
                headers: {
                  'Content-Type': contentType,
                  'Content-Range': `bytes ${start}-${end}/${total}`,
                  'Accept-Ranges': 'bytes',
                  'Content-Length': String(chunkSize),
                  'Cache-Control': cacheControl,
                },
              });
            }
          }
        }

        const bytes = fs.readFileSync(fullPath);
        return new Response(new Uint8Array(bytes), {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Accept-Ranges': 'bytes',
            'Content-Length': String(total),
            'Cache-Control': cacheControl,
          },
        });
      }
      const indexHtml = fs.readFileSync(path.join(resolvedRoot, 'index.html'), 'utf8');
      return c.html(indexHtml);
    });
  }

  return app;
}
