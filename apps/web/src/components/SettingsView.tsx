import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Calendar,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  RefreshCw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  ALL_REGION_PROFILES,
  DEFAULT_FX_BENCHMARKS,
  DEFAULT_FX_DISPLAY_CONFIG,
  normalizeFxDisplayConfig,
  validateStrongPassword,
  type FxBenchmarkConfig,
  type FxDisplayConfig,
  type HolidayGreetingKey,
  type ReminderPreset,
  type WorkspaceRole,
} from '@cc/core';
import {
  api,
  buildIcsUrls,
  copyTextToClipboard,
  ROLE_LABELS,
  type HolidayGreetingCatalogItem,
  type MemberItem,
  type NotificationChannelConfig,
  type NotificationLogRow,
  type RegionOption,
  type UserInfo,
  type WorkspaceSummary,
} from '../api';
import { CalendarSyncCard } from './CalendarSyncCard';
import { RulePacksView } from './RulePacksView';
import { HelpPopover } from './HelpPopover';
import { IosCalendarSubscribeBanner } from './IosCalendarSubscribeBanner';
import { AppleSelect } from './AppleSelect';
import { AppleCheckbox, AppleSwitch } from './AppleControls';
import { FxDisplayEditor } from './FxDisplayCustomizer';
import { StrongPasswordField } from './StrongPasswordField';
import { FontSizeSettingsCard } from './FontSizeControl';
import { HolidayGreetingSettingsCard } from './HolidayWelcomeModal';
import { CareSettingsCard, type CarePreviewScenario } from '../care/CareSettingsCard';
import type { ToastTone } from './ToastNotification';

interface SettingsViewProps {
  workspace: WorkspaceSummary;
  user: UserInfo;
  myRole: WorkspaceRole;
  members: MemberItem[];
  holidayCatalog?: HolidayGreetingCatalogItem[];
  initialTab?: SettingsTab;
  onBackHome: () => void;
  onNotify: (msg: string, tone?: ToastTone) => void;
  onRefresh: () => void;
  onUserUpdated: (patch: Partial<UserInfo>) => void;
  onOpenOnboarding: () => void;
  onPreviewHoliday?: (key: HolidayGreetingKey) => void;
  onPreviewCare?: (scenario: CarePreviewScenario) => void;
  onOpenOccurrence?: (periodKey: string, occId: string) => void;
}

export type SettingsTab = 'channels' | 'fx' | 'sync' | 'rules' | 'workspace' | 'preferences';

