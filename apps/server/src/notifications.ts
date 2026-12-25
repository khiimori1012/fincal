import nodemailer from 'nodemailer';
import {
  buildHolidayMap,
  computeRemindersForOccurrence,
  NOTIFICATION_CHANNEL_TYPES,
  shanghaiNowParts,
  type NotificationChannelType,
  type ReminderRule,
} from '@cc/core';
import { loadHolidayEntries, type DB } from './db.js';
import { randomId } from './auth.js';
import { safeWebhookFetch } from './security.js';

export interface NotificationMessage {
  title: string;
  body: string;
  url?: string;
  deadlineDate?: string;
}

export interface DispatchOutcome {
  ok: boolean;
  status: 'sent' | 'dry_run' | 'failed';
  errorMsg?: string;
}

export interface NotificationAdapter {
  readonly channel: string;
  send(config: Record<string, string>, msg: NotificationMessage): Promise<DispatchOutcome>;
}

/**
 * ServerChan (Turbo SCT... / ServerChan3 sctp...t...)
 */
export const serverChanAdapter: NotificationAdapter = {
  channel: 'serverchan',
  async send(config, msg): Promise<DispatchOutcome> {
    const sendKey = (config.sendKey || process.env.SERVERCHAN_SENDKEY || '').trim();
    if (!sendKey) {
      return {
        ok: true,
        status: 'dry_run',
        errorMsg: '未配置 Server酱 SendKey，已记录本地模拟推送日志',
      };
    }

    let endpoint = `https://sctapi.ftqq.com/${encodeURIComponent(sendKey)}.send`;
    const sc3Match = sendKey.match(/^sctp(\d+)t/i);
    if (sc3Match) {
      endpoint = `https://${sc3Match[1]}.push.ft07.com/send/${encodeURIComponent(sendKey)}.send`;
    }

    try {
      const desp = msg.url ? `${msg.body}\n\n[打开日历](${msg.url})` : msg.body;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          title: msg.title,
          desp,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { code?: number; message?: string };
      if (res.ok && (data.code === 0 || data.code === undefined)) {
        return { ok: true, status: 'sent' };
      }
      return { ok: false, status: 'failed', errorMsg: data.message || `HTTP ${res.status}` };
    } catch (err) {
      return {
        ok: false,
        status: 'failed',
        errorMsg: err instanceof Error ? err.message : 'serverchan error',
      };
    }
  },
};

/**
 * Custom self-hosted or 3rd-party HTTP Hook (Bark / ntfy / Gotify / PushDeer / custom VPS script)
 */
