import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Info,
  Mail,
  MessageSquarePlus,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  api,
  type FeedbackCategory,
  type FeedbackConfigResponse,
  type FeedbackSubmitResponse,
} from '../api';
import type { ToastTone } from './ToastNotification';
import { AppleSwitch } from './AppleControls';

export interface FeedbackWidgetProps {
  user?: { name: string; email: string } | null;
  workspaceId?: string;
  workspaceName?: string;
  regionName?: string;
  currentView?: 'login' | 'calendar' | 'todos' | 'audit' | 'settings';
  currentMonth?: string;
  onNotify?: (msg: string, tone?: ToastTone) => void;
}

const VIEW_LABELS: Record<NonNullable<FeedbackWidgetProps['currentView']>, string> = {
  login: '登录 / 注册页',
  calendar: '财历主视图',
  todos: '待办与审批中心',
  audit: '审计日志视图',
  settings: '系统设置',
};

const CATEGORY_OPTIONS: Array<{
  id: FeedbackCategory;
  label: string;
  placeholder: string;
  icon: typeof Bug;
  activeClass: string;
}> = [
  {
    id: 'bug',
    label: '问题反馈',
    placeholder: '例如：切换月份后某个申报事项状态未刷新',
    icon: Bug,
    activeClass: 'bg-[#FF3B30]/10 border-[#FF3B30]/40 text-[#C41E15]',
  },
  {
    id: 'feature',
    label: '功能建议',
    placeholder: '例如：希望在导出台账中增加按税种筛选汇总',
    icon: Sparkles,
    activeClass: 'bg-[#007AFF]/10 border-[#007AFF]/40 text-[#0055B3]',
  },
  {
    id: 'data',
    label: '数据纠错',
    placeholder: '例如：2026年某月税务征期截止日或基准汇率核对建议',
    icon: CalendarClock,
    activeClass: 'bg-[#FF9500]/12 border-[#FF9500]/40 text-[#A85500]',
  },
  {
    id: 'other',
    label: '其他咨询',
    placeholder: '例如：私有化部署、多企业空间配置或合作咨询',
    icon: Mail,
    activeClass: 'bg-[#52525B]/10 border-[#52525B]/35 text-[#1C1C1E]',
  },
];

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function buildDraftMailto(
  recipientEmail: string,
  categoryLabel: string,
  subject: string,
  message: string,
  contextText: string
): string {
  const finalSubject = subject.trim()
    ? `[财历 FinCal 反馈 · ${categoryLabel}] ${subject.trim()}`
    : `[财历 FinCal 反馈 · ${categoryLabel}]`;
  const parts: string[] = [];
  if (contextText) parts.push(`页面上下文：${contextText}`);
  if (message.trim()) {
    if (parts.length > 0) parts.push('');
    parts.push(message.trim());
  }
  const rawBody = parts.join('\n');
  const trimmedBody =
    rawBody.length > 1200 ? `${rawBody.slice(0, 1200)}\n\n……（正文较长，建议复制后完整粘贴）` : rawBody;
  return `mailto:${encodeURIComponent(recipientEmail)}?subject=${encodeURIComponent(finalSubject)}&body=${encodeURIComponent(trimmedBody)}`;
}

