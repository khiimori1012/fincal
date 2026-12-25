import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Keyboard,
  MapPin,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  ALL_REGION_PROFILES,
  DEFAULT_FX_BENCHMARKS,
  DEFAULT_FX_DISPLAY_CONFIG,
  detectDefaultRegionFromLocale,
  FX_CURRENCY_CATALOG,
  getCountryCodeForRegion,
  GLOBAL_COUNTRY_GROUPS,
  isChinaRegionCode,
  normalizeFxDisplayConfig,
  shanghaiTodayYmd,
  type FxBenchmarkConfig,
  type FxCurrencyCode,
  type OnboardingFinanceTemplates,
  type PastPeriodHandling,
  type ReminderPreset,
  type TaxpayerType,
} from '@cc/core';
import {
  api,
  buildIcsUrls,
  copyTextToClipboard,
  type NotificationChannelConfig,
  type OnboardingCompleteResponse,
  type RegionOption,
  type UserInfo,
  type WorkspaceSummary,
} from '../api';
import { HelpPopover } from './HelpPopover';
import { IosCalendarSubscribeBanner } from './IosCalendarSubscribeBanner';
import { AppleSelect } from './AppleSelect';
import { AppleCheckbox, AppleSwitch } from './AppleControls';
import { CareStylePicker } from '../care/CareStylePicker';
import { loadCarePreferences, saveCarePreferences } from '../care/careStore';
import type { CarePreferences } from '../care/types';

interface OnboardingModalProps {
  workspace: WorkspaceSummary;
  user: UserInfo;
  membersCount?: number;
  defaultMonth?: string;
  canDismiss: boolean;
  onClose: () => void;
  onCompleted: (msg: string, opts?: { startMonth?: string }) => void;
}

const DEFAULT_REGIONS: RegionOption[] = ALL_REGION_PROFILES;

function detectBrowserRegion() {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const language = typeof navigator !== 'undefined' ? navigator.language : '';
    const languages = typeof navigator !== 'undefined' ? navigator.languages : [];
    return detectDefaultRegionFromLocale({ timeZone, language, languages });
  } catch {
    return detectDefaultRegionFromLocale({});
  }
}

function getCurrentShanghaiYm(): string {
  return shanghaiTodayYmd().slice(0, 7);
}

