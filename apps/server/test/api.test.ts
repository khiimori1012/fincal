import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import Database from 'better-sqlite3';
import ExcelJS from 'exceljs';
import { initDatabase, runOnlineDatabaseBackup } from '../src/db.js';
import { createApp } from '../src/app.js';
import {
  buildNodemailerTransportOptions,
  formatFeedbackFrom,
  resolveSmtpTransportConfig,
  runReminderSweep,
  webhookAdapter,
  type FeedbackEmailPayload,
  type FeedbackEmailSender,
} from '../src/notifications.js';
import { validateOutboundWebhookUrl } from '../src/security.js';
import type { FxHttpFetcher } from '../src/fx.js';
import type { HolidayFetcher } from '../src/holidays-sync.js';
import type { TaxCalendarFetcher } from '../src/tax-sync.js';

function setup(opts?: {
  holidayFetcher?: HolidayFetcher;
  taxCalendarFetcher?: TaxCalendarFetcher;
  fxFetcher?: FxHttpFetcher;
  autoSyncFx?: boolean;
  feedbackToEmail?: string;
  feedbackSender?: FeedbackEmailSender;
  feedbackRateLimitMax?: number;
}) {
  const db = initDatabase(':memory:');
  const app = createApp(db, opts);
  return { db, app };
}

async function jsonReq(
  app: ReturnType<typeof createApp>,
  method: string,
  path: string,
  token?: string,
  body?: unknown
) {
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await app.request(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text, headers: res.headers };
}

test('health endpoint returns ok and dbOk=true', async () => {
  const { app } = setup();
  const res = await jsonReq(app, 'GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.json?.status, 'ok');
  assert.equal(res.json?.dbOk, true);
});

test('maker-checker anti-self-review, full filing flow, and .ics VALARM auto-silencing', async () => {
  const { app } = setup();

  // Login both demo users
  const linLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'lin@trade-demo.example.com',
    password: 'demo123456',
  });
  assert.equal(linLogin.status, 200);
  const linToken = linLogin.json!.token as string;
  const linIcsToken = (linLogin.json!.user as { icsToken: string }).icsToken;
  const wsId = (linLogin.json!.workspaces as Array<{ id: string }>)[0].id;

  const wangLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'wang@trade-demo.example.com',
    password: 'demo123456',
  });
  assert.equal(wangLogin.status, 200);
  const wangToken = wangLogin.json!.token as string;

  // Fetch 2026-12 calendar
  const cal = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar?month=2026-12&today=2026-12-10`,
    linToken
  );
  assert.equal(cal.status, 200);
  const occs = cal.json!.occurrences as Array<Record<string, unknown>>;
  const monthlyTax = occs.find((o) => o.ruleCode === 'tj_monthly_tax')!;
  const ssTax = occs.find((o) => o.ruleCode === 'tj_social_security')!;
  assert.equal(monthlyTax.status, 'preparer_checked');
  assert.equal(monthlyTax.workdaysRemaining, 3);

  // Before filing: .ics contains VALARM for monthlyTax
  const icsBefore = await app.request(`/api/ics/${linIcsToken}.ics`);
  assert.equal(icsBefore.status, 200);
  const icsBeforeText = await icsBefore.text();
  const taxEventBefore = icsBeforeText
    .split('BEGIN:VEVENT')
    .find((chunk) => chunk.includes(`UID:${monthlyTax.id}@`))!;
  assert.ok(taxEventBefore.includes('BEGIN:VALARM'), 'Unfiled item should include VALARM');

  // 1) Preparer Lin tries to approve her own item -> 403
  const linSelf = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/occurrences/${monthlyTax.id}/transition`,
    linToken,
    { action: 'reviewer_approve' }
  );
  assert.equal(linSelf.status, 403);

  // 2) Admin Wang submits preparer_check on ssTax, then tries to self-approve -> 403 SELF_REVIEW_FORBIDDEN
  const wangPrep = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/occurrences/${ssTax.id}/transition`,
    wangToken,
    { action: 'preparer_check' }
  );
  assert.equal(wangPrep.status, 200);

  const wangSelf = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/occurrences/${ssTax.id}/transition`,
    wangToken,
    { action: 'reviewer_approve' }
  );
  assert.equal(wangSelf.status, 403);
  assert.equal(wangSelf.json?.errorCode, 'SELF_REVIEW_FORBIDDEN');

  // 3) Wang approves Lin's monthlyTax -> reviewer_approved
  const approve = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/occurrences/${monthlyTax.id}/transition`,
    wangToken,
    { action: 'reviewer_approve', comment: '交叉核对增值税表与账面无误' }
  );
  assert.equal(approve.status, 200);
  assert.equal(approve.json?.status, 'reviewer_approved');

  // 4) Lin marks filed -> status=filed, silencedReminders=true
  const filed = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/occurrences/${monthlyTax.id}/transition`,
    linToken,
    { action: 'mark_filed', receiptNo: 'TJ202612-8899' }
  );
  assert.equal(filed.status, 200);
  assert.equal(filed.json?.status, 'filed');
  assert.equal(filed.json?.silencedReminders, true);

  // 5) After filing: .ics VEVENT has [已申报] prefix AND ZERO VALARM blocks!
  const icsAfter = await app.request(`/api/ics/${linIcsToken}.ics`);
  const icsAfterText = await icsAfter.text();
  const taxEventAfter = icsAfterText
    .split('BEGIN:VEVENT')
    .find((chunk) => chunk.includes(`UID:${monthlyTax.id}@`))!;
  assert.ok(taxEventAfter.includes('[已申报]'), 'Filed item should have [已申报] prefix');
  assert.ok(!taxEventAfter.includes('BEGIN:VALARM'), 'Filed item must remove all VALARM blocks');

  // 6) Audit log records full history
  const auditRes = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/occurrences/${monthlyTax.id}/audit`,
    linToken
  );
  assert.equal(auditRes.status, 200);
  const logs = auditRes.json!.logs as Array<{ action: string }>;
  assert.ok(logs.some((l) => l.action === 'reviewer_approve'));
  assert.ok(logs.some((l) => l.action === 'mark_filed'));
});

test('excel export, printable report, notice import, and test push work end-to-end', async () => {
  const { app } = setup();
  const login = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'wang@trade-demo.example.com',
    password: 'demo123456',
  });
  const token = login.json!.token as string;
  const wsId = (login.json!.workspaces as Array<{ id: string }>)[0].id;

  // Excel download
  const xlsxRes = await app.request(`/api/workspaces/${wsId}/export/excel?year=2026`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(xlsxRes.status, 200);
  const buf = Buffer.from(await xlsxRes.arrayBuffer());
  assert.ok(buf.length > 4000, 'Expected non-empty xlsx workbook');
  assert.equal(buf.subarray(0, 2).toString('utf8'), 'PK', 'Valid ZIP/XLSX magic header');

  // Printable report HTML
  const htmlRes = await app.request(`/api/workspaces/${wsId}/export/report?year=2026`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.ok(html.includes('天津外贸示范空间'));
  assert.ok(html.includes('2026 年度'));

  // Notice parse preview & apply
  const preview = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/import/preview`,
    token,
    {
      year: 2027,
      defaultCategory: 'tax',
      rawText: '2027年1月申报纳税期限截至1月15日，2月顺延至2月24日。',
    }
  );
  assert.equal(preview.status, 200);
  const entries = preview.json!.entries as Array<Record<string, unknown>>;
  assert.equal(entries.length, 2);

  const applied = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/import/apply`,
    token,
    { entries, updateExistingTax: true }
  );
  assert.equal(applied.status, 200);
  // Jan (quarterly month) updates both monthly + quarterly tax (2) + Feb monthly tax (1) = 3
  assert.equal(applied.json?.updated, 3);

  // Test push notification (dry_run logged cleanly without external token)
  const testPush = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/notifications/test`,
    token
  );
  assert.equal(testPush.status, 200);
  assert.equal(testPush.json?.ok, true);
});

test('ICS HEAD/OPTIONS & RFC5545 VTIMEZONE/folding, admin-only RBAC, and turnkey onboarding', async () => {
  const { app } = setup();

  // 1) Non-admin preparer cannot change workspace settings, notifications, or import rules
  const linLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'lin@trade-demo.example.com',
    password: 'demo123456',
  });
  const linToken = linLogin.json!.token as string;
  const linIcsToken = (linLogin.json!.user as { icsToken: string }).icsToken;
  const wsId = (linLogin.json!.workspaces as Array<{ id: string }>)[0].id;

  const blockedWs = await jsonReq(app, 'PATCH', `/api/workspaces/${wsId}`, linToken, {
    allowSoloMode: true,
  });
  assert.equal(blockedWs.status, 403);

  const blockedNotif = await jsonReq(
    app,
    'PUT',
    `/api/workspaces/${wsId}/notifications/settings`,
    linToken,
    { channels: { serverchan: { enabled: true, config: { sendKey: 'SCT_TEST' } } } }
  );
  assert.equal(blockedNotif.status, 403);

  // 2) ICS supports OPTIONS + HEAD + GET with VTIMEZONE and <=75-byte folded lines
  const optRes = await app.request(`/api/ics/${linIcsToken}.ics`, { method: 'OPTIONS' });
  assert.equal(optRes.status, 204);
  const headRes = await app.request(`/api/ics/${linIcsToken}.ics`, { method: 'HEAD' });
  assert.equal(headRes.status, 200);
  assert.ok(headRes.headers.get('content-type')?.includes('text/calendar'));

  const getRes = await app.request(`/api/ics/${linIcsToken}.ics`);
  const icsBody = await getRes.text();
  const unfoldedIcs = icsBody.replace(/\r\n[ \t]/g, '');
  assert.ok(icsBody.includes('BEGIN:VTIMEZONE'));
  assert.ok(icsBody.includes('TZID:Asia/Shanghai'));
  assert.ok(unfoldedIcs.includes('NAME:财历 FinCal · '), 'ICS should include RFC 7986 NAME with FinCal brand');
  assert.ok(
    unfoldedIcs.includes('X-WR-CALNAME:财历 FinCal · '),
    'ICS should include X-WR-CALNAME with FinCal brand'
  );
  assert.ok(!unfoldedIcs.includes('X-WR-CALNAME:合规日历'), 'ICS should not use legacy 合规日历 name');
  for (const line of icsBody.split('\r\n')) {
    assert.ok(Buffer.byteLength(line, 'utf8') <= 75, `Line exceeded 75 bytes: ${line}`);
  }

  const downloadRes = await app.request(`/api/ics/${linIcsToken}.ics?download=1`);
  assert.equal(downloadRes.status, 200);
  assert.equal(
    downloadRes.headers.get('content-disposition'),
    'attachment; filename="fincal.ics"'
  );

  // 3) New registration rejects weak passwords and accepts strong password -> onboardingCompleted=false
  const weakReg = await jsonReq(app, 'POST', '/api/auth/register', undefined, {
    email: 'newboss@company.example.com',
    password: 'password123',
    name: '陈财务',
    workspaceName: '星海贸易',
  });
  assert.equal(weakReg.status, 400);
  assert.equal(weakReg.json?.errorCode, 'WEAK_PASSWORD');

  const reg = await jsonReq(app, 'POST', '/api/auth/register', undefined, {
    email: 'newboss@company.example.com',
    password: 'StarSea@2026!',
    name: '陈财务',
    workspaceName: '星海贸易',
  });
  assert.equal(reg.status, 201);
  const newToken = reg.json!.token as string;
  const newWs = (reg.json!.workspaces as Array<{ id: string; onboardingCompleted: boolean }>)[0];
  assert.equal(newWs.onboardingCompleted, false);

  const onboard = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${newWs.id}/onboarding/complete`,
    newToken,
    {
      workspaceName: '星海国际贸易有限公司',
      regionCode: 'CN-120000',
      allowSoloMode: false,
      fxPolicy: 'first_workday',
      includeStats: true,
      statsTitle: '外贸统计月报',
      statsStartDay: 1,
      statsDeadlineDay: 8,
      includeFx: true,
      reminderPreset: 'standard',
      reminderTime: '09:00',
      inviteMember: { name: '周经理', email: 'zhou@company.example.com', role: 'reviewer' },
      channels: {
        serverchan: { enabled: true, config: { sendKey: '' } },
        custom_hook: { enabled: true, config: { url: '', method: 'POST' } },
      },
    }
  );
  assert.equal(onboard.status, 200);
  assert.ok((onboard.json!.generatedCount as number) > 50);
  const invitedPwd = onboard.json!.invitedMemberInitialPassword as string;
  assert.ok(typeof invitedPwd === 'string' && invitedPwd.length >= 14);
  const zhouLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'zhou@company.example.com',
    password: invitedPwd,
  });
  assert.equal(zhouLogin.status, 200);

  const calNew = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${newWs.id}/calendar?month=2026-12`,
    newToken
  );
  assert.equal(calNew.status, 200);
  const wsAfter = calNew.json!.workspace as { onboardingCompleted: boolean; regionName: string };
  assert.equal(wsAfter.onboardingCompleted, true);
  assert.equal(wsAfter.regionName, '天津市');
  const occs = calNew.json!.occurrences as Array<{ title: string; reviewerName: string }>;
  assert.ok(occs.some((o) => o.title === '外贸统计月报' && o.reviewerName === '周经理'));
});

test('preparer business change request -> admin approval auto-applies multi-FX benchmarks and todos aggregates accurately', async () => {
  const { app } = setup();
  const linLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'lin@trade-demo.example.com',
    password: 'demo123456',
  });
  const linToken = linLogin.json!.token as string;
  const wsId = (linLogin.json!.workspaces as Array<{ id: string }>)[0].id;

  const wangLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'wang@trade-demo.example.com',
    password: 'demo123456',
  });
  const wangToken = wangLogin.json!.token as string;

  // Preparer submits multi-FX benchmark request (CFETS + Customs 3rd Wednesday + SAFE month-end)
  const submit = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/change-requests`,
    linToken,
    {
      changeType: 'fx_benchmarks_update',
      title: '启用海关计征汇率与外管局月末折算率',
      summary: '除出口退税 CFETS 月初首个工作日外，增加海关每月第 3 周三与外管局月末折美元口径',
      payload: {
        fxBenchmarks: [
          { code: 'cfets_first_workday', enabled: true, label: 'CFETS 首个工作日' },
          { code: 'customs_third_wednesday', enabled: true, label: '海关总署第 3 个周三' },
          { code: 'safe_month_end_usd', enabled: true, label: '外管局月末折算率' },
        ],
      },
    }
  );
  assert.equal(submit.status, 201);
  const reqId = submit.json!.id as string;

  // Todos for admin shows pending approval + pending review
  const todosBefore = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/todos?today=2026-12-10`,
    wangToken
  );
  assert.equal(todosBefore.status, 200);
  assert.equal(todosBefore.json?.pendingApprovalsCount, 1);
  assert.ok((todosBefore.json?.badgeCount as number) >= 2);

  // Preparer cannot approve her own change request
  const selfApprove = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/change-requests/${reqId}/review`,
    linToken,
    { decision: 'approve' }
  );
  assert.equal(selfApprove.status, 403);

  // Admin approves -> auto-generates Customs & SAFE FX occurrences for Dec 2026!
  const approve = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/change-requests/${reqId}/review`,
    wangToken,
    { decision: 'approve', comment: '同意新增多官方汇率口径' }
  );
  assert.equal(approve.status, 200);
  assert.equal(approve.json?.status, 'approved');

  const calAfter = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar?month=2026-12`,
    linToken
  );
  const occs = calAfter.json!.occurrences as Array<{ ruleCode: string; deadlineDate: string }>;
  assert.ok(occs.some((o) => o.ruleCode === 'fx_customs_third_wednesday' && o.deadlineDate === '2026-12-16'));
  assert.ok(occs.some((o) => o.ruleCode === 'fx_safe_month_end_usd' && o.deadlineDate === '2026-12-31'));

  // Cross-year search API matches title, date, and FX keywords
  const searchRes = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/occurrences/search?q=${encodeURIComponent('海关')}`,
    linToken
  );
  assert.equal(searchRes.status, 200);
  const hits = searchRes.json!.results as Array<{ title: string }>;
  assert.ok(hits.length >= 12 && hits[0].title.includes('海关'));
});