export function SettingsView({
  workspace,
  user,
  myRole,
  members,
  holidayCatalog = [],
  initialTab = 'channels',
  onBackHome,
  onNotify,
  onRefresh,
  onUserUpdated,
  onOpenOnboarding,
  onPreviewHoliday,
  onPreviewCare,
  onOpenOccurrence,
}: SettingsViewProps) {
  const isAdmin = myRole === 'admin';
  const canEditBusiness = myRole !== 'viewer';
  const [subTab, setSubTab] = useState<SettingsTab>(initialTab);

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);
  const [regions, setRegions] = useState<RegionOption[]>([]);

  const [channels, setChannels] = useState<Record<string, NotificationChannelConfig>>({
    serverchan: { enabled: false, config: { sendKey: '' } },
    custom_hook: {
      enabled: false,
      config: {
        url: '',
        method: 'POST',
        authHeader: '',
        bodyTemplate: '{"title":"{{title}}","body":"{{body}}","deadline":"{{deadline}}"}',
      },
    },
    wxpusher: { enabled: false, config: { appToken: '', uid: '' } },
    email: { enabled: true, config: { to: user.email } },
    webhook: { enabled: false, config: { vendor: 'wecom', webhookUrl: '' } },
  });
  const [logs, setLogs] = useState<NotificationLogRow[]>([]);
  const [smtpConfigured, setSmtpConfigured] = useState<boolean>(
    Boolean(workspace.smtpConfigured)
  );

  const [fxBenchmarks, setFxBenchmarks] = useState<FxBenchmarkConfig[]>(
    workspace.fxBenchmarks?.length ? workspace.fxBenchmarks : DEFAULT_FX_BENCHMARKS
  );
  const [fxDisplay, setFxDisplay] = useState<FxDisplayConfig>(() =>
    normalizeFxDisplayConfig(workspace.fxDisplay ?? DEFAULT_FX_DISPLAY_CONFIG)
  );
  const [fxSyncingAll, setFxSyncingAll] = useState(false);
  const [savingFxDisplay, setSavingFxDisplay] = useState(false);

  const [wsName, setWsName] = useState(workspace.name);
  const [regionCode, setRegionCode] = useState(workspace.regionCode || 'CN-120000');
  const [allowSolo, setAllowSolo] = useState(workspace.allowSoloMode);
  const [reminderPreset, setReminderPreset] = useState<ReminderPreset>('escalating');
  const [reminderBaseTime, setReminderBaseTime] = useState('09:00');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newMemberPassword, setNewMemberPassword] = useState('');
  const [newRole, setNewRole] = useState<WorkspaceRole>('reviewer');
  const [createdMemberCred, setCreatedMemberCred] = useState<{
    name: string;
    email: string;
    password: string;
    mode: 'created' | 'reset';
  } | null>(null);
  const [confirmResetMember, setConfirmResetMember] = useState<MemberItem | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [nextPassword, setNextPassword] = useState('');
  const [confirmNextPassword, setConfirmNextPassword] = useState('');
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showHookAdvanced, setShowHookAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);

  const ics = buildIcsUrls(user.icsToken);

  async function loadSettings() {
    const [notifRes, regRes] = await Promise.all([
      api.getNotificationSettings(workspace.id),
      api.getRegions().catch(() => ({ regions: [] })),
    ]);
    setChannels(notifRes.channels);
    setLogs(notifRes.logs);
    if (typeof notifRes.smtpConfigured === 'boolean') {
      setSmtpConfigured(notifRes.smtpConfigured);
    }
    if (regRes.regions.length > 0) setRegions(regRes.regions);
  }

  useEffect(() => {
    setWsName(workspace.name);
    setRegionCode(workspace.regionCode || 'CN-120000');
    setAllowSolo(workspace.allowSoloMode);
    setFxBenchmarks(
      workspace.fxBenchmarks?.length ? workspace.fxBenchmarks : DEFAULT_FX_BENCHMARKS
    );
    setFxDisplay(normalizeFxDisplayConfig(workspace.fxDisplay ?? DEFAULT_FX_DISPLAY_CONFIG));
    loadSettings();
  }, [
    workspace.id,
    workspace.name,
    workspace.regionCode,
    workspace.allowSoloMode,
    workspace.fxBenchmarks,
    workspace.fxDisplay,
  ]);

  async function handleCopyIcs(url: string) {
    const ok = await copyTextToClipboard(url);
    if (ok) {
      onNotify('已复制 .ics 日历订阅地址');
    } else {
      onNotify('自动复制失败，请长按输入框手动复制链接', 'warning');
    }
  }

  async function handleResetIcsToken() {
    setBusy(true);
    try {
      const res = await api.resetIcsToken();
      onUserUpdated({ icsToken: res.icsToken });
      onNotify('已重置专属 .ics 订阅密钥，旧链接立即失效', 'warning');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '重置密钥失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveOrProposeChannels() {
    setBusy(true);
    try {
      if (isAdmin) {
        await api.saveNotificationSettings(workspace.id, channels);
        onNotify('通知通道配置已保存生效');
        await loadSettings();
      } else {
        const enabledNames = Object.entries(channels)
          .filter(([, v]) => v.enabled)
          .map(([k]) => k)
          .join(', ');
        await api.submitChangeRequest(workspaceIdSafe(), {
          changeType: 'notification_channels_update',
          title: '调整业务通知推送通道配置',
          summary: `拟启用通道：${enabledNames || '全部关闭'}`,
          payload: { channels },
        });
        onNotify('通知通道修改已提交管理员审批，可在「待办」查看审批进度');
        onRefresh();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  function workspaceIdSafe() {
    return workspace.id;
  }

  async function handleSaveOrProposeReminderPreset() {
    setBusy(true);
    try {
      const labelMap: Record<ReminderPreset, string> = {
        escalating: '递增高频保 A 级（7 次 / 3 级）',
        standard: '常规三级提醒（4 次）',
        compact: '精简临期提醒（2 次）',
      };
      if (isAdmin) {
        const res = await api.applyReminderPreset(workspace.id, {
          preset: reminderPreset,
          baseTime: reminderBaseTime,
        });
        const skippedNote =
          res.skippedCustomCount && res.skippedCustomCount > 0
            ? `（已自动保留 ${res.skippedCustomCount} 条单独自定义提醒时间的事项）`
            : '';
        onNotify(
          `已生效「${labelMap[reminderPreset]}」，同步更新 ${res.updatedCount} 条未归档事项${skippedNote}`
        );
        onRefresh();
      } else {
        await api.submitChangeRequest(workspace.id, {
          changeType: 'reminder_preset_update',
          title: `调整全局提醒频次策略：${labelMap[reminderPreset]}`,
          summary: `基准推送时刻 ${reminderBaseTime}，时间越临近截止频次越高`,
          payload: { preset: reminderPreset, baseTime: reminderBaseTime },
        });
        onNotify('提醒频次修改申请已提交管理员审批', 'info');
        onRefresh();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleTestPush() {
    setBusy(true);
    try {
      if (isAdmin) {
        await api.saveNotificationSettings(workspace.id, channels);
      }
      const res = await api.testNotification(workspace.id);
      const summary = res.outcomes.map((o) => `${o.channel}: ${o.status}`).join(' · ');
      onNotify(`测试提醒已触发（${summary}）`);
      await loadSettings();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '测试推送失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncAllFxRates() {
    setFxSyncingAll(true);
    try {
      const res = await api.syncFx(workspace.id, { force: true });
      if (res.updated > 0) {
        onNotify(`已自动同步 ${res.updated} 条到期官方基准汇率（CFETS / 外管局）`);
      } else if (res.failed > 0) {
        onNotify(res.errors[0] || '部分官方汇率源暂不可达，请稍后重试');
      } else {
        onNotify('全部已公布官方汇率均为最新，未到公布日的口径将定时自动拉取');
      }
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '同步官方汇率失败');
    } finally {
      setFxSyncingAll(false);
    }
  }

  async function handleSaveFxDisplayConfig() {
    setSavingFxDisplay(true);
    try {
      const res = await api.updateFxDisplay(workspace.id, {
        currencies: fxDisplay.currencies,
        maxDisplay: fxDisplay.maxDisplay,
      });
      setFxDisplay(res.fxDisplay);
      onNotify(
        `已保存汇率卡片展示配置：${res.fxDisplay.currencies.join(' / ')}（显示上限 ${res.fxDisplay.maxDisplay} 个）`
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存汇率展示配置失败');
    } finally {
      setSavingFxDisplay(false);
    }
  }

  async function handleSaveOrProposeFxBenchmarks() {
    const enabledList = fxBenchmarks.filter((b) => b.enabled);
    if (enabledList.length === 0) {
      onNotify('请至少勾选一个官方汇率口径', 'warning');
      return;
    }
    setBusy(true);
    try {
      if (isAdmin) {
        await api.updateWorkspace(workspace.id, { fxBenchmarks });
        onNotify(`已保存多口径外汇配置（共启用 ${enabledList.length} 个官方口径）并同步日历`);
        onRefresh();
      } else {
        await api.submitChangeRequest(workspace.id, {
          changeType: 'fx_benchmarks_update',
          title: `调整外汇中间价官方口径（${enabledList.length} 项）`,
          summary: enabledList.map((b) => b.label.split('·')[0].trim()).join(' + '),
          payload: { fxBenchmarks },
        });
        onNotify('外汇口径变更已提交管理员审批，批准后自动同步全年汇率基准日', 'info');
        onRefresh();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveWorkspacePolicy() {
    setBusy(true);
    try {
      const regionChanged = regionCode !== workspace.regionCode;
      const res = await api.updateWorkspace(workspace.id, {
        name: wsName,
        regionCode,
        allowSoloMode: allowSolo,
        syncRegionPack: regionChanged,
      });
      if (regionChanged && typeof res.regionPackGeneratedCount === 'number') {
        onNotify(
          `已切换至新国家/地区财税日历（生成 ${res.regionPackGeneratedCount} 条事项，历史已归档与手工锁定记录均保留）`
        );
      } else {
        onNotify('空间安全与基础设置已保存');
      }
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) return;
    if (newMemberPassword) {
      const pwCheck = validateStrongPassword(newMemberPassword);
      if (!pwCheck.valid) {
        onNotify(pwCheck.message, 'error');
        return;
      }
    }
    setBusy(true);
    try {
      const res = await api.addMember(workspace.id, {
        name: newName.trim(),
        email: newEmail.trim(),
        ...(newMemberPassword ? { password: newMemberPassword } : {}),
        role: newRole,
      });
      const addedName = newName.trim();
      const addedEmail = newEmail.trim();
      setNewName('');
      setNewEmail('');
      setNewMemberPassword('');
      if (res.initialPassword) {
        setCreatedMemberCred({
          name: addedName,
          email: addedEmail,
          password: res.initialPassword,
          mode: 'created',
        });
        onNotify('已添加团队成员并生成随机强初始密码，请复制发送给成员', 'success');
      } else {
        setCreatedMemberCred(null);
        onNotify('已添加团队成员', 'success');
      }
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '添加失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetMemberPassword(member: MemberItem) {
    setBusy(true);
    try {
      const res = await api.resetMemberPassword(workspace.id, member.id);
      setConfirmResetMember(null);
      setCreatedMemberCred({
        name: res.name,
        email: res.email,
        password: res.temporaryPassword,
        mode: 'reset',
      });
      onNotify(`已为 ${res.name} 生成新随机强密码，请复制发送给成员`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '重置成员密码失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!currentPassword) {
      onNotify('请输入当前密码', 'error');
      return;
    }
    const pwCheck = validateStrongPassword(nextPassword);
    if (!pwCheck.valid) {
      onNotify(pwCheck.message, 'error');
      return;
    }
    if (nextPassword !== confirmNextPassword) {
      onNotify('两次输入的新密码不一致', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.changePassword({ currentPassword, newPassword: nextPassword });
      setCurrentPassword('');
      setNextPassword('');
      setConfirmNextPassword('');
      onNotify('登录密码已更新为新强密码', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '修改密码失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  function toggleFxBenchmark(code: FxBenchmarkConfig['code']) {
    setFxBenchmarks((prev) =>
      prev.map((b) => (b.code === code ? { ...b, enabled: !b.enabled } : b))
    );
  }

  function setFxCustomDayValue(code: FxBenchmarkConfig['code'], day: number) {
    setFxBenchmarks((prev) =>
      prev.map((b) => (b.code === code ? { ...b, customDay: Math.min(28, Math.max(1, day)) } : b))
    );
  }

  return (
    <div className="space-y-5">
      {/* Settings Header & Apple Segmented Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <button type="button" onClick={onBackHome} className="btn-md btn-secondary shrink-0">
            <ArrowLeft className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            返回月历
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-[#1C1C1E]">系统设置中心</h1>
            <p className="text-sm text-[#52525B] mt-0.5 leading-snug">
              业务配置支持经办提交审批；空间与成员仅管理员可改；个人与偏好仅本人/本机生效
            </p>
          </div>
        </div>

        <div className="font-chrome-lock w-full sm:w-auto grid grid-cols-3 sm:inline-flex sm:items-center sm:h-[36px] gap-1 sm:gap-0 rounded-[10px] bg-[#E5E5EA]/80 p-[3px] text-[13px] font-medium box-border">
          {(
            [
              ['channels', '通知与订阅'],
              ['fx', '外汇口径'],
              ['sync', '自动同步'],
              ['rules', '规则与导入'],
              ['workspace', '空间与成员'],
              ['preferences', '个人与偏好'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubTab(k)}
              className={`h-[30px] px-2 sm:px-3 rounded-[7px] transition cursor-pointer inline-flex items-center justify-center text-center whitespace-nowrap leading-none ${
                subTab === k ? 'bg-white text-[#1C1C1E] shadow-xs font-semibold' : 'text-[#52525B]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {!isAdmin && subTab !== 'preferences' && (
        <div className="rounded-xl bg-[#007AFF]/[0.07] border border-[#007AFF]/20 px-4 py-2.5 flex items-center gap-2.5 text-sm text-[#0055B3] leading-relaxed">
          <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>
            当前账号为 <strong>{ROLE_LABELS[myRole]}</strong>：「通知与订阅」「外汇口径」「自动同步」「规则与导入」支持编辑并<strong>提交管理员审批</strong>；「空间与成员」仅管理员可改；「个人与偏好」可随时自助调整。
          </span>
        </div>
      )}

      {/* TAB 1: ICS Subscription, Escalating Reminder Strategy & Unified Push Channels */}
      {subTab === 'channels' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {/* Left Column: ICS Subscription + Reminder Strategy + Delivery Logs */}
          <div className="flex flex-col gap-4">
            <div className="ios-card p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#FF3B30] shrink-0" strokeWidth={1.75} />
                  <h2 className="text-base font-semibold text-[#1C1C1E]">
                    .ics 原生系统日历订阅
                  </h2>
                  <HelpPopover
                    title="如何订阅 .ics 到手机与电脑系统日历"
                    steps={[
                      'iPhone / iPad：用 Safari 打开本页后直接点「一键拉起日历订阅」；若需手动添加，打开「日历」App → 底部「日历」→「添加日历」→「添加订阅日历」→ 粘贴链接。',
                      'Mac 日历：顶部菜单「文件」→「新建日历订阅」→ 粘贴链接，建议自动刷新设为“每小时”。',
                      'Windows Outlook：左侧「添加日历」→「从 Web 订阅」→ 粘贴链接即可在系统右下角弹窗。',
                      '安卓手机如原生不支持订阅 URL，请点击「下载 .ics 文件」直接导入本机日历。',
                    ]}
                    note="安卓手机如不支持订阅地址，点击「下载 .ics 文件」即可导入。"
                    links={[
                      {
                        label: 'Apple 官方日历订阅指引',
                        href: 'https://support.apple.com/zh-cn/guide/iphone/iph3d1110d4/ios',
                      },
                    ]}
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <a href={`${ics.httpUrl}?download=1`} className="btn-sm btn-secondary">
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    下载 .ics
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleResetIcsToken}
                    className="btn-sm btn-danger-outline"
                  >
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    重置密钥
                  </button>
                </div>
              </div>
              <p className="text-xs text-[#52525B] leading-relaxed">
                支持 iPhone / Mac / Outlook 原生系统弹窗，事项归档后自动取消提醒。
              </p>

              <IosCalendarSubscribeBanner ics={ics} />

              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={ics.recommendedUrl}
                  className="flex-1 min-w-0 h-[36px] rounded-[10px] border border-black/12 bg-[#FAFAFC] px-3 font-mono text-xs text-[#1C1C1E]"
                />
                <button
                  type="button"
                  onClick={() => handleCopyIcs(ics.recommendedUrl)}
                  className={`btn-md shrink-0 ${
                    ics.canOneTapIosSubscribe ? 'btn-secondary' : 'btn-primary'
                  }`}
                >
                  <Copy className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  复制地址
                </button>
              </div>
              {ics.isLocalhost && (
                <div className="text-xs text-[#9A4E00] bg-[#FF9500]/10 border border-[#FF9500]/25 rounded-lg px-3 py-1.5 leading-relaxed">
                  提示：当前为本机回环地址（<code>localhost / 127.0.0.1</code>），本机日历可直接订阅；手机端请部署至公网/局域网域名或点右上角下载 .ics 导入。
                </div>
              )}
            </div>

            {/* Escalating Multi-Level Frequency Strategy — Standalone Flat Card */}
            <div className="ios-card p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#FF9500] shrink-0" strokeWidth={1.75} />
                <h2 className="text-base font-semibold text-[#1C1C1E]">
                  全局递增提醒策略
                </h2>
                <HelpPopover
                  title="多级别递增提醒如何工作"
                  steps={[
                    '一级预警（准备期）：提前 7 天与 3 个工作日各提醒 1 次，留出对账与收集发票时间。',
                    '二级临期（冲刺期）：截止日前 1 个工作日上下午各 1 次，督促完成双人交叉复核。',
                    '三级紧急（截止日当天）：早间 09:00、午后 13:30、关账前 16:00 高频 3 次红灯催办。',
                    '只要勾选「已申报归档」，所有剩余级别与频次提醒及 .ics 闹钟立刻全部静默停催。',
                  ]}
                />
              </div>
              <div className="rounded-xl bg-[#F2F2F7] p-1 grid grid-cols-1 sm:grid-cols-3 gap-1">
                {(
                  [
                    ['escalating', '递增高频（推荐）', '7 次 · 截止日 3 催'],
                    ['standard', '常规三级', '4 次 · 截止日 2 催'],
                    ['compact', '精简提醒', '2 次 · 前1日+当天'],
                  ] as const
                ).map(([k, title, sub]) => {
                  const active = reminderPreset === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      disabled={!canEditBusiness}
                      onClick={() => setReminderPreset(k)}
                      className={`rounded-lg px-3 py-2 text-left transition cursor-pointer ${
                        active
                          ? 'bg-white text-[#1C1C1E] shadow-xs ring-1 ring-black/[0.06]'
                          : 'bg-transparent text-[#52525B] hover:bg-white/60 hover:text-[#1C1C1E]'
                      }`}
                    >
                      <div
                        className={`text-sm font-semibold ${
                          active ? 'text-[#007AFF]' : 'text-[#1C1C1E]'
                        }`}
                      >
                        {title}
                      </div>
                      <div className="text-xs text-[#6E6E73] mt-0.5">{sub}</div>
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-2 text-xs text-[#52525B]">
                  <span className="whitespace-nowrap">首推时刻</span>
                  <div className="min-w-[104px]">
                    <AppleSelect
                      disabled={!canEditBusiness}
                      value={reminderBaseTime}
                      onChange={setReminderBaseTime}
                      options={[
                        { value: '08:30', label: '08:30' },
                        { value: '09:00', label: '09:00' },
                        { value: '09:30', label: '09:30' },
                        { value: '10:00', label: '10:00' },
                      ]}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!canEditBusiness || busy}
                  onClick={handleSaveOrProposeReminderPreset}
                  className="btn-md btn-primary shrink-0"
                >
                  {isAdmin ? '应用至全部未归档事项' : '提交管理员审批'}
                </button>
              </div>
            </div>

            {/* Push Delivery Logs — Compact Hairline List */}
            <div className="ios-card p-4 sm:p-5 space-y-2.5 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#1C1C1E]">近期推送日志</h3>
                <span className="text-xs text-[#8E8E93] tabular-nums">{logs.length} 条</span>
              </div>
              {logs.length === 0 ? (
                <div className="text-xs text-[#6E6E73] py-2">暂无推送记录</div>
              ) : (
                <div className="rounded-xl border border-black/[0.08] divide-y divide-black/[0.06] overflow-hidden max-h-44 overflow-y-auto bg-white text-xs">
                  {logs.map((l) => (
                    <div
                      key={l.id}
                      className="px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#1C1C1E] truncate">{l.title}</div>
                        {l.errorMsg && (
                          <div className="text-[#6E6E73] truncate mt-0.5">{l.errorMsg}</div>
                        )}
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          l.status === 'sent'
                            ? 'bg-[#34C759]/14 text-[#1D7A36]'
                            : l.status === 'dry_run'
                              ? 'bg-[#007AFF]/10 text-[#0055B3]'
                              : 'bg-[#FF3B30]/12 text-[#C41E15]'
                        }`}
                      >
                        {l.channel} · {l.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Unified 5-Channel Push Group (Flat Hairline List) */}
          <div className="ios-card p-4 sm:p-5 flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#007AFF] shrink-0" strokeWidth={1.75} />
                <h2 className="text-base font-semibold text-[#1C1C1E]">消息推送通道配置</h2>
                <span className="px-2 py-0.5 rounded-full bg-black/[0.05] text-xs font-medium text-[#52525B] tabular-nums">
                  已启用 {Object.values(channels).filter((c) => c?.enabled).length}/5
                </span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleTestPush}
                className="btn-sm btn-secondary shrink-0"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                发送测试提醒
              </button>
            </div>

            <div className="rounded-xl border border-black/[0.08] divide-y divide-black/[0.06] overflow-hidden bg-white">
              {/* 1. ServerChan */}
              <div
                className={`px-3.5 py-2.5 space-y-2 transition-colors ${
                  channels.serverchan?.enabled ? 'bg-[#F4F9FF]/60' : 'bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-sm font-medium text-[#1C1C1E]">
                    <span>Server酱 微信直推（免自建服务号）</span>
                    <HelpPopover
                      title="获取 Server酱 SendKey 指引"
                      steps={[
                        '打开 Server酱官网并使用微信扫码登录，按提示关注官方「方糖服务号」（推到个人微信必须关注，无需自行注册企业服务号）。',
                        '在「SendKey」页面复制你的密钥：Turbo 版（SCT 开头）默认推到微信；Server酱³（sctp 开头）推到独立 App，无需关注公众号。',
                        '粘贴到下方输入框并开启开关，点击「发送测试提醒」即可验证推送。',
                      ]}
                      note="「免自建服务号」指无需自行申请企业微信公众号；使用 Turbo 微信通道时，取消关注方糖服务号将无法收到提醒（免费版有每日条数上限，以官网为准）。"
                      links={[
                        { label: 'Server酱 Turbo 官网', href: 'https://sct.ftqq.com/' },
                        { label: 'Server酱³ 官网', href: 'https://sc3.ft07.com/' },
                      ]}
                    />
                  </div>
                  <AppleSwitch
                    disabled={!canEditBusiness}
                    checked={channels.serverchan?.enabled ?? false}
                    onChange={(checked) =>
                      setChannels((prev) => ({
                        ...prev,
                        serverchan: { ...prev.serverchan, enabled: checked },
                      }))
                    }
                    ariaLabel="启用 Server酱 推送"
                  />
                </div>
                <input
                  disabled={!canEditBusiness}
                  value={channels.serverchan?.config?.sendKey || ''}
                  onChange={(e) =>
                    setChannels((prev) => ({
                      ...prev,
                      serverchan: {
                        ...prev.serverchan,
                        config: { ...prev.serverchan?.config, sendKey: e.target.value },
                      },
                    }))
                  }
                  placeholder="SendKey（SCT... 或 sctp...t...）"
                  className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 font-mono text-xs disabled:bg-[#F2F2F7] focus:border-[#007AFF] focus:outline-none"
                />
                <p className="text-xs text-[#6E6E73] leading-relaxed">
                  无需自行注册企业服务号；用微信收消息（Turbo 版 SCT...）仍需关注官方「方糖服务号」，改用 Server酱³（sctp...）则推送至独立 App，无需关注公众号。
                </p>
              </div>

              {/* 2. WxPusher */}
              <div
                className={`px-3.5 py-2.5 space-y-2 transition-colors ${
                  channels.wxpusher?.enabled ? 'bg-[#F4F9FF]/60' : 'bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-sm font-medium text-[#1C1C1E]">
                    <span>WxPusher 微信推送</span>
                    <HelpPopover
                      title="获取 WxPusher AppToken 与 UID"
                      steps={[
                        '访问 WxPusher 管理后台微信扫码登录，免费创建一个应用获得 AppToken（AT_ 开头）。',
                        '在应用管理中生成关注二维码，让需要收提醒的成员微信扫码关注，在“用户列表”复制其 UID（UID_ 开头）。',
                        '将 AppToken 和 UID 填入下方即可在手机与电脑微信同步弹窗，无需自行认证企业服务号。',
                      ]}
                      links={[
                        { label: 'WxPusher 管理后台', href: 'https://wxpusher.zjiecode.com/admin/' },
                        { label: 'WxPusher 官方文档', href: 'https://wxpusher.zjiecode.com/docs/' },
                      ]}
                    />
                  </div>
                  <AppleSwitch
                    disabled={!canEditBusiness}
                    checked={channels.wxpusher?.enabled ?? false}
                    onChange={(checked) =>
                      setChannels((prev) => ({
                        ...prev,
                        wxpusher: { ...prev.wxpusher, enabled: checked },
                      }))
                    }
                    ariaLabel="启用 WxPusher 微信推送"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    disabled={!canEditBusiness}
                    value={channels.wxpusher?.config?.appToken || ''}
                    onChange={(e) =>
                      setChannels((prev) => ({
                        ...prev,
                        wxpusher: {
                          ...prev.wxpusher,
                          config: { ...prev.wxpusher?.config, appToken: e.target.value },
                        },
                      }))
                    }
                    placeholder="AppToken (AT_...)"
                    className="h-[36px] rounded-[10px] border border-black/12 bg-white px-3 font-mono text-xs disabled:bg-[#F2F2F7] focus:border-[#007AFF] focus:outline-none"
                  />
                  <input
                    disabled={!canEditBusiness}
                    value={channels.wxpusher?.config?.uid || ''}
                    onChange={(e) =>
                      setChannels((prev) => ({
                        ...prev,
                        wxpusher: {
                          ...prev.wxpusher,
                          config: { ...prev.wxpusher?.config, uid: e.target.value },
                        },
                      }))
                    }
                    placeholder="扫码 UID (UID_...)"
                    className="h-[36px] rounded-[10px] border border-black/12 bg-white px-3 font-mono text-xs disabled:bg-[#F2F2F7] focus:border-[#007AFF] focus:outline-none"
                  />
                </div>
              </div>

              {/* 3. IM Group Bot Webhook */}
              <div
                className={`px-3.5 py-2.5 space-y-2 transition-colors ${
                  channels.webhook?.enabled ? 'bg-[#F4F9FF]/60' : 'bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-sm font-medium text-[#1C1C1E]">
                    <span>企业微信 / 钉钉 / 飞书群机器人</span>
                    <HelpPopover
                      title="获取办公群机器人 Webhook 地址"
                      steps={[
                        '在财务内部群点击右上角「群设置」→「群机器人」→「添加自定义机器人」。',
                        '创建完成后复制生成的 Webhook 地址粘贴至下方（钉钉/飞书安全设置可选择关键词“合规”或“提醒”）。',
                        '开启后每逢预警或提交复核，电脑与手机办公软件同步强弹窗。',
                      ]}
                      links={[
                        {
                          label: '企业微信机器人文档',
                          href: 'https://developer.work.weixin.qq.com/document/path/91770',
                        },
                        {
                          label: '钉钉机器人文档',
                          href: 'https://open.dingtalk.com/document/robots/custom-robot-access',
                        },
                        {
                          label: '飞书机器人文档',
                          href: 'https://open.feishu.cn/document/client-docs/bot-v3/add-custom-bot',
                        },
                      ]}
                    />
                  </div>
                  <AppleSwitch
                    disabled={!canEditBusiness}
                    checked={channels.webhook?.enabled ?? false}
                    onChange={(checked) =>
                      setChannels((prev) => ({
                        ...prev,
                        webhook: { ...prev.webhook, enabled: checked },
                      }))
                    }
                    ariaLabel="启用办公群机器人推送"
                  />
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="sm:w-[132px] sm:shrink-0">
                    <AppleSelect
                      disabled={!canEditBusiness}
                      value={channels.webhook?.config?.vendor || 'wecom'}
                      onChange={(v) =>
                        setChannels((prev) => ({
                          ...prev,
                          webhook: {
                            ...prev.webhook,
                            config: { ...prev.webhook?.config, vendor: v },
                          },
                        }))
                      }
                      options={[
                        { value: 'wecom', label: '企业微信' },
                        { value: 'dingtalk', label: '钉钉' },
                        { value: 'feishu', label: '飞书' },
                      ]}
                    />
                  </div>
                  <input
                    disabled={!canEditBusiness}
                    value={channels.webhook?.config?.webhookUrl || ''}
                    onChange={(e) =>
                      setChannels((prev) => ({
                        ...prev,
                        webhook: {
                          ...prev.webhook,
                          config: { ...prev.webhook?.config, webhookUrl: e.target.value },
                        },
                      }))
                    }
                    placeholder="群机器人 Webhook URL"
                    className="w-full sm:flex-1 min-w-0 h-[36px] rounded-[10px] border border-black/12 bg-white px-3 font-mono text-xs disabled:bg-[#F2F2F7] focus:border-[#007AFF] focus:outline-none"
                  />
                </div>
              </div>

              {/* 4. Email */}
              <div
                className={`px-3.5 py-2.5 space-y-2 transition-colors ${
                  channels.email?.enabled ? 'bg-[#F4F9FF]/60' : 'bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap text-sm font-medium text-[#1C1C1E]">
                    <span>邮件兜底通知（SMTP）</span>
                    {smtpConfigured ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#34C759]/14 text-[#1D7A36] text-[11px] font-medium">
                        SMTP 已就绪
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-[#FF9500]/14 text-[#9A4E00] text-[11px] font-medium">
                        未配置 SMTP（仅记模拟日志）
                      </span>
                    )}
                    <HelpPopover
                      title="配置 SMTP 邮件发信指引"
                      steps={[
                        'QQ 邮箱 / 163 邮箱 / 企业邮登录网页端，在「设置 → 账号安全」开启 POP3/SMTP 服务并获取 16 位授权码。',
                        '部署服务端时通过环境变量 SMTP_HOST、SMTP_PORT(465)、SMTP_USER、SMTP_PASS 配置发信账号（避免在前端保存邮箱密码）。',
                        '此处填写接收预警的目标邮箱即可生效；未配置 SMTP 时系统会自动记录模拟日志。',
                      ]}
                      links={[
                        {
                          label: 'QQ 邮箱 SMTP 开启指南',
                          href: 'https://service.mail.qq.com/detail/0/75',
                        },
                      ]}
                    />
                  </div>
                  <AppleSwitch
                    disabled={!canEditBusiness}
                    checked={channels.email?.enabled ?? false}
                    onChange={(checked) =>
                      setChannels((prev) => ({
                        ...prev,
                        email: { ...prev.email, enabled: checked },
                      }))
                    }
                    ariaLabel="启用邮件兜底通知"
                  />
                </div>
                <input
                  type="email"
                  disabled={!canEditBusiness}
                  value={channels.email?.config?.to || ''}
                  onChange={(e) =>
                    setChannels((prev) => ({
                      ...prev,
                      email: {
                        ...prev.email,
                        config: { ...prev.email?.config, to: e.target.value },
                      },
                    }))
                  }
                  placeholder="接收预警邮箱"
                  className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm disabled:bg-[#F2F2F7] focus:border-[#007AFF] focus:outline-none"
                />
              </div>

              {/* 5. Custom Self-hosted HTTP Hook */}
              <div
                className={`px-3.5 py-2.5 space-y-2 transition-colors ${
                  channels.custom_hook?.enabled ? 'bg-[#F4F9FF]/60' : 'bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-sm font-medium text-[#1C1C1E]">
                    <span>自建服务 / 通用 HTTP Hook</span>
                    <HelpPopover
                      title="自建与第三方 Webhook 接入示例"
                      steps={[
                        'Bark（iOS 强弹窗）：方法选 GET，URL 填 https://api.day.app/你的Key/{{title}}/{{body}}',
                        'ntfy（自建或官方）：方法选 POST，URL 填 https://ntfy.sh/你的Topic，或填入自建域名。',
                        'Gotify / 自建 VPS 接口：方法选 POST，按需填 Authorization 请求头和 JSON 模板（支持 {{title}}、{{body}}、{{deadline}}、{{url}} 变量）。',
                      ]}
                      links={[
                        { label: 'Bark 官网', href: 'https://bark.day.app/' },
                        { label: 'ntfy 文档', href: 'https://ntfy.sh/' },
                        { label: 'Gotify 官网', href: 'https://gotify.net/' },
                      ]}
                    />
                    <button
                      type="button"
                      onClick={() => setShowHookAdvanced((v) => !v)}
                      className="text-xs font-normal text-[#007AFF] hover:underline ml-1 cursor-pointer"
                    >
                      {showHookAdvanced || channels.custom_hook?.enabled ? '收起请求头/模板' : '请求头与模板'}
                    </button>
                  </div>
                  <AppleSwitch
                    disabled={!canEditBusiness}
                    checked={channels.custom_hook?.enabled ?? false}
                    onChange={(checked) =>
                      setChannels((prev) => ({
                        ...prev,
                        custom_hook: { ...prev.custom_hook, enabled: checked },
                      }))
                    }
                    ariaLabel="启用自建 HTTP Hook 推送"
                  />
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="sm:w-[108px] sm:shrink-0">
                    <AppleSelect
                      disabled={!canEditBusiness}
                      value={channels.custom_hook?.config?.method || 'POST'}
                      onChange={(v) =>
                        setChannels((prev) => ({
                          ...prev,
                          custom_hook: {
                            ...prev.custom_hook,
                            config: { ...prev.custom_hook?.config, method: v },
                          },
                        }))
                      }
                      options={[
                        { value: 'POST', label: 'POST' },
                        { value: 'GET', label: 'GET' },
                      ]}
                    />
                  </div>
                  <input
                    disabled={!canEditBusiness}
                    value={channels.custom_hook?.config?.url || ''}
                    onChange={(e) =>
                      setChannels((prev) => ({
                        ...prev,
                        custom_hook: {
                          ...prev.custom_hook,
                          config: { ...prev.custom_hook?.config, url: e.target.value },
                        },
                      }))
                    }
                    placeholder="https://api.day.app/KEY/{{title}}/{{body}} 或自建 Hook URL"
                    className="w-full sm:flex-1 min-w-0 h-[36px] rounded-[10px] border border-black/12 bg-white px-3 font-mono text-xs disabled:bg-[#F2F2F7] focus:border-[#007AFF] focus:outline-none"
                  />
                </div>
                {(showHookAdvanced || channels.custom_hook?.enabled) && (
                  <div className="space-y-1.5 pt-0.5">
                    <input
                      disabled={!canEditBusiness}
                      value={channels.custom_hook?.config?.authHeader || ''}
                      onChange={(e) =>
                        setChannels((prev) => ({
                          ...prev,
                          custom_hook: {
                            ...prev.custom_hook,
                            config: { ...prev.custom_hook?.config, authHeader: e.target.value },
                          },
                        }))
                      }
                      placeholder="可选请求头：Authorization: Bearer xxx 或 X-API-Key: xxx"
                      className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 font-mono text-xs disabled:bg-[#F2F2F7] focus:border-[#007AFF] focus:outline-none"
                    />
                    <textarea
                      rows={2}
                      disabled={!canEditBusiness}
                      value={channels.custom_hook?.config?.bodyTemplate || ''}
                      onChange={(e) =>
                        setChannels((prev) => ({
                          ...prev,
                          custom_hook: {
                            ...prev.custom_hook,
                            config: { ...prev.custom_hook?.config, bodyTemplate: e.target.value },
                          },
                        }))
                      }
                      placeholder='JSON 模板（支持 {{title}} {{body}} {{deadline}} {{url}}）'
                      className="w-full rounded-lg border border-black/12 bg-white px-2.5 py-1.5 font-mono text-xs disabled:bg-[#F2F2F7] focus:border-[#007AFF] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="mt-auto pt-3 border-t border-black/[0.06] flex justify-end">
              <button
                type="button"
                disabled={!canEditBusiness || busy}
                onClick={handleSaveOrProposeChannels}
                className="btn-md btn-primary"
              >
                {isAdmin ? '保存通道配置' : '提交管理员审批'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Multi-Official FX Benchmark Configuration */}
      {subTab === 'fx' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {/* Left Card: Official FX Benchmark Sources */}
          <div className="ios-card p-4 sm:p-5 flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Globe className="w-4 h-4 text-[#FF9500] shrink-0" strokeWidth={1.75} />
                <h2 className="text-base font-semibold text-[#1C1C1E]">
                  外汇中间价与折算率多口径配置
                </h2>
                <HelpPopover
                  title="外贸与财务常用官方汇率口径说明"
                  steps={[
                    '出口退税/账务核算（CFETS 中间价）：按企业选定的每月第 1 个工作日或每月 1 日，取中国人民银行授权中国外汇交易中心公布的中间价（工作日 09:15 公布）。',
                    '海关计征汇率（每月第 3 个星期三）：海关总署按上月第 3 个星期三中国银行折算价，作为次月进出口货物计税基准汇率。',
                    '国家外汇管理局折算率（每月末最后工作日）：用于非美元外币折算美元统计及部分外贸申报。',
                  ]}
                  links={[
                    {
                      label: '中国货币网 CFETS 中间价',
                      href: 'https://www.chinamoney.com.cn/chinese/bkccpr/',
                    },
                    {
                      label: '外管局各种货币对美元折算率',
                      href: 'https://www.safe.gov.cn/safe/gzhbdmyzslb/index.html',
                    },
                    { label: '海关总署官网', href: 'http://www.customs.gov.cn/' },
                  ]}
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!isAdmin && (
                  <span className="text-xs text-[#007AFF] font-medium">经办可编辑 · 需审批</span>
                )}
                <span className="px-2 py-0.5 rounded-full bg-black/[0.05] text-xs font-medium text-[#52525B] tabular-nums">
                  已启用 {fxBenchmarks.filter((b) => b.enabled).length}/{fxBenchmarks.length}
                </span>
              </div>
            </div>

            <p className="text-sm text-[#52525B] leading-relaxed">
              支持同时勾选多个官方口径。系统每日 09:25 / 10:25 / 14:25 / 18:25 及切换月份、保存口径时，自动从中国外汇交易中心（CFETS）与外管局官网拉取已公布汇率（不覆盖手工修改）。
            </p>

            {/* Flat Hairline-Divided Benchmark List */}
            <div className="rounded-xl border border-black/[0.08] divide-y divide-black/[0.06] overflow-hidden bg-white">
              {fxBenchmarks.map((bm) => (
                <div
                  key={bm.code}
                  onClick={() => canEditBusiness && toggleFxBenchmark(bm.code)}
                  className={`px-3.5 py-2.5 transition-colors ${
                    canEditBusiness ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'
                  } ${
                    bm.enabled
                      ? 'bg-[#F4F9FF] hover:bg-[#EBF4FF]'
                      : 'bg-white hover:bg-[#FAFAFC]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                        <AppleCheckbox
                          disabled={!canEditBusiness}
                          checked={bm.enabled}
                          onChange={() => toggleFxBenchmark(bm.code)}
                          ariaLabel={bm.label}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0">
                        <span className="text-sm font-medium text-[#1C1C1E] leading-snug">
                          {bm.label}
                        </span>
                        {bm.code === 'boc_custom_day' && bm.enabled && (
                          <div
                            className="inline-flex items-center gap-1.5 text-xs text-[#52525B]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span>每月第</span>
                            <input
                              type="number"
                              min={1}
                              max={28}
                              disabled={!canEditBusiness}
                              value={bm.customDay || 1}
                              onChange={(e) =>
                                setFxCustomDayValue(bm.code, Number(e.target.value))
                              }
                              className="w-12 h-6 rounded-md border border-black/15 bg-white px-1.5 text-center text-xs font-semibold tabular-nums focus:border-[#007AFF] focus:outline-none"
                            />
                            <span>日</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${
                        bm.enabled
                          ? 'bg-[#34C759]/14 text-[#1D7A36]'
                          : 'bg-black/[0.05] text-[#6E6E73]'
                      }`}
                    >
                      {bm.enabled ? '已启用' : '未启用'}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-auto pt-3 border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={myRole === 'viewer' || fxSyncingAll}
                onClick={handleSyncAllFxRates}
                className="btn-md btn-secondary"
              >
                <RefreshCw className={`w-4 h-4 shrink-0 ${fxSyncingAll ? 'animate-spin' : ''}`} />
                {fxSyncingAll ? '正在拉取官方汇率...' : '立即同步全部到期官方汇率'}
              </button>
              <button
                type="button"
                disabled={!canEditBusiness || busy}
                onClick={handleSaveOrProposeFxBenchmarks}
                className="btn-md btn-primary"
              >
                {isAdmin ? '保存并自动同步全年汇率' : '提交管理员审批'}
              </button>
            </div>
          </div>

          {/* Right Card: Homepage FX Card Currencies & Display Limit */}
          <div className="ios-card p-4 sm:p-5 flex flex-col gap-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal
                    className="w-4 h-4 text-[#007AFF] shrink-0"
                    strokeWidth={1.75}
                  />
                  <h2 className="text-base font-semibold text-[#1C1C1E]">
                    首页汇率卡片展示币种与数量上限
                  </h2>
                </div>
                <p className="text-xs text-[#52525B] mt-1">
                  默认展示美元、欧元、港币、日元（上限 4 个），可自由增删币种、调整顺序与上限
                </p>
              </div>
              <button
                type="button"
                disabled={myRole === 'viewer' || savingFxDisplay}
                onClick={handleSaveFxDisplayConfig}
                className="btn-md btn-primary shrink-0"
              >
                {savingFxDisplay ? '保存中...' : '保存展示配置'}
              </button>
            </div>

            <FxDisplayEditor
              value={fxDisplay}
              disabled={myRole === 'viewer' || savingFxDisplay}
              onChange={setFxDisplay}
            />
          </div>
        </div>
      )}

      {/* TAB 3: Calendar Auto-Sync & Official Holidays */}
      {subTab === 'sync' && (
        <CalendarSyncCard
          workspaceId={workspace.id}
          myRole={myRole}
          onNotify={onNotify}
          onDataUpdated={onRefresh}
          onOpenOccurrence={onOpenOccurrence}
        />
      )}

      {/* TAB 4: Annual Tax Rule Packs, Custom Stats Rules & Notice/CSV Importer */}
      {subTab === 'rules' && (
        <RulePacksView
          workspaceId={workspace.id}
          myRole={myRole}
          onNotify={onNotify}
          onDataUpdated={onRefresh}
        />
      )}

      {/* TAB 5: Workspace Security Policy & Team Members (Admin Governance Only) */}
      {subTab === 'workspace' && (
        <div className="space-y-4">
          {/* Top Full-Width Flat Strip: Workspace Security & Compliance Mode */}
          <div className="ios-card p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-[#007AFF] shrink-0" strokeWidth={1.75} />
                <h2 className="text-base font-semibold text-[#1C1C1E]">空间安全与合规模式</h2>
                {!isAdmin && (
                  <span className="inline-flex items-center gap-1 text-xs text-[#8E8E93]">
                    <Lock className="w-3.5 h-3.5" />
                    仅管理员可改
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={onOpenOnboarding}
                    className="btn-md btn-danger-outline"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    重新运行初始化引导
                  </button>
                )}
                <button
                  type="button"
                  disabled={!isAdmin || busy}
                  onClick={handleSaveWorkspacePolicy}
                  className="btn-md btn-primary"
                >
                  保存安全设置
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-3">
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">空间名称</label>
                <input
                  disabled={!isAdmin}
                  value={wsName}
                  onChange={(e) => setWsName(e.target.value)}
                  className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm disabled:bg-[#F2F2F7] focus:border-[#007AFF] focus:outline-none"
                />
              </div>
              <div className="lg:col-span-3">
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  所属国家 / 地区（切换后自动更新日历）
                </label>
                <AppleSelect
                  disabled={!isAdmin}
                  value={regionCode}
                  onChange={setRegionCode}
                  options={(regions.length > 0 ? regions : ALL_REGION_PROFILES).map((r) => ({
                    value: r.code,
                    label: `${r.flag ? `${r.flag} ` : ''}${r.name}`,
                    sublabel: `${r.taxAuthority ? `${r.taxAuthority} · ` : ''}${r.socialSecurityWindow}`,
                  }))}
                />
              </div>
              <div className="lg:col-span-6">
                <div
                  onClick={() => isAdmin && setAllowSolo((v) => !v)}
                  className={`flex items-center justify-between gap-3 rounded-xl border border-black/[0.08] bg-[#FAFAFC] px-3.5 py-2 ${
                    isAdmin ? 'cursor-pointer hover:bg-[#F2F2F7]/70 transition' : 'opacity-70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#1C1C1E] leading-snug">
                      单人试用模式（免双人互斥）
                    </div>
                    <div className="text-xs text-[#6E6E73] truncate">
                      关闭时强制“经办人 ≠ 复核人”防自审；开启后单人可直接一键归档
                    </div>
                  </div>
                  <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                    <AppleSwitch
                      disabled={!isAdmin}
                      checked={allowSolo}
                      onChange={setAllowSolo}
                      ariaLabel="切换单人试用模式"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Full-Width Card: Team Members (Scrollable Left) + Add Member (Pinned Right) */}
          <div className="ios-card p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#007AFF] shrink-0" strokeWidth={1.75} />
                <h2 className="text-base font-semibold text-[#1C1C1E]">空间成员与权限</h2>
                <span className="px-2 py-0.5 rounded-full bg-black/[0.05] text-xs font-medium text-[#52525B] tabular-nums">
                  {members.length} 人
                </span>
              </div>
              {isAdmin && (
                <span className="hidden lg:inline text-xs text-[#8E8E93]">
                  成员较多时列表自动内滚，右侧添加表单常驻可见
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left: Compact Single-Line Hairline Member List with Fixed Scroll Ceiling */}
              <div className={isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'}>
                <div className="rounded-xl border border-black/[0.08] overflow-hidden bg-white">
                  <div className="hidden sm:grid px-3.5 py-2 bg-[#FAFAFC] border-b border-black/[0.06] grid-cols-12 text-[11px] font-medium text-[#8E8E93]">
                    <span className={isAdmin ? 'col-span-3' : 'col-span-4'}>成员</span>
                    <span className={isAdmin ? 'col-span-5' : 'col-span-6'}>工作邮箱</span>
                    <span className="col-span-2 text-right">权限角色</span>
                    {isAdmin && <span className="col-span-2 text-right">密码运维</span>}
                  </div>
                  <div className="divide-y divide-black/[0.06] max-h-[300px] overflow-y-auto">
                    {members.map((m) => (
                      <div
                        key={m.id}
                        className="px-3.5 py-2.5 flex flex-col gap-1.5 sm:grid sm:grid-cols-12 sm:items-center sm:gap-2 bg-white hover:bg-[#FAFAFC]/70 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 sm:contents">
                          <div className={`${isAdmin ? 'sm:col-span-3' : 'sm:col-span-4'} text-sm font-medium text-[#1C1C1E] truncate`}>
                            {m.name}
                          </div>
                          <div className="sm:hidden shrink-0">
                            <span className="px-2 py-0.5 rounded-full bg-black/[0.05] text-xs font-medium text-[#52525B] whitespace-nowrap">
                              {ROLE_LABELS[m.role]}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 sm:contents">
                          <div className={`${isAdmin ? 'sm:col-span-5' : 'sm:col-span-6'} text-xs text-[#6E6E73] font-mono truncate min-w-0`}>
                            {m.email}
                          </div>
                          <div className="hidden sm:flex sm:col-span-2 justify-end">
                            <span className="px-2 py-0.5 rounded-full bg-black/[0.05] text-xs font-medium text-[#52525B] whitespace-nowrap">
                              {ROLE_LABELS[m.role]}
                            </span>
                          </div>
                          {isAdmin && (
                            <div className="sm:col-span-2 flex justify-end shrink-0">
                              {m.id !== user.id ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setConfirmResetMember(m)}
                                  className="text-xs font-medium text-[#007AFF] hover:text-[#0055B3] whitespace-nowrap cursor-pointer disabled:opacity-50"
                                >
                                  重置密码
                                </button>
                              ) : (
                                <span className="text-[11px] text-[#AEAEB2] whitespace-nowrap">当前账号</span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                {isAdmin && confirmResetMember && (
                  <div className="mt-2.5 rounded-xl border border-[#FF9500]/35 bg-[#FF9500]/8 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-[#8A4600]">
                      确认重置 <span className="font-semibold">{confirmResetMember.name}</span>（
                      <span className="font-mono">{confirmResetMember.email}</span>）的登录密码？系统将生成新的 14 位随机强密码，原密码立即失效。
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmResetMember(null)}
                        className="btn-sm btn-secondary"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleResetMemberPassword(confirmResetMember)}
                        className="btn-sm btn-primary"
                      >
                        {busy ? '重置中...' : '确认重置'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Right: Pinned Add-Member Form */}
              {isAdmin && (
                <div className="lg:col-span-5 space-y-3">
                  <form
                    onSubmit={handleAddMember}
                    className="rounded-xl border border-black/[0.08] bg-[#FAFAFC] p-3.5 space-y-2.5"
                  >
                    <div className="text-xs font-semibold text-[#1C1C1E]">
                      添加新成员（默认自动生成随机强初始密码）
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        required
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="成员姓名"
                        className="h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm focus:border-[#007AFF] focus:outline-none"
                      />
                      <AppleSelect
                        value={newRole}
                        onChange={(v) => setNewRole(v as WorkspaceRole)}
                        options={[
                          { value: 'preparer', label: '经办人' },
                          { value: 'reviewer', label: '复核人' },
                          { value: 'admin', label: '管理员' },
                        ]}
                      />
                    </div>
                    <input
                      required
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="工作邮箱"
                      className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm focus:border-[#007AFF] focus:outline-none"
                    />
                    <StrongPasswordField
                      label="初始强密码（可选，留空自动随机生成）"
                      size="sm"
                      value={newMemberPassword}
                      onChange={setNewMemberPassword}
                      placeholder="留空自动生成 14 位随机强密码"
                      allowGenerate
                      hideChecklistWhenEmpty
                    />
                    <div className="flex justify-end pt-0.5">
                      <button type="submit" disabled={busy} className="btn-md btn-primary">
                        添加成员
                      </button>
                    </div>
                  </form>

                  {createdMemberCred && (
                    <div className="rounded-xl border border-[#248A3D]/25 bg-[#34C759]/10 p-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-semibold text-[#1D7A36]">
                          {createdMemberCred.mode === 'reset'
                            ? `已为 ${createdMemberCred.name}（${createdMemberCred.email}）重置随机强密码`
                            : `已为 ${createdMemberCred.name}（${createdMemberCred.email}）生成初始强密码`}
                        </div>
                        <button
                          type="button"
                          onClick={() => setCreatedMemberCred(null)}
                          className="text-[#1D7A36]/70 hover:text-[#1D7A36] cursor-pointer"
                          aria-label="关闭密码提示"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 min-w-0 h-[32px] inline-flex items-center rounded-[8px] bg-white border border-black/10 px-2.5 font-mono text-xs text-[#1C1C1E] select-all overflow-x-auto">
                          {createdMemberCred.password}
                        </code>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(createdMemberCred.password);
                            onNotify('已复制成员初始强密码', 'success');
                          }}
                          className="btn-sm btn-secondary shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5 shrink-0" />
                          复制密码
                        </button>
                      </div>
                      <p className="text-xs text-[#1D7A36]/85">
                        该密码仅本次展示，请通过安全渠道发给成员并提醒首次登录后在「个人与偏好」中修改。
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: Personal Account Security & Local Experience Preferences */}
      {subTab === 'preferences' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {/* Row 1 Left: Care Companion */}
          <CareSettingsCard
            userId={user.id}
            userName={user.name}
            onNotify={(msg) => onNotify(msg, 'info')}
            onPreviewScenario={onPreviewCare}
          />

          {/* Row 1 Right: Font Size */}
          <FontSizeSettingsCard onNotify={(msg) => onNotify(msg, 'info')} />

          {/* Row 2 (Full Width): Holiday Greeting */}
          {onPreviewHoliday && (
            <HolidayGreetingSettingsCard
              className="lg:col-span-2"
              catalog={holidayCatalog}
              onPreview={onPreviewHoliday}
              onNotify={(msg) => onNotify(msg, 'info')}
            />
          )}

          {/* Row 3 (Full Width): Personal Password */}
          <form
            onSubmit={handleChangePassword}
            className="ios-card p-4 sm:p-5 space-y-3.5 lg:col-span-2"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
              <KeyRound className="w-4 h-4 text-[#007AFF] shrink-0" strokeWidth={1.75} />
              <h2 className="text-base font-semibold text-[#1C1C1E]">个人登录密码</h2>
              <span className="text-xs text-[#8E8E93] break-all">({user.email})</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-start">
              <div className="lg:col-span-3">
                <div className="flex items-center min-h-[18px] mb-1">
                  <label className="text-xs font-medium text-[#6E6E73] leading-[18px]">当前密码</label>
                </div>
                <div className="relative">
                  <input
                    type={showCurrentPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="输入当前登录密码"
                    className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white pl-3 pr-10 text-sm focus:border-[#007AFF] focus:outline-none"
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowCurrentPassword((v) => !v)}
                    aria-label={showCurrentPassword ? '隐藏当前密码' : '显示当前密码'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#8E8E93] hover:text-[#1C1C1E] transition cursor-pointer"
                  >
                    {showCurrentPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-4">
                <StrongPasswordField
                  label="新强密码"
                  size="sm"
                  required
                  value={nextPassword}
                  onChange={setNextPassword}
                  onGenerated={(pwd) => setConfirmNextPassword(pwd)}
                  autoComplete="new-password"
                  placeholder="至少 8 位，含大小写字母、数字和特殊字符"
                  allowGenerate
                  hideChecklistWhenEmpty
                />
              </div>

              <div className="lg:col-span-3">
                <div className="flex items-center min-h-[18px] mb-1">
                  <label className="text-xs font-medium text-[#6E6E73] leading-[18px]">确认新密码</label>
                </div>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmNextPassword}
                    onChange={(e) => setConfirmNextPassword(e.target.value)}
                    placeholder="再次输入新密码"
                    className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white pl-3 pr-10 text-sm focus:border-[#007AFF] focus:outline-none"
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    aria-label={showConfirmPassword ? '隐藏确认密码' : '显示确认密码'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#8E8E93] hover:text-[#1C1C1E] transition cursor-pointer"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {confirmNextPassword && nextPassword !== confirmNextPassword && (
                  <p className="text-xs text-[#C41E15] mt-1">两次输入的新密码不一致</p>
                )}
              </div>

              <div className="lg:col-span-2">
                <div className="hidden sm:block min-h-[18px] mb-1" aria-hidden="true" />
                <button type="submit" disabled={busy} className="btn-md btn-primary w-full">
                  更新登录密码
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
