import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ALL_TRACK_CATEGORIES,
  DEFAULT_FX_DISPLAY_CONFIG,
  FINANCE_TRACK_CATEGORIES,
  FX_CURRENCY_MAP,
  getFxRateValueForCurrency,
  normalizeFxDisplayConfig,
  shanghaiNowParts,
  type TrackCategory,
  type WorkspaceRole,
} from '@cc/core';
import {
  CATEGORY_STYLE,
  getFxBenchmarkMeta,
  type CalendarMonthResponse,
  type OccurrenceItem,
  type WorkspaceSummary,
} from '../api';
import { CalendarMonthGrid } from './CalendarMonthGrid';
import { ChecklistTable } from './ChecklistTable';
import type { ToastTone } from './ToastNotification';

type StatusFilter = 'all' | 'pending' | 'filed';

interface HomeWorkspaceProps {
  month: string;
  calData: CalendarMonthResponse;
  activeWs: WorkspaceSummary | undefined;
  myRole: WorkspaceRole;
  activeTracks: Set<TrackCategory>;
  selectedDate: string | null;
  busyId: string | null;
  fxSyncing: boolean;
  onShiftMonth: (delta: number) => void;
  onJumpMonth: (targetMonth: string) => void;
  onToggleTrack: (t: TrackCategory) => void;
  onResetTracks: () => void;
  onSelectDate: (date: string | null) => void;
  onOpenOccurrence: (occId: string) => void;
  onQuickAddDate: (date: string) => void;
  onQuickComplete: (occ: OccurrenceItem) => void;
  onSyncMonthFx: () => void;
  onOpenFxDisplayModal: () => void;
  onOpenExport: () => void;
  onNotify: (msg: string, tone?: ToastTone) => void;
}