test('holiday-cn sync supports multi-mirror fallback, mapping, audit logging, preparer preview/approval, and graceful local preservation', async () => {
  const calledUrls: string[] = [];
  const mockFetcher: HolidayFetcher = async (url) => {
    calledUrls.push(url);
    // Simulate 2028 unpublished (404 across all mirrors)
    if (url.includes('2028.json')) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    // Simulate first mirror (fastly) failing, second mirror (cdn) succeeding for 2027
    if (url.startsWith('https://fastly.jsdelivr.net/')) {
      throw new Error('simulated mirror timeout');
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        year: 2027,
        papers: ['https://www.gov.cn/zhengce/content/202611/content_demo_2027.htm'],
        days: [
          { name: '元旦', date: '2027-01-01', isOffDay: true },
          { name: '元旦', date: '2027-01-02', isOffDay: true },
          { name: '春节', date: '2027-02-06', isOffDay: true },
          { name: '春节', date: '2027-02-14', isOffDay: false },
          { name: '国庆节', date: '2027-10-01', isOffDay: true },
        ],
      }),
    };
  };

  const { db, app } = setup({ holidayFetcher: mockFetcher });

  const linLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'lin@trade-demo.example.com',
    password: 'demo123456',
  });
  const linToken = linLogin.json!.token as string;
  const wsId = (linLogin.json!.workspaces as Array<{ id: string }>)[0].id;

  const wangLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'wang@trade-demo.example.com',
    password: 'demo123456',
  });
  const wangToken = wangLogin.json!.token as string;

  // 1. Preparer direct write is blocked with 403, but previewOnly succeeds
  const linDirect = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/holidays/sync`, linToken, {
    year: 2027,
  });
  assert.equal(linDirect.status, 403);

  const linPreview = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/holidays/sync`, linToken, {
    year: 2027,
    previewOnly: true,
  });
  assert.equal(linPreview.status, 200);
  assert.equal(linPreview.json?.preview, true);
  assert.equal(linPreview.json?.holidayCount, 4);
  assert.equal(linPreview.json?.makeupCount, 1);

  // 2. Admin sync succeeds via mirror fallback (fastly failed -> cdn succeeded)
  const adminSync = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/holidays/sync`, wangToken, {
    year: 2027,
    recalculatePending: true,
  });
  assert.equal(adminSync.status, 200);
  assert.equal(adminSync.json?.synced, true);
  assert.equal(adminSync.json?.holidayCount, 4);
  assert.equal(adminSync.json?.makeupCount, 1);
  assert.ok(String(adminSync.json?.mirrorUrl).startsWith('https://cdn.jsdelivr.net/'));
  assert.ok(calledUrls.some((u) => u.startsWith('https://fastly.jsdelivr.net/')));

  // Verify DB mapping: isOffDay=true -> holiday, isOffDay=false -> makeup_workday
  const makeupRow = db
    .prepare("SELECT name, type FROM holidays WHERE date = '2027-02-14'")
    .get() as { name: string; type: string };
  assert.equal(makeupRow.type, 'makeup_workday');
  assert.equal(makeupRow.name, '春节');

  // Verify status endpoint returns papers & synced source
  const statusRes = await jsonReq(app, 'GET', `/api/workspaces/${wsId}/holidays/status`, wangToken);
  assert.equal(statusRes.status, 200);
  const years = statusRes.json!.years as Array<{
    year: number;
    source: string;
    papers: string[];
    holidayCount: number;
    makeupCount: number;
  }>;
  const y2027 = years.find((y) => y.year === 2027);
  assert.ok(y2027);
  assert.equal(y2027.source, 'holiday_cn_official');
  assert.equal(y2027.papers[0], 'https://www.gov.cn/zhengce/content/202611/content_demo_2027.htm');

  // Verify immutable audit log recorded
  const auditRow = db
    .prepare("SELECT action, comment FROM audit_logs WHERE workspace_id = ? AND action = 'holidays_synced'")
    .get(wsId) as { action: string; comment: string } | undefined;
  assert.ok(auditRow && auditRow.comment.includes('2027'));

  // 3. Unpublished 2028 gracefully falls back without deleting existing built-in 2026 holidays
  const count2026Before = (
    db.prepare('SELECT COUNT(*) as cnt FROM holidays WHERE year = 2026').get() as { cnt: number }
  ).cnt;
  const fail2028 = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/holidays/sync`, wangToken, {
    year: 2028,
  });
  assert.equal(fail2028.status, 200);
  assert.equal(fail2028.json?.synced, false);
  assert.equal(fail2028.json?.fallbackKept, true);
  const count2026After = (
    db.prepare('SELECT COUNT(*) as cnt FROM holidays WHERE year = 2026').get() as { cnt: number }
  ).cnt;
  assert.equal(count2026After, count2026Before);
});

test('strong password enforcement on member creation and personal password change', async () => {
  const { app } = setup();
  const wangLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'wang@trade-demo.example.com',
    password: 'demo123456',
  });
  const wangToken = wangLogin.json!.token as string;
  const wsId = (wangLogin.json!.workspaces as Array<{ id: string }>)[0].id;

  // Reject weak custom password when adding a new member
  const weakMember = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/members`, wangToken, {
    name: '李会计',
    email: 'li@trade-demo.example.com',
    password: 'weakpassword',
    role: 'preparer',
  });
  assert.equal(weakMember.status, 400);
  assert.equal(weakMember.json?.errorCode, 'WEAK_PASSWORD');

  // Auto-generate strong initial password when password omitted
  const createdMember = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/members`, wangToken, {
    name: '李会计',
    email: 'li@trade-demo.example.com',
    role: 'preparer',
  });
  assert.equal(createdMember.status, 201);
  const initPwd = createdMember.json!.initialPassword as string;
  assert.ok(typeof initPwd === 'string' && initPwd.length >= 14);

  const liLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'li@trade-demo.example.com',
    password: initPwd,
  });
  assert.equal(liLogin.status, 200);
  const liToken = liLogin.json!.token as string;

  // Personal password change rejects wrong current password and weak new password
  const wrongCur = await jsonReq(app, 'POST', '/api/me/password', liToken, {
    currentPassword: 'WrongPassword1!',
    newPassword: 'NewStrong#2026',
  });
  assert.equal(wrongCur.status, 400);

  const weakNew = await jsonReq(app, 'POST', '/api/me/password', liToken, {
    currentPassword: initPwd,
    newPassword: 'simple1234',
  });
  assert.equal(weakNew.status, 400);
  assert.equal(weakNew.json?.errorCode, 'WEAK_PASSWORD');

  // Personal password change succeeds with strong new password
  const changed = await jsonReq(app, 'POST', '/api/me/password', liToken, {
    currentPassword: initPwd,
    newPassword: 'NewStrong#2026',
  });
  assert.equal(changed.status, 200);

  const oldLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'li@trade-demo.example.com',
    password: initPwd,
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'li@trade-demo.example.com',
    password: 'NewStrong#2026',
  });
  assert.equal(newLogin.status, 200);
});

test('multi-source official FX auto-sync (CFETS + SAFE xlsx, non-workday rollover, future skip, manual preservation)', async () => {
  // Build a real in-memory SAFE Excel workbook matching safe.gov.cn 4-column paired layout
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.addRow(['各种货币对美元折算率']);
  ws.addRow(['（2026年11月30日）']);
  ws.addRow(['货币名称', '', '货币单位', '对美元折算率', '货币名称', '', '货币单位', '对美元折算率']);
  ws.addRow(['CNY', '人民币元', '1元', 0.1490757304, 'HKD', '港元', '1元', 0.1276923076]);
  ws.addRow(['EUR', '欧元', '1欧元', 1.0891472868, 'JPY', '日元', '1元', 0.0062513416]);
  ws.addRow(['AUD', '澳元', '1元', 0.6619856887, 'SGD', '新加坡元', '1元', 0.7720001]);
  const safeXlsxRaw = await wb.xlsx.writeBuffer();
  const safeXlsxArrayBuf = safeXlsxRaw.slice(0) as ArrayBuffer;

  const mockFxFetcher: FxHttpFetcher = async (url) => {
    if (url.includes('chinamoney.com.cn/ags/ms/cm-u-bk-ccpr/CcprHisNew')) {
      const payload = {
        data: {
          searchlist: [
            'USD/CNY',
            'EUR/CNY',
            '100JPY/CNY',
            'HKD/CNY',
            'GBP/CNY',
            'AUD/CNY',
            'SGD/CNY',
            'CAD/CNY',
            'CHF/CNY',
            'NZD/CNY',
          ],
        },
        records: [
          {
            date: '2026-12-01',
            values: [
              '6.7069',
              '7.2760',
              '4.1921',
              '0.85603',
              '8.7180',
              '4.4206',
              '5.1793',
              '4.6788',
              '7.9502',
              '3.6274',
            ],
          },
          {
            date: '2026-11-18',
            values: [
              '6.7210',
              '7.3015',
              '4.2105',
              '0.86100',
              '8.7450',
              '4.4310',
              '5.1820',
              '4.6900',
              '7.9610',
              '3.6400',
            ],
          },
          {
            date: '2026-11-02',
            values: [
              '6.7350',
              '7.3200',
              '4.2300',
              '0.86210',
              '8.7600',
              '4.4420',
              '5.1900',
              '4.7010',
              '7.9720',
              '3.6500',
            ],
          },
        ],
      };
      return {
        ok: true,
        status: 200,
        json: async () => payload,
        text: async () => JSON.stringify(payload),
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    }
    if (url.includes('/safe/gzhbdmyzslb/index.html')) {
      const html = `<ul><li><a href="/safe/2026/1130/28182.html" title="各种货币对美元折算率（2026年11月30日）">各种货币对美元折算率（2026年11月30日）</a></li></ul>`;
      return {
        ok: true,
        status: 200,
        json: async () => ({}),
        text: async () => html,
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    }
    if (url.includes('/safe/2026/1130/28182.html')) {
      const html = `<p><a href="/safe/file/file/20261130/mock_safe.xlsx">附件</a></p>`;
      return {
        ok: true,
        status: 200,
        json: async () => ({}),
        text: async () => html,
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    }
    if (url.includes('/safe/file/file/20261130/mock_safe.xlsx')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({}),
        text: async () => '',
        arrayBuffer: async () => safeXlsxArrayBuf,
      };
    }
    return {
      ok: false,
      status: 404,
      json: async () => ({}),
      text: async () => '',
      arrayBuffer: async () => new ArrayBuffer(0),
    };
  };

  const { app } = setup({ fxFetcher: mockFxFetcher, autoSyncFx: true });
  const wangLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'wang@trade-demo.example.com',
    password: 'demo123456',
  });
  const token = wangLogin.json!.token as string;
  const wsId = (wangLogin.json!.workspaces as Array<{ id: string }>)[0].id;

  // Enable all 4 official benchmarks -> triggers automatic sync
  const updateRes = await jsonReq(app, 'PATCH', `/api/workspaces/${wsId}`, token, {
    fxBenchmarks: [
      { code: 'cfets_first_workday', enabled: true, label: 'CFETS 首日' },
      { code: 'cfets_first_calendar_day', enabled: true, label: 'CFETS 1日' },
      { code: 'customs_third_wednesday', enabled: true, label: '海关第3周三' },
      { code: 'safe_month_end_usd', enabled: true, label: '外管月末率' },
    ],
  });
  assert.equal(updateRes.status, 200);

  // 1) Check 2026-12 (today=2026-12-10): both 12-01 CFETS benchmarks synced to 6.7069; future 12-16 & 12-31 stay empty
  const decCal = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar?month=2026-12&today=2026-12-10`,
    token
  );
  assert.equal(decCal.status, 200);
  const decFx = (decCal.json!.occurrences as Array<Record<string, unknown>>).filter(
    (o) => o.category === 'fx_rebate'
  );
  const decFirstWorkday = decFx.find((o) => o.ruleCode === 'fx_rebate_monthly')!;
  const decDay1 = decFx.find((o) => o.ruleCode === 'fx_cfets_first_calendar_day')!;
  const decCustoms = decFx.find((o) => o.ruleCode === 'fx_customs_third_wednesday')!;
  const decSafe = decFx.find((o) => o.ruleCode === 'fx_safe_month_end_usd')!;

  assert.equal((decFirstWorkday.fxRates as { usd?: string })?.usd, '6.7069');
  assert.equal((decFirstWorkday.fxRates as { source?: string })?.source, 'cfets_auto');
  assert.equal((decDay1.fxRates as { usd?: string })?.usd, '6.7069');
  assert.equal((decDay1.fxRates as { eur?: string })?.eur, '7.2760');
  assert.equal(decCustoms.fxRates, null);
  assert.equal(decSafe.fxRates, null);

  // Effective FX benchmarks for 2026-12 card: Customs & SAFE resolve to prior month (2026-11-18 / 2026-11-30)
  const decEff = decCal.json!.effectiveFxBenchmarks as Array<{
    ruleCode: string;
    effectiveDate: string;
    fromPreviousMonth: boolean;
    currentMonthPubDate?: string;
    fxRates: { usd?: string; cny?: string; eur?: string; quoteUnit?: string } | null;
  }>;
  assert.equal(decEff.length, 4);
  const effCustoms = decEff.find((e) => e.ruleCode === 'fx_customs_third_wednesday')!;
  const effSafe = decEff.find((e) => e.ruleCode === 'fx_safe_month_end_usd')!;
  assert.equal(effCustoms.fromPreviousMonth, true);
  assert.equal(effCustoms.effectiveDate, '2026-11-18');
  assert.equal(effCustoms.currentMonthPubDate, '2026-12-16');
  assert.equal(effCustoms.fxRates?.usd, '6.7210');
  assert.equal(effSafe.fromPreviousMonth, true);
  assert.equal(effSafe.effectiveDate, '2026-11-30');
  assert.equal(effSafe.currentMonthPubDate, '2026-12-31');
  assert.equal(effSafe.fxRates?.quoteUnit, 'USD');
  assert.equal(effSafe.fxRates?.cny, '0.149076');
  assert.equal(effSafe.fxRates?.eur, '1.089147');

  // 2) Check 2026-11 (today=2026-12-10): all 4 benchmarks synced, including 11-01 weekend rollover -> 11-02 and SAFE xlsx
  const novCal = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar?month=2026-11&today=2026-12-10`,
    token
  );
  assert.equal(novCal.status, 200);
  const novFx = (novCal.json!.occurrences as Array<Record<string, unknown>>).filter(
    (o) => o.category === 'fx_rebate'
  );
  const novDay1 = novFx.find((o) => o.ruleCode === 'fx_cfets_first_calendar_day')!;
  const novCustoms = novFx.find((o) => o.ruleCode === 'fx_customs_third_wednesday')!;
  const novSafe = novFx.find((o) => o.ruleCode === 'fx_safe_month_end_usd')!;

  assert.equal((novDay1.fxRates as { baseDate?: string; usd?: string })?.baseDate, '2026-11-02');
  assert.equal((novDay1.fxRates as { usd?: string })?.usd, '6.7350');
  assert.equal((novCustoms.fxRates as { usd?: string })?.usd, '6.7210');
  assert.equal((novSafe.fxRates as { quoteUnit?: string })?.quoteUnit, 'USD');
  assert.equal((novSafe.fxRates as { cny?: string })?.cny, '0.149076');
  assert.equal((novSafe.fxRates as { eur?: string })?.eur, '1.089147');
  assert.equal((novSafe.fxRates as { jpy?: string })?.jpy, '0.006251');
  assert.equal((novSafe.fxRates as { source?: string })?.source, 'safe_auto');

  // 3) Manual edit must NEVER be overwritten by workspace batch sync
  const manualPatch = await jsonReq(
    app,
    'PATCH',
    `/api/workspaces/${wsId}/occurrences/${decDay1.id}`,
    token,
    {
      fxRates: {
        baseDate: '2026-12-01',
        quoteUnit: 'CNY',
        usd: '6.8888',
        eur: '7.4444',
        source: 'manual',
        notes: '财务人工锁定测试值',
      },
    }
  );
  assert.equal(manualPatch.status, 200);

  const forceSync = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/fx/sync`, token, {
    month: '2026-12',
    today: '2026-12-10',
    force: true,
  });
  assert.equal(forceSync.status, 200);

  const decAfter = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar?month=2026-12&today=2026-12-10`,
    token
  );
  const decDay1After = (decAfter.json!.occurrences as Array<Record<string, unknown>>).find(
    (o) => o.id === decDay1.id
  )!;
  assert.equal((decDay1After.fxRates as { usd?: string; source?: string })?.usd, '6.8888');
  assert.equal((decDay1After.fxRates as { source?: string })?.source, 'manual');

  // 4) Verify default 4-currency display config (includes HKD) and custom display + max limit persistence
  const defaultDisplay = (
    decAfter.json!.workspace as { fxDisplay?: { currencies: string[]; maxDisplay: number } }
  ).fxDisplay!;
  assert.deepEqual(defaultDisplay.currencies, ['USD', 'EUR', 'HKD', 'JPY']);
  assert.equal(defaultDisplay.maxDisplay, 4);

  const customDisplayRes = await jsonReq(
    app,
    'PATCH',
    `/api/workspaces/${wsId}/fx/display`,
    token,
    {
      currencies: ['USD', 'HKD', 'GBP', 'AUD', 'SGD', 'INVALID_CODE'],
      maxDisplay: 3,
    }
  );
  assert.equal(customDisplayRes.status, 200);
  const savedDisplay = customDisplayRes.json!.fxDisplay as {
    currencies: string[];
    maxDisplay: number;
  };
  assert.deepEqual(savedDisplay.currencies, ['USD', 'HKD', 'GBP', 'AUD', 'SGD']);
  assert.equal(savedDisplay.maxDisplay, 3);

  // Verify extended currencies parsed from both CFETS & SAFE
  assert.equal((decFirstWorkday.fxRates as { hkd?: string })?.hkd, '0.85603');
  assert.equal((decFirstWorkday.fxRates as { aud?: string })?.aud, '4.4206');
  assert.equal((effSafe.fxRates as { hkd?: string })?.hkd, '0.127692');
  assert.equal((effSafe.fxRates as { aud?: string })?.aud, '0.661986');
});

