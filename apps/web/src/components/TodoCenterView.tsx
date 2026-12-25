import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  FileCheck2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { WorkspaceRole } from '@cc/core';
import {
  api,
  CATEGORY_STYLE,
  STATUS_STYLE,
  type ChangeRequestRow,
  type TodoOccurrenceSummary,
  type TodosResponse,
} from '../api';
import type { ToastTone } from './ToastNotification';
import { CARE_COPY, CARE_PERSONAS } from '../care/careCopy';
import { Pet3DFigurine } from '../care/Pet3DFigurine';
import type { CareActionKind, CareIntensity, CarePersonaId } from '../care/types';

interface TodoCenterViewProps {
  workspaceId: string;
  myRole: WorkspaceRole;
  carePersona?: CarePersonaId | null;
  careIntensity?: CareIntensity;
  careMotionEnabled?: boolean;
  onBackHome: () => void;
  onOpenOccurrence: (periodKey: string, occId: string) => void;
  onOpenCalendarSyncSettings?: () => void;
  onNotify: (msg: string, tone?: ToastTone) => void;
  onCareCelebrate?: (kind: CareActionKind, subtitle: string) => void;
  onDataUpdated: () => void;
}

const CHANGE_TYPE_LABEL: Record<string, string> = {
  fx_benchmarks_update: '外汇中间价口径变更',
  recurring_stats_rule: '新增自定义周期规则',
  recurring_rule_update: '修改自定义周期规则',
  notice_import: '公告 / CSV 批量导入',
  notification_channels_update: '通知推送通道变更',
  city_pack_install: '切换安装城市规则包',
  reminder_preset_update: '递增提醒频次变更',
  holiday_sync: '同步法定节假日与调休表',
  calendar_sync_config: '日历自动更新与提醒策略变更',
};

