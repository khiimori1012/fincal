import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Lock,
  LockOpen,
  Pencil,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildRemindersForPreset,
  FX_CURRENCY_CATALOG,
  getFxRateValueForCurrency,
  hasCustomExactReminders,
  type FxCurrencyCode,
  type FxRatesData,
  type NotificationChannelType,
  type TransitionAction,
  type WorkspaceRole,
} from '@cc/core';
import {
  api,
  CATEGORY_STYLE,
  getAuditActionMeta,
  getDefaultEnabledChannelIds,
  getNotificationChannelOptions,
  ROLE_LABELS,
  STATUS_STYLE,
  type AuditLogItem,
  type NotificationChannelConfig,
  type OccurrenceItem,
  type UserInfo,
} from '../api';
import { AppleCheckbox, AppleSwitch } from './AppleControls';
import {
  computedRemindersToDrafts,
  ReminderScheduleEditor,
  validateReminderDrafts,
  type EditableReminderDraft,
} from './ReminderScheduleEditor';
import type { CareActionContext } from '../care/types';

interface ReviewDrawerProps {
  workspaceId: string;
  occurrence: OccurrenceItem;
  currentUser: UserInfo;
  myRole: WorkspaceRole;
  allowSoloMode: boolean;
  demoMode: boolean;
  onClose: () => void;
  onChanged: (toastMsg?: string, ctx?: CareActionContext) => void;
  onDemoSwitch: (email: string) => void;
}

const STEPS = [
  { key: 'ready', label: '1. 待准备' },
  { key: 'check', label: '2. 经办核对' },
  { key: 'review', label: '3. 复核确认' },
  { key: 'file', label: '4. 申报归档' },
] as const;

const ACTIVE_STEP_INDEX: Record<string, number> = {
  pending: 1,
  preparer_checked: 2,
  reviewer_approved: 3,
  filed: 4,
};