test('internal control guardrails: block deleting filed compliance items, enforce soft-void/reason/snapshots, workspace audit API & A4 sensitive section', async () => {
  const { app } = setup();

  const wangLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'wang@trade-demo.example.com',
    password: 'demo123456',
  });
  assert.equal(wangLogin.status, 200);
  const wangToken = wangLogin.json!.token as string;
  const wangIcsToken = (wangLogin.json!.user as { icsToken: string }).icsToken;
  const wsId = (wangLogin.json!.workspaces as Array<{ id: string }>)[0].id;

  const linLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'lin@trade-demo.example.com',
    password: 'demo123456',
  });
  const linToken = linLogin.json!.token as string;

  const cal = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar?month=2026-12&today=2026-12-10`,
    wangToken
  );
  const occs = cal.json!.occurrences as Array<Record<string, unknown>>;
  const filedStats = occs.find(
    (o) => o.ruleCode === 'stats_monthly_trade' && o.status === 'filed'
  )!;
  assert.ok(filedStats, 'Expected seeded filed stats item in 2026-12');

  // 1) Even admin CANNOT physically delete a filed compliance item
  const delFiled = await jsonReq(
    app,
    'DELETE',
    `/api/workspaces/${wsId}/occurrences/${filedStats.id}`,
    wangToken,
    { reason: '试图物理删除已归档合规事项' }
  );
  assert.equal(delFiled.status, 403);
  assert.equal(delFiled.json?.errorCode, 'FILED_COMPLIANCE_DELETE_FORBIDDEN');

  // 2) Soft-void requires admin role & non-empty reason
  const linVoid = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/occurrences/${filedStats.id}/transition`,
    linToken,
    { action: 'void', comment: '经办尝试作废' }
  );
  assert.equal(linVoid.status, 403);

  const voidNoReason = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/occurrences/${filedStats.id}/transition`,
    wangToken,
    { action: 'void', comment: '  ' }
  );
  assert.equal(voidNoReason.status, 400);
  assert.equal(voidNoReason.json?.errorCode, 'REASON_REQUIRED');

  const voidOk = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/occurrences/${filedStats.id}/transition`,
    wangToken,
    { action: 'void', comment: '原统计月报回执有误，需作废留痕' }
  );
  assert.equal(voidOk.status, 200);
  assert.equal(voidOk.json?.status, 'voided');
  assert.equal(voidOk.json?.silencedReminders, true);

  // Voided item cannot be edited or physically deleted
  const patchVoided = await jsonReq(
    app,
    'PATCH',
    `/api/workspaces/${wsId}/occurrences/${filedStats.id}`,
    wangToken,
    { note: '尝试编辑已作废事项' }
  );
  assert.equal(patchVoided.status, 400);

  const delVoided = await jsonReq(
    app,
    'DELETE',
    `/api/workspaces/${wsId}/occurrences/${filedStats.id}`,
    wangToken,
    { reason: '尝试删除已作废事项' }
  );
  assert.equal(delVoided.status, 403);
  assert.equal(delVoided.json?.errorCode, 'FILED_COMPLIANCE_DELETE_FORBIDDEN');

  // ICS emits STATUS:CANCELLED + [已作废] and ZERO VALARM for voided items
  const icsRes = await app.request(`/api/ics/${wangIcsToken}.ics`);
  const icsText = await icsRes.text();
  const voidEvent = icsText
    .split('BEGIN:VEVENT')
    .find((chunk) => chunk.includes(`UID:${filedStats.id}@`))!;
  assert.ok(voidEvent.includes('[已作废]'));
  assert.ok(voidEvent.includes('STATUS:CANCELLED'));
  assert.ok(!voidEvent.includes('BEGIN:VALARM'));

  // 3) Deleting a pending compliance item requires a reason and records full snapshot
  const created = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/occurrences`,
    wangToken,
    {
      category: 'tax',
      title: '临时测试环保税申报',
      startDate: '2026-12-01',
      deadlineDate: '2026-12-18',
      note: '测试误建',
    }
  );
  assert.equal(created.status, 201);
  const tempId = created.json!.id as string;

  const delNoReason = await jsonReq(
    app,
    'DELETE',
    `/api/workspaces/${wsId}/occurrences/${tempId}`,
    wangToken
  );
  assert.equal(delNoReason.status, 400);
  assert.equal(delNoReason.json?.errorCode, 'DELETE_REASON_REQUIRED');

  const delWithReason = await jsonReq(
    app,
    'DELETE',
    `/api/workspaces/${wsId}/occurrences/${tempId}`,
    wangToken,
    { reason: '重复建档清理' }
  );
  assert.equal(delWithReason.status, 200);

  // 4) Workspace global audit API exposes deleted item snapshot & sensitive filter
  const auditSensitive = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/audit?scope=sensitive`,
    linToken
  );
  assert.equal(auditSensitive.status, 200);
  const sensitiveLogs = auditSensitive.json!.logs as Array<Record<string, unknown>>;
  const deletedLog = sensitiveLogs.find(
    (l) => l.action === 'deleted' && l.occurrenceId === tempId
  )!;
  assert.ok(deletedLog, 'Deleted item log must remain visible in workspace audit API');
  assert.equal(deletedLog.occurrenceExists, false);
  assert.equal(deletedLog.occurrenceTitle, '临时测试环保税申报');
  assert.equal(deletedLog.occurrencePeriodKey, '2026-12');
  const deletedBefore = JSON.parse(deletedLog.beforeJson as string) as Record<string, unknown>;
  assert.equal(deletedBefore.deadlineDate, '2026-12-18');
  assert.equal(deletedBefore.note, '测试误建');
  assert.equal(deletedBefore.status, 'pending');

  const voidLog = sensitiveLogs.find(
    (l) => l.action === 'void' && l.occurrenceId === filedStats.id
  )!;
  assert.ok(voidLog, 'Void action must appear in sensitive audit logs');
  assert.equal(voidLog.occurrenceExists, true);
  const voidBefore = JSON.parse(voidLog.beforeJson as string) as Record<string, unknown>;
  assert.equal(voidBefore.receiptNo, 'STATS-202612-0084');
  assert.equal(voidBefore.status, 'filed');

  // 5) Export summary + A4 HTML report include voided count & sensitive audit table
  const summaryRes = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/export/summary?year=2026`,
    wangToken
  );
  assert.equal(summaryRes.status, 200);
  const summaryObj = summaryRes.json!.summary as Record<string, number>;
  assert.ok(summaryObj.voidedCount >= 1);
  assert.ok(summaryObj.sensitiveAuditCount >= 2);

  const reportRes = await app.request(`/api/workspaces/${wsId}/export/report?year=2026`, {
    headers: { Authorization: `Bearer ${wangToken}` },
  });
  assert.equal(reportRes.status, 200);
  const reportHtml = await reportRes.text();
  assert.ok(reportHtml.includes('敏感操作审计摘要'));
  assert.ok(reportHtml.includes('重复建档清理'));
  assert.ok(reportHtml.includes('原统计月报回执有误，需作废留痕'));
  assert.ok(reportHtml.includes('STATS-202612-0084'));

  // 6) Admin can reopen the voided stats item back to pending
  const reopenRes = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/occurrences/${filedStats.id}/transition`,
    wangToken,
    { action: 'reopen', comment: '重新开启补正数据' }
  );
  assert.equal(reopenRes.status, 200);
  assert.equal(reopenRes.json?.status, 'pending');
});

