import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Download,
  FileClock,
  LogOut,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import {
  ALL_TRACK_CATEGORIES,
  DEFAULT_FX_DISPLAY_CONFIG,
  shanghaiTodayYmd,
  type FxDisplayConfig,
  type HolidayGreetingKey,
  type TrackCategory,
} from '@cc/core';
import {
  api,
  ApiError,
  getStoredToken,
  ROLE_LABELS,
  setStoredToken,
  type CalendarMonthResponse,
  type HolidayGreetingActive,
  type HolidayGreetingCatalogItem,
  type OccurrenceItem,
  type TodosResponse,
  type UserInfo,
  type WorkspaceSummary,
} from './api';
import { BrandLogo } from './components/BrandLogo';
import { LoginView } from './components/LoginView';
import { HomeWorkspace } from './components/HomeWorkspace';
import { ReviewDrawer } from './components/ReviewDrawer';
import { CreateItemModal } from './components/CreateItemModal';
import { SettingsView, type SettingsTab } from './components/SettingsView';
import { TodoCenterView } from './components/TodoCenterView';
import { AuditLogView } from './components/AuditLogView';
import { AuditExportModal } from './components/AuditExportModal';
import { OnboardingModal } from './components/OnboardingModal';
import { SearchModal } from './components/SearchModal';
import { FxDisplayModal } from './components/FxDisplayCustomizer';
import { FontSizeToolbarButton } from './components/FontSizeControl';
import { FeedbackWidget } from './components/FeedbackWidget';
import {
  HolidayWelcomeModal,
  isHolidayCycleDismissed,
  isHolidayGreetingEnabled,
  markHolidayCycleDismissed,
} from './components/HolidayWelcomeModal';
import {
  ToastNotification,
  inferToastTone,
  type ToastItem,
  type ToastTone,
} from './components/ToastNotification';
import {
  CareCelebrationOverlay,
  MonthlyTrophyOverlay,
} from './care/CareCelebrationOverlay';
import { CompanionCorner } from './care/CompanionCorner';
import { GreetingBanner } from './care/GreetingBanner';
import { CareWelcomeModal } from './care/CareWelcomeModal';
import { CARE_COPY } from './care/careCopy';
import { computeGreetingContext, playCareChime } from './care/careEngine';
import {
  getTodayCompletedCount,
  hasSeenGreetingSlotToday,
  hasShownMonthlyTrophy,
  incrementTodayCompletedCount,
  markGreetingSlotSeenToday,
  markMonthlyTrophyShown,
  prefersReducedMotion,
  useCarePreferences,
} from './care/careStore';
import type { CarePreviewScenario } from './care/CareSettingsCard';
import type {
  CareActionContext,
  CareActionKind,
  CareCelebrationEvent,
  CareGreetingSlot,
  CarePersonaId,
  CarePetMood,
} from './care/types';

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function scrollPageToTop() {
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

export default function App() {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeWsId, setActiveWsId] = useState('');
  const [demoMode, setDemoMode] = useState(false);
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const bootSeqRef = useRef(0);

  const [view, setView] = useState<'calendar' | 'todos' | 'audit' | 'settings'>(() => {
    const p = new URLSearchParams(window.location.search).get('view');
    if (p === 'todos') return 'todos';
    if (p === 'audit') return 'audit';
    return 'calendar';
  });
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('channels');
  const [month, setMonth] = useState(() => shanghaiTodayYmd().slice(0, 7));
  const [calData, setCalData] = useState<CalendarMonthResponse | null>(null);
  const [calLoadError, setCalLoadError] = useState<string | null>(null);
  const [todoSummary, setTodoSummary] = useState<TodosResponse | null>(null);
  const [activeTracks, setActiveTracks] = useState<Set<TrackCategory>>(
    () => new Set(ALL_TRACK_CATEGORIES)
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [drawerOccId, setDrawerOccId] = useState<string | null>(null);
  const [pendingOpenOccId, setPendingOpenOccId] = useState<string | null>(null);
  const [createDate, setCreateDate] = useState<string | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [fxSyncing, setFxSyncing] = useState(false);
  const [showFxDisplayModal, setShowFxDisplayModal] = useState(false);
  const [savingFxDisplay, setSavingFxDisplay] = useState(false);
  const [forceOnboarding, setForceOnboarding] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [holidayGreeting, setHolidayGreeting] = useState<HolidayGreetingActive | null>(null);
  const [holidayCatalog, setHolidayCatalog] = useState<HolidayGreetingCatalogItem[]>([]);
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [scrollTopTick, setScrollTopTick] = useState(0);
  const [toast, setToast] = useState<ToastItem | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(0);

  // ---------------- 3D Multi-Persona Care Companion State ----------------
  const { prefs: carePrefs, updatePrefs: updateCarePrefs } = useCarePreferences(user?.id ?? '');
  const carePersona: CarePersonaId | null = carePrefs.style === 'silent' ? null : carePrefs.style;
  const careMotionEnabled = carePrefs.motionEnabled && !prefersReducedMotion();
  const [careClockTick, setCareClockTick] = useState(0);
  const [careCelebration, setCareCelebration] = useState<CareCelebrationEvent | null>(null);
  const [careTrophyKey, setCareTrophyKey] = useState<number | null>(null);
  const [carePreviewSlot, setCarePreviewSlot] = useState<CareGreetingSlot | null>(null);
  const [cornerBubbleEvent, setCornerBubbleEvent] = useState<{
    id: number;
    text: string;
    mood?: CarePetMood;
  } | null>(null);
  const [todayCompletedCount, setTodayCompletedCount] = useState(0);
  const careTimerRef = useRef<number | null>(null);
  const careSeqRef = useRef(0);
  const prevMonthCompleteStateRef = useRef<{ month: string; pct: number } | null>(null);

  const clearCareTimer = useCallback(() => {
    if (careTimerRef.current !== null) {
      window.clearTimeout(careTimerRef.current);
      careTimerRef.current = null;
    }
  }, []);

  const dismissCareCelebration = useCallback(() => {
    clearCareTimer();
    setCareCelebration(null);
  }, [clearCareTimer]);

  const scheduleCareDismiss = useCallback(
    (ms: number) => {
      clearCareTimer();
      careTimerRef.current = window.setTimeout(() => {
        careTimerRef.current = null;
        setCareCelebration(null);
      }, ms);
    },
    [clearCareTimer]
  );

  useEffect(() => clearCareTimer, [clearCareTimer]);

  // Sync today's completion counter when switching user
  useEffect(() => {
    if (user?.id) {
      setTodayCompletedCount(getTodayCompletedCount(user.id));
    } else {
      setTodayCompletedCount(0);
    }
    setCareCelebration(null);
    setCareTrophyKey(null);
    setCarePreviewSlot(null);
    setCornerBubbleEvent(null);
    prevMonthCompleteStateRef.current = null;
  }, [user?.id]);

  // Low-power 60s clock ticker that automatically pauses while browser tab is hidden
  useEffect(() => {
    if (!user || !carePersona) return;
    let intervalId: number | null = null;
    const start = () => {
      if (intervalId !== null) return;
      intervalId = window.setInterval(() => setCareClockTick((n) => n + 1), 60_000);
    };
    const stop = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        setCareClockTick((n) => n + 1);
        start();
      }
    };
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, carePersona]);

  const clearToastTimer = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const dismissToast = useCallback(() => {
    clearToastTimer();
    setToast(null);
  }, [clearToastTimer]);

  const scheduleToastDismiss = useCallback(
    (ms: number) => {
      clearToastTimer();
      toastTimerRef.current = window.setTimeout(() => {
        toastTimerRef.current = null;
        setToast(null);
      }, ms);
    },
    [clearToastTimer]
  );

  const showToast = useCallback(
    (msg: string, tone?: ToastTone) => {
      const resolvedTone = tone ?? inferToastTone(msg);
      toastSeqRef.current += 1;
      setToast({ id: toastSeqRef.current, message: msg, tone: resolvedTone });
      scheduleToastDismiss(resolvedTone === 'error' || resolvedTone === 'warning' ? 4600 : 3800);
    },
    [scheduleToastDismiss]
  );

  useEffect(() => clearToastTimer, [clearToastTimer]);

  const openHolidayPreview = useCallback(
    async (key: HolidayGreetingKey) => {
      if (!activeWsId) return;
      try {
        const res = await api.getHolidayGreeting(activeWsId, { holiday: key });
        setHolidayCatalog(res.catalog);
        if (res.active) {
          setHolidayGreeting(res.active);
          setHolidayModalOpen(true);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : '加载节日弹窗预览失败', 'error');
      }
    },
    [activeWsId, showToast]
  );

  useEffect(() => {
    if (!activeWsId || !user) return;
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const holidayParam = (params.get('holiday')?.trim() || undefined) as
      | HolidayGreetingKey
      | undefined;
    const dateParam = params.get('holidayDate')?.trim() || undefined;

    api
      .getHolidayGreeting(activeWsId, { holiday: holidayParam, date: dateParam })
      .then((res) => {
        if (cancelled) return;
        setHolidayCatalog(res.catalog);
        if (res.active) {
          setHolidayGreeting(res.active);
          if (
            holidayParam ||
            (res.active.autoPopup &&
              isHolidayGreetingEnabled() &&
              !isHolidayCycleDismissed(res.active.cycleId))
          ) {
            setHolidayModalOpen(true);
          }
        } else {
          setHolidayGreeting(null);
          setHolidayModalOpen(false);
        }
      })
      .catch(() => {
        // Silent fallback: holiday greetings never block core calendar workflow
      });
    return () => {
      cancelled = true;
    };
  }, [activeWsId, user]);

  const bootstrapSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setBootError(null);
      setBooting(false);
      return;
    }
    const seq = ++bootSeqRef.current;
    setBooting(true);
    setBootError(null);
    try {
      const res = await api.me();
      if (seq !== bootSeqRef.current) return;
      setUser(res.user);
      setWorkspaces(res.workspaces);
      setDemoMode(res.demoMode);
      if (res.workspaces[0]) setActiveWsId(res.workspaces[0].id);
    } catch (err) {
      if (seq !== bootSeqRef.current) return;
      // Only clear stored session token when the server explicitly invalidates auth.
      // Transient network errors, aborted refreshes, or 5xx must preserve the token.
      const isSessionInvalid =
        err instanceof ApiError &&
        (err.status === 401 || (err.status === 404 && err.message === '用户不存在'));
      if (isSessionInvalid) {
        setStoredToken('');
        setBootError(null);
      } else {
        setBootError(
          err instanceof Error && err.message
            ? err.message
            : '暂时无法连接服务器，请检查网络或代理设置后重试'
        );
      }
    } finally {
      if (seq === bootSeqRef.current) {
        setBooting(false);
      }
    }
  }, []);

  useEffect(() => {
    bootstrapSession();
  }, [bootstrapSession]);

  const loadCalendarAndTodos = useCallback(async () => {
    if (!activeWsId) return;
    try {
      const [data, todos] = await Promise.all([
        api.getCalendar(activeWsId, month),
        api.getTodos(activeWsId).catch(() => null),
      ]);
      setCalData(data);
      setCalLoadError(null);
      if (todos) setTodoSummary(todos);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '加载日历失败';
      setCalLoadError(msg);
      showToast(msg, 'error');
    }
  }, [activeWsId, month, showToast]);

  useEffect(() => {
    if (user && activeWsId) {
      loadCalendarAndTodos();
    }
  }, [user, activeWsId, month, loadCalendarAndTodos]);

  // Open pending occurrence drawer after switching month from Todo Center / Search
  useEffect(() => {
    if (pendingOpenOccId && calData) {
      const hit = calData.occurrences.find((o) => o.id === pendingOpenOccId);
      if (hit) {
        setDrawerOccId(hit.id);
        setPendingOpenOccId(null);
      }
    }
  }, [pendingOpenOccId, calData]);

  // Global Cmd+K / Ctrl+K shortcut for Event Search
  useEffect(() => {
    if (!user) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearch((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [user]);

  useLayoutEffect(() => {
    scrollPageToTop();
    const rafId = window.requestAnimationFrame(scrollPageToTop);
    return () => window.cancelAnimationFrame(rafId);
  }, [view, scrollTopTick]);

  function goHome() {
    setView('calendar');
    setSelectedDate(null);
    setDrawerOccId(null);
    setPendingOpenOccId(null);
    setShowExport(false);
    setShowSearch(false);
    setShowFxDisplayModal(false);
    setCreateDate(null);
    setForceOnboarding(false);
    setScrollTopTick((n) => n + 1);
  }

  async function handleDemoSwitch(email: string) {
    try {
      const res = await api.demoSwitch(email);
      setStoredToken(res.token);
      setUser(res.user);
      setWorkspaces(res.workspaces);
      if (res.workspaces[0]) setActiveWsId(res.workspaces[0].id);
      setOnboardingDismissed(false);
      setForceOnboarding(false);
      showToast(`已切换账号：${res.user.name}`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '切换失败', 'error');
    }
  }

  function handleLogout() {
    bootSeqRef.current += 1;
    setStoredToken('');
    setUser(null);
    setWorkspaces([]);
    setActiveWsId('');
    setCalData(null);
    setCalLoadError(null);
    setTodoSummary(null);
    setDrawerOccId(null);
    setView('calendar');
    setForceOnboarding(false);
    setOnboardingDismissed(false);
    setBootError(null);
  }

  const triggerCareFeedback = useCallback(
    (
      kind: CareActionKind,
      subtitle: string,
      opts?: { countAsCompletion?: boolean; isGentle?: boolean }
    ) => {
      if (!user || !carePersona) {
        showToast(subtitle, opts?.isGentle ? 'warning' : 'success');
        return;
      }
      let comboCount: number | undefined;
      let isCombo = false;
      if (opts?.countAsCompletion) {
        const nextCount = incrementTodayCompletedCount(user.id);
        setTodayCompletedCount(nextCount);
        if (nextCount === 3 || nextCount === 5 || nextCount === 8) {
          isCombo = true;
          comboCount = nextCount;
        }
      }
      playCareChime(opts?.isGentle ? 'poke' : 'celebrate', carePrefs.soundEnabled);
      careSeqRef.current += 1;
      setCareCelebration({
        id: careSeqRef.current,
        kind,
        subtitle,
        isCombo,
        comboCount,
        isGentle: opts?.isGentle,
      });
      scheduleCareDismiss(4300);
    },
    [user, carePersona, carePrefs.soundEnabled, scheduleCareDismiss, showToast]
  );

  async function handleQuickComplete(occ: OccurrenceItem) {
    if (!activeWsId) return;
    setBusyId(occ.id);
    try {
      await api.transitionOccurrence(activeWsId, occ.id, { action: 'quick_complete' });
      triggerCareFeedback(
        occ.category,
        `已办结归档「${occ.title}」，剩余提醒与日历闹钟已自动停催`,
        { countAsCompletion: true }
      );
      await loadCalendarAndTodos();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSyncMonthFx() {
    if (!activeWsId || fxSyncing) return;
    setFxSyncing(true);
    try {
      const res = await api.syncFx(activeWsId, { month, force: true });
      await loadCalendarAndTodos();
      if (res.updated > 0) {
        triggerCareFeedback('fx_sync', `已同步 ${month} 共 ${res.updated} 项官方基准汇率`);
      } else if (res.failed > 0) {
        showToast(res.errors[0] || '官方汇率源暂不可达，请稍后重试', 'warning');
      } else if (res.skippedFuture > 0 || res.notPublishedYet > 0) {
        showToast('本月已公布口径均为最新汇率，未到公布日的口径将在公布后自动同步', 'info');
      } else {
        showToast('本月官方汇率已是最新', 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '同步官方汇率失败', 'error');
    } finally {
      setFxSyncing(false);
    }
  }

  async function handleSaveFxDisplay(nextDisplay: FxDisplayConfig) {
    if (!activeWsId) return;
    setSavingFxDisplay(true);
    try {
      const res = await api.updateFxDisplay(activeWsId, {
        currencies: nextDisplay.currencies,
        maxDisplay: nextDisplay.maxDisplay,
      });
      setShowFxDisplayModal(false);
      setWorkspaces((prev) =>
        prev.map((w) => (w.id === activeWsId ? { ...w, fxDisplay: res.fxDisplay } : w))
      );
      setCalData((prev) =>
        prev && prev.workspace.id === activeWsId
          ? { ...prev, workspace: { ...prev.workspace, fxDisplay: res.fxDisplay } }
          : prev
      );
      await loadCalendarAndTodos();
      showToast(
        `已更新汇率展示：${res.fxDisplay.currencies.join(' / ')}（卡片上限 ${res.fxDisplay.maxDisplay} 个）`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存汇率展示配置失败', 'error');
    } finally {
      setSavingFxDisplay(false);
    }
  }

  const drawerOcc = useMemo(() => {
    if (!calData || !drawerOccId) return null;
    return (
      calData.occurrences.find((o) => o.id === drawerOccId) ??
      calData.effectiveFxBenchmarks?.find((e) => e.occurrenceId === drawerOccId)?.occurrence ??
      null
    );
  }, [calData, drawerOccId]);

  const careMonthMetrics = useMemo(() => {
    const active = (calData?.occurrences ?? []).filter((o) => o.status !== 'voided');
    const filed = active.filter((o) => o.status === 'filed').length;
    const unfiled = active.filter((o) => o.status !== 'filed');
    const urgent = unfiled.filter((o) => o.workdaysRemaining <= 3).length;
    const pct = active.length > 0 ? Math.round((filed / active.length) * 100) : 0;
    return { total: active.length, filed, pending: unfiled.length, urgent, pct };
  }, [calData]);

  const careGreeting = useMemo(() => {
    if (!user || !carePersona) return null;
    return computeGreetingContext({
      persona: carePersona,
      prefs: carePrefs,
      userName: user.name,
      holidays: calData?.holidays ?? [],
      urgentCount: careMonthMetrics.urgent,
      pendingCount: careMonthMetrics.pending,
      forceSlot: carePreviewSlot ?? undefined,
    });
  }, [
    user,
    carePersona,
    carePrefs,
    calData?.holidays,
    careMonthMetrics.urgent,
    careMonthMetrics.pending,
    careClockTick,
    carePreviewSlot,
  ]);

  // Trigger at-most-once-per-day corner bubble when entering key care slots (offwork/overtime/makeup/morning)
  useEffect(() => {
    if (!user || !carePersona || !careGreeting || carePrefs.intensity !== 'full' || carePreviewSlot) {
      return;
    }
    const slot = careGreeting.slot;
    const bubbleKey: 'offwork' | 'overtime' | 'makeup' | 'morning' | null =
      slot === 'offwork'
        ? 'offwork'
        : slot === 'overtime' || slot === 'latenight'
          ? 'overtime'
          : slot === 'makeup'
            ? 'makeup'
            : slot === 'morning' || slot === 'taxrush'
              ? 'morning'
              : null;
    if (!bubbleKey || hasSeenGreetingSlotToday(user.id, slot)) return;
    markGreetingSlotSeenToday(user.id, slot);
    careSeqRef.current += 1;
    setCornerBubbleEvent({
      id: careSeqRef.current,
      text: CARE_COPY[carePersona].bubbleShift[bubbleKey],
      mood: careGreeting.mood,
    });
  }, [user, carePersona, careGreeting, carePrefs.intensity, carePreviewSlot]);

  // Detect real-time transition from <100% to 100% filed within the current month -> Monthly Trophy
  useEffect(() => {
    if (!user || !carePersona || !calData) return;
    const prev = prevMonthCompleteStateRef.current;
    const curPct = careMonthMetrics.pct;
    if (
      prev &&
      prev.month === month &&
      prev.pct < 100 &&
      curPct === 100 &&
      careMonthMetrics.total > 0 &&
      !hasShownMonthlyTrophy(user.id, month)
    ) {
      markMonthlyTrophyShown(user.id, month);
      playCareChime('trophy', carePrefs.soundEnabled);
      careSeqRef.current += 1;
      setCareTrophyKey(careSeqRef.current);
    }
    prevMonthCompleteStateRef.current = { month, pct: curPct };
  }, [user, carePersona, calData, month, careMonthMetrics.pct, careMonthMetrics.total, carePrefs.soundEnabled]);

  const handleReviewDrawerChanged = useCallback(
    (msg?: string, ctx?: CareActionContext) => {
      if (ctx?.action && carePersona) {
        const sub = msg || '状态已更新';
        if (ctx.action === 'mark_filed' || ctx.action === 'quick_complete') {
          triggerCareFeedback(ctx.category ?? 'tax', sub, { countAsCompletion: true });
        } else if (ctx.action === 'preparer_check') {
          triggerCareFeedback('preparer_check', sub);
        } else if (ctx.action === 'reviewer_approve') {
          triggerCareFeedback('reviewer_approve', sub);
        } else if (ctx.action === 'reviewer_reject') {
          triggerCareFeedback('reviewer_reject', sub, { isGentle: true });
        } else if (msg) {
          showToast(msg);
        }
      } else if (msg) {
        showToast(msg);
      }
      loadCalendarAndTodos();
    },
    [carePersona, triggerCareFeedback, showToast, loadCalendarAndTodos]
  );

  const handlePreviewCare = useCallback(
    (scenario: CarePreviewScenario) => {
      if (!carePersona) return;
      if (scenario.type === 'celebrate') {
        triggerCareFeedback(
          'tax',
          '试看示例：《增值税及附加税费申报》已归档，剩余提醒与日历闹钟已自动停催'
        );
        return;
      }
      if (scenario.type === 'trophy') {
        playCareChime('trophy', carePrefs.soundEnabled);
        careSeqRef.current += 1;
        setCareTrophyKey(careSeqRef.current);
        return;
      }
      setCarePreviewSlot(scenario.slot);
      updateCarePrefs({ bannerCollapsed: false });
      setView('calendar');
      setSelectedDate(null);
      setScrollTopTick((n) => n + 1);
      const previewCtx = computeGreetingContext({
        persona: carePersona,
        prefs: carePrefs,
        userName: user?.name || '林会计',
        holidays: calData?.holidays ?? [],
        urgentCount: careMonthMetrics.urgent,
        pendingCount: careMonthMetrics.pending,
        forceSlot: scenario.slot,
      });
      careSeqRef.current += 1;
      setCornerBubbleEvent({
        id: careSeqRef.current,
        text: previewCtx.message,
        mood: previewCtx.mood,
      });
    },
    [
      carePersona,
      carePrefs,
      user?.name,
      calData?.holidays,
      careMonthMetrics.urgent,
      careMonthMetrics.pending,
      triggerCareFeedback,
      updateCarePrefs,
    ]
  );

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F2F2F7] text-sm text-[#6E6E73]">
        正在加载财历 FinCal...
      </div>
    );
  }

  if (!user && bootError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F2F2F7] px-4 py-10">
        <div className="w-full max-w-md ios-card p-6 space-y-4">
          <div className="flex items-center gap-3">
            <BrandLogo size={38} />
            <div>
              <div className="text-base font-semibold text-[#1C1C1E]">暂时无法连接财历服务</div>
              <div className="text-xs text-[#6E6E73] mt-0.5">
                你的登录状态已保留，刚才的网络波动未退出账号
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-[#FF3B30]/20 bg-[#FF3B30]/[0.06] px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#C41E15]">
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-all leading-relaxed">{bootError}</span>
          </div>
          <p className="text-xs text-[#52525B] leading-relaxed">
            请确认网络或代理直连正常后点击「重新连接」（或直接刷新页面），系统会自动恢复你的工作空间。
          </p>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setStoredToken('');
                setBootError(null);
              }}
              className="btn-md btn-secondary"
            >
              重新登录
            </button>
            <button
              type="button"
              onClick={() => bootstrapSession()}
              className="btn-md btn-primary"
            >
              <RefreshCw className="w-4 h-4 shrink-0" />
              重新连接
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginView
          onAuth={(res) => {
            setUser(res.user);
            setWorkspaces(res.workspaces);
            if (res.workspaces[0]) setActiveWsId(res.workspaces[0].id);
            setOnboardingDismissed(false);
            setForceOnboarding(false);
            setBootError(null);
            setCalLoadError(null);
          }}
        />
        <FeedbackWidget currentView="login" />
      </>
    );
  }

  const activeWs =
    calData?.workspace ?? workspaces.find((w) => w.id === activeWsId) ?? workspaces[0];
  const myRole = calData?.myRole ?? activeWs?.role ?? 'preparer';

  const needsOnboarding =
    Boolean(activeWs && !activeWs.onboardingCompleted && myRole === 'admin' && !onboardingDismissed) ||
    forceOnboarding;

  const badgeCount = todoSummary?.badgeCount ?? 0;
  const showDeferredOnboarding = Boolean(
    activeWs && !activeWs.onboardingCompleted && myRole === 'admin' && onboardingDismissed
  );
  const showCalendarGreeting = Boolean(view === 'calendar' && carePersona && careGreeting);

  function toggleTrack(t: TrackCategory) {
    setActiveTracks((prev) => {
      const next = new Set(prev);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });
  }

  return (
    <div className="min-h-screen bg-[#F2F2F7] text-[#1C1C1E]">
      {/* Apple Frosted Minimalist Top Bar (Full fluid desktop canvas max-w-[2080px]) */}
      <header className="font-chrome-lock sticky top-0 z-30 bg-white/85 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="w-full max-w-[2080px] mx-auto px-3 sm:px-6 lg:px-7 h-[52px] flex items-center justify-between gap-2 sm:gap-3">
          {/* Clickable Custom Brand Logo -> Returns to Home Calendar */}
          <button
            type="button"
            onClick={goHome}
            title="回到财历 FinCal 主页"
            className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 sm:shrink sm:min-w-0 text-left hover:opacity-80 transition cursor-pointer"
          >
            <BrandLogo size={28} className="sm:hidden" />
            <BrandLogo size={36} className="hidden sm:block" />
            <div className="min-w-0 leading-tight">
              <div className="flex items-baseline gap-1 sm:gap-1.5">
                <span className="text-[15px] font-semibold tracking-tight text-[#1C1C1E] whitespace-nowrap">
                  财历
                </span>
                <span className="hidden min-[410px]:inline text-[13px] font-semibold tracking-tight text-[#007AFF] whitespace-nowrap">
                  FinCal
                </span>
              </div>
              {activeWs && (
                <div className="hidden md:block text-[11px] text-[#8E8E93] truncate mt-0.5">
                  {activeWs.name} · {activeWs.regionName || '天津市'}
                </div>
              )}
            </div>
          </button>

          {/* Right Controls: Grouped into 3 zones (Workflow | Utilities & Settings | Account) */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Zone 1: High-Frequency Lookup & Core Compliance Workflow */}
            {/* Global Event Search Button (Cmd+K) */}
            <button
              type="button"
              title="搜索日历事件 (⌘K)"
              aria-label="搜索日历事件"
              onClick={() => setShowSearch(true)}
              className="btn-md btn-secondary w-[32px] h-[32px] px-0 rounded-[8px] sm:w-[36px] sm:h-[36px] sm:rounded-[10px] md:w-auto md:px-[14px]"
            >
              <Search className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span className="hidden md:inline">搜索</span>
            </button>

            {/* Todo / Notification Center Button with Live Unread Badge */}
            <button
              type="button"
              title="待办与通知中心"
              aria-label={badgeCount > 0 ? `待办（${badgeCount} 项）` : '待办'}
              onClick={() => setView((v) => (v === 'todos' ? 'calendar' : 'todos'))}
              className={`btn-md relative w-[32px] h-[32px] px-0 rounded-[8px] sm:w-auto sm:h-[36px] sm:rounded-[10px] sm:px-[14px] ${view === 'todos' ? 'btn-active-nav' : 'btn-secondary'}`}
            >
              <Bell className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span className="hidden sm:inline">待办</span>
              {badgeCount > 0 && (
                <span className="absolute -top-1 -right-1 sm:static inline-flex items-center justify-center min-w-[16px] h-[16px] sm:min-w-[18px] sm:h-[18px] px-1 rounded-full bg-[#FF3B30] text-white text-[10px] sm:text-[11px] font-semibold tabular-nums leading-none ring-2 ring-white sm:ring-0">
                  {badgeCount}
                </span>
              )}
            </button>

            <button
              type="button"
              title="审计日志"
              aria-label="审计日志"
              onClick={() => setView((v) => (v === 'audit' ? 'calendar' : 'audit'))}
              className={`btn-md w-[32px] h-[32px] px-0 rounded-[8px] sm:w-[36px] sm:h-[36px] sm:rounded-[10px] md:w-auto md:px-[14px] ${view === 'audit' ? 'btn-active-nav' : 'btn-secondary'}`}
            >
              <FileClock className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span className="hidden md:inline">审计</span>
            </button>

            <button
              type="button"
              onClick={() => setShowExport(true)}
              className="btn-md btn-secondary hidden lg:inline-flex"
            >
              <Download className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>导出台账</span>
            </button>

            <span
              className="hidden sm:block w-px h-5 bg-black/[0.08] mx-0.5 shrink-0"
              aria-hidden="true"
            />

            {/* Zone 2: Auxiliary Tools, Display Preferences & System Settings */}
            {holidayGreeting && (
              <button
                type="button"
                title={`查看${holidayGreeting.theme.name}祝福弹窗`}
                aria-label={`查看${holidayGreeting.theme.name}祝福弹窗`}
                onClick={() => setHolidayModalOpen(true)}
                className="btn-md w-[32px] h-[32px] px-0 rounded-[8px] sm:w-[36px] sm:h-[36px] sm:rounded-[10px] md:w-auto md:px-[14px] border border-amber-400/40 bg-gradient-to-r from-amber-50 to-rose-50 text-[#9A3412] hover:border-amber-500/70 hover:brightness-98 shadow-2xs"
              >
                <span className="text-sm leading-none">{holidayGreeting.theme.emoji}</span>
                <span className="hidden md:inline font-medium">{holidayGreeting.theme.shortLabel}</span>
              </button>
            )}

            {demoMode && myRole === 'admin' && (
              <button
                type="button"
                title="体验或重新运行空间初始化配置引导"
                onClick={() => setForceOnboarding(true)}
                className="btn-md btn-secondary hidden xl:inline-flex"
              >
                <Sparkles className="w-4 h-4 shrink-0 text-[#007AFF]" strokeWidth={1.75} />
                <span>引导</span>
              </button>
            )}

            <FontSizeToolbarButton />

            <button
              type="button"
              title="系统设置"
              aria-label="系统设置"
              onClick={() => setView((v) => (v === 'settings' ? 'calendar' : 'settings'))}
              className={`btn-md w-[32px] h-[32px] px-0 rounded-[8px] sm:w-auto sm:h-[36px] sm:rounded-[10px] sm:px-[14px] ${view === 'settings' ? 'btn-active-nav' : 'btn-secondary'}`}
            >
              <Settings className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span className="hidden sm:inline">设置</span>
            </button>

            <span
              className="hidden sm:block w-px h-5 bg-black/[0.08] mx-0.5 shrink-0"
              aria-hidden="true"
            />

            {/* Zone 3: Demo Role Switcher, Current Identity & Logout */}
            {demoMode && (
              <div className="hidden xl:inline-flex items-center h-[36px] rounded-[10px] border border-black/10 bg-[#E5E5EA]/70 p-[2px] text-xs font-medium box-border">
                <button
                  type="button"
                  onClick={() => handleDemoSwitch('lin@trade-demo.example.com')}
                  className={`h-[30px] px-2.5 rounded-[8px] transition cursor-pointer ${
                    user.email === 'lin@trade-demo.example.com'
                      ? 'bg-white text-[#1C1C1E] shadow-xs'
                      : 'text-[#6E6E73]'
                  }`}
                >
                  林会计
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoSwitch('wang@trade-demo.example.com')}
                  className={`h-[30px] px-2.5 rounded-[8px] transition cursor-pointer ${
                    user.email === 'wang@trade-demo.example.com'
                      ? 'bg-white text-[#1C1C1E] shadow-xs'
                      : 'text-[#6E6E73]'
                  }`}
                >
                  王经理
                </button>
              </div>
            )}

            <div className="hidden xl:flex items-center text-xs text-[#6E6E73] pl-1">
              <span className="font-medium text-[#1C1C1E]">{user.name}</span>
              <span className="ml-1 text-[#8E8E93]">({ROLE_LABELS[myRole]})</span>
            </div>

            <button
              type="button"
              title="退出登录"
              aria-label="退出登录"
              onClick={handleLogout}
              className="btn-icon btn-secondary w-[32px] h-[32px] rounded-[8px] sm:w-[36px] sm:h-[36px] sm:rounded-[10px]"
            >
              <LogOut className="w-4 h-4 shrink-0 text-[#6E6E73]" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Fluid Responsive Container (Wide desktop cockpit on Home; balanced max-w on secondary views) */}
      <main
        className={
          view === 'calendar'
            ? 'w-full max-w-[2080px] mx-auto px-3 sm:px-6 lg:px-7 py-3 sm:py-3.5 pb-24 space-y-3'
            : 'w-full max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-5 pb-24 space-y-4 sm:space-y-5'
        }
      >
        {/* Deferred Onboarding Resume Banner when admin clicked "暂不配置" */}
        {showDeferredOnboarding && (
          <div className="ios-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-[#007AFF]/[0.05] border-[#007AFF]/20">
            <div className="flex items-center gap-2.5 text-sm min-w-0">
              <span className="w-7 h-7 rounded-full bg-[#007AFF]/12 text-[#007AFF] flex items-center justify-center shrink-0">
                <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
              </span>
              <div className="min-w-0">
                <span className="font-semibold text-[#1C1C1E]">
                  当前空间尚未完成初始化配置
                </span>
                <span className="text-xs text-[#52525B] ml-2">
                  完成 3 步引导后将自动生成省市征期日历、财务节点与系统日历订阅
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setOnboardingDismissed(false);
                setForceOnboarding(true);
              }}
              className="btn-sm btn-primary shrink-0"
            >
              继续初始化引导
            </button>
          </div>
        )}

        {/* Slim Single-Row Utility Strip: Care Greeting */}
        {showCalendarGreeting && carePersona && careGreeting && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 min-h-[32px]">
            <div className="min-w-0 flex-1">
              <GreetingBanner
                persona={carePersona}
                greeting={careGreeting}
                completedToday={todayCompletedCount}
                collapsed={carePrefs.bannerCollapsed}
                inline
                onToggleCollapse={(collapsed) => updateCarePrefs({ bannerCollapsed: collapsed })}
              />
            </div>
          </div>
        )}

        {view === 'calendar' && !calData && calLoadError && (
          <div className="ios-card p-6 max-w-lg mx-auto my-8 space-y-3 text-center">
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#FF3B30]/10 text-[#C41E15]">
              <WifiOff className="w-5 h-5" />
            </div>
            <div className="text-sm font-semibold text-[#1C1C1E]">日历数据加载失败</div>
            <p className="text-xs text-[#52525B] break-all">{calLoadError}</p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => loadCalendarAndTodos()}
                className="btn-md btn-primary"
              >
                <RefreshCw className="w-4 h-4 shrink-0" />
                重新加载日历
              </button>
            </div>
          </div>
        )}

        {view === 'calendar' && calData && (
          <HomeWorkspace
            month={month}
            calData={calData}
            activeWs={activeWs}
            myRole={myRole}
            activeTracks={activeTracks}
            selectedDate={selectedDate}
            busyId={busyId}
            fxSyncing={fxSyncing}
            onShiftMonth={(delta) => {
              setSelectedDate(null);
              setMonth((m) => shiftMonth(m, delta));
            }}
            onJumpMonth={(targetMonth) => {
              setSelectedDate(null);
              setMonth(targetMonth);
            }}
            onToggleTrack={toggleTrack}
            onResetTracks={() => setActiveTracks(new Set(ALL_TRACK_CATEGORIES))}
            onSelectDate={setSelectedDate}
            onOpenOccurrence={(occId) => setDrawerOccId(occId)}
            onQuickAddDate={(ymd) => setCreateDate(ymd)}
            onQuickComplete={handleQuickComplete}
            onSyncMonthFx={handleSyncMonthFx}
            onOpenFxDisplayModal={() => setShowFxDisplayModal(true)}
            onOpenExport={() => setShowExport(true)}
            onNotify={showToast}
          />
        )}

        {view === 'todos' && activeWs && (
          <TodoCenterView
            workspaceId={activeWs.id}
            myRole={myRole}
            carePersona={carePersona}
            careIntensity={carePrefs.intensity}
            careMotionEnabled={careMotionEnabled}
            onBackHome={goHome}
            onOpenOccurrence={(periodKey, occId) => {
              setMonth(periodKey);
              setView('calendar');
              setSelectedDate(null);
              setPendingOpenOccId(occId);
            }}
            onOpenCalendarSyncSettings={() => {
              setSettingsTab('sync');
              setView('settings');
            }}
            onNotify={showToast}
            onCareCelebrate={(kind, sub) => triggerCareFeedback(kind, sub)}
            onDataUpdated={loadCalendarAndTodos}
          />
        )}

        {view === 'audit' && activeWs && (
          <AuditLogView
            workspaceId={activeWs.id}
            workspaceName={activeWs.name}
            onBackHome={goHome}
            onOpenOccurrence={(periodKey, occId) => {
              setMonth(periodKey);
              setView('calendar');
              setSelectedDate(null);
              setPendingOpenOccId(occId);
            }}
            onOpenExport={() => setShowExport(true)}
          />
        )}

        {view === 'settings' && activeWs && (
          <SettingsView
            workspace={activeWs}
            user={user}
            myRole={myRole}
            members={calData?.members ?? []}
            holidayCatalog={holidayCatalog}
            initialTab={settingsTab}
            onBackHome={goHome}
            onNotify={showToast}
            onRefresh={loadCalendarAndTodos}
            onUserUpdated={(patch) => setUser((u) => (u ? { ...u, ...patch } : u))}
            onOpenOnboarding={() => setForceOnboarding(true)}
            onPreviewHoliday={openHolidayPreview}
            onPreviewCare={handlePreviewCare}
            onOpenOccurrence={(periodKey, occId) => {
              setMonth(periodKey);
              setView('calendar');
              setSelectedDate(null);
              setPendingOpenOccId(occId);
            }}
          />
        )}
      </main>

      <footer className="w-full max-w-[2080px] mx-auto px-3 sm:px-6 lg:px-7 pt-2 pb-6 text-center text-[11px] leading-relaxed text-[#8E8E93]">
        征期、节假日顺延与汇率数据仅供参考，具体申报与缴款时限请以主管税务、统计及外汇机关最新官方公告为准。
      </footer>

      {/* Slide-over Review & Audit Drawer */}
      {drawerOcc && activeWs && (
        <ReviewDrawer
          workspaceId={activeWs.id}
          occurrence={drawerOcc}
          currentUser={user}
          myRole={myRole}
          allowSoloMode={activeWs.allowSoloMode}
          demoMode={demoMode}
          onClose={() => setDrawerOccId(null)}
          onChanged={handleReviewDrawerChanged}
          onDemoSwitch={handleDemoSwitch}
        />
      )}

      {/* Custom FX Display Currencies & Max Count Modal */}
      {showFxDisplayModal && activeWs && (
        <FxDisplayModal
          initialValue={activeWs.fxDisplay ?? DEFAULT_FX_DISPLAY_CONFIG}
          saving={savingFxDisplay}
          onClose={() => setShowFxDisplayModal(false)}
          onSave={handleSaveFxDisplay}
        />
      )}

      {/* Create Occurrence Modal */}
      {createDate && activeWs && (
        <CreateItemModal
          workspaceId={activeWs.id}
          defaultDate={createDate}
          members={calData?.members ?? []}
          onClose={() => setCreateDate(null)}
          onCreated={() => {
            setCreateDate(null);
            showToast('事项已添加至财历');
            loadCalendarAndTodos();
          }}
        />
      )}

      {/* Audit Export Modal */}
      {showExport && activeWs && (
        <AuditExportModal
          workspaceId={activeWs.id}
          initialYear={Number(month.slice(0, 4))}
          onClose={() => setShowExport(false)}
        />
      )}

      {/* Global Cross-Year Event Search Modal */}
      {showSearch && activeWs && (
        <SearchModal
          workspaceId={activeWs.id}
          initialOccurrences={calData?.occurrences}
          onClose={() => setShowSearch(false)}
          onSelectResult={(periodKey, occId) => {
            setMonth(periodKey);
            setView('calendar');
            setSelectedDate(null);
            setPendingOpenOccId(occId);
          }}
        />
      )}

      {/* Turnkey First-Time Registration Onboarding Wizard */}
      {needsOnboarding && activeWs && (
        <OnboardingModal
          workspace={activeWs}
          user={user}
          membersCount={calData?.members?.length || 1}
          defaultMonth={calData?.today?.slice(0, 7) || month}
          canDismiss={true}
          onClose={() => {
            setForceOnboarding(false);
            if (!activeWs.onboardingCompleted) {
              setOnboardingDismissed(true);
            }
          }}
          onCompleted={(msg, opts) => {
            setForceOnboarding(false);
            setOnboardingDismissed(false);
            setWorkspaces((prev) =>
              prev.map((w) =>
                w.id === activeWs.id ? { ...w, onboardingCompleted: true } : w
              )
            );
            setCalData((prev) =>
              prev && prev.workspace.id === activeWs.id
                ? {
                    ...prev,
                    workspace: { ...prev.workspace, onboardingCompleted: true },
                  }
                : prev
            );
            const targetMonth =
              opts?.startMonth && /^\d{4}-\d{2}$/.test(opts.startMonth)
                ? opts.startMonth
                : month;
            if (targetMonth !== month) {
              setMonth(targetMonth);
            }
            setView('calendar');
            showToast(msg, 'success');
            if (targetMonth === month) {
              loadCalendarAndTodos();
            }
          }}
        />
      )}

      {/* Domestic & International Pre-Holiday Workday Welcome Modal (never overlaps Onboarding) */}
      {!needsOnboarding && holidayModalOpen && holidayGreeting && activeWs && (
        <HolidayWelcomeModal
          greeting={holidayGreeting}
          workspaceName={activeWs.name}
          onClose={({ suppressCycle }) => {
            setHolidayModalOpen(false);
            if (suppressCycle && holidayGreeting.mode !== 'preview') {
              markHolidayCycleDismissed(holidayGreeting.cycleId);
            }
          }}
        />
      )}

      {/* First-Time Personal 3D Companion Style Picker (never overlaps Onboarding or Holiday Modal) */}
      {!needsOnboarding && !holidayModalOpen && !carePrefs.hasChosenStyle && (
        <CareWelcomeModal
          initialPrefs={carePrefs}
          userName={user.name}
          onConfirm={(next) => {
            updateCarePrefs({ ...next, hasChosenStyle: true });
          }}
          onSkipSilent={() => {
            updateCarePrefs({ style: 'silent', hasChosenStyle: true });
          }}
        />
      )}

      {/* Circle-Free Floating 3D Desktop Companion (positioned cleanly above FeedbackWidget) */}
      {carePersona && carePrefs.intensity === 'full' && (
        <CompanionCorner
          persona={carePersona}
          prefs={carePrefs}
          baseMood={careGreeting?.mood ?? 'idle'}
          externalBubble={cornerBubbleEvent}
          onCollapseChange={(collapsed) => updateCarePrefs({ cornerCollapsed: collapsed })}
          onOpenCareSettings={() => {
            setSettingsTab('preferences');
            setView('settings');
          }}
        />
      )}

      {/* Borderless Transparent Floating 3D Celebration Overlay */}
      {carePersona && (
        <CareCelebrationOverlay
          persona={carePersona}
          intensity={carePrefs.intensity}
          displayName={carePrefs.nickname.trim() || user.name}
          motionEnabled={careMotionEnabled}
          event={careCelebration}
          onDismiss={dismissCareCelebration}
          onPause={clearCareTimer}
          onResume={() => scheduleCareDismiss(1800)}
        />
      )}

      {/* Borderless Monthly 100% Filed Trophy Showcase */}
      {carePersona && careTrophyKey !== null && (
        <MonthlyTrophyOverlay
          persona={carePersona}
          monthLabel={`${month.replace('-', ' 年 ')} 月`}
          displayName={carePrefs.nickname.trim() || user.name}
          motionEnabled={careMotionEnabled}
          trophyKey={careTrophyKey}
          onClose={() => setCareTrophyKey(null)}
        />
      )}

      {/* Floating Bottom-Right Developer Feedback Button & Modal */}
      <FeedbackWidget
        user={user}
        workspaceId={activeWs?.id}
        workspaceName={activeWs?.name}
        regionName={activeWs?.regionName}
        currentView={view}
        currentMonth={month}
        onNotify={showToast}
      />

      {/* Toast Notification */}
      <ToastNotification
        toast={toast}
        onDismiss={dismissToast}
        onPause={clearToastTimer}
        onResume={() => scheduleToastDismiss(1800)}
      />
    </div>
  );
}
