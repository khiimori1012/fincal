import { useEffect, useMemo, useState } from 'react';
import { Bell, BellOff, ChevronDown, X } from 'lucide-react';
import {
  FINANCE_TRACK_CATEGORIES,
  type NotificationChannelType,
  type TrackCategory,
} from '@cc/core';
import {
  api,
  CATEGORY_STYLE,
  getDefaultEnabledChannelIds,
  getNotificationChannelOptions,
  type MemberItem,
  type NotificationChannelConfig,
} from '../api';
import { AppleSelect } from './AppleSelect';
import { AppleCheckbox, AppleSwitch } from './AppleControls';
import {
  createDefaultExactReminderDraft,
  ReminderScheduleEditor,
  validateReminderDrafts,
  type EditableReminderDraft,
} from './ReminderScheduleEditor';

interface CreateItemModalProps {
  workspaceId: string;
  defaultDate: string;
  members: MemberItem[];
  onClose: () => void;
  onCreated: () => void;
}

const TITLE_PLACEHOLDERS: Record<TrackCategory, string> = {
  tax: '例如：增值税及附加税月度申报 / 年度印花税补报',
  invoice: '例如：月末进项专票勾选认证与税务数字账户清卡',
  social_security: '例如：本月社保增减员核定与公积金托收扣款',
  treasury: '例如：员工月度工资发放 / 供应商货款与承兑到期核对',
  closing: '例如：月末成本结转关账 / 出具月度财务报表',
  stats: '例如：统计联网直报月度 / 季度一套表报送',
  fx_rebate: '例如：当月出口退税汇率中间价确认 / 结售汇核销',
  other: '例如：银行账户年检 / 工商变更资料提交 / 跨部门对账',
  note: '例如：整理本月报销单据与合同归档备忘',
};

const DEFAULT_DUAL_REVIEW_CATEGORIES = new Set<TrackCategory>([
  'tax',
  'stats',
  'social_security',
  'treasury',
]);