export function HomeWorkspace({
  month,
  calData,
  activeWs,
  myRole,
  activeTracks,
  selectedDate,
  busyId,
  fxSyncing,
  onShiftMonth,
  onJumpMonth,
  onToggleTrack,
  onResetTracks,
  onSelectDate,
  onOpenOccurrence,
  onQuickAddDate,
  onQuickComplete,
  onSyncMonthFx,
  onOpenFxDisplayModal,
  onOpenExport,
  onNotify,
}: HomeWorkspaceProps) {
  const [activeFxIdx, setActiveFxIdx] = useState(0);
  const [showAllFxRates, setShowAllFxRates] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [showFullTable, setShowFullTable] = useState(false);

  useEffect(() => {
    setShowAllFxRates(false);
  }, [activeWs?.fxDisplay]);

  const allMonthOccs = calData.occurrences;
  const activeMonthOccs = useMemo(
    () => allMonthOccs.filter((o) => o.status !== 'voided'),
    [allMonthOccs]
  );
  const filedCount = useMemo(
    () => activeMonthOccs.filter((o) => o.status === 'filed').length,
    [activeMonthOccs]
  );
  const progressPct =
    activeMonthOccs.length > 0 ? Math.round((filedCount / activeMonthOccs.length) * 100) : 0;
  const nextUrgent = useMemo(
    () => activeMonthOccs.find((o) => o.status !== 'filed') ?? activeMonthOccs[0] ?? null,
    [activeMonthOccs]
  );

  // Per-category counts across current month (excluding voided) for filter pills
  const trackCounts = useMemo(() => {
    const map: Partial<Record<TrackCategory, number>> = {};
    for (const o of activeMonthOccs) {
      map[o.category] = (map[o.category] ?? 0) + 1;
    }
    return map;
  }, [activeMonthOccs]);

  // Occurrences filtered by active tracks & selected date (calendar displays track-filtered; panel displays date+status filtered)
  const calendarOccurrences = useMemo(
    () => allMonthOccs.filter((o) => activeTracks.has(o.category)),
    [allMonthOccs, activeTracks]
  );

  const dateFilteredOccurrences = useMemo(() => {
    if (!selectedDate) return calendarOccurrences;
    return calendarOccurrences.filter(
      (o) => selectedDate >= o.startDate && selectedDate <= o.deadlineDate
    );
  }, [calendarOccurrences, selectedDate]);

  const panelCounts = useMemo(() => {
    let pending = 0;
    let filed = 0;
    for (const o of dateFilteredOccurrences) {
      if (o.status === 'filed') filed += 1;
      else if (o.status !== 'voided') pending += 1;
    }
    return { all: dateFilteredOccurrences.length, pending, filed };
  }, [dateFilteredOccurrences]);

  const panelOccurrences = useMemo(() => {
    if (statusFilter === 'pending') {
      return dateFilteredOccurrences.filter((o) => o.status !== 'filed' && o.status !== 'voided');
    }
    if (statusFilter === 'filed') {
      return dateFilteredOccurrences.filter((o) => o.status === 'filed');
    }
    return dateFilteredOccurrences;
  }, [dateFilteredOccurrences, statusFilter]);

  // FX benchmark resolution
  const fxCards = useMemo(() => {
    if (calData.effectiveFxBenchmarks && calData.effectiveFxBenchmarks.length > 0) {
      return calData.effectiveFxBenchmarks;
    }
    return activeMonthOccs
      .filter((o) => o.category === 'fx_rebate')
      .map((occ) => ({
        ruleCode: occ.ruleCode,
        title: occ.title,
        occurrenceId: occ.id,
        sourcePeriodKey: occ.periodKey,
        effectiveDate: occ.deadlineDate,
        fromPreviousMonth: false,
        currentMonthPubDate: undefined,
        currentMonthOccurrenceId: undefined,
        fxRates: occ.fxRates,
        occurrence: occ,
      }));
  }, [calData.effectiveFxBenchmarks, activeMonthOccs]);

  const safeFxIdx = activeFxIdx < fxCards.length ? activeFxIdx : 0;
  const fxCard = fxCards[safeFxIdx] ?? null;
  const fxOccMeta = fxCard ? getFxBenchmarkMeta(fxCard.ruleCode, fxCard.title) : null;
  const isAllTracksActive = activeTracks.size === ALL_TRACK_CATEGORIES.length;
  const todayMonth = calData.today?.slice(0, 7) || '2026-12';
  const monthNum = Number(month.slice(5, 7));

  const renderFxSection = () => {
    const isSafe =
      fxCard?.ruleCode === 'fx_safe_month_end_usd' || fxCard?.fxRates?.quoteUnit === 'USD';
    const isFuture = Boolean(fxCard && calData.today && fxCard.effectiveDate > calData.today);
    const fxDisplay = normalizeFxDisplayConfig(activeWs?.fxDisplay ?? DEFAULT_FX_DISPLAY_CONFIG);
    const selectedCodes = fxDisplay.currencies;
    const hiddenCount = Math.max(0, selectedCodes.length - fxDisplay.maxDisplay);
    const visibleCodes = showAllFxRates
      ? selectedCodes
      : selectedCodes.slice(0, fxDisplay.maxDisplay);

    const rateItems = visibleCodes.map((code) => {
      const meta = FX_CURRENCY_MAP[code];
      return {
        code,
        label: isSafe ? meta.safeCardLabel : meta.cfetsCardLabel,
        pairLabel: isSafe ? meta.safePairLabel : meta.cfetsPairLabel,
        value: getFxRateValueForCurrency(fxCard?.fxRates, code, isSafe),
      };
    });
    const hasAnyRate = rateItems.some((item) => Boolean(item.value));
    const primaryVal = rateItems[0]?.value;
    const isAutoSynced =
      fxCard?.fxRates?.source === 'cfets_auto' ||
      fxCard?.fxRates?.source === 'safe_auto' ||
      fxCard?.fxRates?.source === 'boc_auto';
    const isRolledDate = Boolean(
      fxCard?.fxRates?.baseDate && fxCard && fxCard.fxRates.baseDate !== fxCard.effectiveDate
    );
    const displayDate =
      fxCard?.fxRates?.baseDate && hasAnyRate
        ? isRolledDate
          ? `${fxCard.fxRates.baseDate} (顺取)`
          : fxCard.fxRates.baseDate
        : fxCard
          ? fxCard.effectiveDate
          : `${month}-01`;
    const copyPairs = rateItems
      .filter((item) => Boolean(item.value))
      .map((item) => `${item.pairLabel} ${item.value}`)
      .join(' | ');
    const copyText = copyPairs
      ? fxCard?.fromPreviousMonth
        ? `${month}适用 ${fxOccMeta?.short || ''}(${displayDate}) ${copyPairs}`
        : `${displayDate} ${fxOccMeta?.short || ''} ${copyPairs}`
      : '';

    const sourceSubtitle = (() => {
      if (!fxCard) return '中国外汇交易中心中间价';
      if (!hasAnyRate && isFuture) {
        return fxCard.fromPreviousMonth
          ? `预计 ${fxCard.effectiveDate.slice(5)} 官方公布后自动同步为 ${monthNum} 月适用`
          : `预计 ${fxCard.effectiveDate.slice(5)} 官方公布后自动同步`;
      }
      if (fxCard.fromPreviousMonth) {
        const pubHint = fxCard.currentMonthPubDate
          ? ` · 下月率 ${fxCard.currentMonthPubDate.slice(5)} 公布`
          : '';
        return isSafe
          ? `取上月末（${displayDate.slice(5)}）外管局折算率${pubHint}`
          : `取上月第3周三（${displayDate.slice(5)}）中间价${pubHint}`;
      }
      return fxOccMeta ? fxOccMeta.source : '中国外汇交易中心中间价';
    })();

    const enabledFxCount =
      fxCards.length || activeWs?.fxBenchmarks?.filter((b) => b.enabled).length || 1;

    return (
      <div className="ios-card px-4 py-2.5 flex flex-col justify-between gap-1.5 min-w-0">
        {/* Line 1: Title + Inline Multi-Benchmark Switcher + Sync Status & Date */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="text-[#52525B] font-medium whitespace-nowrap">
              当月外汇基准（已启 {enabledFxCount} 口径）
            </span>
            {fxCards.length > 1 && (
              <div className="flex items-center gap-1 flex-wrap">
                {fxCards.map((item, idx) => {
                  const meta = getFxBenchmarkMeta(item.ruleCode, item.title);
                  const isActive = idx === safeFxIdx;
                  return (
                    <button
                      key={`${item.ruleCode}-${item.occurrenceId}`}
                      type="button"
                      onClick={() => setActiveFxIdx(idx)}
                      className={`h-5 px-2 rounded-md text-[11px] leading-none transition cursor-pointer tabular-nums ${
                        isActive
                          ? 'bg-[#007AFF]/12 text-[#0055B3] font-semibold'
                          : 'bg-[#F2F2F7] text-[#52525B] hover:bg-[#E5E5EA]'
                      }`}
                    >
                      {meta.short} {item.effectiveDate.slice(5)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {fxCard?.fromPreviousMonth && (
              <span className="px-1.5 py-0.5 rounded bg-[#007AFF]/10 text-[#0055B3] text-[11px] font-medium">
                {monthNum}月适用
              </span>
            )}
            {hasAnyRate && isAutoSynced && (
              <span className="px-1.5 py-0.5 rounded bg-[#34C759]/12 text-[#1D7A36] text-[11px] font-medium">
                自动同步
              </span>
            )}
            <span className="text-[#52525B] font-medium tabular-nums">{displayDate}</span>
          </div>
        </div>

        {/* Line 2: Spacious Currency Rates Strip */}
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums">
          {!hasAnyRate ? (
            <>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xs text-[#52525B]">
                  {rateItems[0]?.label || (isSafe ? 'CNY/USD' : 'USD')}
                </span>
                <span
                  className={`text-[15px] font-bold ${
                    isFuture ? 'text-[#8E8E93] font-semibold' : 'text-[#9A4E00]'
                  }`}
                >
                  {primaryVal || (isFuture ? '待公布' : '待同步')}
                </span>
              </div>
              {rateItems[1] && (
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xs text-[#52525B]">{rateItems[1].label}</span>
                  <span className="text-[15px] font-bold text-[#1C1C1E]">--</span>
                </div>
              )}
            </>
          ) : (
            <>
              {rateItems.map((item) => (
                <div key={item.code} className="flex items-baseline gap-1">
                  <span className="text-xs text-[#52525B]">{item.label}</span>
                  <span className="text-[15px] font-bold text-[#1C1C1E]">{item.value || '--'}</span>
                </div>
              ))}
              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllFxRates((v) => !v)}
                  className="h-5 px-1.5 rounded bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[11px] font-medium text-[#52525B] cursor-pointer"
                >
                  {showAllFxRates ? '收起' : `+${hiddenCount}`}
                </button>
              )}
            </>
          )}
        </div>

        {/* Line 3: Source Subtitle + Compact Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 text-xs text-[#52525B]">
          <span className="truncate min-w-0 max-w-full" title={sourceSubtitle}>
            {sourceSubtitle}
          </span>
          {fxCard && (
            <div className="flex items-center gap-2.5 shrink-0">
              {copyText && (
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(copyText);
                    onNotify(`已复制 ${copyText}`, 'success');
                  }}
                  className="inline-flex items-center gap-0.5 text-[#007AFF] hover:underline font-medium cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  复制
                </button>
              )}
              {myRole !== 'viewer' && (
                <button
                  type="button"
                  disabled={fxSyncing}
                  onClick={onSyncMonthFx}
                  title="立即同步本月生效的所有官方汇率"
                  className="inline-flex items-center gap-0.5 text-[#007AFF] hover:underline font-medium cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${fxSyncing ? 'animate-spin' : ''}`} />
                  {fxSyncing ? '同步中' : '同步'}
                </button>
              )}
              {myRole !== 'viewer' && (
                <button
                  type="button"
                  onClick={onOpenFxDisplayModal}
                  title="自定义显示币种与数量上限"
                  className="inline-flex items-center gap-0.5 text-[#007AFF] hover:underline font-medium cursor-pointer"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  币种
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenOccurrence(fxCard.occurrenceId)}
                className="text-[#007AFF] hover:underline font-medium cursor-pointer"
              >
                维护
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3.5">
      {/* Row 1: Two Rounded Bento Cards aligned pixel-for-pixel with Calendar (Left) & Checklist (Right) */}
      <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_450px] 2xl:grid-cols-[minmax(0,1fr)_500px] gap-3.5 items-stretch">
        {/* Top-Left Card: Official FX Benchmarks */}
        {renderFxSection()}

        {/* Top-Right Card: Next Deadline + Monthly Archive Progress */}
        <div className="ios-card px-4 py-2.5 flex flex-col justify-between gap-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-[#52525B] font-medium min-w-0">
              <span className="shrink-0">最近截止</span>
              <span className="text-[#C7C7CC]" aria-hidden="true">
                ·
              </span>
              <span className="text-[#6E6E73] truncate">
                {activeWs?.allowSoloMode ? '单人高效模式' : '双人交叉复核'}
              </span>
            </div>
            {nextUrgent && (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-medium tabular-nums shrink-0 ${
                  nextUrgent.status === 'filed'
                    ? 'bg-[#34C759]/12 text-[#1D7A36]'
                    : 'bg-[#FF3B30]/10 text-[#D70015]'
                }`}
              >
                {nextUrgent.status === 'filed'
                  ? '全数归档'
                  : nextUrgent.workdaysRemaining >= 0
                    ? `剩 ${nextUrgent.workdaysRemaining} 工作日`
                    : `逾期 ${Math.abs(nextUrgent.workdaysRemaining)} 工作日`}
              </span>
            )}
          </div>

          {nextUrgent ? (
            <button
              type="button"
              onClick={() => onOpenOccurrence(nextUrgent.id)}
              title={`点击查看「${nextUrgent.title}」详情`}
              className="text-left text-sm font-semibold text-[#1C1C1E] hover:text-[#007AFF] transition truncate block max-w-full cursor-pointer"
            >
              {nextUrgent.title}
            </button>
          ) : (
            <div className="text-sm font-semibold text-[#1C1C1E]">本月暂无待办</div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-[#52525B] tabular-nums">
              <span className="truncate">
                {nextUrgent
                  ? nextUrgent.status === 'filed'
                    ? '剩余催办提醒已自动停催'
                    : (() => {
                        if (nextUrgent.notifyEnabled === false) {
                          return `截止 ${nextUrgent.deadlineDate} · 已关闭提醒`;
                        }
                        const nowParts = shanghaiNowParts();
                        const nextRem =
                          nextUrgent.computedReminders.find(
                            (r) =>
                              r.triggerDate > nowParts.ymd ||
                              (r.triggerDate === nowParts.ymd && r.triggerTime >= nowParts.hhmm)
                          ) ??
                          nextUrgent.computedReminders[nextUrgent.computedReminders.length - 1];
                        if (nextRem) {
                          return `截止 ${nextUrgent.deadlineDate} · ${nextRem.triggerDate} ${nextRem.triggerTime} 提醒`;
                        }
                        return `截止 ${nextUrgent.deadlineDate}`;
                      })()
                  : '双击日期格或点击新增事项'}
              </span>
              <span className="font-semibold text-[#1C1C1E] shrink-0">
                归档 {filedCount}/{activeMonthOccs.length} ({progressPct}%)
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-black/[0.06] overflow-hidden">
              <div
                className="h-full bg-[#34C759] rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Row 2: Desktop Split-Pane Cockpit: Primary Calendar (Left) + Full-Height Linked Checklist Workbench (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_450px] 2xl:grid-cols-[minmax(0,1fr)_500px] gap-3.5 lg:items-stretch">
        {/* LEFT COLUMN: Monthly Calendar Surface */}
        <section className="ios-card overflow-hidden flex flex-col">
          {/* Row 1: Month Title + Segmented Nav + Region Pack + Primary Add */}
          <div className="px-4 py-2.5 border-b border-black/[0.06] flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg sm:text-[19px] font-bold text-[#1C1C1E] tabular-nums tracking-tight whitespace-nowrap">
                {month.replace('-', ' 年 ')} 月
              </h1>

              <div className="inline-flex items-center h-[32px] rounded-[8px] border border-black/10 bg-white overflow-hidden box-border">
                <button
                  type="button"
                  title="上一个月"
                  onClick={() => onShiftMonth(-1)}
                  className="w-[32px] h-full flex items-center justify-center hover:bg-[#F2F2F7] text-[#1C1C1E] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => onJumpMonth(todayMonth)}
                  className="h-full px-2.5 text-xs font-medium text-[#FF3B30] hover:bg-[#F2F2F7] border-x border-black/[0.06] cursor-pointer inline-flex items-center justify-center"
                >
                  本月
                </button>
                <button
                  type="button"
                  title="下一个月"
                  onClick={() => onShiftMonth(1)}
                  className="w-[32px] h-full flex items-center justify-center hover:bg-[#F2F2F7] text-[#1C1C1E] cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              {calData.pack && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${
                    calData.pack.status === 'verified_official'
                      ? 'bg-[#34C759]/12 text-[#1D7A36]'
                      : 'bg-[#FF9500]/12 text-[#9A4E00]'
                  }`}
                >
                  {calData.pack.regionName} {calData.pack.year} ·{' '}
                  {calData.pack.status === 'verified_official' ? '官方已核验' : '推算待核验'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {!isAllTracksActive && (
                <button
                  type="button"
                  onClick={onResetTracks}
                  className="text-xs font-medium text-[#007AFF] hover:underline cursor-pointer whitespace-nowrap"
                >
                  恢复全部分类
                </button>
              )}
              <button
                type="button"
                onClick={() => onQuickAddDate(selectedDate ?? `${month}-15`)}
                className="btn-sm btn-primary"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                新增事项
              </button>
            </div>
          </div>

          {/* Row 2: Flat Category Filter Ribbon + Micro Interaction Hint */}
          <div className="px-4 py-1.5 border-b border-black/[0.06] bg-[#FAFAFC]/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={onResetTracks}
                className={`h-[28px] px-2.5 rounded-[7px] text-xs font-medium inline-flex items-center justify-center transition cursor-pointer ${
                  isAllTracksActive
                    ? 'bg-white text-[#1C1C1E] border border-black/10'
                    : 'text-[#6E6E73] hover:text-[#1C1C1E] border border-transparent'
                }`}
              >
                全部
              </button>
              <span className="w-px h-3.5 bg-black/10 mx-0.5" aria-hidden="true" />
              {FINANCE_TRACK_CATEGORIES.map((t) => {
                const st = CATEGORY_STYLE[t];
                const active = activeTracks.has(t);
                const count = trackCounts[t] ?? 0;
                return (
                  <button
                    key={t}
                    type="button"
                    title={`${st.label}（本月 ${count} 项）`}
                    onClick={() => onToggleTrack(t)}
                    className={`h-[28px] px-2 rounded-[7px] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer border ${
                      active
                        ? 'bg-white border-black/10 text-[#1C1C1E]'
                        : 'bg-transparent border-transparent text-[#8E8E93] hover:text-[#1C1C1E]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${st.dot} ${active ? '' : 'opacity-35'}`}
                    />
                    <span>{st.short}</span>
                    {count > 0 && (
                      <span
                        className={`text-[11px] tabular-nums ${
                          active ? 'text-[#8E8E93]' : 'text-[#AEAEB2]'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
              <span className="w-px h-3.5 bg-black/10 mx-0.5" aria-hidden="true" />
              {(() => {
                const st = CATEGORY_STYLE.note;
                const active = activeTracks.has('note');
                const count = trackCounts.note ?? 0;
                return (
                  <button
                    type="button"
                    title={`${st.label}（本月 ${count} 项）`}
                    onClick={() => onToggleTrack('note')}
                    className={`h-[28px] px-2 rounded-[7px] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer border ${
                      active
                        ? 'bg-white border-black/10 text-[#1C1C1E]'
                        : 'bg-transparent border-transparent text-[#8E8E93] hover:text-[#1C1C1E]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${st.dot} ${active ? '' : 'opacity-35'}`}
                    />
                    <span>{st.short}</span>
                    {count > 0 && (
                      <span
                        className={`text-[11px] tabular-nums ${
                          active ? 'text-[#8E8E93]' : 'text-[#AEAEB2]'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })()}
            </div>

            <span className="hidden xl:inline text-[11.5px] text-[#8E8E93] whitespace-nowrap">
              单击筛日 · 双击加项
            </span>
          </div>

          {/* Row 3: Edge-to-Edge Apple Month Grid */}
          <CalendarMonthGrid
            month={month}
            today={calData.today}
            holidays={calData.holidays}
            occurrences={calendarOccurrences}
            selectedDate={selectedDate}
            onSelectDate={onSelectDate}
            onNavigateMonth={onJumpMonth}
            onOpenOccurrence={(occ) => onOpenOccurrence(occ.id)}
            onQuickAddDate={onQuickAddDate}
          />
        </section>

        {/* RIGHT COLUMN: Full-Height Linked Compliance Checklist Workbench (Pixel-Aligned with Left Calendar) */}
        <aside className="lg:relative lg:min-h-[480px]">
          <div className="lg:absolute lg:inset-0 ios-card overflow-hidden flex flex-col">
            {/* Workbench Header */}
            <div className="px-3.5 py-2.5 border-b border-black/[0.06] space-y-2 shrink-0 bg-white">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-sm font-semibold text-[#1C1C1E] truncate">
                    {selectedDate
                      ? `${selectedDate.slice(5)} 覆盖事项`
                      : `${monthNum} 月合规事项明细`}
                  </h2>
                  <span className="px-1.5 py-0.5 rounded-full bg-[#F2F2F7] text-[11px] font-semibold text-[#52525B] tabular-nums shrink-0">
                    {panelOccurrences.length}
                  </span>
                  {selectedDate && (
                    <button
                      type="button"
                      onClick={() => onSelectDate(null)}
                      className="text-xs font-medium text-[#007AFF] hover:underline shrink-0 cursor-pointer"
                    >
                      查看全月
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {selectedDate && (
                    <button
                      type="button"
                      onClick={() => onQuickAddDate(selectedDate)}
                      className="btn-xs btn-secondary"
                    >
                      <Plus className="w-3 h-3" />
                      当日
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowFullTable((v) => !v)}
                    title={showFullTable ? '收起下方全宽明细表' : '在下方展开完整多列明细表'}
                    className={`hidden md:inline-flex items-center gap-1 h-[24px] px-2 rounded-[6px] text-xs font-medium transition cursor-pointer ${
                      showFullTable
                        ? 'bg-[#007AFF]/10 text-[#0055B3]'
                        : 'text-[#6E6E73] hover:text-[#1C1C1E] hover:bg-[#F2F2F7]'
                    }`}
                  >
                    {showFullTable ? (
                      <>
                        <Minimize2 className="w-3 h-3" />
                        收起全表
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-3 h-3" />
                        全表
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenExport}
                    className="btn-xs btn-secondary lg:hidden"
                  >
                    <Download className="w-3 h-3" />
                    导出
                  </button>
                </div>
              </div>

              {/* Status Filter Segmented Strip */}
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                <div className="inline-flex items-center h-[28px] rounded-[8px] bg-[#F2F2F7] p-[2px] text-xs font-medium box-border">
                  {(
                    [
                      ['all', `全部 ${panelCounts.all}`],
                      ['pending', `待办 ${panelCounts.pending}`],
                      ['filed', `已归档 ${panelCounts.filed}`],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setStatusFilter(k)}
                      className={`h-[24px] px-2.5 rounded-[6px] tabular-nums inline-flex items-center justify-center transition cursor-pointer ${
                        statusFilter === k
                          ? 'bg-white text-[#1C1C1E] shadow-2xs font-semibold'
                          : 'text-[#6E6E73] hover:text-[#1C1C1E]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-[#8E8E93] truncate">归档后自动停催</span>
              </div>
            </div>

            {/* Scrollable Compact Checklist */}
            <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto cc-slim-scroll pb-2">
              <ChecklistTable
                variant="compact"
                occurrences={panelOccurrences}
                allowSoloMode={calData.workspace.allowSoloMode}
                busyId={busyId}
                emptyMessage={
                  selectedDate
                    ? `${selectedDate} 暂无符合当前筛选条件的事项，可点击「当日」新增或「查看全月」。`
                    : statusFilter === 'pending'
                      ? '当前筛选范围内所有事项均已办结归档。'
                      : undefined
                }
                onOpenOccurrence={(occ) => onOpenOccurrence(occ.id)}
                onQuickComplete={onQuickComplete}
              />
            </div>
          </div>
        </aside>
      </div>

      {/* Optional On-Demand Full-Width Classic Table */}
      {showFullTable && (
        <section className="ios-card p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#1C1C1E]">
                {selectedDate
                  ? `${selectedDate} 覆盖的申报与备注（全宽明细）`
                  : `${month.replace('-', ' 年 ')} 月合规事项全宽台账`}
              </h2>
              <p className="text-xs text-[#52525B] mt-0.5">
                勾选已申报归档后自动停止推送并移除系统日历闹钟
              </p>
            </div>
            <div className="flex items-center gap-2">
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => onSelectDate(null)}
                  className="btn-sm btn-secondary"
                >
                  查看全月事项
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowFullTable(false)}
                className="btn-sm btn-secondary"
              >
                <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                收起全表
              </button>
            </div>
          </div>

          <ChecklistTable
            variant="table"
            occurrences={panelOccurrences}
            allowSoloMode={calData.workspace.allowSoloMode}
            busyId={busyId}
            onOpenOccurrence={(occ) => onOpenOccurrence(occ.id)}
            onQuickComplete={onQuickComplete}
          />
        </section>
      )}
    </div>
  );
}
