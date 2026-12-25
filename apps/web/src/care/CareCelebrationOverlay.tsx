import { Trophy, X } from 'lucide-react';
import { CARE_COPY, CARE_PERSONAS, interpolateCareCopy, pickNonRepeating } from './careCopy';
import { CareEphemeralParticles, Pet3DFigurine } from './Pet3DFigurine';
import type { CareCelebrationEvent, CareIntensity, CarePersonaId } from './types';

interface CareCelebrationOverlayProps {
  persona: CarePersonaId;
  intensity: CareIntensity;
  displayName: string;
  motionEnabled: boolean;
  event: CareCelebrationEvent | null;
  onDismiss: () => void;
  onPause?: () => void;
  onResume?: () => void;
}

/**
 * Borderless transparent floating celebration overlay:
 * - No solid bordered outer box; 3D figurine floats freely on transparent backdrop
 * - Translucent borderless speech mist beside the pet guarantees crisp legibility
 * - Auto-unmounts vector particles after 1.25s (zero residual DOM / GPU usage)
 */
export function CareCelebrationOverlay({
  persona,
  intensity,
  displayName,
  motionEnabled,
  event,
  onDismiss,
  onPause,
  onResume,
}: CareCelebrationOverlayProps) {
  if (!event) return null;

  const meta = CARE_PERSONAS[persona];
  const bank = CARE_COPY[persona];
  const isGentle = Boolean(event.isGentle);
  const petMood = isGentle ? 'comfort' : 'celebrate';
  const show3DPet = intensity === 'full';

  const rawLine = event.isCombo
    ? pickNonRepeating(`combo:${persona}`, bank.combo)
    : pickNonRepeating(`action:${persona}:${event.kind}`, bank.actions[event.kind] ?? bank.actions.other);

  const mainLine = interpolateCareCopy(rawLine, {
    name: displayName,
    count: event.comboCount ?? 1,
  });

  return (
    <div className="fixed top-[68px] inset-x-4 z-[85] flex justify-center pointer-events-none print:hidden">
      <div
        key={event.id}
        role="status"
        aria-live="polite"
        onMouseEnter={onPause}
        onMouseLeave={onResume}
        className="care-pop-in pointer-events-auto relative flex items-center gap-2.5 max-w-[560px] w-full sm:w-auto bg-transparent"
      >
        {show3DPet && (
          <div className="relative shrink-0 bg-transparent">
            <CareEphemeralParticles
              persona={persona}
              burstKey={event.id}
              variant="celebrate"
              enabled={motionEnabled && !isGentle}
            />
            <Pet3DFigurine
              persona={persona}
              mood={petMood}
              size={82}
              motionEnabled={motionEnabled}
            />
          </div>
        )}

        <div className="care-float-speech min-w-0 flex-1 rounded-2xl px-4 py-2.5 flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-semibold" style={{ color: meta.accent }}>
                {meta.petName}
              </span>
              {event.isCombo && (event.comboCount ?? 0) > 1 && (
                <span
                  className="px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums"
                  style={{ backgroundColor: meta.accentSoft, color: meta.accent }}
                >
                  今日连击 x{event.comboCount}
                </span>
              )}
            </div>
            <div className="text-[14px] font-semibold text-[#1C1C1E] leading-snug">
              {mainLine}
            </div>
            {event.subtitle && (
              <div className="text-xs text-[#6E6E73] leading-snug">{event.subtitle}</div>
            )}
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="关闭鼓励提示"
            className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[#8E8E93] hover:text-[#1C1C1E] hover:bg-black/[0.06] transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" strokeWidth={2} />
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Monthly 100% All-Filed Borderless Floating Trophy ----------------

interface MonthlyTrophyOverlayProps {
  persona: CarePersonaId;
  monthLabel: string;
  displayName: string;
  motionEnabled: boolean;
  trophyKey: number;
  onClose: () => void;
}

export function MonthlyTrophyOverlay({
  persona,
  monthLabel,
  displayName,
  motionEnabled,
  trophyKey,
  onClose,
}: MonthlyTrophyOverlayProps) {
  const meta = CARE_PERSONAS[persona];
  const bank = CARE_COPY[persona];
  const line = interpolateCareCopy(bank.trophy[0], {
    name: displayName,
    monthLabel,
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="本月合规全数归档通关"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 print:hidden"
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.24)', backdropFilter: 'blur(4px)' }}
    >
      <div className="care-modal-in relative w-full max-w-sm p-4 text-center space-y-3 bg-transparent">
        <CareEphemeralParticles
          persona={persona}
          burstKey={trophyKey}
          variant="ribbon"
          enabled={motionEnabled}
        />

        <div className="relative z-10 flex flex-col items-center gap-2.5">
          <Pet3DFigurine
            persona={persona}
            mood="trophy"
            size={140}
            motionEnabled={motionEnabled}
          />
          <div className="care-float-speech rounded-3xl px-5 py-4 space-y-2 w-full">
            <span
              className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-semibold"
              style={{ backgroundColor: meta.accentSoft, color: meta.accent }}
            >
              <Trophy className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} />
              <span>{monthLabel} · 100% 全部归档</span>
            </span>
            <h3 className="text-base font-bold text-[#1C1C1E]">本月合规通关达成</h3>
            <p className="text-sm text-[#1C1C1E] leading-relaxed">{line}</p>
            <p className="text-xs text-[#6E6E73]">
              已归档事项的微信、邮件催办与系统日历闹钟均已自动停催
            </p>
            <button
              type="button"
              onClick={onClose}
              className="btn-md text-white border-transparent mt-1 px-5 hover:opacity-90"
              style={{ backgroundColor: meta.accent }}
            >
              收下这份鼓励
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