export function TodoCenterView({
  workspaceId,
  myRole,
  carePersona = null,
  careIntensity = 'full',
  careMotionEnabled = true,
  onBackHome,
  onOpenOccurrence,
  onOpenCalendarSyncSettings,
  onNotify,
  onCareCelebrate,
  onDataUpdated,
}: TodoCenterViewProps) {
  const isAdmin = myRole === 'admin';
  const [data, setData] = useState<TodosResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [commentByReq, setCommentByReq] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await api.getTodos(workspaceId);
      setData(res);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [workspaceId]);

  async function handleReviewRequest(req: ChangeRequestRow, decision: 'approve' | 'reject') {
    setBusyId(req.id);
    try {
      const res = await api.reviewChangeRequest(workspaceId, req.id, {
        decision,
        comment: commentByReq[req.id]?.trim() || undefined,
      });
      const approveMsg = `已批准「${req.title}」${res.applySummary ? `：${res.applySummary}` : ''}`;
      if (decision === 'approve' && carePersona && onCareCelebrate) {
        onCareCelebrate('approval_done', approveMsg);
      } else {
        onNotify(
          decision === 'approve' ? approveMsg : `已驳回申请「${req.title}」`,
          decision === 'approve' ? 'success' : 'warning'
        );
      }
      await load();
      onDataUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '审批操作失败', 'error');
    } finally {
      setBusyId(null);
    }
  }

  function renderOccurrenceRow(occ: TodoOccurrenceSummary, ctaLabel: string) {
    const cat = CATEGORY_STYLE[occ.category];
    const st = STATUS_STYLE[occ.status];
    return (
      <div
        key={occ.id}
        onClick={() => onOpenOccurrence(occ.periodKey, occ.id)}
        className="px-4 py-2.5 bg-white hover:bg-[#FAFAFC] transition-colors cursor-pointer flex flex-wrap items-center justify-between gap-2.5"
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${cat.pill}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${cat.dot}`} />
              {cat.short}
            </span>
            <span className="text-sm font-medium text-[#1C1C1E] truncate">{occ.title}</span>
          </div>
          <div className="flex items-center gap-3 text-xs text-[#6E6E73] flex-wrap tabular-nums">
            <span>截止 {occ.deadlineDate}</span>
            <span
              className={
                occ.workdaysRemaining <= 3 ? 'text-[#D70015] font-semibold' : 'text-[#6E6E73]'
              }
            >
              {occ.workdaysRemaining < 0
                ? `已逾期 ${Math.abs(occ.workdaysRemaining)} 工作日`
                : occ.workdaysRemaining === 0
                  ? '今天截止'
                  : `剩 ${occ.workdaysRemaining} 工作日`}
            </span>
            <span>
              {occ.preparerName || '待指派'}
              {occ.requireDualReview ? ` → ${occ.reviewerName || '复核人'}` : ''}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${st.pill}`}>
            {st.label}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenOccurrence(occ.periodKey, occ.id);
            }}
            className="btn-sm btn-primary"
          >
            {ctaLabel}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <button type="button" onClick={onBackHome} className="btn-md btn-secondary shrink-0">
            <ArrowLeft className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            返回月历
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-[#1C1C1E]">待办与通知中心</h1>
            <p className="text-sm text-[#52525B] mt-0.5 leading-snug">
              集中处理临期申报预警、双人交叉复核、业务配置审批与通知记录
            </p>
          </div>
        </div>
      </div>

      {loading || !data ? (
        <div className="ios-card p-10 text-center text-sm text-[#8E8E93]">加载待办队列中...</div>
      ) : (
        <>
          {/* Unified Flat 4-Metric KPI Strip */}
          <div className="ios-card overflow-hidden grid grid-cols-2 md:grid-cols-4 gap-px bg-black/[0.06]">
            <div className="bg-white px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2 min-w-0">
              <span className="text-xs text-[#52525B]">待审批配置</span>
              <span
                className={`text-lg font-bold tabular-nums ${
                  data.pendingApprovalsCount > 0 ? 'text-[#D70015]' : 'text-[#1C1C1E]'
                }`}
              >
                {data.pendingApprovalsCount} 项
              </span>
            </div>
            <div className="bg-white px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2 min-w-0">
              <span className="text-xs text-[#52525B]">待复核申报</span>
              <span
                className={`text-lg font-bold tabular-nums ${
                  data.pendingReviews.length > 0 ? 'text-[#9A4E00]' : 'text-[#1C1C1E]'
                }`}
              >
                {data.pendingReviews.length} 项
              </span>
            </div>
            <div className="bg-white px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2 min-w-0">
              <span className="text-xs text-[#52525B]">日历手动核验</span>
              <span className="text-lg font-bold text-[#0055B3] tabular-nums">
                {data.manualUpdateReminders?.length ?? 0} 项
              </span>
            </div>
            <div className="bg-white px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2 min-w-0">
              <span className="text-xs text-[#52525B]">15 工作日内临期</span>
              <span className="text-lg font-bold text-[#1C1C1E] tabular-nums">
                {data.upcomingDeadlines.length} 项
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
            {/* Left 2 Columns: Actionable Compliance & Approval Queues */}
            <div className="xl:col-span-2 space-y-4">
              {/* 1. Business Config Change Requests (Preparer -> Admin Approval) */}
              <div className="ios-card overflow-hidden">
                <div className="px-4 py-3 border-b border-black/[0.06] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileCheck2 className="w-4 h-4 text-[#007AFF] shrink-0" strokeWidth={1.75} />
                    <h2 className="text-sm font-semibold text-[#1C1C1E]">
                      业务配置变更审批（经办提交 → 管理员批准生效）
                    </h2>
                  </div>
                  {data.pendingApprovalsCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#FF3B30]/10 text-[#D70015] text-xs font-semibold tabular-nums shrink-0">
                      {data.pendingApprovalsCount} 项待审批
                    </span>
                  )}
                </div>

                {data.changeRequests.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-[#6E6E73]">
                    暂无业务配置审批记录。经办人在「设置」修改业务配置后将推送至此。
                  </div>
                ) : (
                  <div className="divide-y divide-black/[0.06]">
                    {data.changeRequests.map((req) => (
                      <div key={req.id} className="px-4 py-3 space-y-2 bg-white">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-0.5 min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded-full bg-[#007AFF]/10 text-[#0055B3] text-xs font-medium">
                                {CHANGE_TYPE_LABEL[req.changeType] || req.changeType}
                              </span>
                              <span className="text-sm font-medium text-[#1C1C1E]">{req.title}</span>
                            </div>
                            <div className="text-xs text-[#6E6E73] flex flex-wrap items-center gap-x-2">
                              <span>
                                申请人：{req.requesterName} ·{' '}
                                <span className="tabular-nums">
                                  {req.createdAt.replace('T', ' ').slice(0, 16)}
                                </span>
                              </span>
                              {req.summary && (
                                <span className="text-[#52525B]">· {req.summary}</span>
                              )}
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 ${
                              req.status === 'pending'
                                ? 'bg-[#FF9500]/14 text-[#9A4E00]'
                                : req.status === 'approved'
                                  ? 'bg-[#34C759]/14 text-[#1D7A36]'
                                  : 'bg-[#FF3B30]/12 text-[#C41E15]'
                            }`}
                          >
                            {req.status === 'pending'
                              ? '待管理员审批'
                              : req.status === 'approved'
                                ? `已批准 (${req.reviewerName})`
                                : `已驳回 (${req.reviewerName})`}
                          </span>
                        </div>

                        {req.status === 'pending' && isAdmin && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <input
                              value={commentByReq[req.id] || ''}
                              onChange={(e) =>
                                setCommentByReq((prev) => ({ ...prev, [req.id]: e.target.value }))
                              }
                              placeholder="选填审批备注..."
                              className="w-full sm:w-auto sm:flex-1 sm:min-w-[180px] h-[32px] rounded-[8px] border border-black/12 px-2.5 text-xs focus:border-[#007AFF] focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => handleReviewRequest(req, 'approve')}
                              className="btn-sm btn-success"
                            >
                              <Check className="w-3.5 h-3.5 shrink-0" />
                              批准并生效
                            </button>
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => handleReviewRequest(req, 'reject')}
                              className="btn-sm btn-danger-outline"
                            >
                              <X className="w-3.5 h-3.5 shrink-0" />
                              驳回
                            </button>
                          </div>
                        )}

                        {req.status !== 'pending' && req.reviewComment && (
                          <div className="text-xs text-[#6E6E73]">
                            审批意见：{req.reviewComment}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 2. Pending Dual-Review Confirmations */}
              <div className="ios-card overflow-hidden">
                <div className="px-4 py-3 border-b border-black/[0.06] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#FF9500]" strokeWidth={1.75} />
                    <h2 className="text-sm font-semibold text-[#1C1C1E]">待复核确认的申报事项</h2>
                  </div>
                  <span className="text-xs text-[#8E8E93] tabular-nums">
                    {data.pendingReviews.length} 项
                  </span>
                </div>
                {data.pendingReviews.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-[#6E6E73] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#34C759]" />
                    当前没有积压的待复核申报
                  </div>
                ) : (
                  <div className="divide-y divide-black/[0.06]">
                    {data.pendingReviews.map((occ) => renderOccurrenceRow(occ, '去复核'))}
                  </div>
                )}
              </div>

              {/* 2.5. Auto-Scheduled Manual Calendar Update Reminders */}
              {(data.manualUpdateReminders?.length ?? 0) > 0 && (
                <div className="ios-card overflow-hidden">
                  <div className="px-4 py-3 border-b border-black/[0.06] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BellRing className="w-4 h-4 text-[#FF9500]" strokeWidth={1.75} />
                      <h2 className="text-sm font-semibold text-[#1C1C1E]">
                        日历手动更新与核验提醒（不支持自动更新 / 同步兜底）
                      </h2>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-[#FF9500]/14 text-[#9A4E00] text-xs font-semibold tabular-nums">
                        {data.manualUpdateReminders!.length} 项待核验
                      </span>
                      {onOpenCalendarSyncSettings && (
                        <button
                          type="button"
                          onClick={onOpenCalendarSyncSettings}
                          className="btn-sm btn-secondary"
                        >
                          <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                          同步中心
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="divide-y divide-black/[0.06]">
                    {data.manualUpdateReminders!.map((occ) => renderOccurrenceRow(occ, '去核验'))}
                  </div>
                </div>
              )}

              {/* 3. Upcoming & Overdue Compliance Deadlines */}
              <div className="ios-card overflow-hidden">
                <div className="px-4 py-3 border-b border-black/[0.06] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-[#FF3B30]" strokeWidth={1.75} />
                    <h2 className="text-sm font-semibold text-[#1C1C1E]">
                      近期临期 / 待办申报清单（15 个工作日内）
                    </h2>
                  </div>
                  <span className="text-xs text-[#8E8E93] tabular-nums">
                    {data.upcomingDeadlines.length} 项
                  </span>
                </div>
                {data.upcomingDeadlines.length === 0 ? (
                  carePersona && data.pendingReviews.length === 0 && data.pendingApprovalsCount === 0 ? (
                    <div className="px-4 py-4 flex items-center gap-3.5">
                      {careIntensity === 'full' && (
                        <Pet3DFigurine
                          persona={carePersona}
                          mood="idle"
                          size={56}
                          motionEnabled={careMotionEnabled}
                        />
                      )}
                      <div className="space-y-0.5">
                        <div
                          className="text-xs font-semibold"
                          style={{ color: CARE_PERSONAS[carePersona].accent }}
                        >
                          {CARE_PERSONAS[carePersona].petName}
                        </div>
                        <div className="text-sm font-medium text-[#1C1C1E]">
                          {CARE_COPY[carePersona].todoEmpty}
                        </div>
                        <div className="text-xs text-[#6E6E73]">
                          未来 15 个工作日内无未归档申报
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="px-4 py-3 text-xs text-[#6E6E73]">
                      未来 15 个工作日内无未归档申报
                    </div>
                  )
                ) : (
                  <div className="divide-y divide-black/[0.06]">
                    {data.upcomingDeadlines.map((occ) => renderOccurrenceRow(occ, '去处理'))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Recent Notifications Feed */}
            <div className="ios-card overflow-hidden">
              <div className="px-4 py-3 border-b border-black/[0.06] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#007AFF]" strokeWidth={1.75} />
                  <h2 className="text-sm font-semibold text-[#1C1C1E]">近期推送与通知记录</h2>
                </div>
                <span className="text-xs text-[#8E8E93] tabular-nums">
                  {data.recentNotifications.length} 条
                </span>
              </div>
              {data.recentNotifications.length === 0 ? (
                <div className="px-4 py-3 text-xs text-[#6E6E73]">暂无推送记录</div>
              ) : (
                <div className="divide-y divide-black/[0.06] max-h-[600px] overflow-y-auto">
                  {data.recentNotifications.map((n) => (
                    <div key={n.id} className="px-4 py-2.5 space-y-1 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium text-[#1C1C1E] leading-snug">{n.title}</span>
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                            n.status === 'sent'
                              ? 'bg-[#34C759]/14 text-[#1D7A36]'
                              : n.status === 'dry_run'
                                ? 'bg-[#007AFF]/10 text-[#0055B3]'
                                : 'bg-[#FF3B30]/12 text-[#C41E15]'
                          }`}
                        >
                          {n.channel}
                        </span>
                      </div>
                      <p className="text-[#6E6E73] whitespace-pre-line leading-relaxed">{n.body}</p>
                      <div className="flex items-center justify-between text-[#8E8E93]">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3" />
                          {n.sentAt.replace('T', ' ').slice(0, 16)}
                        </span>
                        {n.errorMsg && <span className="truncate max-w-[180px]">{n.errorMsg}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