export function ReviewDrawer({
  workspaceId,
  occurrence,
  currentUser,
  myRole,
  allowSoloMode,
  demoMode,
  onClose,
  onChanged,
  onDemoSwitch,
}: ReviewDrawerProps) {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [comment, setComment] = useState('');
  const [receiptNo, setReceiptNo] = useState(occurrence.receiptNo || '');
  const [titleEdit, setTitleEdit] = useState(occurrence.title);
  const [startDateEdit, setStartDateEdit] = useState(occurrence.startDate);
  const [noteEdit, setNoteEdit] = useState(occurrence.note || '');
  const [deadlineEdit, setDeadlineEdit] = useState(occurrence.deadlineDate);
  const [manualReasonEdit, setManualReasonEdit] = useState(occurrence.manualOverrideReason || '');
  const isSafeFx =
    occurrence.ruleCode === 'fx_safe_month_end_usd' || occurrence.fxRates?.quoteUnit === 'USD';
  const isBocFx = occurrence.ruleCode === 'fx_boc_custom_day';
  const buildRateFieldState = (rates: FxRatesData | null | undefined): Record<FxCurrencyCode, string> => {
    const out = {} as Record<FxCurrencyCode, string>;
    for (const item of FX_CURRENCY_CATALOG) {
      out[item.code] = getFxRateValueForCurrency(rates, item.code, isSafeFx) || '';
    }
    return out;
  };
  const [rateFields, setRateFields] = useState<Record<FxCurrencyCode, string>>(() =>
    buildRateFieldState(occurrence.fxRates)
  );
  const [showMoreFxFields, setShowMoreFxFields] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fxFetching, setFxFetching] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [confirmMode, setConfirmMode] = useState<null | 'delete' | 'void' | 'reopen'>(null);
  const [confirmReason, setConfirmReason] = useState('');
  const [notifyEnabledEdit, setNotifyEnabledEdit] = useState(occurrence.notifyEnabled !== false);
  const [useDefaultChannels, setUseDefaultChannels] = useState(
    (occurrence.notifyChannels ?? []).length === 0
  );
  const [notifyChannelsEdit, setNotifyChannelsEdit] = useState<NotificationChannelType[]>(
    occurrence.notifyChannels ?? []
  );
  const [channelsExpanded, setChannelsExpanded] = useState(false);
  const [workspaceChannels, setWorkspaceChannels] = useState<
    Record<string, NotificationChannelConfig> | undefined
  >(undefined);
  const [savingNotify, setSavingNotify] = useState(false);
  const [editingReminders, setEditingReminders] = useState(false);
  const [reminderDrafts, setReminderDrafts] = useState<EditableReminderDraft[]>(() =>
    computedRemindersToDrafts(occurrence.computedReminders)
  );
  const [savingReminders, setSavingReminders] = useState(false);
  const [reminderError, setReminderError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .getNotificationSettings(workspaceId)
      .then((res) => {
        if (active) setWorkspaceChannels(res.channels);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [workspaceId]);

  const channelOptions = useMemo(
    () => getNotificationChannelOptions(workspaceChannels),
    [workspaceChannels]
  );

  const defaultEnabledChannels = useMemo(
    () => getDefaultEnabledChannelIds(workspaceChannels),
    [workspaceChannels]
  );

  useEffect(() => {
    setReceiptNo(occurrence.receiptNo || '');
    setTitleEdit(occurrence.title);
    setStartDateEdit(occurrence.startDate);
    setNoteEdit(occurrence.note || '');
    setDeadlineEdit(occurrence.deadlineDate);
    setManualReasonEdit(occurrence.manualOverrideReason || '');
    setRateFields(buildRateFieldState(occurrence.fxRates));
    setNotifyEnabledEdit(occurrence.notifyEnabled !== false);
    setUseDefaultChannels((occurrence.notifyChannels ?? []).length === 0);
    setNotifyChannelsEdit(occurrence.notifyChannels ?? []);
    setChannelsExpanded(false);
    setEditingReminders(false);
    setReminderDrafts(computedRemindersToDrafts(occurrence.computedReminders));
    setReminderError('');
    setComment('');
    setConfirmMode(null);
    setConfirmReason('');
    setError('');
    setInfoMsg('');
    api
      .getAuditLogs(workspaceId, occurrence.id)
      .then((res) => setLogs(res.logs))
      .catch(() => setLogs([]));
  }, [
    workspaceId,
    occurrence.id,
    occurrence.title,
    occurrence.status,
    occurrence.startDate,
    occurrence.deadlineDate,
    occurrence.note,
    occurrence.manualOverride,
    occurrence.manualOverrideReason,
    occurrence.officialDeadlineDate,
    occurrence.fxRates,
    occurrence.receiptNo,
    occurrence.notifyEnabled,
    occurrence.notifyChannels,
    occurrence.reminders,
    occurrence.computedReminders,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const strictDual = occurrence.requireDualReview && !allowSoloMode;
  const isComplianceItem = occurrence.category !== 'note';
  const isFiled = occurrence.status === 'filed';
  const isVoided = occurrence.status === 'voided';
  const inReviewFlow =
    occurrence.status === 'preparer_checked' || occurrence.status === 'reviewer_approved';
  const canReopen = myRole === 'admin' || myRole === 'reviewer' || allowSoloMode;
  const canVoid = myRole !== 'viewer' && (myRole === 'admin' || allowSoloMode) && !isVoided;
  const canPhysicalDelete =
    myRole !== 'viewer' &&
    !(isComplianceItem && (isFiled || isVoided)) &&
    !(isComplianceItem && inReviewFlow && myRole !== 'admin') &&
    !(!isComplianceItem && isFiled && myRole !== 'admin');
  const selfReviewBlocked =
    strictDual &&
    occurrence.status === 'preparer_checked' &&
    (occurrence.preparerId === currentUser.id || (myRole !== 'admin' && myRole !== 'reviewer'));

  async function runAction(action: TransitionAction, overrideComment?: string) {
    setError('');
    setBusy(true);
    try {
      const effectiveComment = (overrideComment ?? comment).trim() || undefined;
      const res = await api.transitionOccurrence(workspaceId, occurrence.id, {
        action,
        comment: effectiveComment,
        receiptNo: receiptNo.trim() || undefined,
      });
      const msg =
        action === 'preparer_check'
          ? res.notifiedReviewer
            ? '已提交经办核对，并向复核人发送待办提醒'
            : '已提交经办核对'
          : action === 'reviewer_approve'
            ? '复核已通过，可进行最终申报归档'
            : action === 'reviewer_reject'
              ? '已退回经办修改并写入审计留痕'
              : action === 'void'
                ? '事项已作废留痕，剩余提醒与日历闹钟已自动停催'
                : action === 'reopen'
                  ? '事项已重新打开，已记入不可篡改审计留痕'
                  : res.silencedReminders
                    ? '已标记申报归档，剩余提醒与日历闹钟已自动停催'
                    : '状态已更新';
      setComment('');
      setConfirmMode(null);
      setConfirmReason('');
      onChanged(msg, { action, category: occurrence.category, title: occurrence.title });
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  const effectiveDisplayedChannels: NotificationChannelType[] = useDefaultChannels
    ? defaultEnabledChannels
    : notifyChannelsEdit;

  const origNotifyEnabled = occurrence.notifyEnabled !== false;
  const origNotifyChannels = occurrence.notifyChannels ?? [];
  const nextChannelsPayload: NotificationChannelType[] =
    !notifyEnabledEdit || useDefaultChannels ? [] : notifyChannelsEdit;
  const notifyDirty =
    notifyEnabledEdit !== origNotifyEnabled ||
    JSON.stringify(nextChannelsPayload) !== JSON.stringify(origNotifyChannels);

  function toggleNotifyChannel(channelId: NotificationChannelType) {
    setError('');
    const base = useDefaultChannels ? defaultEnabledChannels : notifyChannelsEdit;
    const next = base.includes(channelId)
      ? base.filter((id) => id !== channelId)
      : [...base, channelId];
    setUseDefaultChannels(false);
    setNotifyChannelsEdit(next);
  }

  async function saveNotifySettings() {
    setError('');
    if (notifyEnabledEdit && !useDefaultChannels && notifyChannelsEdit.length === 0) {
      setError('开启提醒通知时，请至少选择一个通知通道，或关闭通知开关');
      return;
    }
    setSavingNotify(true);
    try {
      await api.updateOccurrence(workspaceId, occurrence.id, {
        notifyEnabled: notifyEnabledEdit,
        notifyChannels: nextChannelsPayload,
      });
      onChanged(notifyEnabledEdit ? '事项通知配置已更新' : '已关闭该事项的提醒通知');
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存通知设置失败');
    } finally {
      setSavingNotify(false);
    }
  }

  const isCustomSchedule = hasCustomExactReminders(occurrence.reminders);
  const canEditReminders = !isVoided && !isFiled && myRole !== 'viewer';

  function openReminderEditor() {
    if (!canEditReminders) return;
    setError('');
    setReminderError('');
    setReminderDrafts(computedRemindersToDrafts(occurrence.computedReminders));
    setEditingReminders(true);
  }

  async function saveReminderSchedule() {
    setError('');
    setReminderError('');
    const validated = validateReminderDrafts(reminderDrafts);
    if (!validated.ok) {
      setReminderError(validated.error);
      return;
    }
    setSavingReminders(true);
    try {
      await api.updateOccurrence(workspaceId, occurrence.id, {
        reminders: validated.rules,
      });
      setEditingReminders(false);
      onChanged('提醒时间已更新，推送与日历闹钟已同步');
    } catch (err) {
      setReminderError(err instanceof Error ? err.message : '保存提醒时间失败');
    } finally {
      setSavingReminders(false);
    }
  }

  async function restoreDefaultReminderSchedule() {
    setError('');
    setReminderError('');
    setSavingReminders(true);
    try {
      const defaultRules = buildRemindersForPreset(occurrence.category, 'escalating');
      await api.updateOccurrence(workspaceId, occurrence.id, {
        reminders: defaultRules,
      });
      setEditingReminders(false);
      onChanged('已恢复默认提醒策略，推送与日历闹钟已同步');
    } catch (err) {
      setReminderError(err instanceof Error ? err.message : '恢复默认提醒策略失败');
    } finally {
      setSavingReminders(false);
    }
  }

  async function saveDetails() {
    setError('');
    if (!titleEdit.trim()) {
      setError('事项标题不能为空');
      return;
    }
    if (startDateEdit && deadlineEdit && startDateEdit > deadlineEdit) {
      setError('开始日期不能晚于截止日期');
      return;
    }
    if (notifyEnabledEdit && !useDefaultChannels && notifyChannelsEdit.length === 0) {
      setError('开启提醒通知时，请至少选择一个通知通道，或关闭通知开关');
      return;
    }
    setBusy(true);
    try {
      const coreChanged =
        titleEdit.trim() !== occurrence.title ||
        startDateEdit !== occurrence.startDate ||
        deadlineEdit !== occurrence.deadlineDate;
      await api.updateOccurrence(workspaceId, occurrence.id, {
        title: titleEdit.trim(),
        startDate: startDateEdit,
        deadlineDate: deadlineEdit,
        note: noteEdit,
        manualOverrideReason: manualReasonEdit.trim() || undefined,
        notifyEnabled: notifyEnabledEdit,
        notifyChannels: nextChannelsPayload,
        fxRates:
          occurrence.category === 'fx_rebate'
            ? {
                baseDate: deadlineEdit,
                quoteUnit: isSafeFx ? 'USD' : 'CNY',
                ...(isSafeFx
                  ? { cny: rateFields.USD.trim() || undefined }
                  : { usd: rateFields.USD.trim() || undefined }),
                eur: rateFields.EUR.trim() || undefined,
                hkd: rateFields.HKD.trim() || undefined,
                jpy: rateFields.JPY.trim() || undefined,
                gbp: rateFields.GBP.trim() || undefined,
                aud: rateFields.AUD.trim() || undefined,
                sgd: rateFields.SGD.trim() || undefined,
                cad: rateFields.CAD.trim() || undefined,
                chf: rateFields.CHF.trim() || undefined,
                nzd: rateFields.NZD.trim() || undefined,
                source: 'manual',
                notes: isSafeFx ? '人工核对保存（外管局对美元折算率）' : '人工核对保存',
              }
            : undefined,
      });
      onChanged(
        coreChanged && occurrence.category !== 'note'
          ? '已保存手工调整并启用防自动刷新锁定（记入审计留痕）'
          : '事项信息已保存并记入审计留痕'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setBusy(false);
    }
  }

  async function handleReleaseLock(adoptOfficial = false) {
    setError('');
    setBusy(true);
    try {
      await api.updateOccurrence(
        workspaceId,
        occurrence.id,
        adoptOfficial ? { adoptOfficialDeadline: true } : { manualOverride: false }
      );
      onChanged(
        adoptOfficial
          ? `已采纳官方最新截止日 ${occurrence.officialDeadlineDate} 并恢复自动同步`
          : '已解除手工锁定，恢复跟随官方/规则自动同步'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  async function handleFetchCfets() {
    setFxFetching(true);
    setInfoMsg('');
    setError('');
    try {
      const res = await api.fetchFx(workspaceId, occurrence.id);
      if (res.ok && res.rates) {
        setRateFields(buildRateFieldState(res.rates));
        setInfoMsg(res.message);
        onChanged(res.message);
      } else {
        setInfoMsg(res.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '拉取汇率失败');
    } finally {
      setFxFetching(false);
    }
  }

  async function handleConfirmSensitiveAction() {
    if (!confirmMode) return;
    const reason = confirmReason.trim();
    if (confirmMode === 'void') {
      if (!reason) {
        setError('作废事项时必须填写作废原因以便写入审计留痕');
        return;
      }
      await runAction('void', reason);
      return;
    }
    if (confirmMode === 'reopen') {
      await runAction('reopen', reason);
      return;
    }
    if (confirmMode === 'delete') {
      if (isComplianceItem && !reason) {
        setError('删除合规事项必须填写删除原因以便写入审计留痕');
        return;
      }
      setBusy(true);
      setError('');
      try {
        await api.deleteOccurrence(workspaceId, occurrence.id, reason);
        onChanged('事项已删除，完整字段快照与原因已写入空间审计日志');
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : '删除失败');
      } finally {
        setBusy(false);
      }
    }
  }

  const cat = CATEGORY_STYLE[occurrence.category];
  const st = STATUS_STYLE[occurrence.status];
  const activeStep = ACTIVE_STEP_INDEX[occurrence.status] ?? 1;

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-3 sm:p-5"
    >
      {/* Centered zoom-safe Apple Sheet Modal: never clips past right edge even at 150%-200% zoom */}
      <div className="w-full max-w-2xl max-h-[90vh] bg-[#F2F2F7] rounded-2xl border border-black/10 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-white border-b border-black/[0.06] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-medium ${cat.pill}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${cat.dot}`} />
                {cat.label}
              </span>
              <span className={`px-2.5 py-0.5 rounded-full font-medium ${st.pill}`}>
                {st.label}
              </span>
              {occurrence.manualOverride && occurrence.category !== 'note' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-medium bg-[#5856D6]/12 text-[#4338CA]">
                  <Lock className="w-3 h-3 shrink-0" />
                  {occurrence.ruleCode === 'custom_manual'
                    ? '手工新增 · 防刷'
                    : '手工锁定 · 防自动覆盖'}
                </span>
              )}
              <span className="tabular-nums text-[#52525B]">{occurrence.periodKey}</span>
            </div>
            <h2 className="text-base font-semibold text-[#1C1C1E] mt-2 leading-snug break-words">
              {occurrence.title}
            </h2>
            <p className="text-sm text-[#52525B] mt-1 tabular-nums">
              申报窗口：{occurrence.startDate} 至 {occurrence.deadlineDate}
              {occurrence.isRolloverExtended && occurrence.rolloverReason
                ? ` · ${occurrence.rolloverReason}`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-[32px] h-[32px] rounded-full hover:bg-[#F2F2F7] flex items-center justify-center text-[#52525B] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4 min-w-0">
          {/* 4-Step Compliance Progress (or Voided Banner) */}
          {isVoided ? (
            <div className="rounded-xl bg-[#52525B]/10 border border-black/[0.08] px-4 py-3 text-sm text-[#3F3F46] flex items-start gap-2.5">
              <Ban className="w-4 h-4 text-[#52525B] shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong>该事项已作废（保留合规留痕）：</strong>
                不再计入年度申报统计与按期率，所有微信/邮件及系统日历闹钟已停催；历史流转与作废原因永久保存在审计日志中。
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {STEPS.map((step, idx) => {
                const done = idx < activeStep;
                const active = idx === activeStep;
                return (
                  <div
                    key={step.key}
                    className={`h-[36px] rounded-[10px] border px-3 text-sm font-medium flex items-center justify-center gap-1.5 ${
                      done
                        ? 'bg-[#34C759]/12 border-[#34C759]/30 text-[#1D7A36]'
                        : active
                          ? 'bg-[#007AFF]/10 border-[#007AFF] text-[#0055B3] font-semibold'
                          : 'bg-white border-black/[0.08] text-[#52525B]'
                    }`}
                  >
                    {done && <Check className="w-4 h-4 shrink-0" />}
                    <span className="truncate">{step.label}</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Manual Calendar Update Guidance Banner */}
          {occurrence.ruleCode.startsWith('sync_manual_') && occurrence.description && (
            <div className="rounded-xl bg-[#FF9500]/10 border border-[#FF9500]/25 px-4 py-3 text-sm text-[#8A4600] space-y-2">
              <div className="font-semibold text-[#1C1C1E]">日历手动核对与更新说明</div>
              <p className="leading-relaxed text-[#52525B]">{occurrence.description}</p>
              {(() => {
                const urlMatch = occurrence.description.match(/https?:\/\/[^\s)）]+/);
                if (!urlMatch) return null;
                return (
                  <a
                    href={urlMatch[0]}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#007AFF] hover:underline"
                  >
                    打开官方网站核对
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                );
              })()}
            </div>
          )}

          {/* Workflow Action Card */}
          <div className="ios-card p-4 space-y-3.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1C1E]">
                <ShieldCheck className="w-4 h-4 text-[#007AFF] shrink-0" />
                <span>合规流转操作（{currentUser.name}）</span>
              </div>
              <span className="text-xs text-[#52525B]">
                {strictDual ? '严格双人互斥' : '单人快捷模式'}
              </span>
            </div>

            {selfReviewBlocked && (
              <div className="rounded-xl bg-[#FF9500]/10 border border-[#FF9500]/25 p-3.5 text-sm text-[#8A4600] space-y-2.5">
                <div className="flex items-start gap-2">
                  <Lock className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <strong>防自审互斥已生效：</strong>团队合规模式下，经办人（
                    {occurrence.preparerName || '原提交人'}）不可复核自己提交的申报，需由复核人或管理员独立确认。
                  </div>
                </div>
                {demoMode && (
                  <button
                    type="button"
                    onClick={() => onDemoSwitch('wang@trade-demo.example.com')}
                    className="btn-sm btn-primary"
                  >
                    切换为「王经理（复核人）」演示复核
                  </button>
                )}
              </div>
            )}

            {!isFiled && !isVoided && (
              <div className="space-y-2.5">
                <textarea
                  rows={2}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="填写核对意见、复核结论或退回原因（写入不可篡改留痕）..."
                  className="w-full min-w-0 rounded-xl border border-black/15 bg-white px-3 py-2 text-sm focus:border-[#007AFF] focus:outline-none"
                />
                {(occurrence.status === 'reviewer_approved' || !strictDual) && (
                  <input
                    value={receiptNo}
                    onChange={(e) => setReceiptNo(e.target.value)}
                    placeholder="选填：电子税务局 / 统计平台申报回执编号"
                    className="w-full min-w-0 h-[36px] rounded-[10px] border border-black/15 bg-white px-3 text-sm tabular-nums focus:border-[#007AFF] focus:outline-none"
                  />
                )}
              </div>
            )}

            {error && (
              <div className="flex items-center gap-2 rounded-xl bg-[#FF3B30]/10 border border-[#FF3B30]/25 px-3 py-2 text-sm text-[#C41E15]">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              {occurrence.status === 'pending' && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction('preparer_check')}
                    className="btn-md btn-primary"
                  >
                    提交经办核对
                  </button>
                  {!strictDual && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runAction('quick_complete')}
                      className="btn-md btn-success"
                    >
                      一键办结并停催
                    </button>
                  )}
                </>
              )}

              {occurrence.status === 'preparer_checked' && (
                <>
                  <button
                    type="button"
                    disabled={busy || selfReviewBlocked}
                    onClick={() => runAction('reviewer_approve')}
                    className="btn-md btn-success"
                  >
                    复核确认无误（放行申报）
                  </button>
                  <button
                    type="button"
                    disabled={busy || selfReviewBlocked}
                    onClick={() => runAction('reviewer_reject')}
                    className="btn-md btn-danger-outline"
                  >
                    退回经办修改
                  </button>
                </>
              )}

              {occurrence.status === 'reviewer_approved' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction('mark_filed')}
                  className="btn-md btn-success"
                >
                  确认已申报归档（立即停催）
                </button>
              )}

              {isFiled && (
                <div className="w-full flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-sm text-[#1D7A36] font-medium">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      已归档停催{occurrence.receiptNo ? `（回执：${occurrence.receiptNo}）` : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canReopen && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setError('');
                          setConfirmReason('');
                          setConfirmMode(confirmMode === 'reopen' ? null : 'reopen');
                        }}
                        className="btn-md btn-secondary"
                      >
                        <RotateCcw className="w-4 h-4 shrink-0" />
                        重新打开
                      </button>
                    )}
                    {canVoid && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setError('');
                          setConfirmReason('');
                          setConfirmMode(confirmMode === 'void' ? null : 'void');
                        }}
                        className="btn-md btn-danger-outline"
                      >
                        <Ban className="w-4 h-4 shrink-0" />
                        作废事项
                      </button>
                    )}
                  </div>
                </div>
              )}

              {isVoided && (
                <div className="w-full flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-sm text-[#52525B] font-medium">
                    <Ban className="w-4 h-4 shrink-0" />
                    <span>
                      已作废留痕{occurrence.receiptNo ? `（原回执：${occurrence.receiptNo}）` : ''}
                    </span>
                  </div>
                  {canReopen && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setError('');
                        setConfirmReason('');
                        setConfirmMode(confirmMode === 'reopen' ? null : 'reopen');
                      }}
                      className="btn-md btn-primary"
                    >
                      <RotateCcw className="w-4 h-4 shrink-0" />
                      重新打开恢复
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Inline Confirmation Panel for Sensitive Actions (Void / Reopen) */}
            {(confirmMode === 'void' || confirmMode === 'reopen') && (
              <div
                className={`rounded-xl border p-3.5 space-y-2.5 text-sm ${
                  confirmMode === 'void'
                    ? 'bg-[#FF3B30]/[0.05] border-[#FF3B30]/25'
                    : 'bg-[#FF9500]/[0.06] border-[#FF9500]/30'
                }`}
              >
                <div className="font-semibold text-[#1C1C1E]">
                  {confirmMode === 'void'
                    ? '二次确认：作废该事项（软删除留痕）'
                    : '二次确认：重新打开该事项'}
                </div>
                <p className="text-xs text-[#52525B] leading-relaxed">
                  {confirmMode === 'void'
                    ? '作废后该事项仍保留在台账与审计日志中（含完整原状态与回执号快照），不再计入按期申报率并自动停催；日后可由管理员/复核人重新打开。'
                    : '重新打开后事项将退回「待经办核对」状态，原归档/作废快照与本次重开原因将永久记入空间审计日志。'}
                </p>
                <input
                  value={confirmReason}
                  onChange={(e) => setConfirmReason(e.target.value)}
                  placeholder={
                    confirmMode === 'void'
                      ? '必填：请输入作废原因（例如：重复录入 / 本期免报 / 归档有误需作废）'
                      : '选填：请输入重新打开原因（写入审计留痕）'
                  }
                  className="w-full min-w-0 h-[36px] rounded-[10px] border border-black/15 bg-white px-3 text-sm focus:border-[#007AFF] focus:outline-none"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setConfirmMode(null);
                      setConfirmReason('');
                      setError('');
                    }}
                    className="btn-sm btn-secondary"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={busy || (confirmMode === 'void' && !confirmReason.trim())}
                    onClick={handleConfirmSensitiveAction}
                    className={`btn-sm ${confirmMode === 'void' ? 'btn-danger' : 'btn-primary'}`}
                  >
                    {confirmMode === 'void' ? '确认作废并留痕' : '确认重新打开'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Official FX Benchmark Rate Editor */}
          {occurrence.category === 'fx_rebate' && !isVoided && (
            <div className="ios-card p-4 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#1C1C1E]">
                  {isSafeFx
                    ? '国家外汇管理局对美元折算率（自动同步）'
                    : isBocFx
                      ? '中国银行现汇买入价 / 折算价（当日自动 · 历史需手动）'
                      : '人民币汇率中间价（自动同步）'}
                </span>
                <button
                  type="button"
                  disabled={fxFetching}
                  onClick={handleFetchCfets}
                  className="btn-sm btn-secondary shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${fxFetching ? 'animate-spin' : ''}`} />
                  {fxFetching
                    ? '同步中...'
                    : isSafeFx
                      ? '同步外管局折算率'
                      : isBocFx
                        ? '抓取中行当日牌价'
                        : '同步 CFETS 中间价'}
                </button>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                {FX_CURRENCY_CATALOG.slice(0, 4).map((item) => (
                  <div key={item.code} className="min-w-0">
                    <label className="block text-xs text-[#52525B] mb-1">
                      {isSafeFx ? item.safePairLabel : item.cfetsPairLabel}
                    </label>
                    <input
                      value={rateFields[item.code]}
                      onChange={(e) =>
                        setRateFields((prev) => ({ ...prev, [item.code]: e.target.value }))
                      }
                      placeholder={isSafeFx ? item.safePlaceholder : item.cfetsPlaceholder}
                      className="w-full min-w-0 h-[36px] rounded-[10px] border border-black/15 px-3 text-sm tabular-nums focus:border-[#007AFF] focus:outline-none"
                    />
                  </div>
                ))}
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => setShowMoreFxFields((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#007AFF] hover:underline cursor-pointer"
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${showMoreFxFields ? 'rotate-180' : ''}`}
                  />
                  {showMoreFxFields
                    ? '收起其余 6 种官方币种'
                    : '展开其余 6 种官方币种（GBP / AUD / SGD / CAD / CHF / NZD）'}
                </button>
                {showMoreFxFields && (
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 mt-2.5">
                    {FX_CURRENCY_CATALOG.slice(4).map((item) => (
                      <div key={item.code} className="min-w-0">
                        <label className="block text-xs text-[#52525B] mb-1">
                          {isSafeFx ? item.safePairLabel : item.cfetsPairLabel}（{item.zhName}）
                        </label>
                        <input
                          value={rateFields[item.code]}
                          onChange={(e) =>
                            setRateFields((prev) => ({ ...prev, [item.code]: e.target.value }))
                          }
                          placeholder={isSafeFx ? item.safePlaceholder : item.cfetsPlaceholder}
                          className="w-full min-w-0 h-[36px] rounded-[10px] border border-black/15 px-3 text-sm tabular-nums focus:border-[#007AFF] focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {occurrence.fxRates?.notes && !infoMsg && (
                <div className="text-xs text-[#52525B]">
                  {occurrence.fxRates.notes}
                  {occurrence.fxRates.baseDate ? `（基准日 ${occurrence.fxRates.baseDate}）` : ''}
                </div>
              )}
              {infoMsg && <div className="text-sm text-[#9A4E00]">{infoMsg}</div>}
            </div>
          )}

          {/* Editable Title, Window, Deadline, Manual Lock & Note */}
          {!isVoided && (
            <div className="ios-card p-4 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold text-[#1C1C1E]">手工调整与防自动刷新保护</div>
                {occurrence.manualOverride && occurrence.category !== 'note' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-[#5856D6]/12 text-[#4338CA]">
                    <Lock className="w-3 h-3 shrink-0" />
                    已锁定 · 自动同步不覆盖
                  </span>
                )}
              </div>

              {occurrence.manualOverride && occurrence.category !== 'note' && (
                <div className="rounded-xl bg-[#5856D6]/[0.06] border border-[#5856D6]/20 px-3.5 py-2.5 text-xs text-[#3730A3] space-y-2">
                  <div className="leading-relaxed">
                    <strong>防自动刷新锁定生效中：</strong>
                    每日官方征期同步与节假日重算将保留当前手工日期与内容，不会被刷回默认值。
                    {occurrence.manualOverrideBy && (
                      <span className="text-[#4338CA]/85">
                        {' '}
                        （{occurrence.manualOverrideBy}
                        {occurrence.manualOverrideAt
                          ? ` · ${occurrence.manualOverrideAt.slice(0, 10)}`
                          : ''}
                        {occurrence.manualOverrideReason
                          ? ` · ${occurrence.manualOverrideReason}`
                          : ''}
                        ）
                      </span>
                    )}
                  </div>

                  {occurrence.officialDeadlineDate &&
                    occurrence.officialDeadlineDate !== occurrence.deadlineDate && (
                      <div className="rounded-lg bg-white/90 border border-[#007AFF]/25 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[#1C1C1E]">
                        <span>
                          官方最新自动同步截止日为{' '}
                          <strong className="tabular-nums text-[#0055B3]">
                            {occurrence.officialDeadlineDate}
                          </strong>
                          （当前保留手工锁定 {occurrence.deadlineDate}）
                        </span>
                        {myRole !== 'viewer' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReleaseLock(true)}
                            className="btn-xs btn-primary shrink-0"
                          >
                            采纳官方日期并恢复同步
                          </button>
                        )}
                      </div>
                    )}

                  {occurrence.ruleCode !== 'custom_manual' && myRole !== 'viewer' && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReleaseLock(false)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#4338CA] hover:underline cursor-pointer"
                      >
                        <LockOpen className="w-3.5 h-3.5" />
                        解除锁定，恢复跟随官方自动同步
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="min-w-0">
                <label className="block text-sm text-[#52525B] mb-1">事项标题</label>
                <input
                  value={titleEdit}
                  disabled={myRole === 'viewer'}
                  onChange={(e) => setTitleEdit(e.target.value)}
                  className="w-full min-w-0 h-[36px] rounded-[10px] border border-black/15 px-3 text-sm focus:border-[#007AFF] focus:outline-none disabled:bg-[#F2F2F7]"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-sm text-[#52525B] mb-1">开始 / 起报日期</label>
                  <input
                    type="date"
                    value={startDateEdit}
                    disabled={myRole === 'viewer'}
                    onChange={(e) => setStartDateEdit(e.target.value)}
                    className="w-full min-w-0 h-[36px] rounded-[10px] border border-black/15 px-3 text-sm tabular-nums focus:border-[#007AFF] focus:outline-none disabled:bg-[#F2F2F7]"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-sm text-[#52525B] mb-1">截止日期</label>
                  <input
                    type="date"
                    value={deadlineEdit}
                    disabled={myRole === 'viewer'}
                    onChange={(e) => setDeadlineEdit(e.target.value)}
                    className="w-full min-w-0 h-[36px] rounded-[10px] border border-black/15 px-3 text-sm tabular-nums focus:border-[#007AFF] focus:outline-none disabled:bg-[#F2F2F7]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-sm text-[#52525B] mb-1">调整说明（选填）</label>
                  <input
                    value={manualReasonEdit}
                    disabled={myRole === 'viewer'}
                    onChange={(e) => setManualReasonEdit(e.target.value)}
                    placeholder="如：税务局临时延期通告 / 地方单独顺延"
                    className="w-full min-w-0 h-[36px] rounded-[10px] border border-black/15 px-3 text-sm focus:border-[#007AFF] focus:outline-none disabled:bg-[#F2F2F7]"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-sm text-[#52525B] mb-1">事项备注</label>
                  <input
                    value={noteEdit}
                    disabled={myRole === 'viewer'}
                    onChange={(e) => setNoteEdit(e.target.value)}
                    placeholder="填写核对提示或备注..."
                    className="w-full min-w-0 h-[36px] rounded-[10px] border border-black/15 px-3 text-sm focus:border-[#007AFF] focus:outline-none disabled:bg-[#F2F2F7]"
                  />
                </div>
              </div>

              {!occurrence.manualOverride && occurrence.category !== 'note' && (
                <p className="text-xs text-[#6E6E73] leading-relaxed">
                  提示：修改标题、开始日期或截止日期并保存后，系统将自动为其打上「手工锁定 · 防刷」标识，后续定时自动刷新不会覆盖您的调整。
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  {canPhysicalDelete ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setError('');
                        setConfirmReason('');
                        setConfirmMode(confirmMode === 'delete' ? null : 'delete');
                      }}
                      className="btn-md btn-danger-outline"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      删除事项
                    </button>
                  ) : isComplianceItem && isFiled ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#6E6E73]">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      已归档合规事项禁止物理删除，请使用上方「作废」或「重新打开」
                    </span>
                  ) : isComplianceItem && inReviewFlow && myRole !== 'admin' ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#6E6E73]">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      复核流转中的合规事项仅管理员可删除
                    </span>
                  ) : (
                    <span />
                  )}

                  {!isFiled && canVoid && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setError('');
                        setConfirmReason('');
                        setConfirmMode(confirmMode === 'void' ? null : 'void');
                      }}
                      className="btn-md btn-secondary"
                    >
                      <Ban className="w-4 h-4 shrink-0" />
                      作废留痕
                    </button>
                  )}
                </div>

                {myRole !== 'viewer' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={saveDetails}
                    className="btn-md btn-primary"
                  >
                    保存修改
                  </button>
                )}
              </div>

              {/* Inline Second Confirmation Card for Physical Delete */}
              {confirmMode === 'delete' && (
                <div className="rounded-xl bg-[#FF3B30]/[0.06] border border-[#FF3B30]/30 p-3.5 space-y-2.5 text-sm">
                  <div className="flex items-center gap-1.5 font-semibold text-[#C41E15]">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>二次确认：永久物理删除「{occurrence.title}」</span>
                  </div>
                  <p className="text-xs text-[#52525B] leading-relaxed">
                    删除后该事项将从日历和台账明细中移除且不可直接恢复；但系统会将完整字段快照、操作人及删除原因永久写入「空间审计日志」与 Excel 留痕表。
                  </p>
                  <input
                    value={confirmReason}
                    onChange={(e) => setConfirmReason(e.target.value)}
                    placeholder={
                      isComplianceItem
                        ? '必填：请输入删除原因（写入不可篡改审计日志）'
                        : '选填：请输入删除原因'
                    }
                    className="w-full min-w-0 h-[36px] rounded-[10px] border border-[#FF3B30]/35 bg-white px-3 text-sm focus:border-[#FF3B30] focus:outline-none"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setConfirmMode(null);
                        setConfirmReason('');
                        setError('');
                      }}
                      className="btn-sm btn-secondary"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={busy || (isComplianceItem && !confirmReason.trim())}
                      onClick={handleConfirmSensitiveAction}
                      className="btn-sm btn-danger"
                    >
                      确认物理删除
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Multi-Stage Escalating Reminders & Notification Channel Settings */}
          <div className="ios-card p-4 space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap text-sm font-semibold text-[#1C1C1E]">
                {notifyEnabledEdit ? (
                  <Bell className="w-4 h-4 text-[#007AFF] shrink-0" />
                ) : (
                  <BellOff className="w-4 h-4 text-[#8E8E93] shrink-0" />
                )}
                <span>多次多级别递增提醒（共 {occurrence.computedReminders.length} 次）</span>
                {isCustomSchedule && (
                  <span className="px-2 py-0.5 rounded-full bg-[#007AFF]/12 text-[#0055B3] text-[11px] font-medium">
                    已自定义时刻
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#52525B]">
                  {!notifyEnabledEdit
                    ? '当前已关闭通知'
                    : isCustomSchedule
                      ? '按自定义定点时刻触发'
                      : '越临近截止频次越高'}
                </span>
                {canEditReminders && !editingReminders && (
                  <button
                    type="button"
                    disabled={busy || savingReminders}
                    onClick={openReminderEditor}
                    className="inline-flex items-center gap-1 h-[28px] px-2.5 rounded-[8px] border border-[#007AFF]/30 bg-[#007AFF]/[0.08] text-xs font-medium text-[#0055B3] hover:bg-[#007AFF]/[0.14] transition cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>调整提醒时间</span>
                  </button>
                )}
              </div>
            </div>

            {/* Per-occurrence notification toggle & channel picker */}
            <div className="rounded-xl border border-black/[0.08] bg-[#FAFAFC] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#1C1C1E]">到期提醒通知</div>
                  <div className="text-xs text-[#6E6E73] mt-0.5">
                    {notifyEnabledEdit
                      ? useDefaultChannels
                        ? '当前跟随空间全部已启用通知通道与系统日历 (.ics)'
                        : `已指定 ${notifyChannelsEdit.length} 个通知通道`
                      : '已关闭：不推送提醒消息，且不向系统日历 (.ics) 写入闹钟'}
                  </div>
                </div>
                <AppleSwitch
                  disabled={isVoided || myRole === 'viewer' || savingNotify}
                  checked={notifyEnabledEdit}
                  onChange={(checked) => {
                    setError('');
                    setNotifyEnabledEdit(checked);
                    if (checked && !useDefaultChannels && notifyChannelsEdit.length === 0) {
                      setUseDefaultChannels(true);
                    }
                  }}
                  ariaLabel="切换该事项到期提醒通知"
                />
              </div>

              {notifyEnabledEdit && (
                <div className="pt-2.5 border-t border-black/[0.06] space-y-2">
                  <button
                    type="button"
                    onClick={() => setChannelsExpanded((v) => !v)}
                    aria-expanded={channelsExpanded}
                    className="w-full flex items-center justify-between gap-2 text-left cursor-pointer group"
                  >
                    <div className="flex items-center gap-1.5 min-w-0 text-xs">
                      <span className="font-medium text-[#6E6E73] shrink-0">通知通道</span>
                      <span className="text-[#1C1C1E] truncate">
                        {useDefaultChannels
                          ? `默认已配置（${
                              channelOptions
                                .filter((ch) => effectiveDisplayedChannels.includes(ch.id))
                                .map((ch) => ch.shortLabel)
                                .join('、') || '系统日历'
                            }）`
                          : `已自选 ${notifyChannelsEdit.length} 项（${
                              channelOptions
                                .filter((ch) => effectiveDisplayedChannels.includes(ch.id))
                                .map((ch) => ch.shortLabel)
                                .join('、') || '未选择'
                            }）`}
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
                    <div className="space-y-2 pt-0.5">
                      {!isVoided && myRole !== 'viewer' && !useDefaultChannels && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setError('');
                              setUseDefaultChannels(true);
                              setNotifyChannelsEdit([]);
                            }}
                            className="text-xs text-[#007AFF] hover:underline cursor-pointer"
                          >
                            恢复默认已配置
                          </button>
                        </div>
                      )}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {channelOptions.map((ch) => {
                          const checked = effectiveDisplayedChannels.includes(ch.id);
                          const disabled = isVoided || myRole === 'viewer' || savingNotify;
                          return (
                            <div
                              key={ch.id}
                              onClick={() => !disabled && toggleNotifyChannel(ch.id)}
                              className={`rounded-xl border px-2.5 py-1.5 flex items-center gap-2 transition ${
                                disabled ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer'
                              } ${
                                checked
                                  ? 'border-[#007AFF]/45 bg-white'
                                  : 'border-black/[0.08] bg-white/60 hover:bg-white'
                              }`}
                            >
                              <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                                <AppleCheckbox
                                  disabled={disabled}
                                  checked={checked}
                                  onChange={() => !disabled && toggleNotifyChannel(ch.id)}
                                  ariaLabel={`通知通道 ${ch.label}`}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-medium text-[#1C1C1E] truncate">
                                  {ch.shortLabel}
                                </div>
                                <div
                                  className={`text-[10px] ${
                                    ch.workspaceEnabled ? 'text-[#1D7A36]' : 'text-[#8E8E93]'
                                  }`}
                                >
                                  {ch.id === 'ics'
                                    ? '已就绪'
                                    : ch.workspaceEnabled
                                      ? '已启用'
                                      : '未启用'}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {!useDefaultChannels && notifyChannelsEdit.length === 0 && (
                        <div className="rounded-lg bg-[#FF9500]/10 border border-[#FF9500]/25 px-2.5 py-1.5 text-xs text-[#8A4600]">
                          请至少选择一个通知通道，或关闭上方「到期提醒通知」开关。
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {notifyDirty && !isVoided && myRole !== 'viewer' && (
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    disabled={savingNotify || busy}
                    onClick={saveNotifySettings}
                    className="btn-md btn-primary"
                  >
                    {savingNotify ? '保存中...' : '保存通知设置'}
                  </button>
                </div>
              )}
            </div>

            {isFiled && (
              <div className="rounded-xl border border-black/[0.06] bg-[#F2F2F7]/70 px-3 py-2 text-xs text-[#6E6E73]">
                已归档停催，如需调整提醒时间请先重新打开事项
              </div>
            )}

            {editingReminders && canEditReminders ? (
              <div className="rounded-xl border border-[#007AFF]/25 bg-[#F2F2F7]/55 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[#1C1C1E]">
                    单独调整本事项提醒日期与时刻（精确到 15 分钟）
                  </div>
                  <span className="text-[11px] text-[#6E6E73]">
                    保存后自动同步推送排期与日历 (.ics) 闹钟
                  </span>
                </div>

                <ReminderScheduleEditor
                  items={reminderDrafts}
                  onChange={(next) => {
                    setError('');
                    setReminderError('');
                    setReminderDrafts(next);
                  }}
                  defaultDate={occurrence.deadlineDate}
                  defaultLevel={occurrence.category === 'note' ? 'info' : 'urgent'}
                  disabled={savingReminders || busy}
                  onTurnOffNotify={async () => {
                    setError('');
                    setReminderError('');
                    setSavingNotify(true);
                    try {
                      await api.updateOccurrence(workspaceId, occurrence.id, {
                        notifyEnabled: false,
                      });
                      setEditingReminders(false);
                      onChanged('已关闭该事项的提醒通知');
                    } catch (err) {
                      setReminderError(err instanceof Error ? err.message : '关闭提醒通知失败');
                    } finally {
                      setSavingNotify(false);
                    }
                  }}
                />

                {reminderError && (
                  <div className="flex items-center gap-2 rounded-xl bg-[#FF3B30]/10 border border-[#FF3B30]/25 px-3 py-2 text-xs text-[#C41E15]">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{reminderError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/[0.06]">
                  <button
                    type="button"
                    disabled={savingReminders || busy}
                    onClick={restoreDefaultReminderSchedule}
                    className="btn-sm btn-secondary inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>恢复默认策略</span>
                  </button>
                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      disabled={savingReminders || busy}
                      onClick={() => {
                        setEditingReminders(false);
                        setReminderError('');
                        setError('');
                      }}
                      className="btn-sm btn-secondary"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={savingReminders || busy}
                      onClick={saveReminderSchedule}
                      className="btn-sm btn-primary"
                    >
                      {savingReminders ? '保存中...' : '保存提醒时间'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {occurrence.computedReminders.map((rem) => {
                  const notifyOff = occurrence.notifyEnabled === false;
                  const muted = isFiled || isVoided || notifyOff;
                  const activeChannelSummary =
                    occurrence.notifyChannels && occurrence.notifyChannels.length > 0
                      ? occurrence.notifyChannels
                          .map(
                            (id) => channelOptions.find((o) => o.id === id)?.shortLabel ?? id
                          )
                          .join(' + ') + ' 生效'
                      : '日历 + 通知生效';
                  const levelPill =
                    rem.level === 'urgent'
                      ? 'bg-[#FF3B30]/12 text-[#D70015]'
                      : rem.level === 'warning'
                        ? 'bg-[#FF9500]/14 text-[#9A4E00]'
                        : 'bg-[#007AFF]/10 text-[#0055B3]';
                  const levelText =
                    rem.level === 'urgent'
                      ? '三级紧急'
                      : rem.level === 'warning'
                        ? '二级临期'
                        : '一级预警';
                  return (
                    <div
                      key={rem.triggerKey}
                      className={`group rounded-xl border p-3 text-sm min-w-0 transition ${
                        muted
                          ? 'border-black/[0.06] bg-[#F2F2F7]/60 opacity-65'
                          : 'border-black/[0.08] bg-[#FAFAFC]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${levelPill}`}>
                          {levelText}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-[#52525B] tabular-nums">
                            {rem.triggerDate} {rem.triggerTime}
                          </span>
                          {canEditReminders && (
                            <button
                              type="button"
                              onClick={openReminderEditor}
                              title="调整提醒日期与时刻"
                              aria-label={`调整提醒 ${rem.triggerDate} ${rem.triggerTime}`}
                              className="w-5 h-5 rounded-md flex items-center justify-center text-[#8E8E93] hover:text-[#007AFF] hover:bg-[#007AFF]/10 transition cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="font-medium text-[#1C1C1E] mt-1.5 truncate">{rem.label}</div>
                      <div
                        className={`mt-1 text-xs font-medium truncate ${
                          isFiled ? 'text-[#1D7A36]' : 'text-[#52525B]'
                        }`}
                      >
                        {isVoided
                          ? '已作废停催'
                          : isFiled
                            ? '已归档停催'
                            : notifyOff
                              ? '已关闭通知'
                              : activeChannelSummary}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Immutable Audit Log */}
          <div className="ios-card p-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1C1E]">
                <Clock className="w-4 h-4 text-[#52525B] shrink-0" />
                <span>不可篡改审计留痕</span>
              </div>
              <span className="text-xs text-[#52525B] tabular-nums">共 {logs.length} 条</span>
            </div>
            {logs.length === 0 ? (
              <div className="text-sm text-[#52525B] py-1">暂无操作日志</div>
            ) : (
              <div className="space-y-3 border-l-2 border-black/[0.1] pl-3.5 ml-1 text-sm">
                {logs.map((log) => {
                  const actMeta = getAuditActionMeta(log.action);
                  const roleZh = ROLE_LABELS[log.actorRole as WorkspaceRole] ?? log.actorRole;
                  return (
                    <div key={log.id} className="space-y-0.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${actMeta.pill}`}
                          >
                            {actMeta.label}
                          </span>
                          <span className="font-semibold text-[#1C1C1E]">
                            {log.actorName}{' '}
                            <span className="font-normal text-[#52525B]">({roleZh})</span>
                          </span>
                        </div>
                        <span className="text-xs text-[#52525B] tabular-nums">
                          {log.createdAt.replace('T', ' ').slice(0, 19)}
                        </span>
                      </div>
                      <div className="text-[#48484A] leading-relaxed">{log.comment}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
