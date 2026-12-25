import { ArrowRight, Ban, CheckCircle2, ChevronRight, Clock, Lock, ShieldCheck } from 'lucide-react';
import { CATEGORY_STYLE, STATUS_STYLE, type OccurrenceItem } from '../api';

interface ChecklistTableProps {
  occurrences: OccurrenceItem[];
  allowSoloMode: boolean;
  busyId: string | null;
  variant?: 'table' | 'compact';
  emptyMessage?: string;
  onOpenOccurrence: (occ: OccurrenceItem) => void;
  onQuickComplete: (occ: OccurrenceItem) => void;
}

function formatCountdown(occ: OccurrenceItem) {
  if (occ.status === 'voided') {
    return <span className="text-[#8E8E93] font-medium">已作废停催</span>;
  }
  if (occ.status === 'filed') {
    return <span className="text-[#1D7A36] font-medium">已自动停催</span>;
  }
  if (occ.workdaysRemaining < 0) {
    return (
      <span className="text-[#D70015] font-semibold tabular-nums">
        已逾期 {Math.abs(occ.workdaysRemaining)} 工作日
      </span>
    );
  }
  if (occ.workdaysRemaining === 0) {
    return <span className="text-[#D70015] font-semibold">今天截止</span>;
  }
  if (occ.workdaysRemaining <= 3) {
    return (
      <span className="text-[#FF3B30] font-semibold tabular-nums">
        剩 {occ.workdaysRemaining} 工作日
      </span>
    );
  }
  return (
    <span className="text-[#6E6E73] tabular-nums">剩 {occ.workdaysRemaining} 工作日</span>
  );
}

