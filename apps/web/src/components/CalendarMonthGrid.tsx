import { Check, Lock, Plus } from 'lucide-react';
import { daysInMonth, dayOfWeekIso, formatYmd, type HolidayEntry } from '@cc/core';
import { CATEGORY_STYLE, getFxBenchmarkMeta, type OccurrenceItem } from '../api';

interface CalendarMonthGridProps {
  month: string; // YYYY-MM
  today: string;
  holidays: HolidayEntry[];
  occurrences: OccurrenceItem[];
  selectedDate: string | null;
  onSelectDate: (date: string | null) => void;
  onNavigateMonth?: (targetMonth: string) => void;
  onOpenOccurrence: (occ: OccurrenceItem) => void;
  onQuickAddDate: (date: string) => void;
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

export function CalendarMonthGrid({
  month,
  today,
  holidays,
  occurrences,
  selectedDate,
  onSelectDate,
  onOpenOccurrence,
  onQuickAddDate,
}: CalendarMonthGridProps) {
  const [yearNum, monthNum] = month.split('-').map(Number);
  const totalDays = daysInMonth(yearNum, monthNum);
  const firstDow = dayOfWeekIso(formatYmd(yearNum, monthNum, 1)); // 1..7
  const holidayMap = new Map(holidays.map((h) => [h.date, h]));

  const leadingCount = firstDow - 1;
  const dayNumbers = Array.from({ length: totalDays }, (_, i) => i + 1);
  // Render only the current month's dates, keeping empty placeholder cells for weekday alignment
  const trailingCount = (7 - ((leadingCount + totalDays) % 7)) % 7;

  return (
    <div>
      {/* Apple iOS Weekday Header */}
      <div className="grid grid-cols-7 text-center text-xs font-medium text-[#6E6E73] py-2 border-b border-black/[0.06] bg-white">
        {WEEKDAYS.map((w, idx) => (
          <div key={w} className={idx >= 5 ? 'text-[#AEAEB2]' : ''}>
            周{w}
          </div>
        ))}
      </div>

      {/* Apple iOS Hairline Month Grid */}
      <div className="grid grid-cols-7 divide-x divide-black/[0.05] [&>*:nth-last-child(-n+7)]:border-b-0">
        {Array.from({ length: leadingCount }, (_, i) => (
          <div
            key={`lead-${i}`}
            aria-hidden="true"
            className="h-[var(--cal-cell-h-sm,58px)] md:h-[var(--cal-cell-h,86px)] border-b border-black/[0.06] bg-[#FAFAFC]/45"
          />
        ))}

        {dayNumbers.map((d) => {
          const ymd = formatYmd(yearNum, monthNum, d);
          const dow = ((firstDow - 1 + (d - 1)) % 7) + 1;
          const isWeekend = dow >= 6;
          const holiday = holidayMap.get(ymd);
          const isRestDay =
            holiday?.type === 'holiday' || (isWeekend && holiday?.type !== 'makeup_workday');
          const isToday = ymd === today;
          const isSelected = ymd === selectedDate;

          const dayDeadlines = occurrences.filter((o) => o.deadlineDate === ymd);
          const daySpans = occurrences.filter(
            (o) => ymd >= o.startDate && ymd <= o.deadlineDate && o.startDate !== o.deadlineDate
          );
          const hasActiveTaxDeadline = dayDeadlines.some(
            (o) =>
              (o.category === 'tax' || o.category === 'social_security') &&
              o.status !== 'filed' &&
              o.status !== 'voided'
          );

          const isPreDeadlineWarn = occurrences.some(
            (o) =>
              o.status !== 'filed' &&
              o.status !== 'voided' &&
              o.category !== 'note' &&
              o.category !== 'fx_rebate' &&
              o.computedReminders.some((r) => r.triggerDate === ymd && r.level === 'warning')
          );

          return (
            <div
              key={ymd}
              data-date={ymd}
              onClick={(e) => {
                if (e.detail > 1) return;
                onSelectDate(isSelected ? null : ymd);
              }}
              onDoubleClick={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                onSelectDate(ymd);
                onQuickAddDate(ymd);
              }}
              title={`单击筛选 ${ymd} · 双击快速新增事项`}
              className={`group relative h-[var(--cal-cell-h-sm,58px)] md:h-[var(--cal-cell-h,86px)] overflow-hidden border-b border-black/[0.06] py-1 px-0.5 sm:px-1.5 flex flex-col justify-between transition-colors cursor-pointer select-none ${
                isSelected
                  ? 'bg-[#007AFF]/[0.06] ring-1 ring-inset ring-[#007AFF]/35'
                  : isRestDay
                    ? 'bg-[#FAFAFC]/75 hover:bg-[#F2F2F7]/65'
                    : 'bg-white hover:bg-[#F2F2F7]/45'
              }`}
            >
              {/* Cell Top Row: Apple iOS Date Circle + Quiet 休/班 Tag + Overflow Count / Hover Add */}
              <div className="flex items-center justify-between gap-0.5 sm:gap-1 shrink-0">
                <div className="flex items-center gap-0.5 sm:gap-1 mx-auto md:mx-0">
                  <span
                    className={`inline-flex items-center justify-center w-[22px] h-[22px] md:w-[var(--cal-day-badge,26px)] md:h-[var(--cal-day-badge,26px)] rounded-full text-[12px] md:text-[13px] font-medium tabular-nums transition shrink-0 ${
                      isToday
                        ? 'bg-[#FF3B30] text-white font-semibold'
                        : isSelected
                          ? 'bg-[#1C1C1E] text-white font-semibold'
                          : hasActiveTaxDeadline
                            ? 'bg-[#FF3B30]/12 text-[#D70015] font-semibold'
                            : isRestDay
                              ? 'text-[#8E8E93]'
                              : 'text-[#1C1C1E]'
                    }`}
                  >
                    {d}
                  </span>
                  {holiday && (
                    <span
                      title={holiday.name}
                      className={`text-[10px] sm:text-[11px] font-medium leading-none ${
                        holiday.type === 'holiday' ? 'text-[#FF3B30]' : 'text-[#007AFF]'
                      }`}
                    >
                      {holiday.type === 'holiday' ? '休' : '班'}
                    </span>
                  )}
                </div>

                <div className="hidden md:flex items-center gap-0.5 shrink-0">
                  {dayDeadlines.length > 2 && (
                    <span
                      title={`当日共 ${dayDeadlines.length} 项截止，点击查看右侧全部明细`}
                      className="px-1.5 py-0.5 rounded-full bg-black/[0.06] text-[10px] font-semibold text-[#52525B] tabular-nums leading-none"
                    >
                      +{dayDeadlines.length - 2}
                    </span>
                  )}
                  <button
                    type="button"
                    title={`在 ${ymd} 添加事项`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onQuickAddDate(ymd);
                    }}
                    onDoubleClick={(e) => e.stopPropagation()}
                    className="opacity-0 group-hover:opacity-100 inline-flex items-center justify-center w-5 h-5 rounded-full hover:bg-black/[0.07] text-[#6E6E73] transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Desktop Event Strips (Apple Calendar translucent inner-tick style) */}
              <div className="hidden md:flex flex-col gap-0.5 my-0.5 min-w-0">
                {dayDeadlines.slice(0, 2).map((occ) => {
                  const st = CATEGORY_STYLE[occ.category] ?? CATEGORY_STYLE.note;
                  const isFiled = occ.status === 'filed';
                  const isVoided = occ.status === 'voided';
                  const fxMeta =
                    occ.category === 'fx_rebate' ? getFxBenchmarkMeta(occ.ruleCode, occ.title) : null;
                  const isSafeFx =
                    occ.ruleCode === 'fx_safe_month_end_usd' || occ.fxRates?.quoteUnit === 'USD';
                  const fxPrimary = isSafeFx ? occ.fxRates?.cny : occ.fxRates?.usd;
                  const isSystemDeadline =
                    (occ.category === 'tax' ||
                      occ.category === 'social_security' ||
                      occ.category === 'stats') &&
                    occ.ruleCode !== 'custom_manual' &&
                    occ.ruleCode !== 'custom_note';
                  const compactTitle = isVoided
                    ? `[废] ${occ.title}`
                    : occ.category === 'fx_rebate' && fxMeta
                      ? fxPrimary
                        ? `${fxMeta.short} ${fxPrimary}`
                        : occ.deadlineDate > today
                          ? `${fxMeta.short} 待公布`
                          : `${fxMeta.short} 待同步`
                      : isSystemDeadline
                        ? `${st.short}截止`
                        : occ.title;

                  const isManualLocked = Boolean(occ.manualOverride && occ.category !== 'note');
                  return (
                    <button
                      key={occ.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenOccurrence(occ);
                      }}
                      onDoubleClick={(e) => e.stopPropagation()}
                      title={`${occ.title}（${occ.startDate} 至 ${occ.deadlineDate}）${isManualLocked ? ` · ${occ.ruleCode === 'custom_manual' ? '手工新增' : '手工锁定（防自动覆盖）'}` : ''}${occ.officialDeadlineDate && occ.officialDeadlineDate !== occ.deadlineDate ? ` · 官方最新 ${occ.officialDeadlineDate}` : ''}${isVoided ? ' · 已作废' : ''}`}
                      className={`w-full text-left flex items-center gap-1 px-1.5 py-[2px] rounded-r-md rounded-l-[2px] text-[11.5px] leading-snug font-medium truncate transition hover:brightness-95 ${
                        isVoided
                          ? 'bg-black/[0.05] text-[#8E8E93] border-l-2 border-l-[#AEAEB2] line-through opacity-65'
                          : `${st.eventStrip} ${isFiled ? 'opacity-50 line-through' : ''}`
                      }`}
                    >
                      {isFiled ? (
                        <Check className="w-3 h-3 shrink-0" />
                      ) : isManualLocked ? (
                        <Lock className="w-2.5 h-2.5 shrink-0 text-[#4338CA]" />
                      ) : null}
                      <span className="truncate tabular-nums">{compactTitle}</span>
                    </button>
                  );
                })}
                {isPreDeadlineWarn && dayDeadlines.length === 0 && (
                  <div className="px-1.5 py-[2px] rounded-r-md rounded-l-[2px] bg-[#FF9500]/10 border-l-2 border-l-[#FF9500] text-[#9A4E00] text-[11.5px] leading-snug font-medium truncate">
                    前 1 工作日预警
                  </div>
                )}
              </div>

              {/* Mobile Authentic iOS Calendar Event Dots */}
              <div className="flex md:hidden items-center justify-center gap-1 mt-1 h-2">
                {dayDeadlines.slice(0, 3).map((occ) => (
                  <span
                    key={occ.id}
                    className={`w-1.5 h-1.5 rounded-full ${
                      occ.status === 'voided'
                        ? 'bg-[#C7C7CC]'
                        : occ.status === 'filed'
                          ? 'bg-[#34C759]/50'
                          : CATEGORY_STYLE[occ.category].dot
                    }`}
                  />
                ))}
                {dayDeadlines.length === 0 && isPreDeadlineWarn && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF9500]" />
                )}
              </div>

              {/* Subtle Multi-day Window Hairlines */}
              {daySpans.length > 0 ? (
                <div className="flex gap-0.5 pt-0.5 shrink-0">
                  {daySpans.slice(0, 3).map((sp) => (
                    <span
                      key={sp.id}
                      title={`${sp.title} 申报窗口 (${sp.startDate} 至 ${sp.deadlineDate})`}
                      className={`h-[2.5px] flex-1 rounded-full ${CATEGORY_STYLE[sp.category].bar} ${
                        sp.status === 'filed' || sp.status === 'voided' ? 'opacity-15' : 'opacity-45'
                      }`}
                    />
                  ))}
                </div>
              ) : (
                <div className="h-[2.5px] shrink-0" aria-hidden="true" />
              )}
            </div>
          );
        })}

        {Array.from({ length: trailingCount }, (_, i) => (
          <div
            key={`trail-${i}`}
            aria-hidden="true"
            className="h-[var(--cal-cell-h-sm,58px)] md:h-[var(--cal-cell-h,86px)] border-b border-black/[0.06] bg-[#FAFAFC]/45"
          />
        ))}
      </div>
    </div>
  );
}