export function FeedbackWidget({
  user,
  workspaceId,
  workspaceName,
  regionName,
  currentView = 'calendar',
  currentMonth,
  onNotify,
}: FeedbackWidgetProps) {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState<FeedbackConfigResponse | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(false);

  const [category, setCategory] = useState<FeedbackCategory>('feature');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [attachContext, setAttachContext] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<FeedbackSubmitResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<'email' | 'body' | null>(null);

  const isDemoUser = Boolean(user?.email && user.email.endsWith('@trade-demo.example.com'));

  const pageContext = useMemo(() => {
    const segs: string[] = [VIEW_LABELS[currentView]];
    if (currentMonth && currentView === 'calendar') segs.push(currentMonth);
    if (workspaceName) {
      segs.push(regionName ? `${workspaceName}（${regionName}）` : workspaceName);
    }
    return segs.join(' · ');
  }, [currentView, currentMonth, workspaceName, regionName]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingConfig(true);
    api
      .getFeedbackConfig()
      .then((res) => {
        if (active) setConfig(res);
      })
      .catch(() => {
        if (active) setConfig(null);
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  function openModal() {
    setError('');
    setResult(null);
    setCopiedKey(null);
    if (!contactEmail && user?.email && !isDemoUser) {
      setContactEmail(user.email);
    }
    setOpen(true);
  }

  function closeModal() {
    setOpen(false);
  }

  function resetFormForAnother() {
    setSubject('');
    setMessage('');
    setError('');
    setResult(null);
    setCopiedKey(null);
  }

  async function handleCopy(kind: 'email' | 'body', text: string, successLabel: string) {
    const ok = await copyText(text);
    if (ok) {
      setCopiedKey(kind);
      onNotify?.(successLabel, 'success');
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === kind ? null : prev));
      }, 2000);
    } else {
      onNotify?.('复制失败，请手动选中复制', 'warning');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    const trimmedSubject = subject.trim();
    const trimmedMessage = message.trim();
    const trimmedEmail = contactEmail.trim();

    if (trimmedSubject.length < 2) {
      setError('请填写反馈主题（至少 2 个字）');
      return;
    }
    if (trimmedMessage.length < 5) {
      setError('请填写详细说明（至少 5 个字）');
      return;
    }
    if (!user && !trimmedEmail) {
      setError('未登录时请填写您的工作邮箱，以便开发者识别所属公司并回复');
      return;
    }
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(user ? '请输入有效的回复邮箱，或留空提交' : '请输入有效的工作邮箱');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.submitFeedback({
        category,
        subject: trimmedSubject,
        message: trimmedMessage,
        contactEmail: trimmedEmail || undefined,
        pageContext: attachContext ? pageContext : undefined,
        workspaceId: workspaceId || undefined,
      });
      setResult(res);
      if (res.deliveryStatus === 'sent') {
        onNotify?.('反馈邮件已发送给开发者，感谢反馈！', 'success');
      } else if (res.deliveryStatus === 'failed') {
        onNotify?.('反馈已本地保存，但自动发信失败，请改用邮件客户端发送', 'warning');
      } else {
        onNotify?.('反馈已保存，可在弹窗内一键调起邮件客户端发送', 'info');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '提交反馈失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  const activeCategoryMeta =
    CATEGORY_OPTIONS.find((item) => item.id === category) ?? CATEGORY_OPTIONS[1];

  const draftMailtoUrl =
    config?.recipientConfigured && config.recipientEmail
      ? buildDraftMailto(
          config.recipientEmail,
          activeCategoryMeta.label,
          subject,
          message,
          attachContext ? pageContext : ''
        )
      : '';

  return (
    <>
      {/* Bottom-Right Floating Feedback Button */}
      <button
        type="button"
        onClick={openModal}
        aria-label="意见反馈，给开发者发送邮件"
        title="意见反馈 · 联系开发者"
        className="font-chrome-lock print:hidden fixed bottom-5 right-5 sm:bottom-6 sm:right-6 z-40 h-[40px] pl-2 pr-3.5 rounded-full bg-white/92 backdrop-blur-xl border border-black/[0.1] text-[#1C1C1E] shadow-[0_8px_24px_rgba(0,0,0,0.12)] hover:shadow-[0_12px_30px_rgba(0,122,255,0.2)] hover:border-[#007AFF]/40 hover:-translate-y-0.5 active:translate-y-0 transition-all inline-flex items-center gap-2 cursor-pointer"
      >
        <span className="w-7 h-7 rounded-full bg-[#007AFF]/12 text-[#007AFF] flex items-center justify-center shrink-0">
          <MessageSquarePlus className="w-4 h-4" strokeWidth={1.9} />
        </span>
        <span className="text-[13px] font-semibold tracking-tight whitespace-nowrap">
          <span className="sm:hidden">反馈</span>
          <span className="hidden sm:inline">意见反馈</span>
        </span>
      </button>

      {/* Feedback Modal */}
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="fincal-feedback-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
          className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-lg ios-card overflow-hidden my-auto">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-black/[0.06] flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center shrink-0 mt-0.5">
                  <Mail className="w-4.5 h-4.5" strokeWidth={1.85} />
                </span>
                <div className="min-w-0">
                  <h2
                    id="fincal-feedback-title"
                    className="text-base font-semibold text-[#1C1C1E] leading-snug"
                  >
                    意见反馈 · 给开发者发邮件
                  </h2>
                  <p className="text-xs text-[#6E6E73] mt-0.5">
                    问题排查、功能建议或征期/汇率纠错，都会完整记录并直达开发者
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="关闭反馈弹窗"
                className="w-[32px] h-[32px] rounded-full hover:bg-[#F2F2F7] flex items-center justify-center text-[#6E6E73] shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Content */}
            {!result ? (
              <form onSubmit={handleSubmit} className="p-5 space-y-4">
                {/* Auto-identified logged-in user/company banner */}
                {user && (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#007AFF]/[0.06] border border-[#007AFF]/15 px-3 py-2 text-xs">
                    <span className="text-[#52525B] truncate">
                      提交身份：
                      <strong className="font-semibold text-[#1C1C1E]">
                        {user.name}
                        {workspaceName ? ` · ${workspaceName}` : ''}
                      </strong>
                    </span>
                    <span className="text-[11px] text-[#0055B3] shrink-0">自动附带</span>
                  </div>
                )}

                {/* Feedback Category Pills */}
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1.5">
                    反馈类型
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {CATEGORY_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const active = category === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCategory(opt.id)}
                          className={`h-[36px] px-2.5 rounded-[10px] border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                            active
                              ? opt.activeClass
                              : 'bg-white border-black/[0.1] text-[#52525B] hover:bg-[#F2F2F7]'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
                          <span className="truncate">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Subject */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="fb-subject" className="text-xs font-medium text-[#6E6E73]">
                      反馈主题 <span className="text-[#FF3B30]">*</span>
                    </label>
                    <span className="text-[11px] text-[#8E8E93] tabular-nums">
                      {subject.trim().length}/120
                    </span>
                  </div>
                  <input
                    id="fb-subject"
                    required
                    maxLength={120}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder={activeCategoryMeta.placeholder}
                    className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm text-[#1C1C1E] placeholder:text-[#AEAEB2] focus:border-[#007AFF] focus:outline-none"
                  />
                </div>

                {/* Detailed Message */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="fb-message" className="text-xs font-medium text-[#6E6E73]">
                      详细说明 <span className="text-[#FF3B30]">*</span>
                    </label>
                    <span className="text-[11px] text-[#8E8E93] tabular-nums">
                      {message.trim().length}/3000
                    </span>
                  </div>
                  <textarea
                    id="fb-message"
                    required
                    rows={4}
                    maxLength={3000}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="请描述您遇到的问题步骤、期望效果或需要核对的规则/日期..."
                    className="w-full rounded-xl border border-black/12 bg-white px-3 py-2.5 text-sm text-[#1C1C1E] placeholder:text-[#AEAEB2] focus:border-[#007AFF] focus:outline-none resize-y min-h-[104px]"
                  />
                </div>

                {/* Contact Email (required when logged out, optional when logged in) */}
                <div>
                  <label htmlFor="fb-email" className="block text-xs font-medium text-[#6E6E73] mb-1">
                    {user ? (
                      <>
                        回复邮箱 <span className="text-[#8E8E93] font-normal">（选填，留空将自动使用当前账号邮箱）</span>
                      </>
                    ) : (
                      <>
                        工作邮箱 <span className="text-[#FF3B30]">*</span>{' '}
                        <span className="text-[#8E8E93] font-normal">（便于识别所属公司并回复）</span>
                      </>
                    )}
                  </label>
                  <input
                    id="fb-email"
                    type="email"
                    required={!user}
                    maxLength={160}
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder={
                      !user
                        ? '请填写您的工作邮箱，例如 name@company.example.com'
                        : isDemoUser
                          ? '当前为演示账号，如需回复请填写真实邮箱'
                          : 'name@company.example.com'
                    }
                    className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm text-[#1C1C1E] placeholder:text-[#AEAEB2] focus:border-[#007AFF] focus:outline-none"
                  />
                </div>

                {/* Auto-attached Context Toggle */}
                <div
                  onClick={() => setAttachContext((v) => !v)}
                  className="flex items-center justify-between gap-3 rounded-xl bg-[#F2F2F7]/75 border border-black/[0.06] px-3.5 py-2.5 cursor-pointer select-none transition-colors hover:bg-[#F2F2F7]"
                >
                  <div className="min-w-0 text-xs">
                    <div className="font-medium text-[#1C1C1E]">附带当前页面上下文</div>
                    <div
                      className={`truncate mt-0.5 transition-colors ${
                        attachContext ? 'text-[#6E6E73]' : 'text-[#AEAEB2]'
                      }`}
                    >
                      {pageContext}
                    </div>
                  </div>
                  <AppleSwitch
                    checked={attachContext}
                    onChange={setAttachContext}
                    ariaLabel="附带当前页面上下文"
                  />
                </div>

                {/* Developer Email & Delivery Status Banner */}
                {!loadingConfig && config && (
                  <div className="rounded-xl border border-black/[0.07] bg-[#FAFAFC] px-3.5 py-2.5 space-y-2">
                    {config.recipientConfigured ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0 text-[#52525B]">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                config.smtpConfigured ? 'bg-[#34C759]' : 'bg-[#FF9500]'
                              }`}
                            />
                            {config.recipientEmail ? (
                              <>
                                <span className="shrink-0">开发者邮箱：</span>
                                <code className="font-mono text-[#1C1C1E] bg-black/[0.04] px-1.5 py-0.5 rounded truncate">
                                  {config.recipientEmail}
                                </code>
                              </>
                            ) : (
                              <span>服务端邮件直发通道已就绪，提交后将自动送达开发者收件箱</span>
                            )}
                          </div>
                          {config.recipientEmail && (
                            <span className="text-[11px] text-[#6E6E73]">
                              {config.smtpConfigured
                                ? 'SMTP 在线直发已就绪'
                                : '未配 SMTP · 提交后可邮件客户端直发'}
                            </span>
                          )}
                        </div>
                        {config.recipientEmail && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy('email', config.recipientEmail, '已复制开发者邮箱')
                              }
                              className="btn-sm btn-secondary"
                            >
                              {copiedKey === 'email' ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-[#248A3D]" />
                                  <span>已复制邮箱</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 text-[#6E6E73]" />
                                  <span>复制邮箱</span>
                                </>
                              )}
                            </button>
                            <a href={draftMailtoUrl} className="btn-sm btn-secondary">
                              <ExternalLink className="w-3.5 h-3.5 text-[#007AFF]" />
                              <span>用本机邮件客户端写信</span>
                            </a>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="flex items-start gap-2 text-xs text-[#6E6E73] leading-relaxed">
                        <Info className="w-4 h-4 text-[#007AFF] shrink-0 mt-0.5" />
                        <span>
                          当前环境未配置开发者收件邮箱（环境变量{' '}
                          <code className="font-mono text-[#1C1C1E]">FEEDBACK_TO_EMAIL</code>
                          ），提交后将自动保存至系统本地反馈记录。
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {error && (
                  <div className="rounded-xl bg-[#FF3B30]/10 border border-[#FF3B30]/25 px-3 py-2 text-xs text-[#C41E15]">
                    {error}
                  </div>
                )}

                {/* Form Actions */}
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="btn-md btn-secondary"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-md btn-primary"
                  >
                    <Send className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                    <span>
                      {submitting
                        ? '提交中...'
                        : config?.recipientConfigured && config?.smtpConfigured
                          ? '发送反馈邮件'
                          : '提交反馈'}
                    </span>
                  </button>
                </div>
              </form>
            ) : (
              /* Submission Outcome View */
              <div className="p-5 space-y-4">
                <div
                  className={`rounded-2xl border p-4 space-y-2.5 ${
                    result.deliveryStatus === 'sent'
                      ? 'bg-[#34C759]/8 border-[#34C759]/25'
                      : result.deliveryStatus === 'failed'
                        ? 'bg-[#FF9500]/10 border-[#FF9500]/30'
                        : 'bg-[#007AFF]/7 border-[#007AFF]/20'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {result.deliveryStatus === 'sent' ? (
                      <CheckCircle2 className="w-5 h-5 text-[#248A3D] shrink-0 mt-0.5" />
                    ) : result.deliveryStatus === 'failed' ? (
                      <AlertTriangle className="w-5 h-5 text-[#C26A00] shrink-0 mt-0.5" />
                    ) : (
                      <Info className="w-5 h-5 text-[#007AFF] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="text-sm font-semibold text-[#1C1C1E]">
                        {result.deliveryStatus === 'sent'
                          ? '反馈邮件已成功发送给开发者'
                          : result.deliveryStatus === 'dry_run'
                            ? '反馈已保存，待通过本机邮件客户端发送'
                            : result.deliveryStatus === 'failed'
                              ? '反馈已本地保存，但自动发信未成功'
                              : '反馈已保存至系统本地反馈库'}
                      </div>
                      <p className="text-xs text-[#52525B] leading-relaxed">
                        {result.deliveryMessage}
                      </p>
                      {result.errorMsg && (
                        <p className="text-xs text-[#9A4E00] bg-white/70 rounded-lg px-2.5 py-1.5 border border-[#FF9500]/20 break-all">
                          发信异常：{result.errorMsg}
                        </p>
                      )}
                      <div className="text-[11px] text-[#6E6E73] pt-0.5 tabular-nums">
                        记录编号：<code className="font-mono text-[#1C1C1E]">{result.id}</code>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Fallback Mailto / Copy Bar (shown whenever not sent via SMTP, or always if recipient exists) */}
                {result.deliveryStatus !== 'sent' && (
                  <div className="rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-3.5 space-y-2.5">
                    <div className="text-xs font-medium text-[#1C1C1E]">
                      {result.recipientEmail
                        ? `快速兜底：直接发送邮件至 ${result.recipientEmail}`
                        : '您可以先复制本次反馈内容留存或转发给管理员'}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {result.mailtoUrl && (
                        <a href={result.mailtoUrl} className="btn-md btn-primary">
                          <ExternalLink className="w-4 h-4 shrink-0" />
                          <span>调起本机邮件客户端发送</span>
                        </a>
                      )}
                      {result.recipientEmail && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy('email', result.recipientEmail, '已复制开发者邮箱')
                          }
                          className="btn-md btn-secondary"
                        >
                          {copiedKey === 'email' ? (
                            <>
                              <Check className="w-4 h-4 text-[#248A3D]" />
                              <span>已复制邮箱</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4 text-[#6E6E73]" />
                              <span>复制开发者邮箱</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            'body',
                            `${result.emailSubject}\n\n${result.emailText}`,
                            '已复制完整反馈内容'
                          )
                        }
                        className="btn-md btn-secondary"
                      >
                        {copiedKey === 'body' ? (
                          <>
                            <Check className="w-4 h-4 text-[#248A3D]" />
                            <span>已复制正文</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4 text-[#6E6E73]" />
                            <span>复制反馈内容</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  {result.deliveryStatus === 'failed' ? (
                    <button
                      type="button"
                      onClick={() => setResult(null)}
                      className="btn-md btn-secondary"
                    >
                      返回重试
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={resetFormForAnother}
                      className="btn-md btn-secondary"
                    >
                      继续反馈
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeModal}
                    className="btn-md btn-primary"
                  >
                    完成
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