export function ChecklistTable({
  occurrences,
  allowSoloMode,
  busyId,
  variant = 'table',
  emptyMessage,
  onOpenOccurrence,
  onQuickComplete,
}: ChecklistTableProps) {
  if (occurrences.length === 0) {
    return (
      <div className="py-10 px-4 text-center text-sm text-[#8E8E93]">
        {emptyMessage || '当前筛选条件下暂无事项，可点击「新增事项」或切换月份查看。'}
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div className="divide-y divide-black/[0.06]">
        {occurrences.map((occ) => {
          const cat = CATEGORY_STYLE[occ.category];
          const st = STATUS_STYLE[occ.status];
          const isFiled = occ.status === 'filed';
          const isVoided = occ.status === 'voided';
          const isClosed = isFiled || isVoided;
          const canQuick = !isClosed && (!occ.requireDualReview || allowSoloMode);
          const fxSnippet =
            occ.category === 'fx_rebate' &&
            occ.fxRates &&
            (occ.fxRates.quoteUnit === 'USD' ? occ.fxRates.cny : occ.fxRates.usd)
              ? occ.fxRates.quoteUnit === 'USD'
                ? `CNY/USD ${occ.fxRates.cny}${occ.fxRates.eur ? ` · EUR/USD ${occ.fxRates.eur}` : ''}`
                : `USD ${occ.fxRates.usd}${occ.fxRates.eur ? ` · EUR ${occ.fxRates.eur}` : ''}`
              : '';
          const hasExtra = Boolean(
            (occ.isRolloverExtended && occ.rolloverReason) ||
              (occ.manualOverride && occ.category !== 'note') ||
              fxSnippet ||
              occ.note
          );

          return (
            <div
              key={occ.id}
              onClick={() => onOpenOccurrence(occ)}
              className={`px-3.5 py-2 hover:bg-[#FAFAFC] transition-colors cursor-pointer space-y-1 ${
                isClosed ? 'opacity-70' : ''
              }`}
            >
              {/* Row 1: Category Pill + Title + Status Badge */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 ${cat.pill}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${cat.dot}`} />
                    {cat.short}
                  </span>
                  <span
                    title={occ.title}
                    className={`text-sm font-medium truncate ${
                      isClosed ? 'line-through text-[#8E8E93]' : 'text-[#1C1C1E]'
                    }`}
                  >
                    {occ.title}
                  </span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 ${st.pill}`}
                >
                  {isVoided ? (
                    <Ban className="w-3 h-3" />
                  ) : isFiled ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : occ.status === 'preparer_checked' ? (
                    <ShieldCheck className="w-3 h-3" />
                  ) : (
                    <Clock className="w-3 h-3" />
                  )}
                  {st.label}
                </span>
              </div>

              {/* Row 2: Window + Countdown + Assignees + Quick Actions */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-[#6E6E73] min-w-0">
                  <span className="tabular-nums whitespace-nowrap">
                    {occ.startDate === occ.deadlineDate
                      ? occ.deadlineDate.slice(5)
                      : `${occ.startDate.slice(5)}–${occ.deadlineDate.slice(5)}`}
                  </span>
                  <span className="text-[#C7C7CC]" aria-hidden="true">
                    ·
                  </span>
                  <span className="whitespace-nowrap">{formatCountdown(occ)}</span>
                  {(occ.preparerName || occ.requireDualReview) && (
                    <>
                      <span className="text-[#C7C7CC] hidden sm:inline" aria-hidden="true">
                        ·
                      </span>
                      <span className="hidden sm:inline-flex items-center gap-0.5 whitespace-nowrap">
                        <span>{occ.preparerName || '待指派'}</span>
                        {occ.requireDualReview && (
                          <>
                            <ArrowRight className="w-3 h-3 text-[#AEAEB2]" />
                            <span>{occ.reviewerName || '复核人'}</span>
                          </>
                        )}
                      </span>
                    </>
                  )}
                </div>

                <div
                  className="inline-flex items-center gap-1.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {canQuick && (
                    <button
                      type="button"
                      disabled={busyId === occ.id}
                      onClick={() => onQuickComplete(occ)}
                      className="btn-xs btn-success"
                    >
                      办结
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenOccurrence(occ)}
                    className={`btn-xs ${
                      !isClosed && occ.status === 'preparer_checked'
                        ? 'btn-primary'
                        : 'btn-secondary'
                    }`}
                  >
                    {isClosed ? '留痕' : occ.requireDualReview ? '复核' : '详情'}
                  </button>
                </div>
              </div>

              {/* Optional Row 3: Rollover / Manual Lock / FX / Note */}
              {hasExtra && (
                <div className="flex items-center flex-wrap gap-1.5 text-[11.5px] text-[#6E6E73]">
                  {occ.manualOverride && occ.category !== 'note' && (
                    <span
                      title={
                        occ.manualOverrideReason ||
                        '已手工锁定，自动刷新不会覆盖此事项'
                      }
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#5856D6]/12 text-[#4338CA] font-medium"
                    >
                      <Lock className="w-2.5 h-2.5 shrink-0" />
                      {occ.ruleCode === 'custom_manual' ? '手工新增' : '手工锁定 · 防刷'}
                    </span>
                  )}
                  {occ.officialDeadlineDate && occ.officialDeadlineDate !== occ.deadlineDate && (
                    <span className="px-1.5 py-0.5 rounded bg-[#007AFF]/10 text-[#0055B3] tabular-nums">
                      官方最新 {occ.officialDeadlineDate.slice(5)}
                    </span>
                  )}
                  {occ.isRolloverExtended && occ.rolloverReason && (
                    <span className="px-1.5 py-0.5 rounded bg-[#FF9500]/10 text-[#9A4E00]">
                      顺延：{occ.rolloverReason}
                    </span>
                  )}
                  {fxSnippet && (
                    <span className="tabular-nums text-[#9A4E00] font-medium">{fxSnippet}</span>
                  )}
                  {occ.note && <span className="truncate max-w-full">{occ.note}</span>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <>
      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-black/[0.06] text-xs font-medium text-[#8E8E93] whitespace-nowrap">
              <th className="py-3 pr-3 min-w-[96px]">事项类型</th>
              <th className="py-3 pr-3">申报 / 合规事项</th>
              <th className="py-3 pr-3 min-w-[126px]">起止窗口</th>
              <th className="py-3 pr-3 min-w-[104px]">倒计时</th>
              <th className="py-3 pr-3 min-w-[126px]">经办 / 复核</th>
              <th className="py-3 pr-3 min-w-[126px]">状态</th>
              <th className="py-3 text-right min-w-[154px]">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/[0.06]">
            {occurrences.map((occ) => {
              const cat = CATEGORY_STYLE[occ.category];
              const st = STATUS_STYLE[occ.status];
              const isFiled = occ.status === 'filed';
              const isVoided = occ.status === 'voided';
              const isClosed = isFiled || isVoided;
              const canQuick = !isClosed && (!occ.requireDualReview || allowSoloMode);

              return (
                <tr
                  key={occ.id}
                  onClick={() => onOpenOccurrence(occ)}
                  className={`hover:bg-[#F2F2F7]/55 transition cursor-pointer ${
                    isClosed ? 'text-[#8E8E93]' : 'text-[#1C1C1E]'
                  }`}
                >
                  <td className="py-3.5 pr-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${cat.pill}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${cat.dot}`} />
                      {cat.short}
                    </span>
                  </td>
                  <td className="py-3.5 pr-3">
                    <div
                      className={`text-sm font-medium ${
                        isClosed ? 'line-through text-[#8E8E93]' : 'text-[#1C1C1E]'
                      }`}
                    >
                      {occ.title}
                    </div>
                    <div className="flex items-center flex-wrap gap-1.5 mt-0.5 text-xs text-[#6E6E73]">
                      {occ.manualOverride && occ.category !== 'note' && (
                        <span
                          title={
                            occ.manualOverrideReason ||
                            '已手工锁定，自动刷新不会覆盖此事项'
                          }
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#5856D6]/12 text-[#4338CA] font-medium"
                        >
                          <Lock className="w-3 h-3 shrink-0" />
                          {occ.ruleCode === 'custom_manual' ? '手工新增 · 防刷' : '手工锁定 · 防刷'}
                        </span>
                      )}
                      {occ.officialDeadlineDate && occ.officialDeadlineDate !== occ.deadlineDate && (
                        <span className="px-1.5 py-0.5 rounded bg-[#007AFF]/10 text-[#0055B3] tabular-nums">
                          官方最新 {occ.officialDeadlineDate}
                        </span>
                      )}
                      {occ.isRolloverExtended && occ.rolloverReason && (
                        <span className="px-1.5 py-0.5 rounded bg-[#FF9500]/10 text-[#9A4E00]">
                          顺延：{occ.rolloverReason}
                        </span>
                      )}
                      {occ.category === 'fx_rebate' &&
                        occ.fxRates &&
                        (occ.fxRates.quoteUnit === 'USD' ? occ.fxRates.cny : occ.fxRates.usd) && (
                          <span className="tabular-nums text-[#9A4E00] font-medium">
                            {occ.fxRates.quoteUnit === 'USD'
                              ? `CNY/USD ${occ.fxRates.cny}${occ.fxRates.eur ? ` · EUR/USD ${occ.fxRates.eur}` : ''}`
                              : `USD ${occ.fxRates.usd}${occ.fxRates.eur ? ` · EUR ${occ.fxRates.eur}` : ''}`}
                          </span>
                        )}
                      {occ.note && <span className="truncate max-w-xs">{occ.note}</span>}
                    </div>
                  </td>
                  <td className="py-3.5 pr-3 text-sm tabular-nums text-[#6E6E73] whitespace-nowrap">
                    {occ.startDate === occ.deadlineDate
                      ? occ.deadlineDate.slice(5)
                      : `${occ.startDate.slice(5)} – ${occ.deadlineDate.slice(5)}`}
                  </td>
                  <td className="py-3.5 pr-3 text-xs whitespace-nowrap">{formatCountdown(occ)}</td>
                  <td className="py-3.5 pr-3 text-xs text-[#6E6E73] whitespace-nowrap">
                    <div className="flex items-center gap-1">
                      <span>{occ.preparerName || '待指派'}</span>
                      {occ.requireDualReview && (
                        <>
                          <ArrowRight className="w-3 h-3 text-[#AEAEB2]" />
                          <span>{occ.reviewerName || '复核人'}</span>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 pr-3">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${st.pill}`}
                    >
                      {isVoided ? (
                        <Ban className="w-3.5 h-3.5" />
                      ) : isFiled ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : occ.status === 'preparer_checked' ? (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      {st.label}
                    </span>
                  </td>
                  <td
                    className="py-3.5 text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-2">
                      {canQuick && (
                        <button
                          type="button"
                          disabled={busyId === occ.id}
                          onClick={() => onQuickComplete(occ)}
                          className="btn-sm btn-success"
                        >
                          一键办结
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenOccurrence(occ)}
                        className={`btn-sm ${
                          !isClosed && occ.status === 'preparer_checked'
                            ? 'btn-primary'
                            : 'btn-secondary'
                        }`}
                      >
                        {isClosed ? '查看留痕' : occ.requireDualReview ? '进入复核' : '详情'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Authentic Apple iOS Grouped Inset List */}
      <div className="md:hidden divide-y divide-black/[0.06] -mx-1">
        {occurrences.map((occ) => {
          const cat = CATEGORY_STYLE[occ.category];
          const st = STATUS_STYLE[occ.status];
          const isFiled = occ.status === 'filed';
          const isVoided = occ.status === 'voided';
          const isClosed = isFiled || isVoided;
          const canQuick = !isClosed && (!occ.requireDualReview || allowSoloMode);

          return (
            <div
              key={occ.id}
              onClick={() => onOpenOccurrence(occ)}
              className={`py-3 px-2 flex items-start gap-3 active:bg-[#F2F2F7] transition ${
                isClosed ? 'opacity-60' : ''
              }`}
            >
              <div className={`w-1 self-stretch rounded-full shrink-0 my-0.5 ${cat.bar}`} />
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-sm font-medium truncate ${
                      isClosed ? 'line-through text-[#8E8E93]' : 'text-[#1C1C1E]'
                    }`}
                  >
                    {occ.title}
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#C7C7CC] shrink-0" />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-[#6E6E73]">
                  <span className="tabular-nums inline-flex items-center gap-1.5">
                    <span>截止 {occ.deadlineDate}</span>
                    {occ.manualOverride && occ.category !== 'note' && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#5856D6]/12 text-[#4338CA] text-[10.5px] font-medium">
                        <Lock className="w-2.5 h-2.5" />
                        {occ.ruleCode === 'custom_manual' ? '手工' : '已锁'}
                      </span>
                    )}
                  </span>
                  {formatCountdown(occ)}
                </div>
                <div
                  className="flex items-center justify-between gap-2 pt-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${st.pill}`}>
                    {st.label}
                  </span>
                  {canQuick && (
                    <button
                      type="button"
                      disabled={busyId === occ.id}
                      onClick={() => onQuickComplete(occ)}
                      className="btn-sm btn-success"
                    >
                      一键办结
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
