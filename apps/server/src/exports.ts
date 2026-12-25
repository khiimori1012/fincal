import ExcelJS from 'exceljs';
import type { DB } from './db.js';

interface ExportOccurrenceRow {
  id: string;
  period_key: string;
  category: string;
  title: string;
  start_date: string;
  deadline_date: string;
  require_dual_review: number;
  status: string;
  preparer_name: string | null;
  preparer_checked_at: string;
  reviewer_name: string | null;
  reviewer_approved_at: string;
  filed_at: string;
  receipt_no: string;
  fx_rates_json: string;
  note: string;
}

interface ExportAuditRow {
  id: string;
  occurrence_id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  before_json: string;
  after_json: string;
  comment: string;
  created_at: string;
}

const CAT_LABELS: Record<string, string> = {
  tax: '税务申报',
  invoice: '发票管理',
  social_security: '社保公积金',
  treasury: '资金/发薪',
  closing: '结账/年报',
  stats: '统计申报',
  fx_rebate: '外汇/退税',
  other: '其他待办',
  note: '日常备注',
};

const STATUS_LABELS: Record<string, string> = {
  pending: '待经办核对',
  preparer_checked: '待复核确认',
  reviewer_approved: '复核通过·待申报',
  filed: '已申报归档',
  voided: '已作废（留痕）',
};

const ACTION_LABELS: Record<string, string> = {
  created: '新增事项',
  updated: '编辑事项',
  deleted: '物理删除事项',
  void: '作废事项',
  reopen: '重新打开事项',
  preparer_check: '经办核对提交',
  reviewer_approve: '复核确认放行',
  reviewer_reject: '复核退回修改',
  mark_filed: '申报归档',
  quick_complete: '一键办结归档',
  fx_rate_updated: '更新汇率',
  fx_rate_fetched: '同步官方汇率',
  fx_rate_auto_synced: '自动同步汇率',
  tax_calendar_auto_synced: '自动同步税务征期',
  calendar_sync_config_updated: '更新日历同步策略',
  manual_update_reminder_created: '自动设置手动更新提醒',
  manual_update_reminder_resolved: '自动办结手动更新提醒',
  workspace_update: '更新空间配置',
  onboarding_completed: '完成空间初始化',
  rule_pack_verified: '核验官方规则包',
  city_pack_installed: '安装城市规则包',
  holidays_synced: '同步法定节假日',
  reminder_preset_updated: '更新全局提醒策略',
  recurring_rule_created: '新增周期规则',
  notice_imported: '批量导入公告',
  change_request_submitted: '提交变更申请',
  change_request_approved: '批准变更申请',
  change_request_rejected: '驳回变更申请',
};

const ROLE_LABELS_ZH: Record<string, string> = {
  admin: '管理员',
  reviewer: '复核人',
  preparer: '经办人',
  viewer: '只读访客',
};

const SENSITIVE_AUDIT_ACTIONS = new Set(['deleted', 'void', 'reopen']);

function formatAuditSnapshotSummary(beforeJson: string): string {
  if (!beforeJson || beforeJson === '{}') return '-';
  try {
    const obj = JSON.parse(beforeJson) as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof obj.title === 'string' && obj.title) parts.push(`事项:${obj.title}`);
    if (typeof obj.periodKey === 'string' && obj.periodKey) parts.push(`期间:${obj.periodKey}`);
    if (typeof obj.status === 'string' && obj.status) {
      parts.push(`原状态:${STATUS_LABELS[obj.status] ?? obj.status}`);
    }
    if (typeof obj.deadlineDate === 'string' && obj.deadlineDate) {
      parts.push(`截止:${obj.deadlineDate}`);
    }
    if (typeof obj.receiptNo === 'string' && obj.receiptNo) {
      parts.push(`回执:${obj.receiptNo}`);
    }
    return parts.length > 0 ? parts.join(' ｜ ') : '-';
  } catch {
    return '-';
  }
}