test('per-occurrence notifyEnabled toggle and notifyChannels filtering work across calendar, sweep, transition, and .ics', async () => {
  const { db, app } = setup();

  const linLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'lin@trade-demo.example.com',
    password: 'demo123456',
  });
  assert.equal(linLogin.status, 200);
  const linToken = linLogin.json!.token as string;
  const linIcsToken = (linLogin.json!.user as { icsToken: string }).icsToken;
  const wsId = (linLogin.json!.workspaces as Array<{ id: string }>)[0].id;

  // 1) Create an occurrence with notifications disabled (notifyEnabled=false)
  const silentRes = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/occurrences`, linToken, {
    category: 'note',
    title: '静默日常备忘',
    startDate: '2026-12-22',
    deadlineDate: '2026-12-22',
    requireDualReview: true,
    notifyEnabled: false,
    notifyChannels: ['email', 'ics'],
  });
  assert.equal(silentRes.status, 201);
  const silentId = silentRes.json!.id as string;

  // 2) Create an occurrence targeting ONLY email (in demo ws, both email and wxpusher are enabled)
  const emailOnlyRes = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/occurrences`,
    linToken,
    {
      category: 'note',
      title: '仅邮件提醒事项',
      startDate: '2026-12-22',
      deadlineDate: '2026-12-22',
      requireDualReview: false,
      notifyEnabled: true,
      notifyChannels: ['email'],
    }
  );
  assert.equal(emailOnlyRes.status, 201);
  const emailOnlyId = emailOnlyRes.json!.id as string;

  // 3) Create an occurrence targeting ONLY .ics calendar alarm
  const icsOnlyRes = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/occurrences`, linToken, {
    category: 'note',
    title: '仅系统日历闹钟事项',
    startDate: '2026-12-22',
    deadlineDate: '2026-12-22',
    requireDualReview: false,
    notifyEnabled: true,
    notifyChannels: ['ics'],
  });
  assert.equal(icsOnlyRes.status, 201);
  const icsOnlyId = icsOnlyRes.json!.id as string;

  // Verify calendar API returns notifyEnabled and notifyChannels accurately
  const calRes = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar?month=2026-12&today=2026-12-22`,
    linToken
  );
  assert.equal(calRes.status, 200);
  const occs = calRes.json!.occurrences as Array<Record<string, unknown>>;
  const silentOcc = occs.find((o) => o.id === silentId)!;
  const emailOnlyOcc = occs.find((o) => o.id === emailOnlyId)!;
  const icsOnlyOcc = occs.find((o) => o.id === icsOnlyId)!;
  assert.equal(silentOcc.notifyEnabled, false);
  assert.deepEqual(silentOcc.notifyChannels, []);
  assert.equal(emailOnlyOcc.notifyEnabled, true);
  assert.deepEqual(emailOnlyOcc.notifyChannels, ['email']);
  assert.equal(icsOnlyOcc.notifyEnabled, true);
  assert.deepEqual(icsOnlyOcc.notifyChannels, ['ics']);

  // Verify .ics VALARM inclusion/exclusion
  const icsResp = await app.request(`/api/ics/${linIcsToken}.ics`);
  assert.equal(icsResp.status, 200);
  const icsText = await icsResp.text();
  const findVevent = (id: string) =>
    icsText.split('BEGIN:VEVENT').find((chunk) => chunk.includes(`UID:${id}@`))!;

  assert.ok(!findVevent(silentId).includes('BEGIN:VALARM'), 'Silent event must not emit VALARM');
  assert.ok(
    !findVevent(emailOnlyId).includes('BEGIN:VALARM'),
    'Email-only event must not emit VALARM'
  );
  assert.ok(findVevent(icsOnlyId).includes('BEGIN:VALARM'), 'ICS-only event must emit VALARM');

  // Verify reminder sweep dispatches ONLY email for emailOnlyId, and ZERO for silentId & icsOnlyId
  await runReminderSweep(db, new Date('2026-12-22T09:05:00+08:00'));

  const logsFor = (occId: string) =>
    db
      .prepare('SELECT channel FROM notification_logs WHERE occurrence_id = ?')
      .all(occId) as Array<{ channel: string }>;

  assert.deepEqual(logsFor(silentId), []);
  assert.deepEqual(
    logsFor(emailOnlyId).map((r) => r.channel),
    ['email']
  );
  assert.deepEqual(logsFor(icsOnlyId), []);

  // Verify preparer_check respects notifyEnabled=false (no reviewer push sent)
  const silentCheck = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/occurrences/${silentId}/transition`,
    linToken,
    { action: 'preparer_check', comment: '静默核对提交' }
  );
  assert.equal(silentCheck.status, 200);
  assert.equal(silentCheck.json?.notifiedReviewer, false);
  assert.deepEqual(logsFor(silentId), []);

  // Verify PATCH can enable notification and switch channels to ['ics', 'wxpusher']
  const patchRes = await jsonReq(
    app,
    'PATCH',
    `/api/workspaces/${wsId}/occurrences/${silentId}`,
    linToken,
    {
      notifyEnabled: true,
      notifyChannels: ['ics', 'wxpusher'],
    }
  );
  assert.equal(patchRes.status, 200);

  const icsAfterResp = await app.request(`/api/ics/${linIcsToken}.ics`);
  const icsAfterText = await icsAfterResp.text();
  const silentEventAfter = icsAfterText
    .split('BEGIN:VEVENT')
    .find((chunk) => chunk.includes(`UID:${silentId}@`))!;
  assert.ok(
    silentEventAfter.includes('BEGIN:VALARM'),
    'Re-enabled event with ics channel should emit VALARM'
  );

  await runReminderSweep(db, new Date('2026-12-22T09:10:00+08:00'));
  assert.deepEqual(
    logsFor(silentId).map((r) => r.channel),
    ['wxpusher']
  );
});

test('unified calendar auto-sync (holidays, official tax HTML, live BOC FX) and automatic manual-update reminders with auto-resolution', async () => {
  // Helper to build authentic Tianjin Tax Bureau Calendar.shtml HTML for a given year
  const buildMockTjTaxHtml = (year: number, overrides: Record<number, string>) => {
    const blocks: string[] = [];
    for (let m = 1; m <= 12; m++) {
      const endText = overrides[m] ?? `${m}月15日`;
      const isQuarter = m === 1 || m === 4 || m === 7 || m === 10;
      blocks.push(`
        <div id="m${m}">
          <table>
            <tr><td>${year}年${m}月征期日历</td></tr>
            <tr><td class="txt03">征收项目</td><td class="txt04l">增值税 消费税 企业所得税 个人所得税 （按月）</td></tr>
            <tr><td class="txt03">申报期起</td><td class="txt04l">${m}月1日</td><td class="txt03">申报期止</td><td class="txt04l">${endText}</td></tr>
            ${
              isQuarter
                ? `<tr><td class="txt03">征收项目</td><td class="txt04l">企业所得税预缴 印花税 环保税 （按季）</td></tr>
                   <tr><td class="txt03">申报期起</td><td class="txt04l">${m}月1日</td><td class="txt03">申报期止</td><td class="txt04l">${endText}</td></tr>`
                : ''
            }
          </table>
        </div>
      `);
    }
    return `<html><body>${blocks.join('\n')}</body></html>`;
  };

  let taxYearPublished = 2026;
  let holiday2027Available = false;

  const mockHolidayFetcher: HolidayFetcher = async (url) => {
    if (url.includes('2026.json')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          year: 2026,
          papers: ['https://www.gov.cn/zhengce/content/202511/content_2026.htm'],
          days: [
            { name: '元旦', date: '2026-01-01', isOffDay: true },
            { name: '元旦', date: '2026-01-04', isOffDay: false },
            { name: '国庆节', date: '2026-10-01', isOffDay: true },
          ],
        }),
      };
    }
    if (url.includes('2027.json') && holiday2027Available) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          year: 2027,
          papers: ['https://www.gov.cn/zhengce/content/202611/content_2027.htm'],
          days: [
            { name: '元旦', date: '2027-01-01', isOffDay: true },
            { name: '春节', date: '2027-02-05', isOffDay: true },
            { name: '春节', date: '2027-02-14', isOffDay: false },
          ],
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const mockTaxFetcher: TaxCalendarFetcher = async () => {
    const html =
      taxYearPublished === 2027
        ? buildMockTjTaxHtml(2027, {
            1: '1月19日',
            2: '2月24日',
            4: '4月20日',
            5: '5月24日',
            10: '10月26日',
          })
        : buildMockTjTaxHtml(2026, {
            1: '1月20日',
            2: '2月24日',
            3: '3月16日',
            4: '4月20日',
            5: '5月22日',
            8: '8月17日',
            10: '10月26日',
            11: '11月16日',
          });
    return { ok: true, status: 200, text: async () => html };
  };

  const mockFxFetcher: FxHttpFetcher = async (url) => {
    if (url.includes('chinamoney.com.cn')) {
      const payload = {
        data: { searchlist: ['USD/CNY', 'EUR/CNY', '100JPY/CNY', 'HKD/CNY', 'GBP/CNY'] },
        records: [
          { date: '2026-12-01', values: ['6.7069', '7.2760', '4.1921', '0.85603', '8.7180'] },
          { date: '2026-11-02', values: ['6.7350', '7.3200', '4.2300', '0.86210', '8.7600'] },
        ],
      };
      return {
        ok: true,
        status: 200,
        json: async () => payload,
        text: async () => JSON.stringify(payload),
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    }
    if (url.includes('boc.cn/sourcedb/whpj/')) {
      const bocHtml = `
        <table id="priceTable">
          <tr data-currency="美元"><td>美元</td><td>666.01</td><td>666.01</td><td>668.81</td><td>668.81</td><td>670.53</td><td>2026/12/10 15:59:56</td><td>15:59:56</td></tr>
          <tr data-currency="欧元"><td>欧元</td><td>722.41</td><td>722.41</td><td>727.70</td><td>727.70</td><td>728.17</td><td>2026/12/10 15:59:56</td><td>15:59:56</td></tr>
          <tr data-currency="日元"><td>日元</td><td>4.1259</td><td>4.1259</td><td>4.1578</td><td>4.1578</td><td>4.1567</td><td>2026/12/10 15:59:56</td><td>15:59:56</td></tr>
          <tr data-currency="港币"><td>港币</td><td>85.02</td><td>85.02</td><td>85.36</td><td>85.36</td><td>85.65</td><td>2026/12/10 15:59:56</td><td>15:59:56</td></tr>
          <tr data-currency="英镑"><td>英镑</td><td>866.16</td><td>866.16</td><td>872.59</td><td>872.59</td><td>872.49</td><td>2026/12/10 15:59:56</td><td>15:59:56</td></tr>
        </table>
      `;
      return {
        ok: true,
        status: 200,
        json: async () => ({}),
        text: async () => bocHtml,
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    }
    return {
      ok: false,
      status: 404,
      json: async () => ({}),
      text: async () => '',
      arrayBuffer: async () => new ArrayBuffer(0),
    };
  };

  const { db, app } = setup({
    holidayFetcher: mockHolidayFetcher,
    taxCalendarFetcher: mockTaxFetcher,
    fxFetcher: mockFxFetcher,
    autoSyncFx: false,
  });

  const wangLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'wang@trade-demo.example.com',
    password: 'demo123456',
  });
  assert.equal(wangLogin.status, 200);
  const wangToken = wangLogin.json!.token as string;
  const wangIcsToken = (wangLogin.json!.user as { icsToken: string }).icsToken;
  const wsId = (wangLogin.json!.workspaces as Array<{ id: string }>)[0].id;

  const linLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'lin@trade-demo.example.com',
    password: 'demo123456',
  });
  const linToken = linLogin.json!.token as string;

  // Enable CFETS first workday + BOC custom day 10
  const benchRes = await jsonReq(app, 'PATCH', `/api/workspaces/${wsId}`, wangToken, {
    fxBenchmarks: [
      { code: 'cfets_first_workday', enabled: true, label: 'CFETS 首个工作日' },
      { code: 'boc_custom_day', enabled: true, label: '中国银行指定日', customDay: 10 },
    ],
  });
  assert.equal(benchRes.status, 200);

  // 1) Run unified calendar sync on 2026-12-10:
  //    - 2026 holidays auto-sync, 2027 holidays 404 -> creates sync_manual_holidays_2027
  //    - 2027 official tax not published yet -> creates sync_manual_tax_official_2027
  //    - stats_calendar (unsupported) -> creates sync_manual_stats_2027
  //    - custom_notes (unsupported) -> creates sync_manual_custom_2026-Q4
  //    - fx_boc on 2026-12-10 (today!) -> auto-fetches live BOC 6.6601!
  //    - fx_boc on 2026-11-10 (historical, CAPTCHA-gated) -> creates sync_manual_fx_boc_2026-11!
  const run1 = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/calendar-sync/run`, wangToken, {
    today: '2026-12-10',
  });
  assert.equal(run1.status, 200);
  assert.deepEqual(run1.json?.holidaysSyncedYears, [2026]);
  assert.ok((run1.json?.remindersCreated as number) >= 5);

  // Check BOC 2026-12-10 got REAL boc_auto live rate (6.6601), NOT CFETS (6.7069)!
  const decCal = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar?month=2026-12&today=2026-12-10`,
    wangToken
  );
  const decBoc = (decCal.json!.occurrences as Array<Record<string, unknown>>).find(
    (o) => o.ruleCode === 'fx_boc_custom_day'
  )!;
  assert.equal((decBoc.fxRates as { source?: string })?.source, 'boc_auto');
  assert.equal((decBoc.fxRates as { usd?: string })?.usd, '6.6601');
  assert.equal((decBoc.fxRates as { jpy?: string })?.jpy, '4.1259');

  // Verify manual reminders created in status & todos & .ics with VALARM
  const status1 = run1.json!.status as {
    sources: Array<{ key: string; status: string; autoReminderActive: boolean }>;
    manualReminders: Array<{ id: string; ruleCode: string; sourceKey: string }>;
  };
  const ruleCodes1 = new Set(status1.manualReminders.map((m) => m.ruleCode));
  assert.ok(ruleCodes1.has('sync_manual_holidays_2027'));
  assert.ok(ruleCodes1.has('sync_manual_tax_official_2027'));
  assert.ok(ruleCodes1.has('sync_manual_stats_2027'));
  assert.ok(ruleCodes1.has('sync_manual_custom_2026-Q4'));
  assert.ok(ruleCodes1.has('sync_manual_fx_boc_2026-11'));

  const todosRes = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/todos?today=2026-12-10`,
    wangToken
  );
  assert.equal(todosRes.status, 200);
  const todoManual = todosRes.json!.manualUpdateReminders as Array<{ ruleCode: string }>;
  assert.ok(todoManual.some((m) => m.ruleCode === 'sync_manual_stats_2027'));
  assert.ok(todoManual.some((m) => m.ruleCode === 'sync_manual_fx_boc_2026-11'));

  const statsReminderId = status1.manualReminders.find(
    (m) => m.ruleCode === 'sync_manual_stats_2027'
  )!.id;
  const icsRes1 = await app.request(`/api/ics/${wangIcsToken}.ics`);
  const icsText1 = await icsRes1.text();
  const statsReminderEvent = icsText1
    .split('BEGIN:VEVENT')
    .find((chunk) => chunk.includes(`UID:${statsReminderId}@`))!;
  assert.ok(statsReminderEvent.includes('BEGIN:VALARM'), 'Manual reminder must emit .ics VALARM');

  // 2) Idempotency: running sync again does NOT duplicate reminders
  const run2 = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/calendar-sync/run`, wangToken, {
    today: '2026-12-10',
  });
  assert.equal(run2.status, 200);
  assert.equal(run2.json?.remindersCreated, 0);

  // 3) Now simulate 2027 holidays AND 2027 Tianjin official tax calendar publishing upstream!
  //    -> Auto-sync updates 2027 tax deadlines, promotes Tianjin 2027 pack to verified_official,
  //       AND automatically resolves sync_manual_holidays_2027 + sync_manual_tax_official_2027!
  holiday2027Available = true;
  taxYearPublished = 2027;
  const run3 = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/calendar-sync/run`, wangToken, {
    today: '2026-12-10',
  });
  assert.equal(run3.status, 200);
  assert.deepEqual(run3.json?.holidaysSyncedYears, [2026, 2027]);
  assert.deepEqual(run3.json?.taxPromotedYears, [2027]);
  assert.ok((run3.json?.taxUpdatedOccurrences as number) >= 1);
  assert.ok((run3.json?.remindersResolved as number) >= 2);

  const cal2027Jan = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar?month=2027-01&today=2026-12-10`,
    wangToken
  );
  const janTax2027 = (cal2027Jan.json!.occurrences as Array<Record<string, unknown>>).find(
    (o) => o.ruleCode === 'tj_monthly_tax'
  )!;
  assert.equal(janTax2027.deadlineDate, '2027-01-19');
  assert.equal((cal2027Jan.json!.pack as { status: string }).status, 'verified_official');

  const status3 = run3.json!.status as {
    manualReminders: Array<{ ruleCode: string }>;
  };
  const ruleCodes3 = new Set(status3.manualReminders.map((m) => m.ruleCode));
  assert.ok(!ruleCodes3.has('sync_manual_holidays_2027'), 'Holiday reminder should auto-resolve');
  assert.ok(!ruleCodes3.has('sync_manual_tax_official_2027'), 'Tax reminder should auto-resolve');
  assert.ok(ruleCodes3.has('sync_manual_stats_2027'), 'Unsupported stats reminder stays active');

  // 4) Manually entering the missed 2026-11 BOC rate automatically resolves sync_manual_fx_boc_2026-11!
  const novBocRow = db
    .prepare(
      `SELECT id FROM item_occurrences WHERE workspace_id = ? AND period_key = '2026-11' AND rule_code = 'fx_boc_custom_day' LIMIT 1`
    )
    .get(wsId) as { id: string };
  const patchBoc = await jsonReq(
    app,
    'PATCH',
    `/api/workspaces/${wsId}/occurrences/${novBocRow.id}`,
    wangToken,
    {
      fxRates: {
        baseDate: '2026-11-10',
        quoteUnit: 'CNY',
        usd: '6.7120',
        source: 'manual',
        notes: '财务手工查询中行历史牌价录入',
      },
    }
  );
  assert.equal(patchBoc.status, 200);

  const statusAfterBoc = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar-sync/status?today=2026-12-10`,
    wangToken
  );
  const bocRemRemaining = (
    statusAfterBoc.json!.manualReminders as Array<{ ruleCode: string }>
  ).some((m) => m.ruleCode === 'sync_manual_fx_boc_2026-11');
  assert.equal(bocRemRemaining, false, 'Manual entry of BOC rate must auto-resolve reminder');

  // 5) Switching to Beijing (non-Tianjin city) automatically creates local tax policy manual reminder
  const installBj = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/rule-packs/install`,
    wangToken,
    { regionCode: 'CN-110000' }
  );
  assert.equal(installBj.status, 200);
  const statusBj = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar-sync/status?today=2026-12-10`,
    wangToken
  );
  assert.ok(
    (statusBj.json!.manualReminders as Array<{ ruleCode: string }>).some(
      (m) => m.ruleCode === 'sync_manual_tax_local_2027'
    ),
    'Non-Tianjin city must auto-create local social security/property tax manual reminder'
  );

  // 6) RBAC: preparer blocked from direct PUT /calendar-sync/config, can submit change request;
  //    admin enables staticIcsReminderEnabled -> creates sync_manual_static_ics_2026-12
  const linBlocked = await jsonReq(
    app,
    'PUT',
    `/api/workspaces/${wsId}/calendar-sync/config`,
    linToken,
    { staticIcsReminderEnabled: true }
  );
  assert.equal(linBlocked.status, 403);

  const cfgRes = await jsonReq(
    app,
    'PUT',
    `/api/workspaces/${wsId}/calendar-sync/config`,
    wangToken,
    { staticIcsReminderEnabled: true, customCalendarReviewCycle: 'monthly', today: '2026-12-10' }
  );
  assert.equal(cfgRes.status, 200);
  const cfgReminders = (
    (cfgRes.json!.status as { manualReminders: Array<{ ruleCode: string }> }).manualReminders
  ).map((m) => m.ruleCode);
  assert.ok(cfgReminders.includes('sync_manual_static_ics_2026-12'));
  assert.ok(cfgReminders.includes('sync_manual_custom_2026-12'));

  // 7) Annual rollover: running sync in Nov 2027 automatically rolls over 2028 tax/stats/FX calendar!
  const run2027Nov = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/calendar-sync/run`,
    wangToken,
    { today: '2027-11-20' }
  );
  assert.equal(run2027Nov.status, 200);
  assert.ok((run2027Nov.json?.rolloverCreated as number) >= 30);
  const count2028 = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM item_occurrences WHERE workspace_id = ? AND period_key LIKE '2028-%'`
      )
      .get(wsId) as { cnt: number }
  ).cnt;
  assert.ok(count2028 >= 30, 'Expected automatic 2028 rollover occurrences');
});

