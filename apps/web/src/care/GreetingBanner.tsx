import {
  Calendar,
  Coffee,
  Heart,
  Moon,
  Sparkles,
  Sun,
  Sunset,
  Trophy,
  Umbrella,
  X,
} from 'lucide-react';
import { CARE_PERSONAS } from './careCopy';
import type { CareGreetingContext, CareIconName, CarePersonaId } from './types';

function CareSlotIcon({
  name,
  color,
  size = 14,
}: {
  name: CareIconName;
  color: string;
  size?: number;
}) {
  const props = { width: size, height: size, strokeWidth: 1.85, style: { color }, className: 'shrink-0' };
  switch (name) {
    case 'sun':
      return <Sun {...props} />;
    case 'sparkles':
      return <Sparkles {...props} />;
    case 'umbrella':
      return <Umbrella {...props} />;
    case 'coffee':
      return <Coffee {...props} />;
    case 'sunset':
      return <Sunset {...props} />;
    case 'moon':
      return <Moon {...props} />;
    case 'trophy':
      return <Trophy {...props} />;
    case 'heart':
      return <Heart {...props} />;
    case 'calendar':
      return <Calendar {...props} />;
  }
}

interface GreetingBannerProps {
  persona: CarePersonaId;
  greeting: CareGreetingContext;
  completedToday: number;
  collapsed: boolean;
  inline?: boolean;
  onToggleCollapse: (next: boolean) => void;
}

/**
 * Clean borderless whisper greeting strip at the top of Calendar view.
 * Intentionally omits a duplicate pet avatar so only the single borderless 3D pet
 * in the bottom-right corner appears at rest.
 */
export function GreetingBanner({
  persona,
  greeting,
  completedToday,
  collapsed,
  inline = false,
  onToggleCollapse,
}: GreetingBannerProps) {
  const meta = CARE_PERSONAS[persona];

  if (collapsed) {
    return (
      <div className={inline ? 'flex items-center print:hidden' : 'flex justify-end print:hidden'}>
        <button
          type="button"
          onClick={() => onToggleCollapse(false)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition hover:opacity-80"
          style={{ backgroundColor: meta.accentSoft, color: meta.accent }}
        >
          <CareSlotIcon name={greeting.icon} color={meta.accent} size={13} />
          <span>展开{greeting.label}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`care-pop-in print:hidden flex items-center gap-2 min-w-0 ${
        inline ? 'max-w-full py-0.5' : 'justify-between px-1 py-0.5'
      }`}
    >
      <div className={`flex items-center gap-2 min-w-0 ${inline ? '' : 'flex-1'}`}>
        <span
          className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
          style={{ backgroundColor: meta.accentSoft }}
        >
          <CareSlotIcon name={greeting.icon} color={meta.accent} size={13} />
        </span>
        <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span
            className="text-xs font-semibold shrink-0"
            style={{ color: meta.accent }}
          >
            {greeting.label} · {meta.shortPetName}
          </span>
          <span className="text-[13px] font-medium text-[#1C1C1E] leading-snug sm:truncate">
            {greeting.message}
          </span>
          {completedToday > 0 && (
            <span className="text-xs text-[#6E6E73] tabular-nums shrink-0">
              · 今日已办结 {completedToday} 项
            </span>
          )}
        </div>
      </div>

      <button
        type="button"
        title="收起问候"
        aria-label="收起问候"
        onClick={() => onToggleCollapse(true)}
        className="w-6 h-6 rounded-full flex items-center justify-center text-[#8E8E93] hover:text-[#1C1C1E] hover:bg-black/[0.05] transition cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" strokeWidth={2} />
      </button>
    </div>
  );
}