export function CreateItemModal({
  workspaceId,
  defaultDate,
  members,
  onClose,
  onCreated,
}: CreateItemModalProps) {
  const [category, setCategory] = useState<TrackCategory>('note');
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(defaultDate);
  const [deadlineDate, setDeadlineDate] = useState(defaultDate);
  const [note, setNote] = useState('');
  const [requireDualReview, setRequireDualReview] = useState(false);
  const [reviewerId, setReviewerId] = useState(
    members.find((m) => m.role === 'admin' || m.role === 'reviewer')?.id || ''
  );
  const [notifyEnabled, setNotifyEnabled] = useState(true);
  const [useWorkspaceDefault, setUseWorkspaceDefault] = useState(true);
  const [notifyChannels, setNotifyChannels] = useState<NotificationChannelType[]>(['ics', 'email']);
  const [channelsExpanded, setChannelsExpanded] = useState(false);
  const [reminderMode, setReminderMode] = useState<'default' | 'custom'>('default');
  const [remindersExpanded, setRemindersExpanded] = useState(false);
  const [customReminderDrafts, setCustomReminderDrafts] = useState<EditableReminderDraft[]>(() => [
    createDefaultExactReminderDraft(defaultDate, 'note'),
  ]);
  const [customRemindersTouched, setCustomRemindersTouched] = useState(false);
  const [workspaceChannels, setWorkspaceChannels] = useState<
    Record<string, NotificationChannelConfig> | undefined
  >(undefined);
  const [usd, setUsd] = useState('');
  const [eur, setEur] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .getNotificationSettings(workspaceId)
      .then((res) => {
        if (!active) return;
        setWorkspaceChannels(res.channels);
      })
      .catch(() => {
        // Keep safe defaults if workspace notification settings cannot be loaded
      });
    return () => {
      active = false;
    };
  }, [workspaceId]);

  const channelOptions = useMemo(
    () => getNotificationChannelOptions(workspaceChannels),
    [workspaceChannels]
  );

  const defaultEnabledChannels = useMemo(() => {
    const defaults = getDefaultEnabledChannelIds(workspaceChannels);
    return defaults.length > 0 ? defaults : (['ics'] as NotificationChannelType[]);
  }, [workspaceChannels]);

  const effectiveChannels = useWorkspaceDefault ? defaultEnabledChannels : notifyChannels;

  const activeChannelSummary = useMemo(
    () =>
      channelOptions
        .filter((ch) => effectiveChannels.includes(ch.id))
        .map((ch) => ch.shortLabel)
        .join('、') || '未选择',
    [channelOptions, effectiveChannels]
  );

  const selectedUnenabledLabels = useMemo(
    () =>
      channelOptions
        .filter((ch) => effectiveChannels.includes(ch.id) && !ch.workspaceEnabled)
        .map((ch) => ch.label),
    [channelOptions, effectiveChannels]
  );

  function toggleChannel(channelId: NotificationChannelType) {
    setError('');
    const base = useWorkspaceDefault ? defaultEnabledChannels : notifyChannels;
    const next = base.includes(channelId)
      ? base.filter((id) => id !== channelId)
      : [...base, channelId];
    setUseWorkspaceDefault(false);
    setNotifyChannels(next);
  }

  function resetToWorkspaceDefault() {
    setError('');
    setUseWorkspaceDefault(true);
    setNotifyChannels(defaultEnabledChannels);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function handleCategoryChange(next: TrackCategory) {
    setCategory(next);
    setRequireDualReview(DEFAULT_DUAL_REVIEW_CATEGORIES.has(next));
    if (!customRemindersTouched) {
      setCustomReminderDrafts([createDefaultExactReminderDraft(deadlineDate, next)]);
    }
  }

  function handleDeadlineDateChange(nextDate: string) {
    setDeadlineDate(nextDate);
    if (!customRemindersTouched) {
      setCustomReminderDrafts([createDefaultExactReminderDraft(nextDate, category)]);
    }
  }

  function switchReminderMode(mode: 'default' | 'custom') {
    setError('');
    setReminderMode(mode);
    if (mode === 'custom') {
      setRemindersExpanded(true);
      if (customReminderDrafts.length === 0 || !customRemindersTouched) {
        setCustomReminderDrafts([createDefaultExactReminderDraft(deadlineDate, category)]);
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (notifyEnabled && !useWorkspaceDefault && notifyChannels.length === 0) {
      setChannelsExpanded(true);
      setError('开启提醒通知时，请至少选择一个通知通道，或关闭通知开关');
      return;
    }

    let customRemindersPayload: unknown;
    if (notifyEnabled && reminderMode === 'custom') {
      const validated = validateReminderDrafts(customReminderDrafts);
      if (!validated.ok) {
        setRemindersExpanded(true);
        setError(validated.error);
        return;
      }
      customRemindersPayload = validated.rules;
    }

    setSaving(true);
    try {
      await api.createOccurrence(workspaceId, {
        category,
        title,
        startDate,
        deadlineDate,
        note,
        requireDualReview,
        reviewerId: requireDualReview ? reviewerId : '',
        notifyEnabled,
        notifyChannels: !notifyEnabled || useWorkspaceDefault ? [] : notifyChannels,
        ...(customRemindersPayload !== undefined ? { reminders: customRemindersPayload } : {}),
        fxRates:
          category === 'fx_rebate' && (usd || eur)
            ? {
                baseDate: deadlineDate,
                usd: usd || undefined,
                eur: eur || undefined,
                source: 'manual',
              }
            : null,
      });
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-item-modal-title"
        className="w-full max-w-lg max-h-[92vh] ios-card flex flex-col overflow-hidden my-auto"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/[0.06] shrink-0">
          <h2 id="create-item-modal-title" className="text-base font-semibold text-[#1C1C1E]">
            新增日历事项 / 备注
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-[32px] h-[32px] rounded-full hover:bg-[#F2F2F7] flex items-center justify-center text-[#6E6E73] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="px-5 py-4 space-y-3.5 overflow-y-auto flex-1 min-h-0">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-[#6E6E73]">
                财务 / 会计高频业务与待办
              </label>
              <span className="text-[11px] text-[#8E8E93]">纳入业务台账与到期预警</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {FINANCE_TRACK_CATEGORIES.map((key) => {
                const st = CATEGORY_STYLE[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleCategoryChange(key)}
                    className={`h-[36px] px-2 rounded-[10px] border text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      category === key
                        ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#0055B3]'
                        : 'border-black/10 text-[#6E6E73] hover:bg-[#F2F2F7]'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${st.dot}`} />
                    <span className="truncate">{st.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-black/[0.06]">
              <button
                type="button"
                onClick={() => handleCategoryChange('note')}
                className={`w-full rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                  category === 'note'
                    ? 'border-[#34C759] bg-[#34C759]/10 text-[#1D7A36]'
                    : 'border-dashed border-black/15 bg-[#FAFAFC] text-[#6E6E73] hover:bg-[#F2F2F7]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${CATEGORY_STYLE.note.dot}`} />
                  <span className="text-xs font-medium shrink-0">日常备注</span>
                  <span
                    className={`text-[11px] truncate ${
                      category === 'note' ? 'text-[#1D7A36]/80' : 'text-[#8E8E93]'
                    }`}
                  >
                    独立备忘 · 资料整理或临时提醒（不计入合规归档率）
                  </span>
                </div>
                {category === 'note' && (
                  <span className="text-[11px] font-semibold shrink-0">已选</span>
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#6E6E73] mb-1">事项标题</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={TITLE_PLACEHOLDERS[category]}
              className="w-full h-[36px] rounded-[10px] border border-black/12 px-3 text-sm focus:border-[#007AFF] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">开始日期</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-w-0 h-[36px] rounded-[10px] border border-black/12 px-3 text-sm tabular-nums focus:border-[#007AFF] focus:outline-none"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">截止日期</label>
              <input
                type="date"
                required
                value={deadlineDate}
                onChange={(e) => handleDeadlineDateChange(e.target.value)}
                className="w-full min-w-0 h-[36px] rounded-[10px] border border-black/12 px-3 text-sm tabular-nums focus:border-[#007AFF] focus:outline-none"
              />
            </div>
          </div>

          {category === 'fx_rebate' && (
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F2F2F7]/70 border border-black/[0.06]">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">USD / CNY 中间价</label>
                <input
                  value={usd}
                  onChange={(e) => setUsd(e.target.value)}
                  placeholder="7.1842"
                  className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">EUR / CNY 中间价</label>
                <input
                  value={eur}
                  onChange={(e) => setEur(e.target.value)}
                  placeholder="7.5610"
                  className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm tabular-nums"
                />
              </div>
            </div>
          )}

          <div
            onClick={() => setRequireDualReview((v) => !v)}
            className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F2F2F7]/70 text-sm font-medium text-[#1C1C1E] cursor-pointer"
          >
            <span>启用双人交叉复核（经办核对 → 复核确认 → 归档）</span>
            <AppleSwitch checked={requireDualReview} onChange={setRequireDualReview} />
          </div>

          {requireDualReview && members.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">指定复核人</label>
              <AppleSelect
                value={reviewerId}
                onChange={setReviewerId}
                options={members.map((m) => ({
                  value: m.id,
                  label: m.name,
                  sublabel: m.email,
                }))}
              />
            </div>
          )}

          {/* Notification Toggle & Channel Selection */}
          <div className="rounded-xl bg-[#F2F2F7]/70 border border-black/[0.06] p-3.5 space-y-3">
            <div
              onClick={() => {
                setError('');
                setNotifyEnabled((v) => !v);
              }}
              className="flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    notifyEnabled
                      ? 'bg-[#007AFF]/12 text-[#007AFF]'
                      : 'bg-black/[0.06] text-[#8E8E93]'
                  }`}
                >
                  {notifyEnabled ? (
                    <Bell className="w-4 h-4" strokeWidth={1.75} />
                  ) : (
                    <BellOff className="w-4 h-4" strokeWidth={1.75} />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#1C1C1E]">开启到期提醒通知</div>
                  <div className="text-xs text-[#6E6E73] mt-0.5 leading-snug">
                    {notifyEnabled
                      ? reminderMode === 'custom'
                        ? `将按您自定义的 ${customReminderDrafts.length} 个定点时刻触发提醒，归档后自动停催`
                        : category === 'note'
                          ? '将在截止日当天 09:00 触发提醒，归档后自动停催'
                          : category === 'fx_rebate'
                            ? '将在基准日 09:30 触发汇率确认提醒，归档后自动停催'
                            : '将按多级递增策略提前预警，归档后自动停催'
                      : '已关闭：不推送提醒消息，且不向系统日历 (.ics) 添加闹钟'}
                  </div>
                </div>
              </div>
              <AppleSwitch
                checked={notifyEnabled}
                onChange={(checked) => {
                  setError('');
                  setNotifyEnabled(checked);
                }}
                ariaLabel="开启到期提醒通知"
              />
            </div>

            {notifyEnabled && (
              <>
              <div className="pt-2.5 border-t border-black/[0.06] space-y-2.5">
                <button
                  type="button"
                  onClick={() => setRemindersExpanded((v) => !v)}
                  aria-expanded={remindersExpanded}
                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer group"
                >
                  <div className="flex items-center gap-1.5 min-w-0 text-xs">
                    <span className="font-medium text-[#6E6E73] shrink-0">提醒时间</span>
                    <span className="text-[#1C1C1E] truncate">
                      {reminderMode === 'default'
                        ? category === 'note'
                          ? '默认策略（截止日当天 09:00）'
                          : category === 'fx_rebate'
                            ? '默认策略（基准日 09:30）'
                            : '默认策略（多级递增预警）'
                        : `自定义日期与时刻（已设 ${customReminderDrafts.length} 条）`}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-0.5 text-xs font-medium text-[#007AFF] shrink-0 group-hover:underline">
                    {remindersExpanded ? '收起' : reminderMode === 'custom' ? '编辑' : '更改'}
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        remindersExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                {remindersExpanded && (
                  <div className="space-y-2.5 pt-0.5">
                    <div className="inline-flex p-0.5 rounded-[10px] bg-black/[0.06] w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => switchReminderMode('default')}
                        className={`flex-1 sm:flex-none px-3 py-1.5 rounded-[8px] text-xs font-medium transition cursor-pointer ${
                          reminderMode === 'default'
                            ? 'bg-white text-[#1C1C1E] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                            : 'text-[#6E6E73] hover:text-[#1C1C1E]'
                        }`}
                      >
                        默认策略
                      </button>
                      <button
                        type="button"
                        onClick={() => switchReminderMode('custom')}
                        className={`flex-1 sm:flex-none px-3 py-1.5 rounded-[8px] text-xs font-medium transition cursor-pointer ${
                          reminderMode === 'custom'
                            ? 'bg-white text-[#0055B3] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                            : 'text-[#6E6E73] hover:text-[#1C1C1E]'
                        }`}
                      >
                        自定义日期与时刻
                      </button>
                    </div>

                    {reminderMode === 'default' ? (
                      <div className="text-[11px] text-[#6E6E73] leading-relaxed">
                        {category === 'note'
                          ? '默认在截止日当天 09:00 推送 1 次提醒；切换到「自定义日期与时刻」可精确到任意日期与 15 分钟间隔。'
                          : category === 'fx_rebate'
                            ? '默认在汇率基准日 09:30 推送 1 次确认提醒；切换到「自定义日期与时刻」可自由调整。'
                            : '默认按多级递增策略（提前预警 → 临期复核 → 截止日催办）自动排期；切换到「自定义日期与时刻」可单独指定精确时刻。'}
                      </div>
                    ) : (
                      <ReminderScheduleEditor
                        items={customReminderDrafts}
                        onChange={(next) => {
                          setError('');
                          setCustomRemindersTouched(true);
                          setCustomReminderDrafts(next);
                        }}
                        defaultDate={deadlineDate}
                        defaultLevel={category === 'note' ? 'info' : 'urgent'}
                        onTurnOffNotify={() => {
                          setError('');
                          setNotifyEnabled(false);
                        }}
                      />
                    )}
                  </div>
                )}
              </div>

              <div className="pt-2.5 border-t border-black/[0.06] space-y-2.5">
                <button
                  type="button"
                  onClick={() => setChannelsExpanded((v) => !v)}
                  aria-expanded={channelsExpanded}
                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer group"
                >
                  <div className="flex items-center gap-1.5 min-w-0 text-xs">
                    <span className="font-medium text-[#6E6E73] shrink-0">通知通道</span>
                    <span className="text-[#1C1C1E] truncate">
                      {useWorkspaceDefault
                        ? `默认已配置（${activeChannelSummary}）`
                        : `已自选 ${notifyChannels.length} 项（${activeChannelSummary}）`}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-0.5 text-xs font-medium text-[#007AFF] shrink-0 group-hover:underline">
                    {channelsExpanded ? '收起' : '更改'}
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        channelsExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                {channelsExpanded && (
                  <div className="space-y-2.5 pt-0.5">
                    {!useWorkspaceDefault && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#6E6E73]">
                          仅对当前事项生效，不影响全局通知设置
                        </span>
                        <button
                          type="button"
                          onClick={resetToWorkspaceDefault}
                          className="text-xs font-medium text-[#007AFF] hover:underline cursor-pointer shrink-0"
                        >
                          恢复默认已配置
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      {channelOptions.map((ch) => {
                        const checked = effectiveChannels.includes(ch.id);
                        return (
                          <div
                            key={ch.id}
                            onClick={() => toggleChannel(ch.id)}
                            className={`rounded-xl border px-2.5 py-2 flex items-start gap-2 transition cursor-pointer ${
                              checked
                                ? 'border-[#007AFF]/45 bg-white shadow-[0_1px_2px_rgba(0,122,255,0.08)]'
                                : 'border-black/[0.08] bg-white/70 hover:bg-white'
                            }`}
                          >
                            <div className="mt-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                              <AppleCheckbox
                                checked={checked}
                                onChange={() => toggleChannel(ch.id)}
                                ariaLabel={`选择通知通道 ${ch.label}`}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-medium text-[#1C1C1E] truncate">
                                  {ch.label}
                                </span>
                                <span
                                  className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full shrink-0 ${
                                    ch.workspaceEnabled
                                      ? 'bg-[#34C759]/12 text-[#1D7A36]'
                                      : 'bg-black/[0.05] text-[#8E8E93]'
                                  }`}
                                >
                                  {ch.id === 'ics'
                                    ? '已就绪'
                                    : ch.workspaceEnabled
                                      ? '已启用'
                                      : '未启用'}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#8E8E93] truncate mt-0.5">
                                {ch.desc}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {!useWorkspaceDefault && notifyChannels.length === 0 && (
                      <div className="rounded-lg bg-[#FF9500]/10 border border-[#FF9500]/25 px-2.5 py-1.5 text-xs text-[#8A4600]">
                        请至少选择一个通知通道，或关闭上方「开启到期提醒通知」开关。
                      </div>
                    )}

                    {selectedUnenabledLabels.length > 0 && (
                      <div className="rounded-lg bg-[#FF9500]/10 border border-[#FF9500]/25 px-2.5 py-1.5 text-xs text-[#8A4600] leading-relaxed">
                        提示：{selectedUnenabledLabels.join('、')} 尚未在「设置 → 日历与通知」中启用，请前往配置并开启后即可按该通道推送。
                      </div>
                    )}
                  </div>
                )}
              </div>
              </>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#6E6E73] mb-1">事项说明 / 备注</label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="补充税种、报送系统链接、注意事项等..."
              className="w-full rounded-xl border border-black/12 px-3 py-2 text-sm focus:border-[#007AFF] focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-[#FF3B30]/10 border border-[#FF3B30]/25 px-3 py-2 text-xs text-[#C41E15]">
              {error}
            </div>
          )}
          </div>

          <div className="flex justify-end gap-2.5 px-5 py-3.5 border-t border-black/[0.06] bg-white shrink-0">
            <button type="button" onClick={onClose} className="btn-md btn-secondary">
              取消
            </button>
            <button type="submit" disabled={saving} className="btn-md btn-primary">
              {saving ? '保存中...' : '确认添加'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