test('holiday greeting API triggers strictly on pre-holiday workdays, returns rollover tips, and discovers installed media', async () => {
  const { app } = setup();
  const login = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'lin@trade-demo.example.com',
    password: 'demo123456',
  });
  assert.equal(login.status, 200);
  const token = login.json!.token as string;
  const wsId = (login.json!.workspaces as Array<{ id: string }>)[0].id;

  // 1) Pre-Spring-Festival Saturday makeup workday (2026-02-14) -> triggers spring_festival + workspace tax rollover tip!
  const preCny = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/holiday-greeting?date=2026-02-14`,
    token
  );
  assert.equal(preCny.status, 200);
  const cnyActive = preCny.json!.active as Record<string, unknown>;
  assert.equal(cnyActive?.key, 'spring_festival');
  assert.equal(cnyActive?.mode, 'pre_holiday_workday');
  assert.equal(cnyActive?.autoPopup, true);
  assert.ok(String(cnyActive?.businessTip).includes('2月15日'));
  assert.ok(String(cnyActive?.businessTip).includes('2月24日'), 'Should mention rolled-over Feb tax deadline');

  // 2) Actual Spring Festival statutory off-day (2026-02-17) -> NO automatic popup!
  const duringCny = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/holiday-greeting?date=2026-02-17`,
    token
  );
  assert.equal(duringCny.status, 200);
  assert.equal(duringCny.json!.active, null);

  // 3) Explicit preview for Christmas works on any date and auto-discovers hero.webp & crest.webp!
  const xmasPreview = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/holiday-greeting?date=2026-12-10&holiday=christmas`,
    token
  );
  assert.equal(xmasPreview.status, 200);
  const xmasActive = xmasPreview.json!.active as {
    key: string;
    mode: string;
    media: { heroUrl: string | null; crestUrl: string | null; hasCustomArtwork: boolean };
  };
  assert.equal(xmasActive.key, 'christmas');
  assert.equal(xmasActive.mode, 'preview');
  assert.ok(xmasActive.media.heroUrl?.startsWith('/holidays/christmas/hero.webp'));
  assert.ok(xmasActive.media.crestUrl?.startsWith('/holidays/christmas/crest.webp'));
  assert.equal(xmasActive.media.hasCustomArtwork, true);

  // 4) Full 13-holiday catalog returned with workday trigger dates, all 13 custom Flow Nano3 artwork & Veo 4s videos installed!
  const catalog = xmasPreview.json!.catalog as Array<{
    key: string;
    triggerDates: string[];
    hasCustomArtwork: boolean;
    hasVideo: boolean;
  }>;
  assert.equal(catalog.length, 13);
  assert.ok(catalog.every((item) => item.triggerDates.length >= 1));
  assert.ok(
    catalog.every((item) => item.hasCustomArtwork),
    'All 13 domestic & international holidays should have custom Nano Banana 3 artwork installed'
  );
  assert.ok(
    catalog.every((item) => item.hasVideo),
    'All 13 domestic & international holidays should have Flow Veo 3.1 Lite 4s loop hero.mp4 installed'
  );
});

test('developer feedback API: env config, validation, DB persistence, SMTP send, mailto fallback, and rate limiting', async () => {
  // 1) Unconfigured FEEDBACK_TO_EMAIL -> saves to DB with deliveryStatus=unconfigured
  {
    const { db, app } = setup({ feedbackToEmail: '' });
    const cfg = await jsonReq(app, 'GET', '/api/feedback/config');
    assert.equal(cfg.status, 200);
    assert.equal(cfg.json?.recipientConfigured, false);
    assert.equal(cfg.json?.recipientEmail, '');

    // Validation checks
    const badShort = await jsonReq(app, 'POST', '/api/feedback', undefined, {
      category: 'bug',
      subject: 'x',
      message: '太短',
    });
    assert.equal(badShort.status, 400);

    const badEmail = await jsonReq(app, 'POST', '/api/feedback', undefined, {
      category: 'feature',
      subject: '新增导出选项',
      message: '希望能支持按季度汇总导出台账数据',
      contactEmail: 'not-an-email',
    });
    assert.equal(badEmail.status, 400);

    const unconfRes = await jsonReq(app, 'POST', '/api/feedback', undefined, {
      category: 'feature',
      subject: '新增季度汇总导出',
      message: '希望在导出弹窗中支持仅导出当前季度的申报记录。',
      contactEmail: 'user@example.com',
      pageContext: '登录 / 注册页',
    });
    assert.equal(unconfRes.status, 201);
    assert.equal(unconfRes.json?.deliveryStatus, 'unconfigured');
    assert.equal(unconfRes.json?.recipientEmail, '');
    assert.equal(unconfRes.json?.mailtoUrl, '');

    const row = db
      .prepare('SELECT category, subject, delivery_status, contact_email FROM feedback_submissions WHERE id = ?')
      .get(unconfRes.json?.id) as {
      category: string;
      subject: string;
      delivery_status: string;
      contact_email: string;
    };
    assert.equal(row.category, 'feature');
    assert.equal(row.subject, '新增季度汇总导出');
    assert.equal(row.delivery_status, 'unconfigured');
    assert.equal(row.contact_email, 'user@example.com');
  }

  // 2) Configured FEEDBACK_TO_EMAIL without SMTP -> saves to DB, dry_run + mailto fallback
  {
    const prevHost = process.env.SMTP_HOST;
    const prevUser = process.env.SMTP_USER;
    const prevPass = process.env.SMTP_PASS;
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    try {
      const { db, app } = setup({ feedbackToEmail: 'dev@fincal.example' });
      const cfg = await jsonReq(app, 'GET', '/api/feedback/config');
      assert.equal(cfg.status, 200);
      assert.equal(cfg.json?.recipientConfigured, true);
      assert.equal(cfg.json?.recipientEmail, 'dev@fincal.example');
      assert.equal(cfg.json?.smtpConfigured, false);

      // Unauthenticated without contactEmail must be rejected (no anonymous spam)
      const anonRes = await jsonReq(app, 'POST', '/api/feedback', undefined, {
        category: 'data',
        subject: '2026年10月征期核对',
        message: '请确认国庆顺延后的最终申报截止日是否为10月26日。',
      });
      assert.equal(anonRes.status, 400);

      const dryRes = await jsonReq(app, 'POST', '/api/feedback', undefined, {
        category: 'data',
        subject: '2026年10月征期核对',
        message: '请确认国庆顺延后的最终申报截止日是否为10月26日。',
        contactEmail: 'finance@client.example.com',
      });
      assert.equal(dryRes.status, 201);
      assert.equal(dryRes.json?.deliveryStatus, 'dry_run');
      assert.equal(dryRes.json?.recipientEmail, 'dev@fincal.example');
      assert.ok(String(dryRes.json?.mailtoUrl).startsWith('mailto:dev%40fincal.example?subject='));

      const row = db
        .prepare('SELECT delivery_status, recipient_email FROM feedback_submissions WHERE id = ?')
        .get(dryRes.json?.id) as { delivery_status: string; recipient_email: string };
      assert.equal(row.delivery_status, 'dry_run');
      assert.equal(row.recipient_email, 'dev@fincal.example');
    } finally {
      if (prevHost !== undefined) process.env.SMTP_HOST = prevHost;
      if (prevUser !== undefined) process.env.SMTP_USER = prevUser;
      if (prevPass !== undefined) process.env.SMTP_PASS = prevPass;
    }
  }

  // 3) Configured FEEDBACK_TO_EMAIL + SMTP sender (success, guest company match without client leak, failure fallback, and rate limit)
  {
    const sentEmails: FeedbackEmailPayload[] = [];
    let shouldFail = false;
    const mockSender: FeedbackEmailSender = async (payload) => {
      sentEmails.push(payload);
      if (shouldFail) {
        return { ok: false, status: 'failed', errorMsg: 'SMTP 535 auth failed' };
      }
      return { ok: true, status: 'sent' };
    };

    const { db, app } = setup({
      feedbackToEmail: 'owner@fincal.example',
      feedbackSender: mockSender,
      feedbackRateLimitMax: 2,
    });

    // Unauthenticated guest submits with a registered company email -> server email shows matched company/name, API response does NOT leak it
    const guestMatchRes = await jsonReq(app, 'POST', '/api/feedback', undefined, {
      category: 'bug',
      subject: '登录页面密码提示咨询',
      message: '在登录页输入密码时想确认一下重置流程，辛苦协助排查。',
      contactEmail: 'lin@trade-demo.example.com',
      pageContext: '登录 / 注册页',
    });
    assert.equal(guestMatchRes.status, 201);
    assert.equal(guestMatchRes.json?.deliveryStatus, 'sent');
    assert.equal(sentEmails.length, 1);
    assert.ok(sentEmails[0].subject.includes('天津外贸示范空间'));
    assert.ok(sentEmails[0].text.includes('邮箱匹配系统账号（未登录态）：林会计 / 天津外贸示范空间'));
    assert.ok(!String(guestMatchRes.json?.emailSubject).includes('天津外贸示范空间'));
    assert.ok(!String(guestMatchRes.json?.emailText).includes('邮箱匹配系统账号'));

    const login = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
      email: 'lin@trade-demo.example.com',
      password: 'demo123456',
    });
    const token = login.json!.token as string;
    const wsId = (login.json!.workspaces as Array<{ id: string }>)[0].id;

    // Success send with authenticated user + workspace context + company/name in subject + header CRLF sanitization
    const okRes = await jsonReq(app, 'POST', '/api/feedback', token, {
      category: 'bug',
      subject: '月历卡片刷新\r\nBcc:evil@example.com',
      message: '切换2026-12到2027-01后偶尔看到旧汇率卡片，希望排查一下。',
      contactEmail: 'lin.real@company.example.com',
      workspaceId: wsId,
      pageContext: '合规日历主视图 · 2026-12',
    });
    assert.equal(okRes.status, 201);
    assert.equal(okRes.json?.deliveryStatus, 'sent');
    assert.equal(sentEmails.length, 2);
    assert.equal(sentEmails[1].to, 'owner@fincal.example');
    assert.equal(sentEmails[1].replyTo, 'lin.real@company.example.com');
    assert.ok(!sentEmails[1].subject.includes('\r') && !sentEmails[1].subject.includes('\n'));
    assert.ok(sentEmails[1].subject.includes('[天津外贸示范空间 · 林会计]'));
    assert.ok(sentEmails[1].text.includes('林会计'));
    assert.ok(sentEmails[1].text.includes('天津外贸示范空间'));
    assert.ok(sentEmails[1].text.includes('合规日历主视图 · 2026-12'));

    // Failed SMTP send still persists to DB and returns mailto fallback + errorMsg
    shouldFail = true;
    const failRes = await jsonReq(app, 'POST', '/api/feedback', token, {
      category: 'other',
      subject: '私有化部署咨询',
      message: '请问是否支持内网 Docker 部署并对接企业邮 SMTP？',
    });
    assert.equal(failRes.status, 201);
    assert.equal(failRes.json?.deliveryStatus, 'failed');
    assert.equal(failRes.json?.errorMsg, 'SMTP 535 auth failed');
    assert.ok(String(failRes.json?.mailtoUrl).startsWith('mailto:owner%40fincal.example?'));

    const savedFail = db
      .prepare('SELECT delivery_status, delivery_error FROM feedback_submissions WHERE id = ?')
      .get(failRes.json?.id) as { delivery_status: string; delivery_error: string };
    assert.equal(savedFail.delivery_status, 'failed');
    assert.equal(savedFail.delivery_error, 'SMTP 535 auth failed');

    // 3rd request within window hits rate limit (max=2)
    const rateRes = await jsonReq(app, 'POST', '/api/feedback', token, {
      category: 'other',
      subject: '第三次提交测试',
      message: '应当触发提交频率限制返回 429 状态码。',
    });
    assert.equal(rateRes.status, 429);
  }

  // 4) Synology MailPlus-Server transport modes: authenticated 127.0.0.1:465+SNI vs loopback 127.0.0.1:25 relay
  {
    const nasAuth = resolveSmtpTransportConfig({
      smtpHost: '127.0.0.1',
      smtpPort: '465',
      smtpUser: 'fincal',
      smtpPass: 'dummy-pass',
      from: 'fincal@example.com',
      smtpTlsServername: 'mail.example.com',
    });
    assert.equal(nasAuth.configured, true);
    assert.equal(nasAuth.secure, true);
    assert.deepEqual(nasAuth.auth, { user: 'fincal', pass: 'dummy-pass' });
    assert.equal(nasAuth.tlsServername, 'mail.example.com');
    const authOpts = buildNodemailerTransportOptions(nasAuth);
    assert.deepEqual(authOpts.tls, { servername: 'mail.example.com' });
    assert.deepEqual(formatFeedbackFrom(nasAuth.fromAddress), {
      name: '财历 FinCal 反馈',
      address: 'fincal@example.com',
    });

    const forwardedTls = resolveSmtpTransportConfig({
      smtpHost: '127.0.0.1',
      smtpPort: '2465',
      smtpTlsServername: 'relay.example.org',
      from: 'fincal@example.com',
    });
    assert.equal(forwardedTls.secure, true);
    assert.deepEqual(buildNodemailerTransportOptions(forwardedTls).tls, {
      servername: 'relay.example.org',
    });

    const nasLocalRelay = resolveSmtpTransportConfig({
      smtpHost: '127.0.0.1',
      smtpPort: '25',
      smtpUser: '',
      smtpPass: '',
      from: 'fincal@example.com',
    });
    assert.equal(nasLocalRelay.configured, true);
    assert.equal(nasLocalRelay.secure, false);
    assert.equal(nasLocalRelay.auth, undefined);
    assert.equal(nasLocalRelay.ignoreTLS, true);
    assert.equal(buildNodemailerTransportOptions(nasLocalRelay).ignoreTLS, true);

    const remoteNoAuth = resolveSmtpTransportConfig({
      smtpHost: 'smtp.qq.com',
      smtpPort: '25',
      smtpUser: '',
      smtpPass: '',
      from: 'fincal@example.com',
    });
    assert.equal(remoteNoAuth.configured, false);
  }
});

test('turnkey onboarding v2: zero past overdue flood, enterprise profile, finance templates, boc custom day, webhook preservation, and rerun cleanup', async () => {
  const { app } = setup();

  // Register a fresh enterprise admin
  const reg = await jsonReq(app, 'POST', '/api/auth/register', undefined, {
    email: 'founder@newbiz.example.com',
    password: 'NewBiz@2026!',
    name: '赵总',
    workspaceName: '新创科技',
  });
  assert.equal(reg.status, 201);
  const token = reg.json!.token as string;
  const wsId = (reg.json!.workspaces as Array<{ id: string }>)[0].id;

  // 1) Validation: partial invite or self-invite returns 400
  const partialInvite = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/onboarding/complete`,
    token,
    {
      allowSoloMode: false,
      inviteMember: { name: '漏邮箱同事', email: '' },
    }
  );
  assert.equal(partialInvite.status, 400);

  const selfInvite = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/onboarding/complete`,
    token,
    {
      allowSoloMode: false,
      inviteMember: { name: '赵总', email: 'founder@newbiz.example.com' },
    }
  );
  assert.equal(selfInvite.status, 400);

  // 2) Full onboarding: Beijing draft pack, startMonth=2026-12 (skip past), small_scale, finance templates, boc customDay=18, existing reviewer, wecom webhook
  const onboard = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/onboarding/complete`,
    token,
    {
      workspaceName: '北京新创科技有限公司',
      regionCode: 'CN-110000',
      allowSoloMode: false,
      startMonth: '2026-12',
      pastPeriodHandling: 'skip',
      taxpayerType: 'small_scale',
      includeSocialSecurity: true,
      includePropertyTax: false,
      includeDisabilityFund: false,
      financeTemplates: {
        includeInvoiceCheck: true,
        includePayroll: true,
        payrollDay: 15,
        includeClosing: true,
        closingDay: 28,
        includeAnnualReport: true,
      },
      includeStats: true,
      statsTitle: '新创统计月报',
      statsStartDay: 1,
      statsDeadlineDay: 7,
      includeFx: true,
      fxBenchmarks: [
        { code: 'cfets_first_workday', enabled: true, label: 'CFETS 首日' },
        { code: 'boc_custom_day', enabled: true, label: '中行自定义', customDay: 18 },
      ],
      fxDisplay: { currencies: ['USD', 'GBP', 'EUR'], maxDisplay: 3 },
      reminderPreset: 'escalating',
      reminderTime: '09:00',
      inviteMember: { name: '王经理', email: 'wang@trade-demo.example.com', role: 'reviewer' },
      channels: {
        email: { enabled: true, config: { to: 'founder@newbiz.example.com' } },
        webhook: {
          enabled: true,
          config: { vendor: 'wecom', webhookUrl: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=demo' },
        },
      },
    }
  );
  assert.equal(onboard.status, 200);
  assert.equal(onboard.json?.invitedMemberStatus, 'existing_linked');
  assert.equal(onboard.json?.invitedMemberInitialPassword, undefined);
  assert.ok((onboard.json?.generatedCount as number) > 50);
  assert.ok((onboard.json?.manualRemindersCreated as number) >= 1);
  assert.equal(typeof onboard.json?.smtpConfigured, 'boolean');

  // 3) Todos must NOT be flooded by 2026-01..2026-11 past items
  const todos = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/todos?today=2026-12-10`,
    token
  );
  assert.equal(todos.status, 200);
  const upcoming = todos.json!.upcomingDeadlines as Array<{ periodKey: string }>;
  assert.ok(upcoming.every((u) => u.periodKey >= '2026-12'));

  // 4) Calendar reflects social_security category, small_scale titles, custom boc day=18, finance templates, and saved onboardingProfile
  const calDec = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar?month=2026-12&today=2026-12-10`,
    token
  );
  assert.equal(calDec.status, 200);
  const occsDec = calDec.json!.occurrences as Array<{
    ruleCode: string;
    category: string;
    title: string;
    deadlineDate: string;
  }>;
  assert.ok(occsDec.some((o) => o.ruleCode === 'tj_social_security' && o.category === 'social_security'));
  assert.ok(occsDec.some((o) => o.ruleCode === 'tj_monthly_tax' && o.title.includes('个人所得税')));
  assert.ok(occsDec.some((o) => o.ruleCode === 'tpl_invoice_verify' && o.category === 'invoice'));
  assert.ok(occsDec.some((o) => o.ruleCode === 'tpl_monthly_payroll' && o.category === 'treasury'));
  assert.ok(occsDec.some((o) => o.ruleCode === 'fx_boc_custom_day' && o.deadlineDate === '2026-12-18'));
  const wsMeta = calDec.json!.workspace as {
    onboardingProfile?: { taxpayerType?: string; startMonth?: string };
    fxDisplay?: { currencies: string[] };
  };
  assert.equal(wsMeta.onboardingProfile?.taxpayerType, 'small_scale');
  assert.equal(wsMeta.onboardingProfile?.startMonth, '2026-12');
  assert.deepEqual(wsMeta.fxDisplay?.currencies, ['USD', 'GBP', 'EUR']);

  // 5) Notification settings returns smtpConfigured and saved webhook
  const notif = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/notifications/settings`,
    token
  );
  assert.equal(notif.status, 200);
  assert.equal(typeof notif.json?.smtpConfigured, 'boolean');
  const chMap = notif.json!.channels as Record<string, { enabled: boolean; config: Record<string, string> }>;
  assert.equal(chMap.webhook.enabled, true);
  assert.ok(chMap.webhook.config.webhookUrl.includes('key=demo'));

  // 6) Rerun onboarding: disable stats & switch to mark_filed historical archive, omit webhook -> stats pruned, webhook preserved, history filed
  const rerun = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/onboarding/complete`,
    token,
    {
      regionCode: 'CN-110000',
      allowSoloMode: true,
      startMonth: '2026-12',
      pastPeriodHandling: 'mark_filed',
      taxpayerType: 'small_scale',
      includeStats: false,
      includeFx: false,
      fxBenchmarks: [
        { code: 'cfets_first_workday', enabled: false, label: 'CFETS 首日' },
      ],
      channels: {
        email: { enabled: true, config: { to: 'founder@newbiz.example.com' } },
      },
    }
  );
  assert.equal(rerun.status, 200);
  assert.ok((rerun.json?.archivedHistoryCount as number) > 10);

  // Verify stats occurrences for 2027 were pruned and webhook channel was NOT wiped
  const cal2027 = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar?month=2027-01&today=2026-12-10`,
    token
  );
  const occs2027 = cal2027.json!.occurrences as Array<{ ruleCode: string }>;
  assert.equal(occs2027.some((o) => o.ruleCode === 'stats_monthly_trade'), false);

  const notifAfter = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/notifications/settings`,
    token
  );
  const chAfter = notifAfter.json!.channels as Record<string, { enabled: boolean; config: Record<string, string> }>;
  assert.equal(chAfter.webhook.enabled, true);
  assert.ok(chAfter.webhook.config.webhookUrl.includes('key=demo'));

  // Even with mark_filed historical records, todos has zero 2026-01..11 pending items
  const todosAfter = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/todos?today=2026-12-10`,
    token
  );
  const upcomingAfter = todosAfter.json!.upcomingDeadlines as Array<{ periodKey: string }>;
  assert.ok(upcomingAfter.every((u) => u.periodKey >= '2026-12'));
});

test('todos badge excludes auto-FX benchmarks, deduplicates review+urgent, and auto-archives past recurring/FX periods', async () => {
  const mockFxFetcher: FxHttpFetcher = async (url) => {
    if (url.includes('chinamoney.com.cn')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: { searchlist: ['USD/CNY', 'EUR/CNY', '100JPY/CNY'] },
          records: [{ date: '2026-12-10', values: ['7.1200', '7.6100', '4.6800'] }],
        }),
        text: async () => '',
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    }
    return {
      ok: false,
      status: 404,
      json: async () => ({}),
      text: async () => '',
      arrayBuffer: async () => new ArrayBuffer(0),
    };
  };

  const { db, app } = setup({ fxFetcher: mockFxFetcher, autoSyncFx: false });
  const wangLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'wang@trade-demo.example.com',
    password: 'demo123456',
  });
  assert.equal(wangLogin.status, 200);
  const token = wangLogin.json!.token as string;
  const wsId = (wangLogin.json!.workspaces as Array<{ id: string }>)[0].id;

  // 1) Baseline demo workspace on 2026-12-10: only tj_monthly_tax (preparer_checked, 3 workdays left)
  //    must NOT be double-counted across pendingReviews + urgentUpcoming -> badgeCount === 1
  const todosBase = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/todos?today=2026-12-10`,
    token
  );
  assert.equal(todosBase.status, 200);
  assert.equal((todosBase.json!.pendingReviews as unknown[]).length, 1);
  assert.equal(todosBase.json?.badgeCount, 1);

  // 2) Enable all 4 official FX benchmarks -> past months auto-archived, future system FX excluded from todos badge
  const fxUpdate = await jsonReq(app, 'PATCH', `/api/workspaces/${wsId}`, token, {
    fxBenchmarks: [
      { code: 'cfets_first_workday', enabled: true, label: 'CFETS 首日' },
      { code: 'cfets_first_calendar_day', enabled: true, label: 'CFETS 1日' },
      { code: 'customs_third_wednesday', enabled: true, label: '海关第3周三' },
      { code: 'safe_month_end_usd', enabled: true, label: '外管月末率' },
    ],
  });
  assert.equal(fxUpdate.status, 200);

  const pastOpenFx = db
    .prepare(
      `SELECT COUNT(*) as c FROM item_occurrences
       WHERE workspace_id = ? AND category = 'fx_rebate' AND deadline_date < '2026-12-10' AND status = 'pending'`
    )
    .get(wsId) as { c: number };
  assert.equal(pastOpenFx.c, 0, 'Past generated FX benchmark dates should be auto-archived');

  // 3) Create a 2026 quarterly recurring stats rule -> past 2026 quarters auto-archived, no overdue flood
  const recRes = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/rules/recurring`, token, {
    year: 2026,
    title: '季度统计测试',
    frequency: 'quarterly',
    windowStartDay: 1,
    deadlineDay: 10,
  });
  assert.equal(recRes.status, 201);

  const pastOpenStats = db
    .prepare(
      `SELECT COUNT(*) as c FROM item_occurrences
       WHERE workspace_id = ? AND title = '季度统计测试' AND deadline_date < '2026-12-10' AND status = 'pending'`
    )
    .get(wsId) as { c: number };
  assert.equal(pastOpenStats.c, 0, 'Past recurring stats periods should be auto-archived');

  const todosAfterRules = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/todos?today=2026-12-10`,
    token
  );
  assert.equal(todosAfterRules.status, 200);
  const upcomingAfterRules = todosAfterRules.json!.upcomingDeadlines as Array<{
    ruleCode: string;
    periodKey: string;
  }>;
  assert.ok(
    !upcomingAfterRules.some((u) => u.ruleCode.startsWith('fx_')),
    'System auto-FX benchmarks must not pollute todos upcomingDeadlines'
  );
  assert.equal(todosAfterRules.json?.badgeCount, 1);

  // 4) Custom user-created fx_rebate item DOES appear in todos & increments badgeCount,
  //    and is NOT auto-archived by background FX benchmark sync
  const customFxCreate = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/occurrences`, token, {
    category: 'fx_rebate',
    title: '手工结售汇核销',
    startDate: '2026-12-10',
    deadlineDate: '2026-12-10',
  });
  assert.equal(customFxCreate.status, 201);
  const customFxId = customFxCreate.json!.id as string;

  const todosWithManualFx = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/todos?today=2026-12-10`,
    token
  );
  assert.equal(todosWithManualFx.json?.badgeCount, 2);

  // 5) System auto-FX benchmark occurrence on due date IS auto-archived when official rates sync
  const decFirst = db
    .prepare(
      `SELECT id FROM item_occurrences
       WHERE workspace_id = ? AND period_key = '2026-12' AND rule_code = 'fx_cfets_first_calendar_day' LIMIT 1`
    )
    .get(wsId) as { id: string };
  db.prepare(
    `UPDATE item_occurrences SET status = 'pending', deadline_date = '2026-12-10', fx_rates_json = '' WHERE id = ?`
  ).run(decFirst.id);

  const fetchFxRes = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/occurrences/${decFirst.id}/fetch-fx`,
    token
  );
  assert.equal(fetchFxRes.status, 200);
  const decFirstAfter = db
    .prepare('SELECT status FROM item_occurrences WHERE id = ?')
    .get(decFirst.id) as { status: string };
  assert.equal(decFirstAfter.status, 'filed', 'System FX benchmark row should auto-archive once official rate is fetched');

  const customFxAfter = db
    .prepare('SELECT status FROM item_occurrences WHERE id = ?')
    .get(customFxId) as { status: string };
  assert.equal(customFxAfter.status, 'pending', 'Custom user fx_rebate task must remain pending until completed');

  // 6) Batch /fx/sync also auto-archives due pending system FX benchmark rows while leaving custom FX task pending
  const decMonthly = db
    .prepare(
      `SELECT id FROM item_occurrences
       WHERE workspace_id = ? AND period_key = '2026-12' AND rule_code = 'fx_rebate_monthly' LIMIT 1`
    )
    .get(wsId) as { id: string };
  db.prepare(
    `UPDATE item_occurrences SET status = 'pending', deadline_date = '2026-12-10', fx_rates_json = '' WHERE id = ?`
  ).run(decMonthly.id);

  const batchSyncRes = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/fx/sync`, token, {
    month: '2026-12',
    today: '2026-12-10',
    force: true,
  });
  assert.equal(batchSyncRes.status, 200);
  const decMonthlyAfter = db
    .prepare('SELECT status FROM item_occurrences WHERE id = ?')
    .get(decMonthly.id) as { status: string };
  assert.equal(decMonthlyAfter.status, 'filed', 'Batch FX sync should auto-archive system FX benchmark rows');
  const customFxAfterBatch = db
    .prepare('SELECT status FROM item_occurrences WHERE id = ?')
    .get(customFxId) as { status: string };
  assert.equal(customFxAfterBatch.status, 'pending', 'Batch FX sync must not auto-archive custom user fx_rebate tasks');
});

