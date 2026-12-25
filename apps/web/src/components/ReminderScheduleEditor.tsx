import { useMemo } from 'react';
import { AlertTriangle, BellOff, Clock, Plus, Trash2 } from 'lucide-react';
import {
  isValidYmdDate,
  REMINDER_HOURS,
  REMINDER_QUARTER_MINUTES,
  shanghaiNowParts,
  snapToQuarterHour,
  validateAndNormalizeReminderRules,
  type ComputedReminder,
  type ReminderRule,
  type TrackCategory,
} from '@cc/core';
import { AppleSelect, type AppleSelectOption } from './AppleSelect';

export interface EditableReminderDraft {
  key: string;
  date: string;
  time: string;
  level: 'info' | 'warning' | 'urgent';
  label: string;
}

const HOUR_OPTIONS: AppleSelectOption[] = REMINDER_HOURS.map((h) => ({
  value: h,
  label: `${h}时`,
}));

const MINUTE_OPTIONS: AppleSelectOption[] = REMINDER_QUARTER_MINUTES.map((m) => ({
  value: m,
  label: `${m}分`,
}));

const LEVEL_OPTIONS: AppleSelectOption[] = [
  { value: 'info', label: '一级预警' },
  { value: 'warning', label: '二级临期' },
  { value: 'urgent', label: '三级紧急' },
];

let draftSeq = 0;
function nextDraftKey(): string {
  draftSeq += 1;
  return `rem-draft-${Date.now()}-${draftSeq}`;
}

export function createDefaultExactReminderDraft(
  date: string,
  category: TrackCategory
): EditableReminderDraft {
  return {
    key: nextDraftKey(),
    date,
    time: category === 'fx_rebate' ? '09:30' : '09:00',
    level: category === 'note' ? 'info' : 'urgent',
    label: '',
  };
}

export function computedRemindersToDrafts(
  computed: readonly ComputedReminder[]
): EditableReminderDraft[] {
  return computed.map((c) => ({
    key: nextDraftKey(),
    date: c.triggerDate,
    time: snapToQuarterHour(c.triggerTime),
    level: c.level,
    label: c.label || '',
  }));
}

export function draftsToExactReminderRules(items: readonly EditableReminderDraft[]): ReminderRule[] {
  return items.map((item) => ({
    type: 'exact_date',
    date: item.date.trim(),
    offset: 0,
    time: snapToQuarterHour(item.time),
    level: item.level,
    label: item.label.trim() || '自定义定点提醒',
  }));
}

export function validateReminderDrafts(
  items: readonly EditableReminderDraft[],
  maxRules = 20
): { ok: true; rules: ReminderRule[] } | { ok: false; error: string } {
  const rawRules: ReminderRule[] = items.map((item) => ({
    type: 'exact_date',
    date: item.date.trim(),
    offset: 0,
    time: item.time.trim(),
    level: item.level,
    label: item.label.trim() || undefined,
  }));
  return validateAndNormalizeReminderRules(rawRules, {
    requireQuarterHour: true,
    maxRules,
  });
}

function pickNextUnusedQuarterSlot(
  targetDate: string,
  existing: readonly EditableReminderDraft[]
): string {
  const usedOnDate = new Set(
    existing
      .filter((r) => r.date === targetDate)
      .map((r) => snapToQuarterHour(r.time))
  );

  const preferred = ['09:00', '14:00', '16:00', '10:00', '11:00', '15:00', '17:00', '09:30'];
  for (const slot of preferred) {
    if (!usedOnDate.has(slot)) return slot;
  }

  for (const h of REMINDER_HOURS) {
    for (const m of REMINDER_QUARTER_MINUTES) {
      const candidate = `${h}:${m}`;
      if (!usedOnDate.has(candidate)) return candidate;
    }
  }
  return '09:00';
}

interface ReminderScheduleEditorProps {
  items: EditableReminderDraft[];
  onChange: (next: EditableReminderDraft[]) => void;
  defaultDate: string;
  defaultLevel?: 'info' | 'warning' | 'urgent';
  disabled?: boolean;
  maxItems?: number;
  onTurnOffNotify?: () => void;
}