export const customHookAdapter: NotificationAdapter = {
  channel: 'custom_hook',
  async send(config, msg): Promise<DispatchOutcome> {
    const url = (config.url || '').trim();
    const method = (config.method || 'POST').toUpperCase();
    const authHeader = (config.authHeader || '').trim();
    const bodyTemplate = (config.bodyTemplate || '').trim();

    if (!url) {
      return {
        ok: true,
        status: 'dry_run',
        errorMsg: '未填写自建/第三方 Hook URL，已记录本地模拟推送日志',
      };
    }

    const headers: Record<string, string> = {};
    if (authHeader) {
      const colonIdx = authHeader.indexOf(':');
      if (colonIdx > 0) {
        headers[authHeader.slice(0, colonIdx).trim()] = authHeader.slice(colonIdx + 1).trim();
      } else {
        headers['Authorization'] = authHeader;
      }
    }

    try {
      if (method === 'GET') {
        const replacedUrl = url
          .replace(/\{\{title\}\}/g, encodeURIComponent(msg.title))
          .replace(/\{\{body\}\}/g, encodeURIComponent(msg.body))
          .replace(/\{\{url\}\}/g, encodeURIComponent(msg.url || ''));
        const res = await safeWebhookFetch(replacedUrl, { method: 'GET', headers });
        if (!res.ok) return { ok: false, status: 'failed', errorMsg: `HTTP ${res.status}` };
        return { ok: true, status: 'sent' };
      }

      headers['Content-Type'] = 'application/json; charset=utf-8';
      let payloadStr: string;
      if (bodyTemplate) {
        payloadStr = bodyTemplate
          .replace(/\{\{title\}\}/g, msg.title.replace(/"/g, '\\"'))
          .replace(/\{\{body\}\}/g, msg.body.replace(/\n/g, '\\n').replace(/"/g, '\\"'))
          .replace(/\{\{url\}\}/g, (msg.url || '').replace(/"/g, '\\"'))
          .replace(/\{\{deadline\}\}/g, (msg.deadlineDate || '').replace(/"/g, '\\"'));
      } else {
        payloadStr = JSON.stringify({
          title: msg.title,
          body: msg.body,
          url: msg.url || '',
          deadlineDate: msg.deadlineDate || '',
          sentAt: new Date().toISOString(),
        });
      }

      const res = await safeWebhookFetch(url, {
        method,
        headers,
        body: payloadStr,
      });
      if (!res.ok) {
        return { ok: false, status: 'failed', errorMsg: `Hook HTTP ${res.status}` };
      }
      return { ok: true, status: 'sent' };
    } catch (err) {
      return {
        ok: false,
        status: 'failed',
        errorMsg: err instanceof Error ? err.message : 'custom_hook error',
      };
    }
  },
};

export const wxPusherAdapter: NotificationAdapter = {
  channel: 'wxpusher',
  async send(config, msg): Promise<DispatchOutcome> {
    const appToken = config.appToken || process.env.WXPUSHER_APP_TOKEN || '';
    const uid = config.uid || '';
    if (!appToken || !uid) {
      return {
        ok: true,
        status: 'dry_run',
        errorMsg: '未配置 WxPusher AppToken 或用户 UID，已记录本地模拟推送日志',
      };
    }
    try {
      const res = await fetch('https://wxpusher.zjiecode.com/api/send/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appToken,
          summary: msg.title,
          content: msg.body,
          contentType: 1,
          uids: [uid],
          url: msg.url,
        }),
      });
      const json = (await res.json()) as { code?: number; msg?: string };
      if (res.ok && json.code === 1000) {
        return { ok: true, status: 'sent' };
      }
      return { ok: false, status: 'failed', errorMsg: json.msg || `HTTP ${res.status}` };
    } catch (err) {
      return {
        ok: false,
        status: 'failed',
        errorMsg: err instanceof Error ? err.message : 'wxpusher error',
      };
    }
  },
};

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function isLoopbackHost(host: string): boolean {
  const lower = host.trim().toLowerCase();
  return lower === '127.0.0.1' || lower === 'localhost' || lower === '::1';
}

export interface ResolvedSmtpConfig {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  auth?: { user: string; pass: string };
  fromAddress: string;
  tlsServername?: string;
  ignoreTLS?: boolean;
}

export function resolveSmtpTransportConfig(config?: Record<string, string>): ResolvedSmtpConfig {
  const host = sanitizeHeaderValue(config?.smtpHost || process.env.SMTP_HOST || '');
  const port = Number(config?.smtpPort || process.env.SMTP_PORT || 465);
  const user = sanitizeHeaderValue(config?.smtpUser || process.env.SMTP_USER || '');
  const pass = (config?.smtpPass || process.env.SMTP_PASS || '').trim();
  const explicitFrom = sanitizeHeaderValue(config?.from || process.env.SMTP_FROM || '');
  const tlsServername = sanitizeHeaderValue(
    config?.smtpTlsServername || process.env.SMTP_TLS_SERVERNAME || ''
  );
  const ignoreTlsEnv =
    (config?.smtpIgnoreTls || process.env.SMTP_IGNORE_TLS || '').trim().toLowerCase() === 'true';

  const hasAuth = Boolean(user && pass);
  const isLocalRelay = isLoopbackHost(host) && !user && !pass && Boolean(explicitFrom);
  const fromAddress = explicitFrom || user;
  const configured = Boolean(host && fromAddress && (hasAuth || isLocalRelay));
  const ignoreTLS = ignoreTlsEnv || (isLocalRelay && port === 25);

  return {
    configured,
    host,
    port,
    secure: !ignoreTLS && (port === 465 || (host === '127.0.0.1' && port === 2465 && Boolean(tlsServername))),
    auth: hasAuth ? { user, pass } : undefined,
    fromAddress,
    tlsServername: !ignoreTLS && tlsServername ? tlsServername : undefined,
    ignoreTLS: ignoreTLS || undefined,
  };
}

export function buildNodemailerTransportOptions(smtp: ResolvedSmtpConfig) {
  return {
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    ...(smtp.auth ? { auth: smtp.auth } : {}),
    ...(smtp.ignoreTLS ? { ignoreTLS: true } : {}),
    ...(smtp.tlsServername ? { tls: { servername: smtp.tlsServername } } : {}),
  };
}

export function formatFeedbackFrom(
  fromAddress: string
): string | { name: string; address: string } {
  const clean = sanitizeHeaderValue(fromAddress);
  if (!clean || clean.includes('<') || /\s/.test(clean)) {
    return clean;
  }
  return { name: '财历 FinCal 反馈', address: clean };
}

export function isSmtpConfigured(config?: Record<string, string>): boolean {
  return resolveSmtpTransportConfig(config).configured;
}

export interface FeedbackEmailPayload {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

export type FeedbackEmailSender = (payload: FeedbackEmailPayload) => Promise<DispatchOutcome>;

export async function sendFeedbackEmail(payload: FeedbackEmailPayload): Promise<DispatchOutcome> {
  const to = sanitizeHeaderValue(payload.to || '');
  const smtp = resolveSmtpTransportConfig();

  if (!to || !smtp.configured) {
    return {
      ok: true,
      status: 'dry_run',
      errorMsg: '未配置完整 SMTP 凭据，反馈已保存至本地记录，可使用邮件客户端直发',
    };
  }

  const from = formatFeedbackFrom(smtp.fromAddress);
  const replyTo = payload.replyTo ? sanitizeHeaderValue(payload.replyTo) : '';
  const subject = sanitizeHeaderValue(payload.subject || '财历 FinCal 用户反馈');

  try {
    const transporter = nodemailer.createTransport(buildNodemailerTransportOptions(smtp));
    await transporter.sendMail({
      from,
      to,
      replyTo: replyTo || undefined,
      subject,
      text: payload.text,
    });
    return { ok: true, status: 'sent' };
  } catch (err) {
    return {
      ok: false,
      status: 'failed',
      errorMsg: err instanceof Error ? err.message : 'smtp error',
    };
  }
}

export const emailAdapter: NotificationAdapter = {
  channel: 'email',
  async send(config, msg): Promise<DispatchOutcome> {
    const to = sanitizeHeaderValue(config.to || '');
    const smtp = resolveSmtpTransportConfig(config);

    if (!to || !smtp.configured) {
      return {
        ok: true,
        status: 'dry_run',
        errorMsg: '未配置完整 SMTP 凭据，已记录本地邮件模拟日志',
      };
    }

    try {
      const transporter = nodemailer.createTransport(buildNodemailerTransportOptions(smtp));
      await transporter.sendMail({
        from: smtp.fromAddress,
        to,
        subject: msg.title,
        text: msg.body + (msg.url ? `\n\n直达链接：${msg.url}` : ''),
      });
      return { ok: true, status: 'sent' };
    } catch (err) {
      return {
        ok: false,
        status: 'failed',
        errorMsg: err instanceof Error ? err.message : 'smtp error',
      };
    }
  },
};

/** Supports WeCom / DingTalk / Feishu group bot webhooks */
export const webhookAdapter: NotificationAdapter = {
  channel: 'webhook',
  async send(config, msg): Promise<DispatchOutcome> {
    const webhookUrl = config.webhookUrl || '';
    const vendor = config.vendor || 'wecom';
    if (!webhookUrl) {
      return {
        ok: true,
        status: 'dry_run',
        errorMsg: '未填写企微/钉钉/飞书 Webhook URL，已记录模拟日志',
      };
    }

    let bodyObj: Record<string, unknown>;
    if (vendor === 'feishu') {
      bodyObj = {
        msg_type: 'text',
        content: { text: `${msg.title}\n${msg.body}` },
      };
    } else if (vendor === 'dingtalk') {
      bodyObj = {
        msgtype: 'text',
        text: { content: `${msg.title}\n${msg.body}` },
      };
    } else {
      bodyObj = {
        msgtype: 'text',
        text: { content: `${msg.title}\n${msg.body}` },
      };
    }

    try {
      const res = await safeWebhookFetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyObj),
      });
      if (!res.ok) {
        return { ok: false, status: 'failed', errorMsg: `Webhook HTTP ${res.status}` };
      }
      return { ok: true, status: 'sent' };
    } catch (err) {
      return {
        ok: false,
        status: 'failed',
        errorMsg: err instanceof Error ? err.message : 'webhook error',
      };
    }
  },
};

const ADAPTERS: Record<string, NotificationAdapter> = {
  serverchan: serverChanAdapter,
  custom_hook: customHookAdapter,
  wxpusher: wxPusherAdapter,
  email: emailAdapter,
  webhook: webhookAdapter,
};

const VALID_CHANNEL_SET = new Set<string>(NOTIFICATION_CHANNEL_TYPES);

export function parseNotifyChannels(raw: unknown): NotificationChannelType[] {
  let arr: unknown = raw;
  if (typeof raw === 'string') {
    if (!raw.trim()) return [];
    try {
      arr = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  const out: NotificationChannelType[] = [];
  const seen = new Set<string>();
  for (const item of arr) {
    if (typeof item === 'string' && VALID_CHANNEL_SET.has(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item as NotificationChannelType);
    }
  }
  return out;
}

export async function dispatchToUserChannels(
  db: DB,
  opts: {
    workspaceId: string;
    userId: string;
    occurrenceId?: string;
    triggerKey: string;
    msg: NotificationMessage;
    allowedChannels?: NotificationChannelType[];
  }
): Promise<Array<{ channel: string; status: string; errorMsg?: string }>> {
  // Latest workspace-wide channel config per channel_type (mirrors GET /notifications/settings)
  const rows = db
    .prepare(
      `SELECT channel_type, config_json, is_enabled FROM notification_channels
       WHERE workspace_id = ?
       ORDER BY updated_at DESC`
    )
    .all(opts.workspaceId) as Array<{
    channel_type: string;
    config_json: string;
    is_enabled: number;
  }>;

  const latestByType = new Map<string, { config_json: string; is_enabled: number }>();
  for (const r of rows) {
    if (!latestByType.has(r.channel_type)) {
      latestByType.set(r.channel_type, {
        config_json: r.config_json,
        is_enabled: r.is_enabled,
      });
    }
  }

  let targets: Array<{ channel_type: string; config_json: string }> = [];
  const allowed = opts.allowedChannels ? parseNotifyChannels(opts.allowedChannels) : [];

  if (allowed.length > 0) {
    const pushAllowed = allowed.filter((ch) => ch in ADAPTERS);
    if (pushAllowed.length === 0) {
      // Only non-push channels (e.g. 'ics' calendar alarm) were selected
      return [];
    }
    for (const chType of pushAllowed) {
      const saved = latestByType.get(chType);
      if (saved && saved.is_enabled === 1) {
        targets.push({ channel_type: chType, config_json: saved.config_json });
      } else if (!saved && chType === 'email') {
        // Email defaults to enabled in GET /notifications/settings when no row exists yet
        const u = db
          .prepare('SELECT email FROM users WHERE id = ?')
          .get(opts.userId) as { email?: string } | undefined;
        targets.push({
          channel_type: 'email',
          config_json: JSON.stringify({ to: u?.email || '' }),
        });
      }
    }
  } else {
    const enabledChannels = Array.from(latestByType.entries())
      .filter(([, v]) => v.is_enabled === 1)
      .map(([channel_type, v]) => ({ channel_type, config_json: v.config_json }));
    targets =
      enabledChannels.length > 0
        ? enabledChannels
        : [{ channel_type: 'serverchan', config_json: '{}' }];
  }

  const results: Array<{ channel: string; status: string; errorMsg?: string }> = [];

  for (const ch of targets) {
    const adapter = ADAPTERS[ch.channel_type];
    if (!adapter) continue;
    const perChannelKey = `${opts.triggerKey}:${ch.channel_type}:${opts.userId}`;
    const existing = db
      .prepare('SELECT id FROM notification_logs WHERE trigger_key = ?')
      .get(perChannelKey);
    if (existing) continue;

    let cfg: Record<string, string> = {};
    try {
      cfg = JSON.parse(ch.config_json || '{}');
    } catch {
      cfg = {};
    }

    if (ch.channel_type === 'wxpusher' && !cfg.uid) {
      const u = db
        .prepare('SELECT wxpusher_uid FROM users WHERE id = ?')
        .get(opts.userId) as { wxpusher_uid?: string } | undefined;
      if (u?.wxpusher_uid) cfg.uid = u.wxpusher_uid;
    }

    const out = await adapter.send(cfg, opts.msg);
    db.prepare(
      `INSERT INTO notification_logs
       (id, workspace_id, occurrence_id, user_id, trigger_key, channel, title, body, status, error_msg, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      randomId('ntf'),
      opts.workspaceId,
      opts.occurrenceId ?? '',
      opts.userId,
      perChannelKey,
      ch.channel_type,
      opts.msg.title,
      opts.msg.body,
      out.status,
      out.errorMsg ?? '',
      new Date().toISOString()
    );

    results.push({ channel: ch.channel_type, status: out.status, errorMsg: out.errorMsg });
  }

  return results;
}

function shanghaiParts(d: Date): { ymd: string; hhmm: string } {
  const { ymd, hhmm } = shanghaiNowParts(d);
  return { ymd, hhmm };
}

export async function runReminderSweep(
  db: DB,
  nowDate = new Date()
): Promise<{ checked: number; dispatched: number }> {
  const { ymd, hhmm } = shanghaiParts(nowDate);
  const holidays = loadHolidayEntries(db);
  const holidayMap = buildHolidayMap(holidays);

  const openRows = db
    .prepare(
      `SELECT id, workspace_id, title, deadline_date, status, preparer_id, reviewer_id,
              reminders_json, notify_enabled, notify_channels_json
       FROM item_occurrences
       WHERE status NOT IN ('filed', 'voided') AND COALESCE(notify_enabled, 1) = 1`
    )
    .all() as Array<{
    id: string;
    workspace_id: string;
    title: string;
    deadline_date: string;
    status: string;
    preparer_id: string;
    reviewer_id: string;
    reminders_json: string;
    notify_enabled: number;
    notify_channels_json: string;
  }>;

  let dispatched = 0;

  for (const row of openRows) {
    let rules: ReminderRule[] = [];
    try {
      rules = JSON.parse(row.reminders_json || '[]');
    } catch {
      continue;
    }

    const notifyChannels = parseNotifyChannels(row.notify_channels_json);
    const computed = computeRemindersForOccurrence(row.id, row.deadline_date, rules, holidayMap);
    for (const rem of computed) {
      if (rem.triggerDate === ymd && rem.triggerTime <= hhmm) {
        const recipients = new Set<string>();
        if (row.preparer_id) recipients.add(row.preparer_id);
        if (row.status === 'preparer_checked' && row.reviewer_id) {
          recipients.add(row.reviewer_id);
        }

        for (const userId of recipients) {
          const levelPrefix =
            rem.level === 'urgent'
              ? '[三级紧急催办]'
              : rem.level === 'warning'
                ? '[二级临期提醒]'
                : '[一级准备预警]';
          const res = await dispatchToUserChannels(db, {
            workspaceId: row.workspace_id,
            userId,
            occurrenceId: row.id,
            triggerKey: rem.triggerKey,
            allowedChannels: notifyChannels.length > 0 ? notifyChannels : undefined,
            msg: {
              title: `${levelPrefix} ${rem.label}：${row.title}`,
              body: `事项：${row.title}\n截止日期：${row.deadline_date}\n当前状态：${row.status}\n提醒级别：${rem.level}（越临近截止频次越高，勾选归档立即全部停催）`,
              url: `${process.env.PUBLIC_BASE_URL || 'http://localhost:8085'}/?view=todos`,
              deadlineDate: row.deadline_date,
            },
          });
          dispatched += res.length;
        }
      }
    }
  }

  return { checked: openRows.length, dispatched };
}