test('release hardening: DEMO_MODE=false empty seed, invite-code gate, rate limits, CORS/headers, no query token, hidden feedback email, and SSRF guard', async () => {
  // 1) Production DB seed skips demo accounts/workspaces while still seeding statutory holidays
  const prodDb = initDatabase(':memory:', { seedDemo: false });
  const holidayCount = (prodDb.prepare('SELECT COUNT(*) as c FROM holidays').get() as { c: number }).c;
  const userCount = (prodDb.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const wsCount = (prodDb.prepare('SELECT COUNT(*) as c FROM workspaces').get() as { c: number }).c;
  assert.ok(holidayCount > 0, 'Production DB should still seed built-in China holidays');
  assert.equal(userCount, 0, 'Production DB must not seed demo users when seedDemo=false');
  assert.equal(wsCount, 0, 'Production DB must not seed demo workspaces when seedDemo=false');

  const mockFeedbackSender: FeedbackEmailSender = async () => ({ ok: true, status: 'sent' });
  const app = createApp(prodDb, {
    demoMode: false,
    inviteCodes: ['TEST-INVITE', 'VIP-EXAMPLE'],
    publicBaseUrl: 'https://cal.example.com:8443',
    feedbackToEmail: 'owner@example.com',
    feedbackSender: mockFeedbackSender,
    loginRateLimitMax: 2,
    registerRateLimitMax: 3,
  });

  // 2) Public runtime config + security headers + restricted CORS
  const cfgRes = await app.request('/api/config', {
    headers: { Origin: 'https://cal.example.com:8443' },
  });
  assert.equal(cfgRes.status, 200);
  assert.equal(cfgRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(cfgRes.headers.get('x-frame-options'), 'DENY');
  assert.equal(cfgRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.ok(cfgRes.headers.get('strict-transport-security')?.includes('max-age='));
  assert.equal(cfgRes.headers.get('access-control-allow-origin'), 'https://cal.example.com:8443');
  const cfgJson = (await cfgRes.json()) as { demoMode: boolean; registrationMode: string };
  assert.deepEqual(cfgJson, { demoMode: false, registrationMode: 'invite' });

  const evilCorsRes = await app.request('/api/config', {
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(evilCorsRes.headers.get('access-control-allow-origin'), null);

  // 3) Feedback config & sent response must NOT expose plaintext developer email when SMTP is active
  const fbCfg = await jsonReq(app, 'GET', '/api/feedback/config');
  assert.equal(fbCfg.status, 200);
  assert.equal(fbCfg.json?.recipientConfigured, true);
  assert.equal(fbCfg.json?.smtpConfigured, true);
  assert.equal(fbCfg.json?.recipientEmail, '');

  const fbSent = await jsonReq(app, 'POST', '/api/feedback', undefined, {
    category: 'feature',
    subject: '隐藏邮箱测试',
    message: '确认公网配置 SMTP 后不在响应里暴露开发者个人邮箱。',
    contactEmail: 'guest@peer-company.example.com',
  });
  assert.equal(fbSent.status, 201);
  assert.equal(fbSent.json?.deliveryStatus, 'sent');
  assert.equal(fbSent.json?.recipientEmail, '');
  assert.equal(fbSent.json?.mailtoUrl, '');
  assert.ok(!String(fbSent.json?.deliveryMessage).includes('owner@example.com'));

  // 4) Demo quick-switch blocked when demoMode=false
  const demoBlocked = await jsonReq(app, 'POST', '/api/auth/demo-switch', undefined, {
    email: 'lin@trade-demo.example.com',
  });
  assert.equal(demoBlocked.status, 403);

  // 5) Invite-code enforcement & registration rate limit
  const noCode = await jsonReq(app, 'POST', '/api/auth/register', undefined, {
    email: 'boss@peer.example.com',
    password: 'Strong#Pass2026!',
    name: '陈总',
    workspaceName: '同行外贸测试公司',
  });
  assert.equal(noCode.status, 403);
  assert.equal(noCode.json?.errorCode, 'INVALID_INVITE_CODE');

  const wrongCode = await jsonReq(app, 'POST', '/api/auth/register', undefined, {
    email: 'boss@peer.example.com',
    password: 'Strong#Pass2026!',
    name: '陈总',
    inviteCode: 'WRONG-CODE',
  });
  assert.equal(wrongCode.status, 403);

  const okReg = await jsonReq(app, 'POST', '/api/auth/register', undefined, {
    email: 'boss@peer.example.com',
    password: 'Strong#Pass2026!',
    name: '陈总',
    workspaceName: '同行外贸测试公司',
    inviteCode: 'VIP-EXAMPLE',
  });
  assert.equal(okReg.status, 201);
  const adminToken = okReg.json!.token as string;
  const wsId = (okReg.json!.workspaces as Array<{ id: string }>)[0].id;

  // 4th register attempt from same IP hits rate limit (max=3)
  const regRateHit = await jsonReq(app, 'POST', '/api/auth/register', undefined, {
    email: 'other@peer.example.com',
    password: 'Strong#Pass2026!',
    name: '李会计',
    inviteCode: 'VIP-EXAMPLE',
  });
  assert.equal(regRateHit.status, 429);

  // 6) Query-string ?token= auth must be rejected while Authorization Bearer works
  const queryTokenExcel = await app.request(
    `/api/workspaces/${wsId}/export/excel?year=2026&token=${encodeURIComponent(adminToken)}`
  );
  assert.equal(queryTokenExcel.status, 401);

  const bearerExcel = await app.request(`/api/workspaces/${wsId}/export/excel?year=2026`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(bearerExcel.status, 200);

  // 7) Login brute-force rate limit
  const fail1 = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'boss@peer.example.com',
    password: 'WrongPassword1!',
  });
  assert.equal(fail1.status, 401);
  const fail2 = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'boss@peer.example.com',
    password: 'WrongPassword2!',
  });
  assert.equal(fail2.status, 401);
  const fail3 = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'boss@peer.example.com',
    password: 'WrongPassword3!',
  });
  assert.equal(fail3.status, 429);

  // 8) Closed registration mode
  const closedApp = createApp(prodDb, { demoMode: false, allowRegistration: false });
  const closedCfg = await jsonReq(closedApp, 'GET', '/api/config');
  assert.equal(closedCfg.json?.registrationMode, 'closed');
  const closedReg = await jsonReq(closedApp, 'POST', '/api/auth/register', undefined, {
    email: 'blocked@peer.example.com',
    password: 'Strong#Pass2026!',
    name: '赵会计',
  });
  assert.equal(closedReg.status, 403);

  // 9) SSRF URL validation & webhookAdapter enforcement
  for (const dangerousUrl of [
    'http://127.0.0.1:8443/api/health',
    'http://localhost:5000/',
    'http://192.168.1.10:8080/hook',
    'http://10.0.0.1/internal',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]:465/',
    'http://[::ffff:127.0.0.1]/',
    'http://mailplus:465/',
    'file:///etc/passwd',
  ]) {
    const check = await validateOutboundWebhookUrl(dangerousUrl);
    assert.equal(check.ok, false, `Expected SSRF guard to reject ${dangerousUrl}`);
  }

  // DNS-rebinding check: public-looking domain resolving to loopback/RFC1918 must be rejected
  const rebindCheck = await validateOutboundWebhookUrl('https://rebind.evil.test/hook', {
    dnsLookup: async () => [{ address: '127.0.0.1' }],
  });
  assert.equal(rebindCheck.ok, false);

  const publicCheck = await validateOutboundWebhookUrl('https://qyapi.weixin.qq.com/cgi-bin/webhook/send', {
    dnsLookup: async () => [{ address: '93.184.216.34' }],
  });
  assert.equal(publicCheck.ok, true);

  const blockedWebhookOutcome = await webhookAdapter.send(
    { webhookUrl: 'http://127.0.0.1:5000/dsm', vendor: 'wecom' },
    { title: 'test', body: 'test' }
  );
  assert.equal(blockedWebhookOutcome.ok, false);
  assert.equal(blockedWebhookOutcome.status, 'failed');
});

