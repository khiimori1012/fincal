import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type {
  CalendarSourceSyncReport,
  CalendarSyncConfig,
  CalendarSyncKey,
  CustomReviewCycle,
  WorkspaceRole,
} from '@cc/core';
import { api, type CalendarSyncStatusResponse, type HolidayYearStatusRow } from '../api';
import { AppleCheckbox, AppleSwitch } from './AppleControls';
import { AppleSelect } from './AppleSelect';
import { HelpPopover } from './HelpPopover';
import type { ToastTone } from './ToastNotification';

interface CalendarSyncCardProps {
  workspaceId: string;
  myRole: WorkspaceRole;
  onNotify: (msg: string, tone?: ToastTone) => void;
  onDataUpdated: () => void;
  onOpenOccurrence?: (periodKey: string, occId: string) => void;
}

const MODE_BADGE: Record<
  CalendarSourceSyncReport['mode'],
  { pill: string; short: string }
> = {
  auto: {
    pill: 'bg-[#34C759]/12 text-[#1D7A36]',
    short: '支持自动更新',
  },
  hybrid: {
    pill: 'bg-[#007AFF]/10 text-[#0055B3]',
    short: '主税种自动 · 地方需手动',
  },
  semi_auto: {
    pill: 'bg-[#5856D6]/10 text-[#4338CA]',
    short: '当日自动 · 历史需手动',
  },
  manual_only: {
    pill: 'bg-[#FF9500]/14 text-[#9A4E00]',
    short: '不支持自动更新 · 自动设提醒',
  },
};

const STATUS_BADGE: Record<
  CalendarSourceSyncReport['status'],
  { label: string; pill: string }
> = {
  synced: { label: '已自动同步', pill: 'bg-[#34C759]/14 text-[#1D7A36]' },
  partial: { label: '部分自动 / 待核验', pill: 'bg-[#007AFF]/10 text-[#0055B3]' },
  manual_required: { label: '已设手动提醒', pill: 'bg-[#FF9500]/14 text-[#9A4E00]' },
  error: { label: '同步异常已兜底', pill: 'bg-[#FF3B30]/12 text-[#C41E15]' },
  not_enabled: { label: '未启用', pill: 'bg-black/[0.05] text-[#6E6E73]' },
};

