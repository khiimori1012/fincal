import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { CARE_PERSONAS } from './careCopy';
import { CareStylePicker } from './CareStylePicker';
import type { CarePreferences } from './types';

interface CareWelcomeModalProps {
  initialPrefs: CarePreferences;
  userName: string;
  onConfirm: (next: CarePreferences) => void;
  onSkipSilent: () => void;
}

/**
 * One-time single-step companion picker shown to non-admin members or existing
 * accounts on their first visit when they have not chosen a care style yet.
 */
export function CareWelcomeModal({
  initialPrefs,
  userName,
  onConfirm,
  onSkipSilent,
}: CareWelcomeModalProps) {
  const [draft, setDraft] = useState<CarePreferences>(initialPrefs);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onConfirm({ ...draft, hasChosenStyle: true });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [draft, onConfirm]);

  const activeAccent =
    draft.style === 'silent' ? '#007AFF' : CARE_PERSONAS[draft.style].accent;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="挑选你的财历 3D 小搭档"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onConfirm({ ...draft, hasChosenStyle: true });
        }
      }}
      className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto print:hidden"
    >
      <div className="care-modal-in w-full max-w-2xl ios-card overflow-hidden my-auto">
        <div className="px-4 sm:px-6 py-4 border-b border-black/[0.06] flex items-start justify-between gap-3 sm:gap-4">
          <div>
            <div
              className="inline-flex items-center gap-1.5 text-xs font-semibold"
              style={{ color: activeAccent }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>个人关怀偏好 · 仅首次出现一次</span>
            </div>
            <h2 className="text-base font-semibold text-[#1C1C1E] mt-1">
              挑一位陪你过征期的 3D 财历小搭档
            </h2>
            <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
              早安打气、完成任务弹出辛苦了、准点催下班与深夜陪伴；后续随时可在「设置 → 空间安全与成员」切换或关闭。
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭选择弹窗"
            onClick={() => onConfirm({ ...draft, hasChosenStyle: true })}
            className="w-[32px] h-[32px] rounded-full hover:bg-[#F2F2F7] flex items-center justify-center text-[#52525B] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 max-h-[68vh] overflow-y-auto overflow-x-hidden [overflow-anchor:none]">
          <CareStylePicker
            value={draft}
            userName={userName}
            compact
            showSilentButton={false}
            onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
          />
        </div>

        <div className="px-4 sm:px-6 py-3.5 bg-[#FAFAFC] border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onSkipSilent}
            className="text-xs font-medium text-[#6E6E73] hover:text-[#1C1C1E] underline underline-offset-4 cursor-pointer"
          >
            暂不需要，保持极简静默模式
          </button>
          <button
            type="button"
            onClick={() => onConfirm({ ...draft, hasChosenStyle: true })}
            className="btn-md text-white border-transparent"
            style={{ backgroundColor: activeAccent }}
          >
            选定搭档，开始使用
          </button>
        </div>
      </div>
    </div>
  );
}