export function loadComplianceReportData(db: DB, workspaceId: string, year: number) {
  const ws = db
    .prepare('SELECT id, name, region_code, allow_solo_mode FROM workspaces WHERE id = ?')
    .get(workspaceId) as { id: string; name: string; region_code: string; allow_solo_mode: number } | undefined;

  const occurrences = db
    .prepare(
      `SELECT o.id, o.period_key, o.category, o.title, o.start_date, o.deadline_date,
              o.require_dual_review, o.status,
              up.name as preparer_name, o.preparer_checked_at,
              ur.name as reviewer_name, o.reviewer_approved_at,
              o.filed_at, o.receipt_no, o.fx_rates_json, o.note
       FROM item_occurrences o
       LEFT JOIN users up ON up.id = o.preparer_id
       LEFT JOIN users ur ON ur.id = o.reviewer_id
       WHERE o.workspace_id = ? AND o.period_key LIKE ?
       ORDER BY o.period_key ASC, o.deadline_date ASC`
    )
    .all(workspaceId, `${year}-%`) as ExportOccurrenceRow[];

  const audits = db
    .prepare(
      `SELECT id, occurrence_id, actor_name, actor_role, action, before_json, after_json, comment, created_at
       FROM audit_logs
       WHERE workspace_id = ? AND created_at LIKE ?
       ORDER BY created_at DESC`
    )
    .all(workspaceId, `${year}-%`) as ExportAuditRow[];

  const complianceItems = occurrences.filter((o) => o.category !== 'note' && o.status !== 'voided');
  const voidedCount = occurrences.filter((o) => o.category !== 'note' && o.status === 'voided').length;
  const sensitiveAudits = audits.filter((a) => SENSITIVE_AUDIT_ACTIONS.has(a.action));
  const filedCount = complianceItems.filter((o) => o.status === 'filed').length;
  const dualRequired = complianceItems.filter((o) => o.require_dual_review === 1 && o.status === 'filed');
  const dualCovered = dualRequired.filter((o) => Boolean(o.preparer_checked_at && o.reviewer_approved_at));
  const onTime = complianceItems.filter(
    (o) => o.status === 'filed' && (!o.filed_at || o.filed_at.slice(0, 10) <= o.deadline_date)
  );

  return {
    workspaceName: ws?.name ?? '合规日历空间',
    year,
    summary: {
      totalItems: complianceItems.length,
      filedCount,
      voidedCount,
      sensitiveAuditCount: sensitiveAudits.length,
      onTimeRate: filedCount > 0 ? Math.round((onTime.length / filedCount) * 100) : 100,
      dualReviewRate:
        dualRequired.length > 0 ? Math.round((dualCovered.length / dualRequired.length) * 100) : 100,
      exportedAt: new Date().toISOString(),
    },
    occurrences,
    audits,
    sensitiveAudits,
  };
}