function formatShanghaiTime(iso?: string): string {
  if (!iso) return '尚未检查';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  try {
    return new Date(iso)
      .toLocaleString('zh-CN', {
        timeZone: 'Asia/Shanghai',
        hour12: false,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
      .replace(/\//g, '-');
  } catch {
    return iso.slice(0, 16);
  }
}

export function CalendarSyncCard({
  workspaceId,
  myRole,
  onNotify,
  onDataUpdated,
  onOpenOccurrence,
}: CalendarSyncCardProps) {
  const isAdmin = myRole === 'admin';
  const canEditBusiness = myRole !== 'viewer';

  const [status, setStatus] = useState<CalendarSyncStatusResponse | null>(null);
  const [config, setConfig] = useState<CalendarSyncConfig>({
    autoSyncEnabled: true,
    autoManualReminderEnabled: true,
    customCalendarReviewCycle: 'quarterly',
    staticIcsReminderEnabled: false,
  });
  const [loading, setLoading] = useState(true);
  const [runningTarget, setRunningTarget] = useState<CalendarSyncKey | 'all' | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [holidayYears, setHolidayYears] = useState<HolidayYearStatusRow[]>([]);
  const [syncYear, setSyncYear] = useState(2026);
  const [recalcPending, setRecalcPending] = useState(true);
  const [syncingHolidays, setSyncingHolidays] = useState(false);
  const [holidayBanner, setHolidayBanner] = useState<{
    tone: 'ok' | 'warn';
    text: string;
    papers?: string[];
  } | null>(null);

  async function loadStatus() {
    setLoading(true);
    try {
      const [res, holRes] = await Promise.all([
        api.getCalendarSyncStatus(workspaceId),
        api.getHolidayStatus(workspaceId).catch(() => ({ years: [], upstreamRepo: '' })),
      ]);
      setStatus(res);
      setConfig(res.config);
      if (holRes.years) setHolidayYears(holRes.years);
    } finally {
      setLoading(false);
    }
  }

  async function handleSyncHolidays(previewOnly = false) {
    setSyncingHolidays(true);
    setHolidayBanner(null);
    try {
      if (!isAdmin && !previewOnly) {
        await api.submitChangeRequest(workspaceId, {
          changeType: 'holiday_sync',
          title: `同步 ${syncYear} 年中国法定节假日与调休表`,
          summary: `从国务院公告数据源（holiday-cn）拉取 ${syncYear} 年放假与补班日${recalcPending ? '，并自动重算未归档顺延截止日' : ''}`,
          payload: { year: syncYear, recalculatePending: recalcPending },
        });
        setHolidayBanner({
          tone: 'ok',
          text: `已提交 ${syncYear} 年节假日同步申请，等待管理员在「待办」中批准后生效。`,
        });
        onNotify(`已提交 ${syncYear} 年法定节假日同步申请`, 'info');
        onDataUpdated();
        return;
      }

      const res = await api.syncHolidays(workspaceId, {
        year: syncYear,
        recalculatePending: recalcPending,
        previewOnly,
      });
      if (res.years) setHolidayYears(res.years);

      if (res.synced) {
        setHolidayBanner({
          tone: 'ok',
          text: res.message,
          papers: res.papers,
        });
        onNotify(res.message, 'success');
        await loadStatus();
        onDataUpdated();
      } else if (res.preview && !res.fallbackKept) {
        setHolidayBanner({
          tone: 'ok',
          text: `预览成功：${res.message}（可点击「申请同步」提交管理员审批）`,
          papers: res.papers,
        });
        onNotify(res.message, 'info');
      } else {
        setHolidayBanner({
          tone: 'warn',
          text: `${res.message}${res.keptCount ? `（当前保留 ${res.keptCount} 条本地记录）` : ''}`,
        });
        onNotify(res.message, 'warning');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '同步法定节假日失败';
      setHolidayBanner({ tone: 'warn', text: msg });
      onNotify(msg, 'error');
    } finally {
      setSyncingHolidays(false);
    }
  }

  useEffect(() => {
    loadStatus();
  }, [workspaceId]);

  async function handleRunSync(target: CalendarSyncKey | 'all' = 'all') {
    if (!canEditBusiness || runningTarget) return;
    setRunningTarget(target);
    try {
      const res = await api.runCalendarSync(workspaceId, { target, force: true });
      setStatus(res.status);
      setConfig(res.status.config);

      const parts: string[] = [];
      if (res.holidaysSyncedYears.length > 0) {
        parts.push(`节假日 ${res.holidaysSyncedYears.join('/')} 年已同步`);
      }
      if (res.taxUpdatedOccurrences > 0 || res.taxPromotedYears.length > 0) {
        parts.push(
          `税务征期更新 ${res.taxUpdatedOccurrences} 条${
            res.taxPromotedYears.length > 0 ? `（${res.taxPromotedYears.join('/')} 转正）` : ''
          }`
        );
      }
      if ((res.taxSkippedManualOccurrences ?? 0) > 0) {
        parts.push(`保留 ${res.taxSkippedManualOccurrences} 条手工锁定事项未被覆盖`);
      }
      if (res.fxUpdated > 0) parts.push(`官方汇率同步 ${res.fxUpdated} 条`);
      if (res.rolloverCreated > 0) parts.push(`跨年续期 ${res.rolloverCreated} 条`);
      if (res.remindersCreated > 0) parts.push(`新增手动更新提醒 ${res.remindersCreated} 条`);
      if (res.remindersResolved > 0) parts.push(`自动停催已办提醒 ${res.remindersResolved} 条`);

      if (res.errors.length > 0 && parts.length === 0) {
        onNotify(`部分官方源暂不可达，已自动生成兜底手动提醒（${res.errors[0]}）`, 'warning');
      } else if (parts.length > 0) {
        onNotify(`日历同步与核验完成：${parts.join('，')}`, 'success');
      } else {
        onNotify('各类日历均为最新状态，不支持自动更新的类别均已设置手动提醒', 'info');
      }
      onDataUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '执行日历同步失败', 'error');
    } finally {
      setRunningTarget(null);
    }
  }

  async function handleSaveConfig() {
    if (!canEditBusiness || savingConfig) return;
    setSavingConfig(true);
    try {
      if (isAdmin) {
        const res = await api.updateCalendarSyncConfig(workspaceId, config);
        setStatus(res.status);
        setConfig(res.config);
        onNotify(
          `日历同步与手动更新提醒策略已生效${
            res.remindersCreated > 0 ? `（已自动新增 ${res.remindersCreated} 条手动更新提醒）` : ''
          }`,
          'success'
        );
        onDataUpdated();
      } else {
        await api.submitChangeRequest(workspaceId, {
          changeType: 'calendar_sync_config',
          title: '调整各类日历自动更新与手动核验提醒策略',
          summary: `自动更新=${config.autoSyncEnabled ? '开启' : '关闭'}，不支持自动更新自动设提醒=${config.autoManualReminderEnabled ? '开启' : '关闭'}，自定义复核周期=${config.customCalendarReviewCycle}`,
          payload: { ...config },
        });
        onNotify('日历同步策略变更已提交管理员审批', 'info');
        onDataUpdated();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存同步策略失败', 'error');
    } finally {
      setSavingConfig(false);
    }
  }

  const reminderById = new Map((status?.manualReminders ?? []).map((m) => [m.id, m]));

  return (
    <div className="ios-card p-4 sm:p-5 space-y-3.5">
      {/* Header + Inline Holiday Year Sync & Full Sync Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <RefreshCw className="w-4 h-4 text-[#007AFF] shrink-0" strokeWidth={1.75} />
            <h2 className="text-base font-semibold text-[#1C1C1E]">
              各类日历自动更新与手动核验提醒中心
            </h2>
            <HelpPopover
              title="自动更新与手动兜底提醒如何联动"
              steps={[
                '支持自动更新的官方日历（国务院法定节假日、天津/国家税总官方征期、CFETS 中间价与海关计征汇率、外管局月末折算率、中行当日实时牌价）会由服务端每日定时自动同步并自动跨年续期。',
                '不支持自动更新的日历（统计联网直报各行业窗口、其他省市地方社保/房产税/残保金、中行历史牌价验证码受限日期、企业自定义备注及离线静态 .ics）会自动在日历、待办、推送通道与 .ics 中生成手动核对更新提醒。',
                '若原本支持自动更新的官方源尚未发布（如次年官方征期）或连续拉取失败，系统同样会自动设置手动更新兜底提醒；一旦后续自动同步成功或人工核验归档，对应提醒立即自动办结停催。',
              ]}
            />
          </div>
          <p className="text-xs text-[#52525B] mt-1 leading-relaxed">
            每日 08:30 全量巡检 + 汇率每日 4 次定时同步；不支持自动更新或同步异常的类别自动设手动核验提醒；所有手工新增/修改并锁定的日历事项均受保护不被自动刷新覆盖
            {(status?.summary.manualLockedCount ?? 0) > 0
              ? `（当前已保护 ${status?.summary.manualLockedCount} 条未归档手工锁定事项）`
              : ''}
            。
          </p>
        </div>

        <div className="flex flex-col items-start lg:items-end gap-2 w-full lg:w-auto min-w-0 max-w-full">
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <div className="min-w-[108px] shrink-0">
              <AppleSelect
                disabled={!canEditBusiness || syncingHolidays}
                value={String(syncYear)}
                onChange={(v) => setSyncYear(Number(v))}
                options={[
                  { value: '2026', label: '2026 年' },
                  { value: '2027', label: '2027 年' },
                  { value: '2028', label: '2028 年' },
                ]}
              />
            </div>

            {isAdmin ? (
              <button
                type="button"
                disabled={syncingHolidays}
                onClick={() => handleSyncHolidays(false)}
                className="btn-md btn-secondary shrink-0"
              >
                <RefreshCw
                  className={`w-4 h-4 shrink-0 ${syncingHolidays ? 'animate-spin' : ''}`}
                  strokeWidth={1.75}
                />
                {syncingHolidays ? '同步中...' : '同步法定节假日'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!canEditBusiness || syncingHolidays}
                  onClick={() => handleSyncHolidays(true)}
                  className="btn-md btn-secondary shrink-0"
                >
                  预览节假日
                </button>
                <button
                  type="button"
                  disabled={!canEditBusiness || syncingHolidays}
                  onClick={() => handleSyncHolidays(false)}
                  className="btn-md btn-secondary shrink-0"
                >
                  <RefreshCw
                    className={`w-4 h-4 shrink-0 ${syncingHolidays ? 'animate-spin' : ''}`}
                    strokeWidth={1.75}
                  />
                  申请同步节假日
                </button>
              </>
            )}

            <span className="hidden sm:inline-block w-px h-5 bg-black/10" aria-hidden="true" />

            <button
              type="button"
              disabled={!canEditBusiness || runningTarget !== null}
              onClick={() => handleRunSync('all')}
              className="btn-md btn-primary shrink-0"
            >
              <RefreshCw
                className={`w-4 h-4 shrink-0 ${runningTarget === 'all' ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
              />
              {runningTarget === 'all' ? '正在全面同步...' : '立即全面同步与核验'}
            </button>
          </div>

          <div
            onClick={() => canEditBusiness && setRecalcPending((v) => !v)}
            className={`flex items-start gap-1.5 text-xs text-[#6E6E73] leading-relaxed max-w-full ${
              canEditBusiness ? 'cursor-pointer hover:text-[#1C1C1E]' : 'opacity-60'
            }`}
          >
            <div onClick={(e) => e.stopPropagation()} className="shrink-0 scale-90 mt-0.5">
              <AppleCheckbox
                disabled={!canEditBusiness}
                checked={recalcPending}
                onChange={setRecalcPending}
                ariaLabel="同步节假日后自动重算该年未归档事项的顺延截止日与首个工作日"
              />
            </div>
            <span className="min-w-0">
              同步节假日后自动重算该年未归档事项的顺延截止日与首个工作日
            </span>
          </div>
        </div>
      </div>

      {holidayBanner && (
        <div
          className={`rounded-xl border px-3.5 py-2 text-xs leading-relaxed flex flex-wrap items-center justify-between gap-2 ${
            holidayBanner.tone === 'ok'
              ? 'bg-[#34C759]/10 border-[#34C759]/25 text-[#1D7A36]'
              : 'bg-[#FF9500]/10 border-[#FF9500]/25 text-[#8A4600]'
          }`}
        >
          <span>{holidayBanner.text}</span>
          {holidayBanner.papers && holidayBanner.papers.length > 0 && (
            <div className="flex flex-wrap gap-3 shrink-0">
              {holidayBanner.papers.map((u, idx) => (
                <a
                  key={u}
                  href={u}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#007AFF] hover:underline font-medium"
                >
                  国务院公告原文{holidayBanner.papers!.length > 1 ? ` ${idx + 1}` : ''}
                  <ExternalLink className="w-3 h-3" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Unified Flat KPI Strip */}
      {status && (
        <div className="rounded-xl border border-black/[0.08] overflow-hidden grid grid-cols-2 md:grid-cols-4 gap-px bg-black/[0.06]">
          <div className="bg-[#FAFAFC] px-3 sm:px-3.5 py-2 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2 min-w-0">
            <span className="text-xs text-[#6E6E73]">支持自动更新</span>
            <span className="text-base font-bold text-[#1D7A36] tabular-nums">
              {status.summary.autoSupportedCount} 类
            </span>
          </div>
          <div className="bg-[#FAFAFC] px-3 sm:px-3.5 py-2 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2 min-w-0">
            <span className="text-xs text-[#6E6E73]">需手动更新</span>
            <span className="text-base font-bold text-[#9A4E00] tabular-nums">
              {status.summary.manualOnlyCount} 类
            </span>
          </div>
          <div className="bg-[#FAFAFC] px-3 sm:px-3.5 py-2 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2 min-w-0">
            <span className="text-xs text-[#6E6E73]">待核验手动提醒</span>
            <span className="text-base font-bold text-[#0055B3] tabular-nums">
              {status.summary.pendingManualRemindersCount} 项
            </span>
          </div>
          <div className="bg-[#FAFAFC] px-3 sm:px-3.5 py-2 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2 min-w-0">
            <span className="text-xs text-[#6E6E73]">最近巡检</span>
            <span className="text-xs font-semibold text-[#1C1C1E] tabular-nums truncate">
              {formatShanghaiTime(status.lastRunAt)}
            </span>
          </div>
        </div>
      )}

      {/* Flat Hairline Strategy Controls */}
      <div className="rounded-xl border border-black/[0.08] overflow-hidden bg-white">
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-black/[0.06]">
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="text-sm font-medium text-[#1C1C1E]">启用各类日历定时自动更新</div>
              <div className="text-xs text-[#6E6E73]">
                定时拉取节假日、官方征期、CFETS/外管局/中行当日汇率并跨年续期
              </div>
            </div>
            <AppleSwitch
              disabled={!canEditBusiness}
              checked={config.autoSyncEnabled}
              onChange={(checked) => setConfig((prev) => ({ ...prev, autoSyncEnabled: checked }))}
              ariaLabel="启用各类日历定时自动更新"
            />
          </div>

          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="text-sm font-medium text-[#1C1C1E]">
                不支持自动更新时自动设手动提醒
              </div>
              <div className="text-xs text-[#6E6E73]">
                自动推送至待办 / 微信 / .ics，核验归档后自动停催
              </div>
            </div>
            <AppleSwitch
              disabled={!canEditBusiness}
              checked={config.autoManualReminderEnabled}
              onChange={(checked) =>
                setConfig((prev) => ({ ...prev, autoManualReminderEnabled: checked }))
              }
              ariaLabel="不支持自动更新时自动设置手动更新提醒"
            />
          </div>
        </div>

        <div className="px-3.5 py-2.5 bg-[#FAFAFC] border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 text-sm min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#52525B]">自定义日历手动复核周期</span>
              <div className="min-w-[124px]">
                <AppleSelect
                  disabled={!canEditBusiness}
                  value={config.customCalendarReviewCycle}
                  onChange={(v) =>
                    setConfig((prev) => ({
                      ...prev,
                      customCalendarReviewCycle: v as CustomReviewCycle,
                    }))
                  }
                  options={[
                    { value: 'monthly', label: '每月复核' },
                    { value: 'quarterly', label: '每季复核' },
                    { value: 'annual', label: '每年复核' },
                  ]}
                />
              </div>
            </div>

            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <AppleSwitch
                disabled={!canEditBusiness}
                checked={config.staticIcsReminderEnabled}
                onChange={(checked) =>
                  setConfig((prev) => ({ ...prev, staticIcsReminderEnabled: checked }))
                }
                ariaLabel="开启静态 .ics 月度重新导出提醒"
              />
              <span className="text-xs text-[#52525B] leading-snug min-w-0">
                静态 .ics 离线导入月度刷新提醒（适合安卓原生日历）
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={!canEditBusiness || savingConfig}
            onClick={handleSaveConfig}
            className="btn-md btn-primary shrink-0"
          >
            {savingConfig
              ? '保存中...'
              : isAdmin
                ? '保存并应用提醒策略'
                : '提交管理员审批'}
          </button>
        </div>
      </div>

      {/* 7-Category Calendar Sync List — Flat Hairline Rows */}
      {loading || !status ? (
        <div className="text-sm text-[#8E8E93] py-3">正在读取各类日历更新状态...</div>
      ) : (
        <div className="rounded-xl border border-black/[0.08] divide-y divide-black/[0.06] overflow-hidden bg-white">
          {status.sources.map((src) => {
            const modeMeta = MODE_BADGE[src.mode];
            const stMeta = STATUS_BADGE[src.status];
            const firstReminder =
              src.manualReminderIds.length > 0
                ? reminderById.get(src.manualReminderIds[0])
                : undefined;

            return (
              <div
                key={src.key}
                className="px-3.5 py-2.5 hover:bg-[#FAFAFC]/80 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-[#1C1C1E]">{src.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${modeMeta.pill}`}
                    >
                      {modeMeta.short}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${stMeta.pill}`}
                    >
                      {src.status === 'synced' && <CheckCircle2 className="w-3 h-3" />}
                      {src.status === 'manual_required' && <BellRing className="w-3 h-3" />}
                      {src.status === 'error' && <ShieldAlert className="w-3 h-3" />}
                      {stMeta.label}
                    </span>
                  </div>

                  <p className="text-xs text-[#52525B] leading-relaxed">{src.summary}</p>

                  {src.key === 'holidays' && holidayYears.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6E6E73] pt-0.5 tabular-nums">
                      {holidayYears.map((hy) => (
                        <span key={hy.year} className="inline-flex items-center gap-1.5">
                          <span className="font-medium text-[#1C1C1E]">{hy.year} 年</span>
                          <span>
                            放假 {hy.holidayCount} 天 · 补班 {hy.makeupCount} 天
                          </span>
                          {hy.papers.map((paperUrl, idx) => (
                            <a
                              key={paperUrl}
                              href={paperUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-[#007AFF] hover:underline font-medium"
                            >
                              公文{hy.papers.length > 1 ? idx + 1 : ''}
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          ))}
                        </span>
                      ))}
                    </div>
                  )}

                  {(src.detail || (src.autoReminderActive && firstReminder)) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs pt-0.5">
                      {src.detail && (
                        <span className="inline-flex items-center gap-1 text-[#9A4E00]">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>{src.detail}</span>
                        </span>
                      )}
                      {src.autoReminderActive && firstReminder && (
                        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#8A4600]">
                          <span className="tabular-nums">
                            已设提醒：{firstReminder.title}（{firstReminder.deadlineDate}
                            {src.manualReminderIds.length > 1
                              ? ` 等 ${src.manualReminderIds.length} 项`
                              : ''}
                            ）
                          </span>
                          {onOpenOccurrence && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenOccurrence(firstReminder.periodKey, firstReminder.id)
                              }
                              className="text-[#007AFF] hover:underline font-medium shrink-0 cursor-pointer"
                            >
                              查看提醒
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 shrink-0 text-xs">
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#8E8E93] tabular-nums whitespace-nowrap">
                    <Clock className="w-3 h-3 shrink-0" />
                    {src.lastSyncedAt
                      ? formatShanghaiTime(src.lastSyncedAt)
                      : src.lastCheckedAt
                        ? formatShanghaiTime(src.lastCheckedAt)
                        : '待巡检'}
                  </span>
                  {src.sourceUrl && (
                    <a
                      href={src.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#007AFF] hover:underline font-medium shrink-0"
                    >
                      官方源
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {canEditBusiness && src.supportsAutoUpdate && src.status !== 'not_enabled' && (
                    <button
                      type="button"
                      disabled={runningTarget !== null}
                      onClick={() => handleRunSync(src.key)}
                      className="btn-sm btn-secondary shrink-0"
                      title={`立即检查并同步${src.name}`}
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 shrink-0 ${
                          runningTarget === src.key ? 'animate-spin' : ''
                        }`}
                      />
                      同步
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