function addMonthsYm(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

type StartModeKey = 'current_month' | 'next_month' | 'year_start_archive';
type BusinessPresetKey = 'trade' | 'domestic' | 'small_scale';

const CHANNEL_LABELS: Record<string, string> = {
  email: '邮件通知',
  webhook: '办公群机器人',
  serverchan: 'Server酱微信',
  wxpusher: 'WxPusher微信',
  custom_hook: '自建HTTP Hook',
};

export function OnboardingModal({
  workspace,
  user,
  membersCount = 1,
  defaultMonth,
  canDismiss,
  onClose,
  onCompleted,
}: OnboardingModalProps) {
  const savedProfile = workspace.onboardingProfile ?? null;
  const isRerun = Boolean(workspace.onboardingCompleted);
  const currentYm = useMemo(
    () => (defaultMonth && /^\d{4}-\d{2}$/.test(defaultMonth) ? defaultMonth : getCurrentShanghaiYm()),
    [defaultMonth]
  );
  const nextYm = useMemo(() => addMonthsYm(currentYm, 1), [currentYm]);
  const yearStartYm = `${currentYm.slice(0, 4)}-01`;

  const detectedRegion = useMemo(() => detectBrowserRegion(), []);
  const initialRegionCode = isRerun
    ? workspace.regionCode || detectedRegion.regionCode
    : detectedRegion.regionCode;
  const initialIsChina = isChinaRegionCode(initialRegionCode);

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [regions, setRegions] = useState<RegionOption[]>(DEFAULT_REGIONS);
  const [careDraft, setCareDraft] = useState<CarePreferences>(() => loadCarePreferences(user.id));

  // Step 1: Enterprise profile, country/city, start month & tracks
  const [workspaceName, setWorkspaceName] = useState(workspace.name);
  const [regionCode, setRegionCode] = useState(initialRegionCode);
  const [lastChinaCityCode, setLastChinaCityCode] = useState(
    isChinaRegionCode(workspace.regionCode) ? workspace.regionCode : 'CN-000000'
  );
  const [startMode, setStartMode] = useState<StartModeKey>(() => {
    if (savedProfile?.pastPeriodHandling === 'mark_filed') return 'year_start_archive';
    if (savedProfile?.startMonth === nextYm) return 'next_month';
    return 'current_month';
  });
  const [taxpayerType, setTaxpayerType] = useState<TaxpayerType>(
    savedProfile?.taxpayerType ?? 'general'
  );
  const [includeSocialSecurity, setIncludeSocialSecurity] = useState(
    savedProfile?.includeSocialSecurity ?? true
  );
  const [includePropertyTax, setIncludePropertyTax] = useState(
    savedProfile?.includePropertyTax ?? false
  );
  const [includeDisabilityFund, setIncludeDisabilityFund] = useState(
    savedProfile?.includeDisabilityFund ?? initialIsChina
  );
  const [financeTemplates, setFinanceTemplates] = useState<OnboardingFinanceTemplates>(() => ({
    includeInvoiceCheck: savedProfile?.financeTemplates?.includeInvoiceCheck ?? false,
    includePayroll: savedProfile?.financeTemplates?.includePayroll ?? false,
    payrollDay: savedProfile?.financeTemplates?.payrollDay ?? 15,
    includeClosing: savedProfile?.financeTemplates?.includeClosing ?? false,
    closingDay: savedProfile?.financeTemplates?.closingDay ?? 28,
    includeAnnualReport: savedProfile?.financeTemplates?.includeAnnualReport ?? initialIsChina,
  }));

  const [includeStats, setIncludeStats] = useState(savedProfile?.includeStats ?? initialIsChina);
  const [statsTitle, setStatsTitle] = useState(
    savedProfile?.statsTitle || '统计联网直报（一套表月报）'
  );
  const [statsFrequency, setStatsFrequency] = useState<'monthly' | 'quarterly'>(
    savedProfile?.statsFrequency ?? 'monthly'
  );
  const [statsStartDay, setStatsStartDay] = useState(savedProfile?.statsStartDay ?? 1);
  const [statsDeadlineDay, setStatsDeadlineDay] = useState(savedProfile?.statsDeadlineDay ?? 7);
  const [includeFx, setIncludeFx] = useState(savedProfile?.includeFx ?? initialIsChina);
  const [fxBenchmarks, setFxBenchmarks] = useState<FxBenchmarkConfig[]>(() =>
    workspace.fxBenchmarks?.length
      ? workspace.fxBenchmarks.map((b) => ({ ...b }))
      : DEFAULT_FX_BENCHMARKS.map((b) => ({ ...b }))
  );
  const [fxCurrencies, setFxCurrencies] = useState<FxCurrencyCode[]>(
    () => normalizeFxDisplayConfig(workspace.fxDisplay ?? DEFAULT_FX_DISPLAY_CONFIG).currencies
  );

  // Step 2: Collaboration & reminders (preserve existing allowSoloMode on rerun)
  const [allowSoloMode, setAllowSoloMode] = useState<boolean>(() =>
    isRerun ? Boolean(workspace.allowSoloMode) : false
  );
  const [reviewerName, setReviewerName] = useState('');
  const [reviewerEmail, setReviewerEmail] = useState('');
  const [reminderPreset, setReminderPreset] = useState<ReminderPreset>(
    savedProfile?.reminderPreset ?? 'escalating'
  );
  const [reminderTime, setReminderTime] = useState(savedProfile?.reminderTime || '09:00');

  // Step 3: Multi-channel notifications (loaded from server on mount to preserve secrets)
  const [smtpConfigured, setSmtpConfigured] = useState<boolean>(
    Boolean(workspace.smtpConfigured)
  );
  const [channelsLoaded, setChannelsLoaded] = useState(false);
  const [channels, setChannels] = useState<Record<string, NotificationChannelConfig>>({
    email: { enabled: true, config: { to: user.email } },
    webhook: { enabled: false, config: { vendor: 'wecom', webhookUrl: '' } },
    serverchan: { enabled: false, config: { sendKey: '' } },
    wxpusher: { enabled: false, config: { appToken: '', uid: '' } },
    custom_hook: {
      enabled: false,
      config: {
        url: '',
        method: 'POST',
        authHeader: '',
        bodyTemplate: '{"title":"{{title}}","body":"{{body}}","deadline":"{{deadline}}"}',
      },
    },
  });

  // Step 4: Completion & verification
  const [copiedIcs, setCopiedIcs] = useState(false);
  const [copiedInvitePwd, setCopiedInvitePwd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [completionResult, setCompletionResult] = useState<OnboardingCompleteResponse | null>(null);
  const [testingPush, setTestingPush] = useState(false);
  const [testOutcomes, setTestOutcomes] = useState<
    Array<{ channel: string; status: string; errorMsg?: string }> | null
  >(null);

  useEffect(() => {
    let active = true;
    api
      .getRegions()
      .then((res) => {
        if (active && res.regions?.length) setRegions(res.regions);
      })
      .catch(() => {});

    api
      .getNotificationSettings(workspace.id)
      .then((res) => {
        if (!active) return;
        setChannels((prev) => ({
          ...prev,
          ...res.channels,
          email: {
            enabled: res.channels?.email?.enabled ?? true,
            config: { to: res.channels?.email?.config?.to || user.email },
          },
        }));
        if (typeof res.smtpConfigured === 'boolean') {
          setSmtpConfigured(res.smtpConfigured);
        }
        setChannelsLoaded(true);
      })
      .catch(() => {
        if (active) setChannelsLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [workspace.id, user.email]);

  const finishAndEnter = () => {
    if (!completionResult) {
      onClose();
      return;
    }
    const summaryBits = [`初始化完成，已生成 ${completionResult.generatedCount} 条日历事项`];
    if ((completionResult.archivedHistoryCount ?? 0) > 0) {
      summaryBits.push(`${completionResult.archivedHistoryCount} 条历史期次已自动归档`);
    }
    onCompleted(`${summaryBits.join('，')}，可直接开始使用`, {
      startMonth: completionResult.startMonth || currentYm,
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (step === 5) {
        finishAndEnter();
      } else if (canDismiss) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canDismiss, onClose, step, completionResult]);

  const ics = buildIcsUrls(user.icsToken);
  const selectedRegion = regions.find((r) => r.code === regionCode) ?? regions[0];
  const selectedCountryCode = getCountryCodeForRegion(regionCode);
  const isChinaSelected = isChinaRegionCode(regionCode);
  const chinaCities = useMemo(
    () => regions.filter((r) => isChinaRegionCode(r.code)),
    [regions]
  );

  function handleSelectCountry(countryCode: string) {
    setError('');
    if (countryCode === 'CN') {
      setRegionCode(lastChinaCityCode || 'CN-000000');
      setIncludeDisabilityFund(true);
      setFinanceTemplates((prev) => ({ ...prev, includeAnnualReport: true }));
    } else {
      const group = GLOBAL_COUNTRY_GROUPS.find((g) => g.countryCode === countryCode);
      if (!group) return;
      if (isChinaRegionCode(regionCode)) {
        setLastChinaCityCode(regionCode);
      }
      setRegionCode(group.defaultRegionCode);
      // Clean defaults for international jurisdictions (user can still re-enable any track manually)
      setIncludeSocialSecurity(true);
      setIncludePropertyTax(false);
      setIncludeDisabilityFund(false);
      setIncludeStats(false);
      setIncludeFx(false);
      setFinanceTemplates((prev) => ({
        ...prev,
        includeInvoiceCheck: false,
        includeAnnualReport: false,
      }));
    }
  }

  function handleRegionCodeChange(nextCode: string) {
    if (isChinaRegionCode(nextCode)) {
      setLastChinaCityCode(nextCode);
    }
    setRegionCode(nextCode);
  }

  function applyBusinessPreset(preset: BusinessPresetKey) {
    setError('');
    if (preset === 'trade') {
      setTaxpayerType('general');
      setIncludeSocialSecurity(true);
      setIncludePropertyTax(false);
      setIncludeDisabilityFund(true);
      setIncludeStats(true);
      setIncludeFx(true);
      setFinanceTemplates((prev) => ({
        ...prev,
        includeInvoiceCheck: true,
        includePayroll: true,
        includeClosing: true,
        includeAnnualReport: true,
      }));
    } else if (preset === 'domestic') {
      setTaxpayerType('general');
      setIncludeSocialSecurity(true);
      setIncludePropertyTax(false);
      setIncludeDisabilityFund(true);
      setIncludeStats(false);
      setIncludeFx(false);
      setFinanceTemplates((prev) => ({
        ...prev,
        includeInvoiceCheck: true,
        includePayroll: true,
        includeClosing: true,
        includeAnnualReport: true,
      }));
    } else {
      setTaxpayerType('small_scale');
      setIncludeSocialSecurity(true);
      setIncludePropertyTax(false);
      setIncludeDisabilityFund(false);
      setIncludeStats(false);
      setIncludeFx(false);
      setAllowSoloMode(true);
      setFinanceTemplates((prev) => ({
        ...prev,
        includeInvoiceCheck: false,
        includePayroll: false,
        includeClosing: false,
        includeAnnualReport: true,
      }));
    }
  }

  function toggleFx(code: FxBenchmarkConfig['code']) {
    setFxBenchmarks((prev) =>
      prev.map((b) => (b.code === code ? { ...b, enabled: !b.enabled } : b))
    );
  }

  function setFxCustomDay(code: FxBenchmarkConfig['code'], day: number) {
    setFxBenchmarks((prev) =>
      prev.map((b) =>
        b.code === code ? { ...b, customDay: Math.min(28, Math.max(1, day || 1)) } : b
      )
    );
  }

  function toggleFxCurrency(code: FxCurrencyCode) {
    setFxCurrencies((prev) => {
      if (prev.includes(code)) {
        return prev.length > 1 ? prev.filter((c) => c !== code) : prev;
      }
      return [...prev, code];
    });
  }

  function updateChannel(
    key: string,
    patch: { enabled?: boolean; config?: Record<string, string> }
  ) {
    setChannels((prev) => ({
      ...prev,
      [key]: {
        enabled: patch.enabled ?? prev[key]?.enabled ?? false,
        config: {
          ...(prev[key]?.config ?? {}),
          ...(patch.config ?? {}),
        },
      },
    }));
  }

  function validateStep(current: 1 | 2 | 3): string | null {
    if (current === 1) {
      if (includeFx && !fxBenchmarks.some((b) => b.enabled)) {
        return '已开启外汇中间价跟踪，请至少勾选 1 个官方汇率口径，或关闭外汇开关';
      }
      if (includeStats && !statsTitle.trim()) {
        return '请填写统计联网直报名称，或关闭统计开关';
      }
    }
    if (current === 2 && !allowSoloMode) {
      const hasName = Boolean(reviewerName.trim());
      const hasEmail = Boolean(reviewerEmail.trim());
      if (hasName !== hasEmail) {
        return '邀请复核人时请同时填写姓名与邮箱，或将两项留空';
      }
      if (hasEmail) {
        const emailLower = reviewerEmail.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
          return '复核人邮箱格式不正确，请检查后再继续';
        }
        if (emailLower === user.email.toLowerCase()) {
          return '复核人不能填写自己的邮箱，请填写同事邮箱或切换单人模式';
        }
      }
    }
    if (current === 3) {
      if (channels.webhook?.enabled && !(channels.webhook.config?.webhookUrl || '').trim()) {
        return '已开启办公群机器人推送，请填写 Webhook URL 或关闭该开关';
      }
      if (channels.serverchan?.enabled && !(channels.serverchan.config?.sendKey || '').trim()) {
        return '已开启 Server酱 推送，请填写 SendKey 或关闭该开关';
      }
      if (
        channels.wxpusher?.enabled &&
        (!(channels.wxpusher.config?.appToken || '').trim() ||
          !(channels.wxpusher.config?.uid || '').trim())
      ) {
        return '已开启 WxPusher 推送，请完整填写 AppToken 与 UID，或关闭该开关';
      }
      if (channels.custom_hook?.enabled && !(channels.custom_hook.config?.url || '').trim()) {
        return '已开启自建 HTTP Hook 推送，请填写接口 URL 或关闭该开关';
      }
    }
    return null;
  }

  function handleNext() {
    if (step === 1 || step === 2 || step === 3) {
      const errMsg = validateStep(step);
      if (errMsg) {
        setError(errMsg);
        return;
      }
    }
    setError('');
    setStep((s) => (s === 1 ? 2 : s === 2 ? 3 : 4));
  }

  function handleCareDraftChange(patch: Partial<CarePreferences>) {
    const next = saveCarePreferences(user.id, { ...careDraft, ...patch, hasChosenStyle: true });
    setCareDraft(next);
  }

  async function handleFinish() {
    const errMsg = validateStep(3);
    if (errMsg) {
      setError(errMsg);
      return;
    }
    // Always persist the user's chosen 3D companion style & schedule
    saveCarePreferences(user.id, { ...careDraft, hasChosenStyle: true });
    setSaving(true);
    setError('');
    try {
      const startMonth = startMode === 'next_month' ? nextYm : currentYm;
      const pastPeriodHandling: PastPeriodHandling =
        startMode === 'year_start_archive' ? 'mark_filed' : 'skip';

      const payloadChannels: Record<string, { enabled: boolean; config: Record<string, string> }> = {
        email: {
          enabled: Boolean(channels.email?.enabled),
          config: { to: (channels.email?.config?.to || user.email).trim() || user.email },
        },
        webhook: {
          enabled: Boolean(channels.webhook?.enabled && channels.webhook.config?.webhookUrl?.trim()),
          config: {
            vendor: channels.webhook?.config?.vendor || 'wecom',
            webhookUrl: (channels.webhook?.config?.webhookUrl || '').trim(),
          },
        },
        serverchan: {
          enabled: Boolean(channels.serverchan?.enabled && channels.serverchan.config?.sendKey?.trim()),
          config: { sendKey: (channels.serverchan?.config?.sendKey || '').trim() },
        },
        wxpusher: {
          enabled: Boolean(
            channels.wxpusher?.enabled &&
              channels.wxpusher.config?.appToken?.trim() &&
              channels.wxpusher.config?.uid?.trim()
          ),
          config: {
            appToken: (channels.wxpusher?.config?.appToken || '').trim(),
            uid: (channels.wxpusher?.config?.uid || '').trim(),
          },
        },
        custom_hook: {
          enabled: Boolean(channels.custom_hook?.enabled && channels.custom_hook.config?.url?.trim()),
          config: {
            url: (channels.custom_hook?.config?.url || '').trim(),
            method: channels.custom_hook?.config?.method || 'POST',
            authHeader: (channels.custom_hook?.config?.authHeader || '').trim(),
            bodyTemplate:
              channels.custom_hook?.config?.bodyTemplate ||
              '{"title":"{{title}}","body":"{{body}}","deadline":"{{deadline}}"}',
          },
        },
      };

      const res = await api.completeOnboarding(workspace.id, {
        workspaceName: workspaceName.trim() || workspace.name,
        regionCode,
        allowSoloMode,
        startMonth,
        pastPeriodHandling,
        taxpayerType,
        includeSocialSecurity,
        includePropertyTax,
        includeDisabilityFund,
        financeTemplates,
        includeStats,
        statsTitle,
        statsFrequency,
        statsStartDay,
        statsDeadlineDay,
        includeFx,
        fxBenchmarks: includeFx
          ? fxBenchmarks
          : fxBenchmarks.map((b) => ({ ...b, enabled: false })),
        fxDisplay: {
          currencies: fxCurrencies,
          maxDisplay: Math.min(Math.max(fxCurrencies.length, 1), 4),
        },
        reminderPreset,
        reminderTime,
        inviteMember:
          !allowSoloMode && (reviewerName.trim() || reviewerEmail.trim())
            ? { name: reviewerName.trim(), email: reviewerEmail.trim(), role: 'reviewer' }
            : undefined,
        channels: payloadChannels,
      });

      setCompletionResult(res);
      if (typeof res.smtpConfigured === 'boolean') {
        setSmtpConfigured(res.smtpConfigured);
      }
      setStep(5);
    } catch (err) {
      setError(err instanceof Error ? err.message : '初始化失败（需管理员身份提交）');
    } finally {
      setSaving(false);
    }
  }

  async function handleTestPush() {
    setTestingPush(true);
    setError('');
    try {
      const res = await api.testNotification(workspace.id);
      setTestOutcomes(res.outcomes);
    } catch (err) {
      setError(err instanceof Error ? err.message : '测试提醒发送失败');
    } finally {
      setTestingPush(false);
    }
  }

  const hasNonEmailPushEnabled = Boolean(
    channels.webhook?.enabled ||
      channels.serverchan?.enabled ||
      channels.wxpusher?.enabled ||
      channels.custom_hook?.enabled
  );
  const soloRiskWarning = !allowSoloMode && membersCount <= 1 && !reviewerEmail.trim();
  const hasDraftPack = Boolean(
    completionResult?.packStatuses?.some((p) => p.status !== 'verified_official')
  );

  return (
    <div
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (step === 5) finishAndEnter();
        else if (canDismiss) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl ios-card overflow-hidden my-auto">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-black/[0.06] flex items-start justify-between gap-3 sm:gap-4">
          <div>
            <div className="text-xs font-medium text-[#007AFF]">
              {isRerun ? '重新配置空间初始化' : '首次使用初始化引导'} · 第 {step} / 5 步
            </div>
            <h2 className="text-base font-semibold text-[#1C1C1E] mt-1">
              {step === 1
                ? '确认企业画像、城市与启用月份'
                : step === 2
                  ? '选择协作复核模式与提醒频次'
                  : step === 3
                    ? '配置实时消息推送通道'
                    : step === 4
                      ? '挑选你的 3D 财历小搭档与关怀风格'
                      : '初始化完成 · 绑定日历并验通提醒'}
            </h2>
            <p className="text-sm text-[#52525B] mt-0.5 leading-relaxed">
              {step < 4
                ? '完成配置后立即生成全年日历与兜底核验提醒，第 4 步可挑选你喜欢的关怀风格，第 5 步即可绑定日历并测试推送。'
                : step === 4
                  ? '早安打气、完成任务弹出辛苦了、准点下班与加班暖心陪伴；鼠标悬停卡片可试看 3D 换脸，随时可在设置切换或关闭。'
                  : '全年合规事项已写入日历；现在可以订阅系统日历、发送一条测试提醒，确认开箱即用。'}
            </p>
          </div>
          {(canDismiss || step === 5) && (
            <button
              type="button"
              onClick={step === 5 ? finishAndEnter : onClose}
              aria-label="关闭初始化引导"
              className="w-[32px] h-[32px] rounded-full hover:bg-[#F2F2F7] flex items-center justify-center text-[#52525B] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* 5-Step Progress Bar */}
        <div className="px-4 sm:px-6 py-3 bg-[#FAFAFC] border-b border-black/[0.06] grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-xs">
          {[
            { n: 1, label: '1. 企业范围' },
            { n: 2, label: '2. 协作提醒' },
            { n: 3, label: '3. 推送通道' },
            { n: 4, label: '4. 关怀搭档' },
            { n: 5, label: '5. 绑定验通' },
          ].map((s) => (
            <div
              key={s.n}
              className={`h-[36px] rounded-[10px] px-2 flex items-center justify-center gap-1.5 font-medium ${
                step === s.n
                  ? 'bg-[#007AFF]/10 text-[#0055B3] font-semibold'
                  : step > s.n
                    ? 'bg-[#34C759]/12 text-[#1D7A36]'
                    : 'text-[#52525B]'
              }`}
            >
              {step > s.n && <Check className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">{s.label}</span>
            </div>
          ))}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-5 max-h-[65vh] overflow-y-auto overflow-x-hidden [overflow-anchor:none]">
          {step === 1 && (
            <>
              {/* Global Country Auto-Detect & Picker */}
              <div className="rounded-xl border border-[#007AFF]/20 bg-[#007AFF]/[0.04] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#0055B3]">
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      已自动识别当前地区：{detectedRegion.flag} {detectedRegion.countryName}
                      <span className="text-[#52525B] font-normal ml-1">
                        （依据{detectedRegion.source === 'timezone' ? '时区' : detectedRegion.source === 'locale' ? '系统语言' : '默认'} {detectedRegion.matchedValue}）
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectCountry(detectedRegion.countryCode)}
                    className="btn-sm btn-secondary shrink-0"
                  >
                    恢复自动识别
                  </button>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {GLOBAL_COUNTRY_GROUPS.map((g) => {
                    const active = selectedCountryCode === g.countryCode;
                    return (
                      <button
                        key={g.countryCode}
                        type="button"
                        onClick={() => handleSelectCountry(g.countryCode)}
                        className={`rounded-[10px] border px-2 py-2 text-left transition cursor-pointer ${
                          active
                            ? 'border-[#007AFF] bg-white shadow-xs ring-1 ring-[#007AFF]/25'
                            : 'border-black/[0.08] bg-white/75 hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1C1E]">
                          <span>{g.flag}</span>
                          <span className="truncate">{g.countryName}</span>
                        </div>
                        <div className="text-[11px] text-[#6E6E73] truncate mt-0.5">
                          {g.currency} · {g.countryCode}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="text-[11px] text-[#52525B] leading-relaxed">
                  初始化时按所选国家自动导入对应财税日历与法定节假日顺延规则；完成后可随时在「设置 → 规则包 / 空间设置」手动切换国家或微调任意日期。
                </div>
              </div>

              {/* Quick Scene Presets (China Mainland) */}
              {isChinaSelected && (
                <div className="rounded-xl border border-black/[0.08] bg-[#FAFAFC] p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#1C1C1E]">
                    <Sparkles className="w-3.5 h-3.5 text-[#007AFF] shrink-0" />
                    <span>一键按企业类型预填（点选后仍可逐项微调）：</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyBusinessPreset('trade')}
                      className="btn-sm btn-secondary"
                    >
                      外贸一般纳税人
                    </button>
                    <button
                      type="button"
                      onClick={() => applyBusinessPreset('domestic')}
                      className="btn-sm btn-secondary"
                    >
                      内贸一般纳税人
                    </button>
                    <button
                      type="button"
                      onClick={() => applyBusinessPreset('small_scale')}
                      className="btn-sm btn-secondary"
                    >
                      小规模 / 个人创业
                    </button>
                  </div>
                </div>
              )}

              {/* Workspace Name, City (CN) / Region Info, Start Month */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1.5">
                    企业 / 空间名称
                  </label>
                  <input
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                    placeholder="输入企业或个人空间名称"
                    className="w-full h-[36px] rounded-[10px] border border-black/12 px-3 text-sm focus:border-[#007AFF] focus:outline-none"
                  />
                </div>
                {isChinaSelected ? (
                  <div>
                    <label className="flex items-center gap-1 text-xs font-medium text-[#6E6E73] mb-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      中国大陆所在省市（自动匹配征期与社保窗口）
                    </label>
                    <AppleSelect
                      value={regionCode}
                      onChange={handleRegionCodeChange}
                      options={chinaCities.map((r) => ({
                        value: r.code,
                        label: r.name,
                        sublabel: `社保：${r.socialSecurityWindow}`,
                      }))}
                    />
                  </div>
                ) : (
                  <div>
                    <label className="flex items-center gap-1 text-xs font-medium text-[#6E6E73] mb-1.5">
                      <Globe className="w-3.5 h-3.5" />
                      当前已选国家 / 税务机关
                    </label>
                    <div className="h-[36px] rounded-[10px] border border-black/12 bg-[#FAFAFC] px-3 flex items-center justify-between gap-2 text-sm text-[#1C1C1E]">
                      <span className="truncate font-medium">
                        {selectedRegion?.flag} {selectedRegion?.name}
                      </span>
                      {selectedRegion?.officialUrl && (
                        <a
                          href={selectedRegion.officialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-[#007AFF] hover:underline shrink-0"
                        >
                          官网
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1.5">
                    启用起始月份（避免历史月份误报逾期）
                  </label>
                  <AppleSelect
                    value={startMode}
                    onChange={(v) => setStartMode(v as StartModeKey)}
                    options={[
                      {
                        value: 'current_month',
                        label: `本月起（${currentYm}，推荐）`,
                        sublabel: '跳过过往月份，待办只聚焦当月与未来',
                      },
                      {
                        value: 'next_month',
                        label: `下月起（${nextYm}）`,
                        sublabel: '从下个自然月开始跟踪申报事项',
                      },
                      {
                        value: 'year_start_archive',
                        label: `自 ${yearStartYm} 建全年台账`,
                        sublabel: '启用前过往期次自动标为已归档，不产生待办告警',
                      },
                    ]}
                  />
                </div>
                {isChinaSelected ? (
                  <div>
                    <label className="block text-xs font-medium text-[#6E6E73] mb-1.5">
                      纳税人身份
                    </label>
                    <div className="grid grid-cols-2 h-[36px] rounded-[10px] bg-[#E5E5EA]/80 p-[3px] text-xs font-medium box-border">
                      <button
                        type="button"
                        onClick={() => setTaxpayerType('general')}
                        className={`h-[30px] rounded-[7px] transition cursor-pointer inline-flex items-center justify-center leading-none ${
                          taxpayerType === 'general'
                            ? 'bg-white text-[#1C1C1E] shadow-xs font-semibold'
                            : 'text-[#52525B]'
                        }`}
                      >
                        一般纳税人
                      </button>
                      <button
                        type="button"
                        onClick={() => setTaxpayerType('small_scale')}
                        className={`h-[30px] rounded-[7px] transition cursor-pointer inline-flex items-center justify-center leading-none ${
                          taxpayerType === 'small_scale'
                            ? 'bg-white text-[#1C1C1E] shadow-xs font-semibold'
                            : 'text-[#52525B]'
                        }`}
                      >
                        小规模纳税人
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-[#6E6E73] mb-1.5">
                      财年与顺延说明
                    </label>
                    <div className="min-h-[36px] rounded-[10px] border border-black/[0.08] bg-[#FAFAFC] px-3 py-1.5 text-xs text-[#52525B] flex items-center leading-snug">
                      {selectedRegion?.fiscalYearNote || selectedRegion?.note}
                    </div>
                  </div>
                )}
              </div>

              {selectedRegion && (
                <div className="rounded-xl border border-black/[0.08] bg-[#FAFAFC] px-3.5 py-2.5 text-xs text-[#52525B] space-y-1.5 leading-relaxed">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[#1C1C1E]">{selectedRegion.note}</span>
                    {!selectedRegion.verified2026 && (
                      <span className="px-2 py-0.5 rounded-full bg-[#FF9500]/12 text-[#9A4E00] font-medium">
                        {isChinaSelected
                          ? '非天津 2026 为推算版 · 初始化后将自动生成核验提醒'
                          : '全球基准日历 · 遇该国法定假日自动顺延 · 请以当地税局最新公告为准'}
                      </span>
                    )}
                  </div>
                  {!isChinaSelected && selectedRegion.highlights && selectedRegion.highlights.length > 0 && (
                    <ul className="list-disc pl-4 space-y-0.5 text-[#3A3A3C]">
                      {selectedRegion.highlights.map((h, idx) => (
                        <li key={idx}>{h}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Tax & Social Security */}
              <div className="space-y-3">
                <div className="text-sm font-semibold text-[#1C1C1E]">
                  核心财税日历与高频财务节点
                </div>

                <div className="rounded-xl border border-black/[0.08] bg-[#FAFAFC] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-sm font-medium text-[#1C1C1E]">
                        <span className="w-2 h-2 rounded-full bg-[#FF3B30]" />
                        {isChinaSelected ? '税务主征期（必选）' : `${selectedRegion?.flag ?? ''} ${selectedRegion?.countryName ?? ''}官方财税日历（必选）`}
                      </div>
                      <div className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
                        {isChinaSelected
                          ? taxpayerType === 'small_scale'
                            ? '按月生成个税扣缴 + 按季小规模增值税/企税预缴 + 年度汇算清缴，遇节假日自动顺延'
                            : '自动生成按月主税种、按季大征期及年度汇算清缴，遇法定节假日按 109 条自动顺延'
                          : `自动导入 ${selectedRegion?.name ?? ''} 2026–2027 年度月/季/年申报节点，遇当地法定节假日自动顺延至下一工作日`}
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#34C759]/12 text-[#1D7A36] text-xs font-medium shrink-0">
                      已启用
                    </span>
                  </div>
                  <div className="pt-2 border-t border-black/[0.06] flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#3A3A3C]">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <AppleCheckbox
                        checked={includeSocialSecurity}
                        onChange={() => setIncludeSocialSecurity((v) => !v)}
                        ariaLabel="纳入社保或薪资税缴费节点"
                      />
                      <span>
                        {isChinaSelected
                          ? '社保费申报（归入社保赛道）'
                          : '纳入社保 / 薪资预扣 / 养老金缴费（Payroll / CPF / MPF / Super）'}
                      </span>
                    </label>
                    {isChinaSelected && (
                      <>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <AppleCheckbox
                            checked={includePropertyTax}
                            onChange={() => setIncludePropertyTax((v) => !v)}
                            ariaLabel="纳入房产税与土地税"
                          />
                          <span>房产税 / 土地使用税（有自有房产）</span>
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <AppleCheckbox
                            checked={includeDisabilityFund}
                            onChange={() => setIncludeDisabilityFund((v) => !v)}
                            ariaLabel="纳入残保金申报"
                          />
                          <span>残疾人就业保障金</span>
                        </label>
                      </>
                    )}
                  </div>
                </div>

                {/* High-Frequency Finance Templates */}
                <div className="rounded-xl border border-black/[0.08] bg-white p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-medium text-[#1C1C1E]">
                      <span className="w-2 h-2 rounded-full bg-[#0D9488]" />
                      高频财务固定节点（一键批量建账）
                    </div>
                    <span className="text-xs text-[#8E8E93]">发票 / 发薪 / 结账 / 年报</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                    <label className="flex items-center gap-2 rounded-lg border border-black/[0.07] bg-[#FAFAFC] px-3 py-2 cursor-pointer">
                      <AppleCheckbox
                        checked={Boolean(financeTemplates.includeInvoiceCheck)}
                        onChange={() =>
                          setFinanceTemplates((prev) => ({
                            ...prev,
                            includeInvoiceCheck: !prev.includeInvoiceCheck,
                          }))
                        }
                        ariaLabel="月末进项专票认证与清卡"
                      />
                      <span className="text-[#1C1C1E]">月末专票认证与清卡（25日–月末）</span>
                    </label>

                    <label className="flex items-center gap-2 rounded-lg border border-black/[0.07] bg-[#FAFAFC] px-3 py-2 cursor-pointer">
                      <AppleCheckbox
                        checked={Boolean(financeTemplates.includeAnnualReport)}
                        onChange={() =>
                          setFinanceTemplates((prev) => ({
                            ...prev,
                            includeAnnualReport: !prev.includeAnnualReport,
                          }))
                        }
                        ariaLabel="工商企业年报公示"
                      />
                      <span className="text-[#1C1C1E]">工商企业年报公示（每年 6 月 30 日）</span>
                    </label>

                    <div className="flex items-center justify-between gap-2 rounded-lg border border-black/[0.07] bg-[#FAFAFC] px-3 py-2">
                      <label className="flex items-center gap-2 cursor-pointer min-w-0">
                        <AppleCheckbox
                          checked={Boolean(financeTemplates.includePayroll)}
                          onChange={() =>
                            setFinanceTemplates((prev) => ({
                              ...prev,
                              includePayroll: !prev.includePayroll,
                            }))
                          }
                          ariaLabel="员工月度发薪日"
                        />
                        <span className="text-[#1C1C1E] truncate">员工月度发薪日</span>
                      </label>
                      {financeTemplates.includePayroll && (
                        <div className="flex items-center gap-1 shrink-0 text-[#52525B]">
                          <span>每月</span>
                          <input
                            type="number"
                            min={1}
                            max={28}
                            value={financeTemplates.payrollDay ?? 15}
                            onChange={(e) =>
                              setFinanceTemplates((prev) => ({
                                ...prev,
                                payrollDay: Math.min(28, Math.max(1, Number(e.target.value) || 15)),
                              }))
                            }
                            className="w-12 h-[28px] rounded-md border border-black/15 bg-white px-1.5 text-center tabular-nums"
                          />
                          <span>日</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-lg border border-black/[0.07] bg-[#FAFAFC] px-3 py-2">
                      <label className="flex items-center gap-2 cursor-pointer min-w-0">
                        <AppleCheckbox
                          checked={Boolean(financeTemplates.includeClosing)}
                          onChange={() =>
                            setFinanceTemplates((prev) => ({
                              ...prev,
                              includeClosing: !prev.includeClosing,
                            }))
                          }
                          ariaLabel="月末结账出报表"
                        />
                        <span className="text-[#1C1C1E] truncate">月末结账出报表</span>
                      </label>
                      {financeTemplates.includeClosing && (
                        <div className="flex items-center gap-1 shrink-0 text-[#52525B]">
                          <span>每月</span>
                          <input
                            type="number"
                            min={1}
                            max={31}
                            value={financeTemplates.closingDay ?? 28}
                            onChange={(e) =>
                              setFinanceTemplates((prev) => ({
                                ...prev,
                                closingDay: Math.min(31, Math.max(1, Number(e.target.value) || 28)),
                              }))
                            }
                            className="w-12 h-[28px] rounded-md border border-black/15 bg-white px-1.5 text-center tabular-nums"
                          />
                          <span>日</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Stats */}
                <div className="rounded-xl border border-black/[0.08] bg-white p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2 text-sm font-medium text-[#1C1C1E]">
                        <span className="w-2 h-2 rounded-full bg-[#007AFF]" />
                        统计联网直报（一套表，规上/外贸企业适用）
                      </div>
                      <div className="text-xs text-[#6E6E73] mt-0.5">
                        各行业统计窗口无统一公开接口，开启后将自动生成定期手动核验提醒
                      </div>
                    </div>
                    <AppleSwitch
                      checked={includeStats}
                      onChange={setIncludeStats}
                      ariaLabel="启用统计联网直报类型"
                    />
                  </div>
                  {includeStats && (
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-2 border-t border-black/[0.06]">
                      <div className="sm:col-span-2">
                        <label className="block text-xs text-[#6E6E73] mb-1">报表名称</label>
                        <input
                          value={statsTitle}
                          onChange={(e) => setStatsTitle(e.target.value)}
                          className="w-full h-[36px] rounded-[10px] border border-black/12 px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#6E6E73] mb-1">频次</label>
                        <AppleSelect
                          value={statsFrequency}
                          onChange={(v) => setStatsFrequency(v as 'monthly' | 'quarterly')}
                          options={[
                            { value: 'monthly', label: '按月' },
                            { value: 'quarterly', label: '按季' },
                          ]}
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#6E6E73] mb-1">起止日（顺延）</label>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={1}
                            max={28}
                            value={statsStartDay}
                            onChange={(e) => setStatsStartDay(Number(e.target.value))}
                            className="w-full h-[36px] rounded-[10px] border border-black/12 px-2 text-sm tabular-nums text-center"
                          />
                          <span className="text-[#8E8E93]">-</span>
                          <input
                            type="number"
                            min={1}
                            max={31}
                            value={statsDeadlineDay}
                            onChange={(e) => setStatsDeadlineDay(Number(e.target.value))}
                            className="w-full h-[36px] rounded-[10px] border border-black/12 px-2 text-sm tabular-nums text-center"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Multi-FX Official Benchmarks */}
                <div className="rounded-xl border border-black/[0.08] bg-white p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2 text-sm font-medium text-[#1C1C1E]">
                        <span className="w-2 h-2 rounded-full bg-[#FF9500]" />
                        外汇中间价与折算率（进出口/外币核算适用）
                      </div>
                      <div className="text-xs text-[#6E6E73] mt-0.5">
                        支持多选官方口径，到期自动拉取 CFETS / 外管局 / 中行牌价
                      </div>
                    </div>
                    <AppleSwitch
                      checked={includeFx}
                      onChange={setIncludeFx}
                      ariaLabel="启用外汇中间价与折算率类型"
                    />
                  </div>
                  {includeFx && (
                    <div className="space-y-2.5 pt-2 border-t border-black/[0.06]">
                      {fxBenchmarks.map((bm) => (
                        <div key={bm.code} className="space-y-1.5">
                          <div
                            onClick={() => toggleFx(bm.code)}
                            className="flex items-center gap-2.5 text-sm text-[#3A3A3C] cursor-pointer py-0.5"
                          >
                            <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                              <AppleCheckbox
                                checked={bm.enabled}
                                onChange={() => toggleFx(bm.code)}
                                ariaLabel={bm.label}
                              />
                            </div>
                            <span>{bm.label}</span>
                          </div>
                          {bm.code === 'boc_custom_day' && bm.enabled && (
                            <div className="pl-7 flex items-center gap-2 text-xs text-[#52525B]">
                              <span>指定每月公布日：第</span>
                              <input
                                type="number"
                                min={1}
                                max={28}
                                value={bm.customDay || 1}
                                onChange={(e) => setFxCustomDay(bm.code, Number(e.target.value))}
                                className="w-14 h-[28px] rounded-lg border border-black/15 bg-white px-2 text-center tabular-nums"
                              />
                              <span>日（中行当日实时同步）</span>
                            </div>
                          )}
                        </div>
                      ))}

                      <div className="pt-2 border-t border-black/[0.06] space-y-1.5">
                        <div className="text-xs text-[#6E6E73]">
                          首页汇率卡片默认展示币种（至少保留 1 个）：
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {FX_CURRENCY_CATALOG.slice(0, 8).map((item) => {
                            const active = fxCurrencies.includes(item.code);
                            return (
                              <button
                                key={item.code}
                                type="button"
                                onClick={() => toggleFxCurrency(item.code)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                                  active
                                    ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#0055B3]'
                                    : 'border-black/10 bg-[#FAFAFC] text-[#52525B] hover:bg-[#F2F2F7]'
                                }`}
                              >
                                {item.code}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-[#1C1C1E]">选择协作与合规复核模式</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setAllowSoloMode(true)}
                    className={`rounded-2xl border p-4 text-left space-y-1.5 transition cursor-pointer ${
                      allowSoloMode
                        ? 'border-[#007AFF] bg-[#007AFF]/[0.05]'
                        : 'border-black/10 bg-white hover:bg-[#FAFAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#1C1C1E]">单人高效模式</span>
                      <span className="text-xs text-[#6E6E73]">个人 / 1 人财务</span>
                    </div>
                    <p className="text-sm text-[#52525B] leading-relaxed">
                      报完后一键勾选「已申报归档」立即停催，随时可在设置中升级为双人复核。
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAllowSoloMode(false)}
                    className={`rounded-2xl border p-4 text-left space-y-1.5 transition cursor-pointer ${
                      !allowSoloMode
                        ? 'border-[#007AFF] bg-[#007AFF]/[0.05]'
                        : 'border-black/10 bg-white hover:bg-[#FAFAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#1C1C1E]">团队双人交叉复核</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#34C759]/12 text-[#1D7A36] text-xs font-medium">
                        保 A 级推荐
                      </span>
                    </div>
                    <p className="text-sm text-[#52525B] leading-relaxed">
                      强制「经办核对 → 复核人二次确认 → 归档」防自审闭环，自动留痕并导出内审台账。
                    </p>
                  </button>
                </div>
              </div>

              {!allowSoloMode && (
                <div className="rounded-xl border border-black/[0.08] bg-[#FAFAFC] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-[#1C1C1E]">
                    <Users className="w-4 h-4 text-[#007AFF]" />
                    <span>添加复核人（填好后自动指派到全年申报事项）</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      value={reviewerName}
                      onChange={(e) => {
                        setReviewerName(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="复核人姓名（如：王经理）"
                      className="h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm"
                    />
                    <input
                      type="email"
                      value={reviewerEmail}
                      onChange={(e) => {
                        setReviewerEmail(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="复核人邮箱（新账号自动生成强初始密码）"
                      className="h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm"
                    />
                  </div>

                  {soloRiskWarning && (
                    <div className="rounded-xl border border-[#FF9500]/30 bg-[#FF9500]/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9A4E00]">
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          当前空间只有你 1 位成员；若暂不填写复核人，双人模式会因“防自审”拦截你自己归档。建议立即填写同事邮箱，或先用单人模式。
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAllowSoloMode(true)}
                        className="btn-sm btn-secondary shrink-0"
                      >
                        先切单人模式
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-black/[0.08] bg-white p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium text-[#1C1C1E]">
                  <ShieldCheck className="w-4 h-4 text-[#007AFF]" />
                  <span>默认提醒频次（越临近截止频次越高，归档立即停催）</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setReminderPreset('escalating')}
                    className={`rounded-xl border p-3 text-left text-xs transition cursor-pointer ${
                      reminderPreset === 'escalating'
                        ? 'border-[#007AFF] bg-[#007AFF]/[0.05]'
                        : 'border-black/10 hover:bg-[#FAFAFC]'
                    }`}
                  >
                    <div className="font-semibold text-[#1C1C1E]">递增高频（推荐）</div>
                    <div className="text-[#6E6E73] mt-0.5">
                      T-7/T-3 → 前1日2次 → 当天3次红灯
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReminderPreset('standard')}
                    className={`rounded-xl border p-3 text-left text-xs transition cursor-pointer ${
                      reminderPreset === 'standard'
                        ? 'border-[#007AFF] bg-[#007AFF]/[0.05]'
                        : 'border-black/10 hover:bg-[#FAFAFC]'
                    }`}
                  >
                    <div className="font-semibold text-[#1C1C1E]">常规三级预警</div>
                    <div className="text-[#6E6E73] mt-0.5">
                      T-7 + 前1工作日 + 当天早午2次
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReminderPreset('compact')}
                    className={`rounded-xl border p-3 text-left text-xs transition cursor-pointer ${
                      reminderPreset === 'compact'
                        ? 'border-[#007AFF] bg-[#007AFF]/[0.05]'
                        : 'border-black/10 hover:bg-[#FAFAFC]'
                    }`}
                  >
                    <div className="font-semibold text-[#1C1C1E]">精简临期提醒</div>
                    <div className="text-[#6E6E73] mt-0.5">
                      仅截止日前 1 工作日 + 当天各 1 次
                    </div>
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#6E6E73]">
                  <span className="whitespace-nowrap">每日首推时刻：</span>
                  <div className="min-w-[172px]">
                    <AppleSelect
                      value={reminderTime}
                      onChange={setReminderTime}
                      options={[
                        { value: '08:30', label: '08:30' },
                        { value: '09:00', label: '09:00（推荐）' },
                        { value: '09:30', label: '09:30' },
                        { value: '10:00', label: '10:00' },
                      ]}
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="rounded-xl border border-[#007AFF]/20 bg-[#007AFF]/[0.04] px-4 py-3 text-xs text-[#0055B3] leading-relaxed">
                支持<strong>同时开启多个推送通道</strong>（可全部暂跳过，仅用下一步生成的系统日历
                .ics 原生弹窗）。点击下方「生成日历并进入验通」后，将立即可下载完整 .ics
                并发送测试提醒。
              </div>

              {!channelsLoaded && (
                <div className="text-xs text-[#6E6E73]">正在读取已有通知通道配置...</div>
              )}

              <div className="space-y-3">
                {/* 1. Enterprise IM Bot Webhook */}
                <div className="rounded-xl border border-black/[0.08] bg-white p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-[#1C1C1E]">
                      <Bell className="w-4 h-4 text-[#007AFF] shrink-0" />
                      <span>企业微信 / 钉钉 / 飞书群机器人（团队推荐）</span>
                      <HelpPopover
                        title="获取办公群机器人 Webhook"
                        steps={[
                          '在财务群点击「群设置 → 群机器人 → 添加自定义机器人」。',
                          '复制 Webhook 地址粘贴到下方（钉钉/飞书关键词安全设置建议填“提醒”或“合规”）。',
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
                      checked={Boolean(channels.webhook?.enabled)}
                      onChange={(checked) => updateChannel('webhook', { enabled: checked })}
                      ariaLabel="启用办公群机器人"
                    />
                  </div>
                  {channels.webhook?.enabled && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <div className="sm:w-[132px] sm:shrink-0">
                        <AppleSelect
                          value={channels.webhook?.config?.vendor || 'wecom'}
                          onChange={(v) => updateChannel('webhook', { config: { vendor: v } })}
                          options={[
                            { value: 'wecom', label: '企业微信' },
                            { value: 'dingtalk', label: '钉钉' },
                            { value: 'feishu', label: '飞书' },
                          ]}
                        />
                      </div>
                      <input
                        value={channels.webhook?.config?.webhookUrl || ''}
                        onChange={(e) =>
                          updateChannel('webhook', { config: { webhookUrl: e.target.value } })
                        }
                        placeholder="https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..."
                        className="w-full sm:flex-1 min-w-0 h-[36px] rounded-[10px] border border-black/12 bg-[#FAFAFC] px-3 font-mono text-xs"
                      />
                    </div>
                  )}
                </div>

                {/* 2. ServerChan */}
                <div className="rounded-xl border border-black/[0.08] bg-white p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-[#1C1C1E]">
                      <span>Server酱 微信直推（免自建服务号）</span>
                      <HelpPopover
                        title="获取 Server酱 SendKey"
                        steps={[
                          '微信扫码登录 Server酱官网，并按提示关注官方「方糖服务号」（推到个人微信必须关注，无需自行注册企业服务号）。',
                          '在「SendKey」页面复制密钥：Turbo 版（SCT...）默认推到微信；Server酱³（sctp...）推到独立 App，无需关注公众号。',
                        ]}
                        note="「免自建服务号」指无需自行申请企业微信公众号；使用 Turbo 微信通道时，取消关注方糖服务号将无法收到提醒（免费版有每日条数上限，以官网为准）。"
                        links={[
                          { label: 'Server酱 Turbo 官网', href: 'https://sct.ftqq.com/' },
                          { label: 'Server酱³ 官网', href: 'https://sc3.ft07.com/' },
                        ]}
                      />
                    </div>
                    <AppleSwitch
                      checked={Boolean(channels.serverchan?.enabled)}
                      onChange={(checked) => updateChannel('serverchan', { enabled: checked })}
                      ariaLabel="启用 Server酱 推送"
                    />
                  </div>
                  {channels.serverchan?.enabled && (
                    <input
                      value={channels.serverchan?.config?.sendKey || ''}
                      onChange={(e) =>
                        updateChannel('serverchan', { config: { sendKey: e.target.value } })
                      }
                      placeholder="SCTxxxxxxxxxxxx 或 sctp...t..."
                      className="w-full h-[36px] rounded-[10px] border border-black/12 bg-[#FAFAFC] px-3 font-mono text-xs"
                    />
                  )}
                  <p className="text-xs text-[#6E6E73] leading-relaxed">
                    无需自行注册企业服务号；用微信收消息（Turbo 版 SCT...）仍需关注官方「方糖服务号」，改用 Server酱³（sctp...）则推送至独立 App，无需关注公众号。
                  </p>
                </div>

                {/* 3. WxPusher */}
                <div className="rounded-xl border border-black/[0.08] bg-white p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-[#1C1C1E]">
                      <span>WxPusher 微信推送</span>
                      <HelpPopover
                        title="获取 WxPusher 凭据"
                        steps={[
                          '登录 WxPusher 管理后台创建免费应用获得 AppToken（AT_...）。',
                          '微信扫码关注后在用户列表复制 UID（UID_...）。',
                        ]}
                        links={[
                          { label: 'WxPusher 管理后台', href: 'https://wxpusher.zjiecode.com/admin/' },
                        ]}
                      />
                    </div>
                    <AppleSwitch
                      checked={Boolean(channels.wxpusher?.enabled)}
                      onChange={(checked) => updateChannel('wxpusher', { enabled: checked })}
                      ariaLabel="启用 WxPusher 推送"
                    />
                  </div>
                  {channels.wxpusher?.enabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        value={channels.wxpusher?.config?.appToken || ''}
                        onChange={(e) =>
                          updateChannel('wxpusher', { config: { appToken: e.target.value } })
                        }
                        placeholder="AppToken (AT_...)"
                        className="h-[36px] rounded-[10px] border border-black/12 bg-[#FAFAFC] px-3 font-mono text-xs"
                      />
                      <input
                        value={channels.wxpusher?.config?.uid || ''}
                        onChange={(e) =>
                          updateChannel('wxpusher', { config: { uid: e.target.value } })
                        }
                        placeholder="扫码绑定 UID (UID_...)"
                        className="h-[36px] rounded-[10px] border border-black/12 bg-[#FAFAFC] px-3 font-mono text-xs"
                      />
                    </div>
                  )}
                </div>

                {/* 4. Custom HTTP Hook */}
                <div className="rounded-xl border border-black/[0.08] bg-white p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-[#1C1C1E]">
                      <span>自建 / 第三方 HTTP Hook（Bark / ntfy / Gotify）</span>
                      <HelpPopover
                        title="HTTP Hook 接入示例"
                        steps={[
                          'Bark：方法选 GET，URL 填 https://api.day.app/KEY/{{title}}/{{body}}',
                          'ntfy / 自建脚本：方法选 POST，自动发送 JSON 载荷。',
                        ]}
                        links={[{ label: 'Bark 官网', href: 'https://bark.day.app/' }]}
                      />
                    </div>
                    <AppleSwitch
                      checked={Boolean(channels.custom_hook?.enabled)}
                      onChange={(checked) => updateChannel('custom_hook', { enabled: checked })}
                      ariaLabel="启用自建 HTTP Hook"
                    />
                  </div>
                  {channels.custom_hook?.enabled && (
                    <div className="space-y-2">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="sm:w-[108px] sm:shrink-0">
                          <AppleSelect
                            value={channels.custom_hook?.config?.method || 'POST'}
                            onChange={(v) => updateChannel('custom_hook', { config: { method: v } })}
                            options={[
                              { value: 'POST', label: 'POST' },
                              { value: 'GET', label: 'GET' },
                            ]}
                          />
                        </div>
                        <input
                          value={channels.custom_hook?.config?.url || ''}
                          onChange={(e) =>
                            updateChannel('custom_hook', { config: { url: e.target.value } })
                          }
                          placeholder="https://your-server.example/hook/notify"
                          className="w-full sm:flex-1 min-w-0 h-[36px] rounded-[10px] border border-black/12 bg-[#FAFAFC] px-3 font-mono text-xs"
                        />
                      </div>
                      <input
                        value={channels.custom_hook?.config?.authHeader || ''}
                        onChange={(e) =>
                          updateChannel('custom_hook', { config: { authHeader: e.target.value } })
                        }
                        placeholder="可选鉴权头：Authorization: Bearer your_token"
                        className="w-full h-[36px] rounded-[10px] border border-black/12 bg-[#FAFAFC] px-3 font-mono text-xs"
                      />
                    </div>
                  )}
                </div>

                {/* 5. Email Fallback with honest SMTP status */}
                <div className="rounded-xl border border-black/[0.08] bg-[#FAFAFC] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-[#1C1C1E]">邮件兜底通知（SMTP）</span>
                      {smtpConfigured ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#34C759]/14 text-[#1D7A36] text-[11px] font-medium">
                          服务端 SMTP 已就绪
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-[#FF9500]/14 text-[#9A4E00] text-[11px] font-medium">
                          服务端未配置 SMTP（仅记模拟日志）
                        </span>
                      )}
                    </div>
                    <AppleSwitch
                      checked={Boolean(channels.email?.enabled)}
                      onChange={(checked) => updateChannel('email', { enabled: checked })}
                      ariaLabel="启用邮件兜底通知"
                    />
                  </div>
                  {channels.email?.enabled && (
                    <input
                      type="email"
                      value={channels.email?.config?.to || ''}
                      onChange={(e) => updateChannel('email', { config: { to: e.target.value } })}
                      placeholder="接收预警的目标邮箱"
                      className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm"
                    />
                  )}
                  {!smtpConfigured && !hasNonEmailPushEnabled && (
                    <div className="text-xs text-[#9A4E00] flex items-start gap-1.5 leading-relaxed">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        当前服务端未配置 <code>SMTP_HOST / USER / PASS</code>，纯邮件无法真正外发。建议开启上方任一微信/群机器人通道，或在下一步订阅系统日历（.ics 原生弹窗）。
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {step === 4 && (
            <CareStylePicker
              value={careDraft}
              userName={user.name}
              onChange={handleCareDraftChange}
            />
          )}

          {step === 5 && completionResult && (
            <>
              {/* Success Summary */}
              <div className="rounded-2xl border border-[#248A3D]/25 bg-[#34C759]/10 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#1D7A36]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    空间初始化完成！已生成 {completionResult.generatedCount} 条日历事项（自{' '}
                    {completionResult.startMonth || currentYm} 起）
                  </span>
                </div>
                <div className="text-xs text-[#1D7A36]/90 leading-relaxed pl-6 space-y-0.5">
                  {(completionResult.archivedHistoryCount ?? 0) > 0 && (
                    <div>
                      • 已自动将 {completionResult.archivedHistoryCount}{' '}
                      条启用前或已过截止日的历史期次归档，避免误报待办。
                    </div>
                  )}
                  {(completionResult.manualRemindersCreated ?? 0) > 0 && (
                    <div>
                      • 已针对不支持自动同步的类别自动创建{' '}
                      {completionResult.manualRemindersCreated} 条手动核验兜底提醒。
                    </div>
                  )}
                  {hasDraftPack && (
                    <div>
                      • 当前包含推算版征期包，系统会每日巡检官方更新，也可随时在「设置 →
                      日历同步与规则包」粘贴公告一键核验转正。
                    </div>
                  )}
                </div>
              </div>

              {/* Invited Reviewer Result */}
              {completionResult.invitedMemberStatus === 'created' &&
                completionResult.invitedMemberInitialPassword && (
                  <div className="rounded-xl border border-[#248A3D]/25 bg-white p-4 space-y-2.5">
                    <div className="text-sm font-semibold text-[#1C1C1E]">
                      复核人账号已创建（初始密码仅本次展示）
                    </div>
                    <div className="text-xs text-[#52525B]">
                      已为复核人 <strong>{completionResult.invitedMemberName}</strong>（
                      {completionResult.invitedMemberEmail}）生成 14 位随机强初始密码，请复制发给对方：
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 min-w-0 h-[32px] inline-flex items-center rounded-[8px] bg-[#FAFAFC] border border-black/10 px-3 font-mono text-xs text-[#1C1C1E] select-all overflow-x-auto">
                        {completionResult.invitedMemberInitialPassword}
                      </code>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(
                            completionResult.invitedMemberInitialPassword!
                          );
                          setCopiedInvitePwd(true);
                          setTimeout(() => setCopiedInvitePwd(false), 2000);
                        }}
                        className="btn-sm btn-primary shrink-0"
                      >
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        {copiedInvitePwd ? '已复制' : '复制密码'}
                      </button>
                    </div>
                  </div>
                )}

              {completionResult.invitedMemberStatus === 'existing_linked' && (
                <div className="rounded-xl border border-[#007AFF]/25 bg-[#007AFF]/[0.05] px-4 py-3 text-xs text-[#0055B3] leading-relaxed">
                  复核人 <strong>{completionResult.invitedMemberName}</strong>（
                  {completionResult.invitedMemberEmail}
                  ）已是系统注册用户，已直接加入本空间并指派为默认复核人（对方沿用原有密码登录即可）。
                </div>
              )}

              {/* Ready-to-Use .ics Subscription (NOW populated with occurrences!) */}
              <div className="rounded-xl border border-black/[0.08] bg-[#FAFAFC] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1C1E]">
                  <Calendar className="w-4 h-4 text-[#FF3B30]" />
                  <span>绑定系统日历（已包含刚刚生成的全部事项）</span>
                  <HelpPopover
                    title="日历订阅绑定说明"
                    steps={[
                      'iPhone / iPad：用 Safari 打开本页后直接点「一键拉起日历订阅」；若需手动添加，打开系统日历 → 添加订阅日历 → 粘贴下方链接。',
                      'Mac / Outlook：在日历中选择新建订阅 / 从 Web 订阅 → 粘贴下方链接。',
                      '安卓手机或离线环境：直接点击「下载 .ics」导入本机日历。',
                    ]}
                    links={[
                      {
                        label: 'Apple 日历订阅文档',
                        href: 'https://support.apple.com/zh-cn/guide/iphone/iph3d1110d4/ios',
                      },
                    ]}
                  />
                </div>
                <IosCalendarSubscribeBanner ics={ics} />
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <input
                    readOnly
                    value={ics.recommendedUrl}
                    className="w-full sm:w-auto sm:flex-1 min-w-0 h-[32px] rounded-[8px] border border-black/12 bg-white px-3 font-mono text-xs text-[#1C1C1E]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextToClipboard(ics.recommendedUrl);
                      if (ok) {
                        setCopiedIcs(true);
                        setTimeout(() => setCopiedIcs(false), 2000);
                      }
                    }}
                    className="btn-sm btn-secondary shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    {copiedIcs ? '已复制' : '复制地址'}
                  </button>
                  <a href={`${ics.httpUrl}?download=1`} className="btn-sm btn-secondary shrink-0">
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    下载 .ics
                  </a>
                </div>
                {ics.isLocalhost && (
                  <div className="text-xs text-[#9A4E00] bg-[#FF9500]/10 border border-[#FF9500]/25 rounded-lg px-3 py-2 leading-relaxed">
                    提示：当前为本机地址（<code>localhost / 127.0.0.1</code>），本机电脑日历可直接订阅；手机端无法访问电脑本地回环地址，请部署至公网/局域网域名后再订阅，或先点击右侧「下载 .ics」导入。
                  </div>
                )}
              </div>

              {/* Live Test Push Verification */}
              <div className="rounded-xl border border-black/[0.08] bg-white p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1C1E]">
                    <Send className="w-4 h-4 text-[#007AFF]" />
                    <span>现场验证消息推送通道</span>
                  </div>
                  <button
                    type="button"
                    disabled={testingPush}
                    onClick={handleTestPush}
                    className="btn-sm btn-primary shrink-0"
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    {testingPush ? '正在发送测试...' : '立即发送测试提醒'}
                  </button>
                </div>
                {!testOutcomes ? (
                  <p className="text-xs text-[#52525B]">
                    点击右侧按钮向已启用的通道发一条验证消息，立即确认能否真实送达。
                  </p>
                ) : testOutcomes.length === 0 ? (
                  <div className="text-xs text-[#52525B]">
                    当前未开启任何远程推送通道，提醒将通过网页待办与 .ics 系统日历送达。
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {testOutcomes.map((o, idx) => (
                      <div
                        key={`${o.channel}-${idx}`}
                        className="rounded-lg border border-black/[0.06] bg-[#FAFAFC] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-[#1C1C1E]">
                            {CHANNEL_LABELS[o.channel] || o.channel}
                          </span>
                          {o.errorMsg && (
                            <span className="text-[#6E6E73] ml-2">{o.errorMsg}</span>
                          )}
                        </div>
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-full font-medium ${
                            o.status === 'sent'
                              ? 'bg-[#34C759]/14 text-[#1D7A36]'
                              : o.status === 'dry_run'
                                ? 'bg-[#FF9500]/14 text-[#9A4E00]'
                                : 'bg-[#FF3B30]/12 text-[#C41E15]'
                          }`}
                        >
                          {o.status === 'sent'
                            ? '已真实送达'
                            : o.status === 'dry_run'
                              ? '仅模拟日志'
                              : '发送失败'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 3-Point Quick Start Tour */}
              <div className="rounded-xl border border-black/[0.08] bg-[#FAFAFC] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1C1C1E]">
                  <Keyboard className="w-3.5 h-3.5 text-[#007AFF]" />
                  <span>3 条上手速览</span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#52525B] leading-relaxed">
                  <li>
                    <strong className="text-[#1C1C1E]">1. 快速录入与查找：</strong>
                    双击月历任意日期格子即可新增事项或备注；随时按{' '}
                    <code className="px-1 py-0.5 rounded bg-black/[0.06]">⌘K / Ctrl+K</code>{' '}
                    跨年全局搜索。
                  </li>
                  <li>
                    <strong className="text-[#1C1C1E]">2. 归档即自动停催：</strong>
                    点击事项打开抽屉完成{allowSoloMode ? '一键办结归档' : '「经办核对 → 复核确认 → 回执归档」'}
                    后，剩余推送与 .ics 闹钟立即静默停催。
                  </li>
                  <li>
                    <strong className="text-[#1C1C1E]">3. 汇率卡片与个性化：</strong>
                    首页汇率卡片支持切换多口径、一键复制与定制显示币种；右上角可调全局字号，设置中心可导入官方公告。
                  </li>
                </ul>
              </div>
            </>
          )}

          {error && (
            <div className="rounded-xl bg-[#FF3B30]/10 border border-[#FF3B30]/25 px-3.5 py-2.5 text-xs text-[#C41E15]">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#FAFAFC] border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-3">
          {step === 5 ? (
            <>
              <span className="text-xs text-[#52525B]">
                {completionResult?.invitedMemberInitialPassword
                  ? '请确认已保存复核人初始密码（关闭后不再显示）'
                  : '后续随时可在「设置」中微调城市、规则、通道与关怀风格'}
              </span>
              <button type="button" onClick={finishAndEnter} className="btn-md btn-primary shrink-0">
                进入我的财历
              </button>
            </>
          ) : (
            <>
              <div>
                {step > 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setStep((s) => (s === 4 ? 3 : s === 3 ? 2 : 1));
                    }}
                    className="btn-md btn-secondary"
                  >
                    上一步
                  </button>
                ) : canDismiss ? (
                  <button type="button" onClick={onClose} className="btn-md btn-secondary">
                    暂不配置
                  </button>
                ) : (
                  <span />
                )}
              </div>
              <div className="flex items-center gap-2.5">
                {step < 4 ? (
                  <button type="button" onClick={handleNext} className="btn-md btn-primary">
                    下一步
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleFinish}
                    className="btn-md btn-primary"
                  >
                    {saving ? '正在生成日历与规则...' : '生成日历并进入验通'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
