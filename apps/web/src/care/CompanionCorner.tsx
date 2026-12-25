import { useCallback, useEffect, useRef, useState } from 'react';
import { Settings2, X } from 'lucide-react';
import { CARE_COPY, CARE_PERSONAS, interpolateCareCopy, pickNonRepeating } from './careCopy';
import { buildOffworkCountdownText, playCareChime } from './careEngine';
import { CareEphemeralParticles, Pet3DFigurine } from './Pet3DFigurine';
import type { CarePersonaId, CarePetMood, CarePreferences } from './types';

interface CompanionCornerProps {
  persona: CarePersonaId;
  prefs: CarePreferences;
  baseMood: CarePetMood;
  externalBubble?: { id: number; text: string; mood?: CarePetMood } | null;
  onCollapseChange: (collapsed: boolean) => void;
  onOpenCareSettings: () => void;
}

/**
 * Borderless, circle-free floating 3D desktop companion docked cleanly to the
 * left of FeedbackWidget along the bottom margin so it never occludes right-rail actions.
 * Hidden on narrow mobile viewports so it never crowds mobile checklist rows.
 */
export function CompanionCorner({
  persona,
  prefs,
  baseMood,
  externalBubble,
  onCollapseChange,
  onOpenCareSettings,
}: CompanionCornerProps) {
  const meta = CARE_PERSONAS[persona];
  const bank = CARE_COPY[persona];

  const [bubble, setBubble] = useState<string | null>(null);
  const [moodOverride, setMoodOverride] = useState<CarePetMood | null>(null);
  const [burstAnim, setBurstAnim] = useState<'' | 'squish' | 'fluster'>('');
  const [pokeBurstKey, setPokeBurstKey] = useState(0);

  const pokeCountRef = useRef(0);
  const lastPokeTsRef = useRef(0);
  const hideTimerRef = useRef<number | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const triggerBubble = useCallback(
    (text: string, mood: CarePetMood | null, anim: '' | 'squish' | 'fluster') => {
      clearHideTimer();
      setBubble(text);
      setMoodOverride(mood);
      setBurstAnim(anim);
      if (anim) setPokeBurstKey((k) => k + 1);
      hideTimerRef.current = window.setTimeout(() => {
        setBubble(null);
        setMoodOverride(null);
        setBurstAnim('');
        hideTimerRef.current = null;
      }, 4500);
    },
    [clearHideTimer]
  );

  useEffect(() => clearHideTimer, [clearHideTimer]);

  // Reset transient state when switching persona
  useEffect(() => {
    clearHideTimer();
    setBubble(null);
    setMoodOverride(null);
    setBurstAnim('');
    pokeCountRef.current = 0;
  }, [persona, clearHideTimer]);

  // React to scheduled slot-shift bubbles (e.g. offwork / overtime arrival)
  useEffect(() => {
    if (!externalBubble || prefs.cornerCollapsed) return;
    triggerBubble(externalBubble.text, externalBubble.mood ?? null, 'squish');
  }, [externalBubble, prefs.cornerCollapsed, triggerBubble]);

  function handlePoke() {
    const now = Date.now();
    if (now - lastPokeTsRef.current < 3000) {
      pokeCountRef.current += 1;
    } else {
      pokeCountRef.current = 1;
    }
    lastPokeTsRef.current = now;
    playCareChime('poke', prefs.soundEnabled);

    if (pokeCountRef.current >= 5) {
      pokeCountRef.current = 0;
      triggerBubble(bank.fluster, 'fluster', 'fluster');
      return;
    }

    const countdown = buildOffworkCountdownText(prefs);
    const raw = pickNonRepeating(`poke:${persona}`, bank.pokes);
    const text = interpolateCareCopy(raw, { countdown });
    triggerBubble(text, 'celebrate', 'squish');
  }

  if (prefs.cornerCollapsed) {
    return (
      <div className="hidden md:flex print:hidden fixed bottom-6 right-[142px] z-40">
        <button
          type="button"
          onClick={() => onCollapseChange(false)}
          className="care-float-speech h-[40px] px-3.5 rounded-full text-xs font-medium inline-flex items-center justify-center cursor-pointer transition hover:opacity-90"
          style={{ color: meta.accent }}
        >
          唤出 {meta.shortPetName}
        </button>
      </div>
    );
  }

  const effectiveMood = moodOverride ?? baseMood;

  return (
    <div className="hidden md:flex print:hidden fixed bottom-3 right-[136px] sm:bottom-3.5 sm:right-[142px] z-40 flex-col items-end gap-1.5 pointer-events-none">
      {bubble && (
        <div className="care-bubble-in care-float-speech pointer-events-auto relative max-w-[260px] rounded-2xl px-3.5 py-2.5 text-xs text-[#1C1C1E] leading-relaxed">
          <div className="flex items-start justify-between gap-2">
            <span className="font-medium">{bubble}</span>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                title="调整关怀风格与作息"
                aria-label="调整关怀风格"
                onClick={() => {
                  clearHideTimer();
                  setBubble(null);
                  onOpenCareSettings();
                }}
                className="w-5 h-5 rounded-full flex items-center justify-center text-[#8E8E93] hover:text-[#1C1C1E] hover:bg-black/[0.06] cursor-pointer"
              >
                <Settings2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="收起小助手"
                aria-label="收起小助手"
                onClick={() => {
                  clearHideTimer();
                  setBubble(null);
                  onCollapseChange(true);
                }}
                className="w-5 h-5 rounded-full flex items-center justify-center text-[#8E8E93] hover:text-[#1C1C1E] hover:bg-black/[0.06] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Circle-free, borderless pure transparent 3D figurine */}
      <button
        type="button"
        onClick={handlePoke}
        aria-label={`戳一戳 ${meta.petName}`}
        title={`戳一戳 ${meta.shortPetName}（连点 5 次有彩蛋）`}
        className="pointer-events-auto relative bg-transparent border-0 p-0 shadow-none flex items-center justify-center cursor-pointer transition-transform duration-150 hover:scale-105 active:scale-95 focus:outline-none"
      >
        <CareEphemeralParticles
          persona={persona}
          burstKey={pokeBurstKey}
          variant="poke"
          enabled={prefs.motionEnabled && pokeBurstKey > 0 && Boolean(burstAnim)}
        />
        <Pet3DFigurine
          persona={persona}
          mood={effectiveMood}
          size={62}
          motionEnabled={prefs.motionEnabled}
          burstAnim={burstAnim}
        />
      </button>
    </div>
  );
}