test('admin member password reset (with multi-tenant guardrail), online SQLite backup, and ops CLI reset-password', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fincal-release-test-'));
  const dbFile = path.join(tmpDir, 'compliance.db');
  const backupDir = path.join(tmpDir, 'backups');

  try {
    const db = initDatabase(dbFile, { seedDemo: false });
    const app = createApp(db, { demoMode: false, inviteCodes: ['TEAM-OK'] });

    // Register Workspace A admin
    const regA = await jsonReq(app, 'POST', '/api/auth/register', undefined, {
      email: 'admin-a@company.example.com',
      password: 'AdminA#Pass2026!',
      name: '王主管',
      workspaceName: 'A公司',
      inviteCode: 'TEAM-OK',
    });
    assert.equal(regA.status, 201);
    const adminAToken = regA.json!.token as string;
    const adminAId = (regA.json!.user as { id: string }).id;
    const wsAId = (regA.json!.workspaces as Array<{ id: string }>)[0].id;

    // Add single-workspace member to Workspace A
    const addMem = await jsonReq(app, 'POST', `/api/workspaces/${wsAId}/members`, adminAToken, {
      email: 'prep-a@company.example.com',
      name: '小李',
      role: 'preparer',
    });
    assert.equal(addMem.status, 201);
    const prepId = addMem.json!.id as string;
    const initPass = addMem.json!.initialPassword as string;

    // Login as preparer -> preparer cannot reset anyone's password
    const prepLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
      email: 'prep-a@company.example.com',
      password: initPass,
    });
    assert.equal(prepLogin.status, 200);
    const prepToken = prepLogin.json!.token as string;
    const prepForbidden = await jsonReq(
      app,
      'POST',
      `/api/workspaces/${wsAId}/members/${adminAId}/reset-password`,
      prepToken,
      {}
    );
    assert.equal(prepForbidden.status, 403);

    // Admin cannot use member reset endpoint on self
    const selfReset = await jsonReq(
      app,
      'POST',
      `/api/workspaces/${wsAId}/members/${adminAId}/reset-password`,
      adminAToken,
      {}
    );
    assert.equal(selfReset.status, 400);

    // Admin resets preparer password -> old password fails, new password works, audit logged without plaintext
    const resetRes = await jsonReq(
      app,
      'POST',
      `/api/workspaces/${wsAId}/members/${prepId}/reset-password`,
      adminAToken,
      {}
    );
    assert.equal(resetRes.status, 200);
    const tempPass = resetRes.json!.temporaryPassword as string;
    assert.ok(tempPass.length >= 12);

    const oldLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
      email: 'prep-a@company.example.com',
      password: initPass,
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
      email: 'prep-a@company.example.com',
      password: tempPass,
    });
    assert.equal(newLogin.status, 200);

    const auditRow = db
      .prepare("SELECT action, before_json, after_json, comment FROM audit_logs WHERE workspace_id = ? AND action = 'member_password_reset'")
      .get(wsAId) as { action: string; before_json: string; after_json: string; comment: string } | undefined;
    assert.ok(auditRow, 'Password reset should write an audit_logs entry');
    assert.ok(!auditRow!.after_json.includes(tempPass) && !auditRow!.comment.includes(tempPass));

    // Multi-tenant isolation guardrail: register Workspace B and add prep-a to Workspace B too
    const regB = await jsonReq(app, 'POST', '/api/auth/register', undefined, {
      email: 'admin-b@other.example.com',
      password: 'AdminB#Pass2026!',
      name: '张经理',
      workspaceName: 'B公司',
      inviteCode: 'TEAM-OK',
    });
    const adminBToken = regB.json!.token as string;
    const wsBId = (regB.json!.workspaces as Array<{ id: string }>)[0].id;
    await jsonReq(app, 'POST', `/api/workspaces/${wsBId}/members`, adminBToken, {
      email: 'prep-a@company.example.com',
      name: '小李',
      role: 'reviewer',
    });

    const multiTenantBlocked = await jsonReq(
      app,
      'POST',
      `/api/workspaces/${wsAId}/members/${prepId}/reset-password`,
      adminAToken,
      {}
    );
    assert.equal(multiTenantBlocked.status, 403);

    // Online SQLite backup + retention pruning + /api/health lastBackupAt
    fs.mkdirSync(backupDir, { recursive: true });
    const oldBackupPath = path.join(backupDir, 'compliance-20200101-031500.db');
    fs.writeFileSync(oldBackupPath, 'stale');
    const oldTime = new Date('2020-01-01T00:00:00Z');
    fs.utimesSync(oldBackupPath, oldTime, oldTime);

    const backupRes = await runOnlineDatabaseBackup(db, { backupDir, retentionDays: 30 });
    assert.equal(backupRes.skipped, false);
    assert.ok(backupRes.filePath && fs.existsSync(backupRes.filePath));
    assert.equal(backupRes.prunedCount, 1);
    assert.equal(fs.existsSync(oldBackupPath), false);

    // Verify backup SQLite integrity
    const verifyDb = new Database(backupRes.filePath!, { readonly: true });
    const integrity = verifyDb.pragma('integrity_check', { simple: true });
    verifyDb.close();
    assert.equal(integrity, 'ok');

    const healthRes = await jsonReq(app, 'GET', '/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.json?.lastBackupAt, backupRes.backedUpAt);

    // Close DB cleanly before testing compiled CLI ops password reset script
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.close();

    const cliPath = path.resolve(process.cwd(), 'dist/cli-reset-password.js');
    const cliOut = execFileSync(process.execPath, [cliPath, 'admin-a@company.example.com', 'CliReset#2026!'], {
      env: { ...process.env, DB_PATH: dbFile },
      encoding: 'utf8',
    });
    assert.ok(cliOut.includes('密码已重置成功'));

    // Reopen DB and verify admin-a can log in with CLI-reset password
    const reopened = initDatabase(dbFile, { seedDemo: false });
    const reopenedApp = createApp(reopened, { demoMode: false });
    const cliLogin = await jsonReq(reopenedApp, 'POST', '/api/auth/login', undefined, {
      email: 'admin-a@company.example.com',
      password: 'CliReset#2026!',
    });
    assert.equal(cliLogin.status, 200);
    reopened.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('per-event exact_date & 15-minute reminders work across POST/PATCH validation, reminder sweep, .ics VALARM, audit logs, and global preset preservation', async () => {
  const { db, app } = setup();

  const linLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'lin@trade-demo.example.com',
    password: 'demo123456',
  });
  assert.equal(linLogin.status, 200);
  const linToken = linLogin.json!.token as string;
  const linIcsToken = (linLogin.json!.user as { icsToken: string }).icsToken;
  const wsId = (linLogin.json!.workspaces as Array<{ id: string }>)[0].id;

  const wangLogin = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'wang@trade-demo.example.com',
    password: 'demo123456',
  });
  assert.equal(wangLogin.status, 200);
  const wangToken = wangLogin.json!.token as string;

  // 1) POST rejects non-15-min times, invalid calendar dates, empty reminders, and duplicate slots with HTTP 400
  const postNonQuarter = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/occurrences`, linToken, {
    category: 'tax',
    title: '非15分钟校验测试',
    deadlineDate: '2026-12-25',
    reminders: [{ type: 'exact_date', date: '2026-12-24', offset: 0, time: '09:07', level: 'warning' }],
  });
  assert.equal(postNonQuarter.status, 400);

  const postBadDate = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/occurrences`, linToken, {
    category: 'tax',
    title: '非法日期校验测试',
    deadlineDate: '2026-12-25',
    reminders: [{ type: 'exact_date', date: '2026-02-30', offset: 0, time: '09:15', level: 'warning' }],
  });
  assert.equal(postBadDate.status, 400);

  const postEmptyReminders = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/occurrences`, linToken, {
    category: 'note',
    title: '空提醒数组校验测试',
    deadlineDate: '2026-12-25',
    reminders: [],
  });
  assert.equal(postEmptyReminders.status, 400);

  // 2) Create an occurrence with custom exact_date 15-min reminders via POST /occurrences
  const createRes = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/occurrences`, linToken, {
    category: 'other',
    title: '年末银行账户对账与询证函确认',
    startDate: '2026-12-23',
    deadlineDate: '2026-12-26',
    notifyEnabled: true,
    notifyChannels: ['ics', 'email'],
    reminders: [
      {
        type: 'exact_date',
        date: '2026-12-24',
        offset: 0,
        time: '10:30',
        level: 'info',
        label: '首次查收银行对账单',
      },
    ],
  });
  assert.equal(createRes.status, 201);
  const occId = createRes.json!.id as string;

  // 3) PATCH rejects invalid reminder payloads with HTTP 400
  const patchNonQuarter = await jsonReq(
    app,
    'PATCH',
    `/api/workspaces/${wsId}/occurrences/${occId}`,
    linToken,
    {
      reminders: [{ type: 'exact_date', date: '2026-12-24', offset: 0, time: '14:20', level: 'warning' }],
    }
  );
  assert.equal(patchNonQuarter.status, 400);

  const patchEmpty = await jsonReq(
    app,
    'PATCH',
    `/api/workspaces/${wsId}/occurrences/${occId}`,
    linToken,
    { reminders: [] }
  );
  assert.equal(patchEmpty.status, 400);

  const patchDupe = await jsonReq(
    app,
    'PATCH',
    `/api/workspaces/${wsId}/occurrences/${occId}`,
    linToken,
    {
      reminders: [
        { type: 'exact_date', date: '2026-12-24', offset: 0, time: '14:15', level: 'warning' },
        { type: 'exact_date', date: '2026-12-24', offset: 0, time: '14:15', level: 'urgent' },
      ],
    }
  );
  assert.equal(patchDupe.status, 400);

  // 4) PATCH adjusts the occurrence's reminders to 14:15 and 16:45 on 2026-12-24
  const patchOk = await jsonReq(
    app,
    'PATCH',
    `/api/workspaces/${wsId}/occurrences/${occId}`,
    linToken,
    {
      reminders: [
        {
          type: 'exact_date',
          date: '2026-12-24',
          offset: 0,
          time: '14:15',
          level: 'warning',
          label: '下午 14:15 核对回单',
        },
        {
          type: 'exact_date',
          date: '2026-12-24',
          offset: 0,
          time: '16:45',
          level: 'urgent',
          label: '下午 16:45 关账前催办',
        },
      ],
    }
  );
  assert.equal(patchOk.status, 200);

  // Verify audit log recorded the reminder schedule update
  const auditRes = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/occurrences/${occId}/audit`,
    linToken
  );
  assert.equal(auditRes.status, 200);
  const auditLogs = auditRes.json!.logs as Array<{ action: string; comment: string }>;
  assert.ok(
    auditLogs.some((l) => l.action === 'updated' && l.comment.includes('更新事项提醒时间')),
    'Audit log should record per-occurrence reminder schedule update'
  );

  // Verify .ics feed emits exact UTC VALARM timestamps for 14:15+08:00 (061500Z) and 16:45+08:00 (084500Z)
  const icsResp = await app.request(`/api/ics/${linIcsToken}.ics`);
  assert.equal(icsResp.status, 200);
  const icsUnfolded = (await icsResp.text()).replace(/\r\n /g, '');
  const vevent = icsUnfolded
    .split('BEGIN:VEVENT')
    .find((chunk) => chunk.includes(`UID:${occId}@`))!;
  assert.ok(vevent, 'Custom occurrence VEVENT must exist in .ics feed');
  assert.ok(
    vevent.includes('TRIGGER;VALUE=DATE-TIME:20261224T061500Z'),
    '14:15 Asia/Shanghai must map to 061500Z UTC VALARM'
  );
  assert.ok(
    vevent.includes('TRIGGER;VALUE=DATE-TIME:20261224T084500Z'),
    '16:45 Asia/Shanghai must map to 084500Z UTC VALARM'
  );

  // Verify runReminderSweep dispatch timing and deduplication
  const getEmailLogs = () =>
    db
      .prepare('SELECT trigger_key, channel FROM notification_logs WHERE occurrence_id = ? ORDER BY sent_at ASC, rowid ASC')
      .all(occId) as Array<{ trigger_key: string; channel: string }>;

  // Before 14:15 -> does NOT fire
  await runReminderSweep(db, new Date('2026-12-24T14:14:00+08:00'));
  assert.equal(getEmailLogs().length, 0);

  // At 14:15 -> fires first reminder
  await runReminderSweep(db, new Date('2026-12-24T14:15:00+08:00'));
  assert.equal(getEmailLogs().length, 1);
  assert.ok(getEmailLogs()[0].trigger_key.startsWith(`${occId}:exact_date:2026-12-24:14:15:email:`));

  // At 14:16 -> does NOT duplicate 14:15 and does NOT fire 16:45 early
  await runReminderSweep(db, new Date('2026-12-24T14:16:00+08:00'));
  assert.equal(getEmailLogs().length, 1);

  // At 16:45 -> fires second reminder
  await runReminderSweep(db, new Date('2026-12-24T16:45:00+08:00'));
  assert.equal(getEmailLogs().length, 2);
  assert.ok(getEmailLogs()[1].trigger_key.startsWith(`${occId}:exact_date:2026-12-24:16:45:email:`));

  // Reschedule via PATCH to 2026-12-25 15:30 and verify it fires at 15:30 (not before)
  const rescheduleRes = await jsonReq(
    app,
    'PATCH',
    `/api/workspaces/${wsId}/occurrences/${occId}`,
    linToken,
    {
      reminders: [
        {
          type: 'exact_date',
          date: '2026-12-25',
          offset: 0,
          time: '15:30',
          level: 'urgent',
          label: '次日 15:30 补确认',
        },
      ],
    }
  );
  assert.equal(rescheduleRes.status, 200);

  await runReminderSweep(db, new Date('2026-12-25T15:29:00+08:00'));
  assert.equal(getEmailLogs().length, 2);

  await runReminderSweep(db, new Date('2026-12-25T15:30:00+08:00'));
  assert.equal(getEmailLogs().length, 3);
  assert.ok(getEmailLogs()[2].trigger_key.startsWith(`${occId}:exact_date:2026-12-25:15:30:email:`));

  // 5) Global reminder preset endpoint skips occurrences with exact_date custom reminders
  const presetRes = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/reminders/preset`,
    wangToken,
    { preset: 'compact', baseTime: '10:00' }
  );
  assert.equal(presetRes.status, 200);
  assert.ok((presetRes.json!.updatedCount as number) > 0);
  assert.equal(presetRes.json!.skippedCustomCount, 1);

  const rowAfterPreset = db
    .prepare('SELECT reminders_json FROM item_occurrences WHERE id = ?')
    .get(occId) as { reminders_json: string };
  const rulesAfterPreset = JSON.parse(rowAfterPreset.reminders_json) as Array<{
    type: string;
    date?: string;
    time: string;
  }>;
  assert.equal(rulesAfterPreset.length, 1);
  assert.equal(rulesAfterPreset[0].type, 'exact_date');
  assert.equal(rulesAfterPreset[0].date, '2026-12-25');
  assert.equal(rulesAfterPreset[0].time, '15:30');

  // 6) Change-request approval for reminder_preset_update ALSO skips custom exact_date occurrences
  const crSubmit = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/change-requests`,
    linToken,
    {
      changeType: 'reminder_preset_update',
      title: '申请切换全局提醒策略为常规 4 次',
      summary: '基准时刻 09:30',
      payload: { preset: 'standard', baseTime: '09:30' },
    }
  );
  assert.equal(crSubmit.status, 201);
  const crId = crSubmit.json!.id as string;

  const crApprove = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/change-requests/${crId}/review`,
    wangToken,
    { decision: 'approve' }
  );
  assert.equal(crApprove.status, 200);
  assert.match(String(crApprove.json!.applySummary || ''), /保留 1 条单独自定义提醒事项/);

  const rowAfterCr = db
    .prepare('SELECT reminders_json FROM item_occurrences WHERE id = ?')
    .get(occId) as { reminders_json: string };
  const rulesAfterCr = JSON.parse(rowAfterCr.reminders_json) as Array<{
    type: string;
    date?: string;
    time: string;
  }>;
  assert.equal(rulesAfterCr.length, 1);
  assert.equal(rulesAfterCr[0].type, 'exact_date');
  assert.equal(rulesAfterCr[0].time, '15:30');
});