export function ReminderScheduleEditor({
  items,
  onChange,
  defaultDate,
  defaultLevel = 'urgent',
  disabled = false,
  maxItems = 20,
  onTurnOffNotify,
}: ReminderScheduleEditorProps) {
  const nowParts = shanghaiNowParts();
  const todayYmd = nowParts.ymd;
  const nowHHmm = nowParts.hhmm;

  const duplicateSlotSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of items) {
      if (!it.date) continue;
      const key = `${it.date}|${snapToQuarterHour(it.time)}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const dupes = new Set<string>();
    for (const [k, count] of counts) {
      if (count > 1) dupes.add(k);
    }
    return dupes;
  }, [items]);

  function updateRow(index: number, patch: Partial<EditableReminderDraft>) {
    if (disabled) return;
    const next = items.map((row, i) => (i === index ? { ...row, ...patch } : row));
    onChange(next);
  }

  function removeRow(index: number) {
    if (disabled) return;
    onChange(items.filter((_, i) => i !== index));
  }

  function addRow() {
    if (disabled || items.length >= maxItems) return;
    const targetDate = isValidYmdDate(defaultDate) ? defaultDate : todayYmd;
    const nextTime = pickNextUnusedQuarterSlot(targetDate, items);
    onChange([
      ...items,
      {
        key: nextDraftKey(),
        date: targetDate,
        time: nextTime,
        level: defaultLevel,
        label: '',
      },
    ]);
  }

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[#FF9500]/45 bg-[#FF9500]/[0.06] p-3.5 space-y-2.5">
        <div className="flex items-start gap-2 text-xs text-[#8A4600] leading-relaxed">
          <AlertTriangle className="w-4 h-4 text-[#FF9500] shrink-0 mt-0.5" />
          <span>至少保留 1 条提醒；若不需要提醒，请直接关闭上方提醒通知开关</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={addRow}
            className="btn-sm btn-primary inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>添加一条提醒</span>
          </button>
          {onTurnOffNotify && (
            <button
              type="button"
              disabled={disabled}
              onClick={onTurnOffNotify}
              className="btn-sm btn-secondary inline-flex items-center gap-1"
            >
              <BellOff className="w-3.5 h-3.5" />
              <span>关闭提醒通知</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="space-y-2">
        {items.map((item, idx) => {
          const snapped = snapToQuarterHour(item.time);
          const [hour, minute] = snapped.split(':');
          const slotKey = `${item.date}|${snapped}`;
          const isDuplicate = Boolean(item.date) && duplicateSlotSet.has(slotKey);
          const validDate = isValidYmdDate(item.date);
          const isPastDate = validDate && item.date < todayYmd;
          const isPastTimeToday = validDate && item.date === todayYmd && snapped <= nowHHmm;

          return (
            <div
              key={item.key}
              className={`rounded-xl border p-2.5 space-y-2 transition ${
                isDuplicate
                  ? 'border-[#FF3B30]/45 bg-[#FF3B30]/[0.04]'
                  : 'border-black/[0.08] bg-white'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#F2F2F7] text-[11px] font-semibold text-[#6E6E73] tabular-nums shrink-0">
                  {idx + 1}
                </span>

                <input
                  type="date"
                  disabled={disabled}
                  value={item.date}
                  aria-label={`第 ${idx + 1} 条提醒日期`}
                  onChange={(e) => updateRow(idx, { date: e.target.value, time: snapped })}
                  className={`h-[32px] min-w-[132px] flex-1 sm:flex-none rounded-[8px] border px-2.5 text-xs tabular-nums focus:border-[#007AFF] focus:outline-none ${
                    disabled
                      ? 'bg-[#F2F2F7] border-black/10 text-[#8E8E93]'
                      : !validDate
                        ? 'bg-white border-[#FF3B30]/50 text-[#1C1C1E]'
                        : 'bg-white border-black/12 text-[#1C1C1E]'
                  }`}
                />

                <div className="flex items-center gap-1.5 shrink-0">
                  <AppleSelect
                    size="sm"
                    disabled={disabled}
                    value={hour}
                    options={HOUR_OPTIONS}
                    onChange={(nextHour) => updateRow(idx, { time: `${nextHour}:${minute}` })}
                    className="w-[74px]"
                  />
                  <AppleSelect
                    size="sm"
                    disabled={disabled}
                    value={minute}
                    options={MINUTE_OPTIONS}
                    onChange={(nextMin) => updateRow(idx, { time: `${hour}:${nextMin}` })}
                    className="w-[74px]"
                  />
                </div>

                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => removeRow(idx)}
                  title="删除此条提醒"
                  aria-label={`删除第 ${idx + 1} 条提醒`}
                  className="ml-auto w-[30px] h-[30px] rounded-[8px] flex items-center justify-center text-[#8E8E93] hover:text-[#FF3B30] hover:bg-[#FF3B30]/10 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="pl-7 flex flex-wrap sm:flex-nowrap items-center gap-2">
                <AppleSelect
                  size="sm"
                  disabled={disabled}
                  value={item.level}
                  options={LEVEL_OPTIONS}
                  onChange={(val) =>
                    updateRow(idx, { level: val as 'info' | 'warning' | 'urgent' })
                  }
                  className="w-[104px] shrink-0"
                />
                <input
                  type="text"
                  maxLength={80}
                  disabled={disabled}
                  value={item.label}
                  onChange={(e) => updateRow(idx, { label: e.target.value })}
                  placeholder="自定义提醒说明，选填"
                  className={`flex-1 min-w-[140px] h-[32px] rounded-[8px] border px-2.5 text-xs focus:border-[#007AFF] focus:outline-none ${
                    disabled
                      ? 'bg-[#F2F2F7] border-black/10 text-[#8E8E93]'
                      : 'bg-[#FAFAFC] border-black/[0.08] text-[#1C1C1E]'
                  }`}
                />
              </div>

              {(isDuplicate || isPastDate || isPastTimeToday) && (
                <div className="pl-7 space-y-1">
                  {isDuplicate && (
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#C41E15]">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>与另一条提醒的日期和时刻重复，请调整</span>
                    </div>
                  )}
                  {isPastDate && (
                    <div className="flex items-center gap-1.5 text-[11px] text-[#9A4E00]">
                      <Clock className="w-3.5 h-3.5 text-[#FF9500] shrink-0" />
                      <span>该日期早于今天，不会触发推送</span>
                    </div>
                  )}
                  {isPastTimeToday && (
                    <div className="flex items-center gap-1.5 text-[11px] text-[#9A4E00]">
                      <Clock className="w-3.5 h-3.5 text-[#FF9500] shrink-0" />
                      <span>该时刻已过当前时间，保存后将在 1 分钟内补推一次</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <button
          type="button"
          disabled={disabled || items.length >= maxItems}
          onClick={addRow}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#007AFF] hover:underline cursor-pointer disabled:opacity-45 disabled:no-underline disabled:cursor-not-allowed"
        >
          <span>+ 添加一条提醒</span>
        </button>
        <span className="text-[11px] text-[#8E8E93] tabular-nums">
          精确到 15 分钟 · 已设 {items.length}/{maxItems} 条（北京时间）
        </span>
      </div>
    </div>
  );
}
