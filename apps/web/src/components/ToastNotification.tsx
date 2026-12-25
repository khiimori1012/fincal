import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'info' | 'warning' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

export function inferToastTone(message: string): ToastTone {
  if (/失败|错误|异常|无效|无权|权限不足|HTTP\s*[45]\d\d/i.test(message)) {
    return 'error';
  }
  if (/失效|删除|退回|驳回|请至少|未识别|注意|警告/.test(message)) {
    return 'warning';
  }
  if (/已提交管理员审批|审批申请|同步申请|已切换账号|可在「待办」/.test(message)) {
    return 'info';
  }
  return 'success';
}

const TONE_META: Record<
  ToastTone,
  {
    cardClass: string;
    iconBadgeClass: string;
    Icon: typeof CheckCircle2;
  }
> = {
  success: {
    cardClass:
      'bg-[#F5FCF7]/95 border-[#248A3D]/25 shadow-[0_12px_32px_rgba(36,138,61,0.12),0_2px_8px_rgba(0,0,0,0.06)]',
    iconBadgeClass: 'bg-[#248A3D]/12 text-[#248A3D]',
    Icon: CheckCircle2,
  },
  warning: {
    cardClass:
      'bg-[#FFFBF2]/95 border-[#FF9500]/35 shadow-[0_12px_32px_rgba(255,149,0,0.14),0_2px_8px_rgba(0,0,0,0.06)]',
    iconBadgeClass: 'bg-[#FF9500]/15 text-[#C26A00]',
    Icon: AlertTriangle,
  },
  error: {
    cardClass:
      'bg-[#FFF5F5]/95 border-[#FF3B30]/30 shadow-[0_12px_32px_rgba(255,59,48,0.14),0_2px_8px_rgba(0,0,0,0.06)]',
    iconBadgeClass: 'bg-[#FF3B30]/12 text-[#D70015]',
    Icon: AlertCircle,
  },
  info: {
    cardClass:
      'bg-[#F3F8FF]/95 border-[#007AFF]/25 shadow-[0_12px_32px_rgba(0,122,255,0.12),0_2px_8px_rgba(0,0,0,0.06)]',
    iconBadgeClass: 'bg-[#007AFF]/12 text-[#007AFF]',
    Icon: Info,
  },
};

interface Props {
  toast: ToastItem | null;
  onDismiss: () => void;
  onPause?: () => void;
  onResume?: () => void;
}

export function ToastNotification({ toast, onDismiss, onPause, onResume }: Props) {
  if (!toast) return null;

  const { cardClass, iconBadgeClass, Icon } = TONE_META[toast.tone];

  return (
    <div className="fixed top-[68px] inset-x-4 z-[80] flex justify-center pointer-events-none">
      <div
        key={toast.id}
        role={toast.tone === 'error' ? 'alert' : 'status'}
        aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
        onMouseEnter={onPause}
        onMouseLeave={onResume}
        className={`toast-enter pointer-events-auto flex items-center gap-3 w-full sm:w-auto sm:min-w-[340px] max-w-[540px] px-4 py-3 rounded-2xl border backdrop-blur-xl ${cardClass}`}
      >
        <span
          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${iconBadgeClass}`}
        >
          <Icon className="w-4 h-4" strokeWidth={2} />
        </span>
        <span className="flex-1 min-w-0 text-[14px] font-medium leading-snug text-[#1C1C1E]">
          {toast.message}
        </span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="关闭通知"
          className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[#8E8E93] hover:text-[#1C1C1E] hover:bg-black/[0.06] transition cursor-pointer"
        >
          <X className="w-3.5 h-3.5" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}