export async function buildComplianceExcelBuffer(
  db: DB,
  workspaceId: string,
  year: number
): Promise<Buffer> {
  const data = loadComplianceReportData(db, workspaceId, year);
  const wb = new ExcelJS.Workbook();
  wb.creator = '财税与统计合规日历';
  wb.created = new Date();

  // Sheet 1: Summary
  const s1 = wb.addWorksheet('合规汇总概览');
  s1.columns = [
    { header: '指标项', key: 'metric', width: 28 },
    { header: '数值 / 说明', key: 'value', width: 48 },
  ];
  s1.addRows([
    { metric: '企业 / 空间名称', value: data.workspaceName },
    { metric: '统计年度', value: `${data.year} 年度` },
    { metric: '有效涉税/统计/汇率合规事项总数', value: `${data.summary.totalItems} 项` },
    { metric: '已申报归档数', value: `${data.summary.filedCount} 项` },
    { metric: '已作废合规事项（留痕不计入分母）', value: `${data.summary.voidedCount} 项` },
    { metric: '敏感操作留痕数（删除 / 作废 / 重开）', value: `${data.summary.sensitiveAuditCount} 条` },
    { metric: '已归档事项按期申报率', value: `${data.summary.onTimeRate}%` },
    { metric: '双人交叉复核覆盖率', value: `${data.summary.dualReviewRate}%` },
    { metric: '导出时间戳 (UTC)', value: data.summary.exportedAt },
    {
      metric: '合规声明',
      value: '本台账由合规日历系统按不可篡改审计日志自动导出，供企业内控自查与纳税信用等级维护参考；正式申报以主管税务/统计机关回执为准。',
    },
  ]);
  styleHeaderRow(s1);

  // Sheet 2: Occurrences
  const s2 = wb.addWorksheet('申报与合规台账');
  s2.columns = [
    { header: '期间', key: 'period', width: 10 },
    { header: '事项类型', key: 'category', width: 14 },
    { header: '事项名称', key: 'title', width: 38 },
    { header: '申报起止窗口', key: 'window', width: 24 },
    { header: '法定截止日', key: 'deadline', width: 13 },
    { header: '当前状态', key: 'status', width: 16 },
    { header: '经办人', key: 'preparer', width: 12 },
    { header: '经办核对时间', key: 'prepAt', width: 22 },
    { header: '复核人', key: 'reviewer', width: 12 },
    { header: '复核确认时间', key: 'revAt', width: 22 },
    { header: '实际归档时间', key: 'filedAt', width: 22 },
    { header: '申报回执号', key: 'receipt', width: 20 },
    { header: '汇率/备注', key: 'note', width: 30 },
  ];

  for (const o of data.occurrences) {
    let extra = o.note || '';
    if (o.fx_rates_json) {
      try {
        const fx = JSON.parse(o.fx_rates_json);
        const fxStr =
          fx.quoteUnit === 'USD'
            ? [fx.cny ? `CNY/USD ${fx.cny}` : '', fx.eur ? `EUR/USD ${fx.eur}` : '']
                .filter(Boolean)
                .join(' / ')
            : [fx.usd ? `USD ${fx.usd}` : '', fx.eur ? `EUR ${fx.eur}` : '']
                .filter(Boolean)
                .join(' / ');
        if (fxStr) extra = extra ? `${fxStr} | ${extra}` : fxStr;
      } catch {
        // ignore
      }
    }
    s2.addRow({
      period: o.period_key,
      category: CAT_LABELS[o.category] ?? o.category,
      title: o.title,
      window: `${o.start_date} ~ ${o.deadline_date}`,
      deadline: o.deadline_date,
      status: STATUS_LABELS[o.status] ?? o.status,
      preparer: o.preparer_name ?? '-',
      prepAt: o.preparer_checked_at || '-',
      reviewer: o.require_dual_review ? (o.reviewer_name ?? '-') : '免双人复核',
      revAt: o.reviewer_approved_at || '-',
      filedAt: o.filed_at || '-',
      receipt: o.receipt_no || '-',
      note: extra,
    });
  }
  styleHeaderRow(s2);

  // Sheet 3: Audit Trail
  const s3 = wb.addWorksheet('不可篡改审计留痕');
  s3.columns = [
    { header: '日志编号', key: 'id', width: 18 },
    { header: '时间戳', key: 'at', width: 24 },
    { header: '事项ID', key: 'occ', width: 18 },
    { header: '操作人', key: 'actor', width: 14 },
    { header: '角色', key: 'role', width: 12 },
    { header: '动作', key: 'action', width: 18 },
    { header: '变更前关键快照', key: 'snapshot', width: 44 },
    { header: '留痕说明', key: 'comment', width: 48 },
  ];
  for (const a of data.audits) {
    s3.addRow({
      id: a.id,
      at: a.created_at,
      occ: a.occurrence_id || '-',
      actor: a.actor_name,
      role: ROLE_LABELS_ZH[a.actor_role] ?? a.actor_role,
      action: ACTION_LABELS[a.action] ?? a.action,
      snapshot: formatAuditSnapshotSummary(a.before_json),
      comment: a.comment,
    });
  }
  styleHeaderRow(s3);

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

function styleHeaderRow(ws: ExcelJS.Worksheet): void {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A8A' },
  };
  row.alignment = { vertical: 'middle' };
  row.height = 24;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates an A4 print-ready compliance archive report HTML (1-click Save as PDF in any browser
 * with crisp native Chinese fonts and zero Chromium dependency on the 2C2G VPS).
 */
export function buildCompliancePrintableHtml(
  db: DB,
  workspaceId: string,
  year: number
): string {
  const data = loadComplianceReportData(db, workspaceId, year);
  const rowsHtml = data.occurrences
    .map(
      (o) => `
      <tr${o.status === 'voided' ? ' class="voided-row"' : ''}>
        <td class="mono">${escapeHtml(o.period_key)}</td>
        <td>${escapeHtml(CAT_LABELS[o.category] ?? o.category)}</td>
        <td>${escapeHtml(o.title)}</td>
        <td class="mono">${escapeHtml(o.deadline_date)}</td>
        <td>${escapeHtml(STATUS_LABELS[o.status] ?? o.status)}</td>
        <td>${escapeHtml(o.preparer_name ?? '-')}<br><span class="sub mono">${escapeHtml(o.preparer_checked_at.slice(0, 16) || '-')}</span></td>
        <td>${escapeHtml(o.require_dual_review ? (o.reviewer_name ?? '-') : '免双签')}<br><span class="sub mono">${escapeHtml(o.reviewer_approved_at.slice(0, 16) || '-')}</span></td>
        <td class="mono">${escapeHtml(o.receipt_no || '-')}</td>
      </tr>`
    )
    .join('');

  const sensitiveRowsHtml =
    data.sensitiveAudits.length === 0
      ? `<tr><td colspan="5" style="text-align:center;color:#64748b;padding:10px;">本年度无物理删除、作废或重新打开等敏感操作记录</td></tr>`
      : data.sensitiveAudits
          .map(
            (a) => `
      <tr>
        <td class="mono">${escapeHtml(a.created_at.replace('T', ' ').slice(0, 19))}</td>
        <td>${escapeHtml(a.actor_name)}<br><span class="sub">${escapeHtml(ROLE_LABELS_ZH[a.actor_role] ?? a.actor_role)}</span></td>
        <td><span class="tag tag-${escapeHtml(a.action)}">${escapeHtml(ACTION_LABELS[a.action] ?? a.action)}</span></td>
        <td>${escapeHtml(formatAuditSnapshotSummary(a.before_json))}</td>
        <td>${escapeHtml(a.comment || '-')}</td>
      </tr>`
          )
          .join('');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(data.workspaceName)} - ${year} 年度财税与统计合规归档报告</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #fff; font-size: 12px; }
  .toolbar { display: flex; justify-content: space-between; align-items: center; padding-bottom: 14px; margin-bottom: 16px; border-bottom: 2px solid #0f172a; }
  .print-btn { background: #1d4ed8; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 12px; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  .meta { color: #475569; font-size: 11.5px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
  .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; }
  .kpi-num { font-size: 18px; font-weight: 800; color: #0f172a; }
  .kpi-lbl { font-size: 11px; color: #64748b; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 6px 7px; text-align: left; font-weight: 700; }
  td { border: 1px solid #cbd5e1; padding: 5px 7px; vertical-align: top; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .sub { font-size: 10px; color: #64748b; }
  .voided-row { color: #64748b; background: #f8fafc; text-decoration: line-through; }
  .section-title { font-size: 13px; font-weight: 700; margin: 18px 0 8px; color: #0f172a; display: flex; align-items: center; justify-content: space-between; }
  .tag { display: inline-block; padding: 1px 6px; border-radius: 4px; font-size: 10px; font-weight: 600; }
  .tag-deleted { background: #fee2e2; color: #b91c1c; }
  .tag-void { background: #f1f5f9; color: #475569; }
  .tag-reopen { background: #ffedd5; color: #9a3412; }
  .sign-row { margin-top: 24px; display: flex; justify-content: space-between; font-size: 12px; color: #334155; }
  .disclaimer { margin-top: 14px; font-size: 10.5px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 8px; }
  @media print { .no-print { display: none !important; } body { padding: 0; } }
</style>
</head>
<body>
  <div class="toolbar">
    <div>
      <h1>${escapeHtml(data.workspaceName)} · ${year} 年度财税与统计合规申报归档台账</h1>
      <div class="meta">导出时间：${escapeHtml(data.summary.exportedAt)} ｜ 审计留痕记录：${data.audits.length} 条（只追加不可篡改）｜ 已作废事项：${data.summary.voidedCount} 项 ｜ 敏感操作：${data.summary.sensitiveAuditCount} 条</div>
    </div>
    <button class="print-btn no-print" onclick="window.print()">打印 / 另存为 PDF</button>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="kpi-num">${data.summary.totalItems} 项</div><div class="kpi-lbl">全年合规事项总数</div></div>
    <div class="kpi"><div class="kpi-num">${data.summary.filedCount} 项</div><div class="kpi-lbl">已申报归档数</div></div>
    <div class="kpi"><div class="kpi-num">${data.summary.onTimeRate}%</div><div class="kpi-lbl">已归档按期申报率</div></div>
    <div class="kpi"><div class="kpi-num">${data.summary.dualReviewRate}%</div><div class="kpi-lbl">双人交叉复核覆盖率</div></div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:66px;">期间</th>
        <th style="width:82px;">事项类型</th>
        <th>申报 / 合规事项</th>
        <th style="width:84px;">法定截止日</th>
        <th style="width:94px;">当前状态</th>
        <th style="width:128px;">经办核对 / 时间</th>
        <th style="width:128px;">复核确认 / 时间</th>
        <th style="width:118px;">回执号</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="section-title">
    <span>敏感操作审计摘要（物理删除 / 作废留痕 / 重新打开）</span>
    <span class="sub">共 ${data.sensitiveAudits.length} 条记录</span>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:132px;">操作时间</th>
        <th style="width:92px;">操作人</th>
        <th style="width:100px;">敏感动作</th>
        <th style="width:260px;">变更前关键快照</th>
        <th>操作说明 / 原因</th>
      </tr>
    </thead>
    <tbody>${sensitiveRowsHtml}</tbody>
  </table>

  <div class="sign-row">
    <div>经办会计签字：____________________</div>
    <div>财务经理（复核人）签字：____________________</div>
    <div>归档日期：______年____月____日</div>
  </div>
  <div class="disclaimer">
    免责声明：本归档台账由企业内部合规日历系统生成，仅用于内部双人交叉复核留痕与纳税信用等级维护自查；具体纳税与统计申报义务以主管税务机关及统计部门正式文件及申报回执为准。
  </div>
</body>
</html>`;
}