test('manual override lock protects edited/imported occurrences and custom rules from auto-refresh overwrite', async () => {
  // Build mock official 2027 Tianjin tax HTML with specific official deadlines
  const official2027Html = Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    const endDay = m === 4 ? 21 : m === 5 ? 24 : 15;
    return `
      <h3>2027年${m}月征期日历</h3>
      <table>
        <tr><td>征收项目</td><td>按月申报增值税/个税</td><td>申报期起</td><td>${m}月1日</td><td>申报期止</td><td>${m}月${endDay}日</td></tr>
        ${[1, 4, 7, 10].includes(m) ? `<tr><td>征收项目</td><td>按季申报企业所得税</td><td>申报期起</td><td>${m}月1日</td><td>申报期止</td><td>${m}月${endDay}日</td></tr>` : ''}
      </table>
    `;
  }).join('\n');

  const mockTaxFetcher = async () => ({
    ok: true,
    status: 200,
    text: async () => official2027Html,
  });

  const mockHolidayFetcher = async (url: string) => {
    const year = url.includes('2027') ? 2027 : 2026;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        year,
        papers: ['https://www.gov.cn/zhengce/content/mock.htm'],
        days:
          year === 2027
            ? [
                { name: '元旦', date: '2027-01-01', isOffDay: true },
                { name: '临时长假测试', date: '2027-03-15', isOffDay: true },
                { name: '临时长假测试', date: '2027-03-16', isOffDay: true },
              ]
            : [{ name: '元旦', date: '2026-01-01', isOffDay: true }],
      }),
    };
  };

  const { db, app } = setup({
    taxCalendarFetcher: mockTaxFetcher,
    holidayFetcher: mockHolidayFetcher,
  });

  const login = await jsonReq(app, 'POST', '/api/auth/login', undefined, {
    email: 'wang@trade-demo.example.com',
    password: 'demo123456',
  });
  assert.equal(login.status, 200);
  const token = login.json!.token as string;
  const wsId = (login.json!.workspaces as Array<{ id: string }>)[0].id;

  // 1) Manually adjust 2027-05 monthly tax deadline (simulating emergency tax bureau extension to 2027-05-28)
  const calMay = await jsonReq(app, 'GET', `/api/workspaces/${wsId}/calendar?month=2027-05`, token);
  const mayTax = (
    calMay.json!.occurrences as Array<{ id: string; ruleCode: string; deadlineDate: string }>
  ).find((o) => o.ruleCode === 'tj_monthly_tax')!;
  assert.ok(mayTax);

  const editMay = await jsonReq(
    app,
    'PATCH',
    `/api/workspaces/${wsId}/occurrences/${mayTax.id}`,
    token,
    {
      deadlineDate: '2027-05-28',
      manualOverrideReason: '税务局紧急系统维护延期通告',
    }
  );
  assert.equal(editMay.status, 200);

  // Verify calendar exposes manualOverride lock fields
  const calMayLocked = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar?month=2027-05`,
    token
  );
  const mayTaxLocked = (
    calMayLocked.json!.occurrences as Array<{
      id: string;
      deadlineDate: string;
      manualOverride: boolean;
      manualOverrideReason: string;
      manualOverrideBy: string;
      officialDeadlineDate: string;
    }>
  ).find((o) => o.id === mayTax.id)!;
  assert.equal(mayTaxLocked.deadlineDate, '2027-05-28');
  assert.equal(mayTaxLocked.manualOverride, true);
  assert.equal(mayTaxLocked.manualOverrideReason, '税务局紧急系统维护延期通告');
  assert.equal(mayTaxLocked.manualOverrideBy, '王经理');

  // 2) Run full auto-sync (holidays + official tax HTML 2027-05-24) -> MUST NOT overwrite 2027-05-28!
  const syncRun = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/calendar-sync/run`,
    token,
    { target: 'all', force: true, today: '2026-12-10' }
  );
  assert.equal(syncRun.status, 200);
  assert.ok(
    (syncRun.json!.taxSkippedManualOccurrences as number) >= 1,
    'Auto-sync should report skipped manually locked tax occurrences'
  );

  const calMayAfterSync = await jsonReq(
    app,
    'GET',
    `/api/workspaces/${wsId}/calendar?month=2027-05`,
    token
  );
  const mayTaxAfterSync = (
    calMayAfterSync.json!.occurrences as Array<{
      id: string;
      deadlineDate: string;
      manualOverride: boolean;
      officialDeadlineDate: string;
    }>
  ).find((o) => o.id === mayTax.id)!;
  assert.equal(
    mayTaxAfterSync.deadlineDate,
    '2027-05-28',
    'Manually locked deadline must survive official tax auto-sync'
  );
  assert.equal(mayTaxAfterSync.manualOverride, true);
  assert.equal(
    mayTaxAfterSync.officialDeadlineDate,
    '2027-05-24',
    'Should record differing official deadline for user comparison'
  );

  // 3) Adopt official deadline on 2027-05 -> updates deadline to 2027-05-24 and clears lock
  const adoptRes = await jsonReq(
    app,
    'PATCH',
    `/api/workspaces/${wsId}/occurrences/${mayTax.id}`,
    token,
    { adoptOfficialDeadline: true }
  );
  assert.equal(adoptRes.status, 200);
  const mayRowAdopted = db
    .prepare('SELECT deadline_date, manual_override, official_deadline_date FROM item_occurrences WHERE id = ?')
    .get(mayTax.id) as {
    deadline_date: string;
    manual_override: number;
    official_deadline_date: string;
  };
  assert.equal(mayRowAdopted.deadline_date, '2027-05-24');
  assert.equal(mayRowAdopted.manual_override, 0);
  assert.equal(mayRowAdopted.official_deadline_date, '');

  // 4) Also verify holiday recalculation never overwrites a manually locked 2027-03 tax occurrence
  const calMar = await jsonReq(app, 'GET', `/api/workspaces/${wsId}/calendar?month=2027-03`, token);
  const marTax = (
    calMar.json!.occurrences as Array<{ id: string; ruleCode: string }>
  ).find((o) => o.ruleCode === 'tj_monthly_tax')!;
  await jsonReq(app, 'PATCH', `/api/workspaces/${wsId}/occurrences/${marTax.id}`, token, {
    deadlineDate: '2027-03-25',
    manualOverrideReason: '地方临时延期',
  });
  // Demote 2027 pack temporarily to draft so holiday recalculation runs on tax items
  db.prepare("UPDATE rule_packs SET status = 'draft_predicted' WHERE workspace_id = ? AND year = 2027").run(
    wsId
  );
  const holSync = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/holidays/sync`, token, {
    year: 2027,
    recalculatePending: true,
  });
  assert.equal(holSync.status, 200);
  assert.ok((holSync.json!.skippedManualCount as number) >= 1);
  const marRowAfterHol = db
    .prepare('SELECT deadline_date, manual_override FROM item_occurrences WHERE id = ?')
    .get(marTax.id) as { deadline_date: string; manual_override: number };
  assert.equal(marRowAfterHol.deadline_date, '2027-03-25');
  assert.equal(marRowAfterHol.manual_override, 1);

  // 5) Notice import updates BOTH monthly and quarterly tax for 2027-04 AND locks both against auto-sync
  const impRes = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/import/apply`, token, {
    updateExistingTax: true,
    entries: [
      {
        periodKey: '2027-04',
        category: 'tax',
        title: '4月紧急延期公告',
        startDate: '2027-04-01',
        deadlineDate: '2027-04-28',
        description: '省税务局临时延期至4月28日',
      },
    ],
  });
  assert.equal(impRes.status, 200);
  assert.equal(impRes.json!.updated, 2, 'Notice import must update both monthly and quarterly tax rows');

  // Re-run official tax sync (official 2027-04 is 2027-04-21) -> both 2027-04 rows stay at 2027-04-28!
  const syncAfterImport = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/calendar-sync/run`,
    token,
    { target: 'tax_calendar', force: true, today: '2026-12-10' }
  );
  assert.equal(syncAfterImport.status, 200);
  const aprRows = db
    .prepare(
      `SELECT rule_code, deadline_date, manual_override, official_deadline_date
       FROM item_occurrences
       WHERE workspace_id = ? AND period_key = '2027-04' AND rule_code IN ('tj_monthly_tax', 'tj_quarterly_tax')`
    )
    .all(wsId) as Array<{
    rule_code: string;
    deadline_date: string;
    manual_override: number;
    official_deadline_date: string;
  }>;
  assert.equal(aprRows.length, 2);
  for (const r of aprRows) {
    assert.equal(r.deadline_date, '2027-04-28');
    assert.equal(r.manual_override, 1);
    assert.equal(r.official_deadline_date, '2027-04-21');
  }

  // 6) Custom recurring rule CRUD: create non-stats rule, lock one period, edit rule, verify locked period preserved, then delete
  const createRule = await jsonReq(app, 'POST', `/api/workspaces/${wsId}/rules/recurring`, token, {
    year: 2027,
    category: 'tax',
    title: '地方工会经费季报',
    frequency: 'quarterly',
    windowStartDay: 1,
    deadlineDay: 15,
    rolloverPolicy: 'next_workday',
  });
  assert.equal(createRule.status, 201);
  assert.equal(createRule.json!.generatedCount, 4);
  const ruleItemId = createRule.json!.itemId as string;

  const packsRes = await jsonReq(app, 'GET', `/api/workspaces/${wsId}/rule-packs`, token);
  const createdRuleRow = (
    packsRes.json!.recurringRules as Array<{
      id: string;
      category: string;
      manualOverride: boolean;
      ruleCode: string;
    }>
  ).find((r) => r.id === ruleItemId)!;
  assert.equal(createdRuleRow.category, 'tax');
  assert.equal(createdRuleRow.manualOverride, true);

  // Individually lock Q1 (2027-01) occurrence of this custom rule
  const q1Row = db
    .prepare(
      `SELECT id FROM item_occurrences WHERE workspace_id = ? AND rule_code = ? AND period_key = '2027-01' LIMIT 1`
    )
    .get(wsId, createdRuleRow.ruleCode) as { id: string };
  await jsonReq(app, 'PATCH', `/api/workspaces/${wsId}/occurrences/${q1Row.id}`, token, {
    deadlineDate: '2027-01-29',
    manualOverrideReason: '首季特殊延期',
  });

  // Update the recurring rule deadlineDay from 15 -> 20
  const updRule = await jsonReq(
    app,
    'PATCH',
    `/api/workspaces/${wsId}/rules/recurring/${ruleItemId}`,
    token,
    {
      year: 2027,
      category: 'tax',
      title: '地方工会经费季报（新口径）',
      frequency: 'quarterly',
      windowStartDay: 1,
      deadlineDay: 20,
      rolloverPolicy: 'next_workday',
    }
  );
  assert.equal(updRule.status, 200);
  assert.equal(updRule.json!.skippedManualCount, 1);
  assert.equal(updRule.json!.updatedCount, 3);

  const q1AfterUpd = db
    .prepare('SELECT deadline_date, title FROM item_occurrences WHERE id = ?')
    .get(q1Row.id) as { deadline_date: string; title: string };
  assert.equal(q1AfterUpd.deadline_date, '2027-01-29', 'Individually locked period must not be overwritten by rule edit');

  // Delete the recurring rule -> removes 3 unlocked pending periods, preserves locked Q1!
  const delRule = await jsonReq(
    app,
    'DELETE',
    `/api/workspaces/${wsId}/rules/recurring/${ruleItemId}`,
    token
  );
  assert.equal(delRule.status, 200);
  assert.equal(delRule.json!.removedPending, 3);
  const remainingCustom = db
    .prepare('SELECT id FROM item_occurrences WHERE workspace_id = ? AND rule_code = ?')
    .all(wsId, createdRuleRow.ruleCode);
  assert.equal(remainingCustom.length, 1);
});

test('global 9-country onboarding and runtime country switching preserve filed/locked history', async () => {
  const db = initDatabase(':memory:', { seedDemo: false });
  const app = createApp(db, { autoSyncFx: false });

  // 1) /api/regions returns all 9 country groups and 21 region profiles
  const regRes = await jsonReq(app, 'GET', '/api/regions');
  assert.equal(regRes.status, 200);
  const countries = regRes.json!.countries as Array<{ countryCode: string }>;
  const regions = regRes.json!.regions as Array<{ code: string }>;
  assert.equal(countries.length, 9);
  assert.ok(regions.length >= 21);
  assert.ok(regions.some((r) => r.code === 'US-FED'));
  assert.ok(regions.some((r) => r.code === 'GB-UK'));
  assert.ok(regions.some((r) => r.code === 'JP-NAT'));

  // 2) Register new user & complete onboarding for United States (US-FED)
  const regUser = await jsonReq(app, 'POST', '/api/auth/register', undefined, {
    email: 'global-founder@example.com',
    password: 'StrongPassword!2026',
    name: 'Global Founder',
    workspaceName: 'US Ops',
  });
  assert.equal(regUser.status, 201);
  const token = regUser.json!.token as string;
  const wsId = (regUser.json!.workspaces as Array<{ id: string }>)[0].id;

  const onboardUs = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/onboarding/complete`,
    token,
    {
      workspaceName: 'US Ops',
      regionCode: 'US-FED',
      allowSoloMode: true,
      startMonth: '2026-01',
      pastPeriodHandling: 'keep_pending',
      includeSocialSecurity: true,
      includePropertyTax: false,
      includeDisabilityFund: false,
      includeStats: false,
      includeFx: false,
    }
  );
  assert.equal(onboardUs.status, 200);
  assert.ok((onboardUs.json!.generatedCount as number) >= 20);

  const usOccs = db
    .prepare(`SELECT id, rule_code, status FROM item_occurrences WHERE workspace_id = ?`)
    .all(wsId) as Array<{ id: string; rule_code: string; status: string }>;
  assert.ok(usOccs.some((o) => o.rule_code === 'global_us_form941_quarterly'));
  assert.ok(usOccs.some((o) => o.rule_code === 'global_us_ccorp_individual'));

  // Mark one US occurrence as filed, and lock another with manual_override=1
  const toFile = usOccs.find((o) => o.rule_code === 'global_us_w2_1099')!;
  const toLock = usOccs.find((o) => o.rule_code === 'global_us_ccorp_individual')!;
  await jsonReq(app, 'POST', `/api/workspaces/${wsId}/occurrences/${toFile.id}/transition`, token, {
    action: 'quick_complete',
    receiptNo: 'IRS-W2-2026',
  });
  await jsonReq(app, 'PATCH', `/api/workspaces/${wsId}/occurrences/${toLock.id}`, token, {
    deadlineDate: '2026-10-15',
    manualOverrideReason: 'Filed Form 7004 extension',
  });

  // 3) Switch country from US -> UK via PATCH /api/workspaces/:wsId with syncRegionPack: true
  const switchUk = await jsonReq(app, 'PATCH', `/api/workspaces/${wsId}`, token, {
    regionCode: 'GB-UK',
    syncRegionPack: true,
  });
  assert.equal(switchUk.status, 200);
  assert.equal(switchUk.json!.regionCode, 'GB-UK');
  assert.ok((switchUk.json!.regionPackGeneratedCount as number) >= 15);

  const afterUk = db
    .prepare(`SELECT id, rule_code, status, manual_override FROM item_occurrences WHERE workspace_id = ?`)
    .all(wsId) as Array<{ id: string; rule_code: string; status: string; manual_override: number }>;
  assert.ok(afterUk.some((o) => o.rule_code === 'global_gb_vat_quarterly'), 'UK VAT rules generated');
  assert.ok(afterUk.some((o) => o.id === toFile.id && o.status === 'filed'), 'Filed US record preserved');
  assert.ok(afterUk.some((o) => o.id === toLock.id && o.manual_override === 1), 'Locked US record preserved');
  assert.equal(
    afterUk.some((o) => o.rule_code === 'global_us_payroll_monthly' && o.status === 'pending' && o.manual_override === 0),
    false,
    'Old pending unlocked US rules cleanly removed'
  );

  // 4) Switch country from UK -> Japan via POST /api/workspaces/:wsId/rule-packs/install
  const switchJp = await jsonReq(
    app,
    'POST',
    `/api/workspaces/${wsId}/rule-packs/install`,
    token,
    { regionCode: 'JP-NAT' }
  );
  assert.equal(switchJp.status, 200);
  assert.equal(switchJp.json!.regionCode, 'JP-NAT');
  const afterJp = db
    .prepare(`SELECT rule_code, status FROM item_occurrences WHERE workspace_id = ?`)
    .all(wsId) as Array<{ rule_code: string; status: string }>;
  assert.ok(afterJp.some((o) => o.rule_code === 'global_jp_kakutei_shinkoku'));
  assert.equal(
    afterJp.some((o) => o.rule_code === 'global_gb_vat_quarterly' && o.status === 'pending'),
    false
  );
});
