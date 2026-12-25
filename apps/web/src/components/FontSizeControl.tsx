import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, RotateCcw, Type } from 'lucide-react';
import {
  DEFAULT_FONT_SIZE_PRESET,
  FONT_SIZE_CHANGE_EVENT,
  FONT_SIZE_OPTIONS,
  FONT_SIZE_STORAGE_KEY,
  getFontSizeIndex,
  getFontSizeOption,
  getPresetByIndex,
  isValidFontSizePreset,
  loadSavedFontSize,
  setFontSizePreset,
  type FontSizePreset,
} from '../fontSize';

export function useFontSize() {
  const [preset, setPresetState] = useState<FontSizePreset>(() => loadSavedFontSize());

  useEffect(() => {
    const onCustom = (e: Event) => {
      const next = (e as CustomEvent<FontSizePreset>).detail;
      if (isValidFontSizePreset(next)) {
        setPresetState(next);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === FONT_SIZE_STORAGE_KEY && isValidFontSizePreset(e.newValue)) {
        setPresetState(e.newValue);
        document.documentElement.setAttribute('data-font-size', e.newValue);
      }
    };
    window.addEventListener(FONT_SIZE_CHANGE_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(FONT_SIZE_CHANGE_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updatePreset = useCallback((next: FontSizePreset) => {
    setPresetState(next);
    setFontSizePreset(next);
  }, []);

  const index = getFontSizeIndex(preset);
  const option = getFontSizeOption(preset);
  const canStepDown = index > 0;
  const canStepUp = index < FONT_SIZE_OPTIONS.length - 1;

  const stepDown = useCallback(() => {
    if (index > 0) updatePreset(getPresetByIndex(index - 1));
  }, [index, updatePreset]);

  const stepUp = useCallback(() => {
    if (index < FONT_SIZE_OPTIONS.length - 1) updatePreset(getPresetByIndex(index + 1));
  }, [index, updatePreset]);

  const reset = useCallback(() => {
    updatePreset(DEFAULT_FONT_SIZE_PRESET);
  }, [updatePreset]);

  return {
    preset,
    index,
    option,
    canStepDown,
    canStepUp,
    updatePreset,
    stepDown,
    stepUp,
    reset,
  };
}

interface FontSizeControlPanelProps {
  compact?: boolean;
  onChanged?: (preset: FontSizePreset) => void;
}

function FontSizeControlPanel({ compact = false, onChanged }: FontSizeControlPanelProps) {
  const { preset, index, option, canStepDown, canStepUp, updatePreset, stepDown, stepUp, reset } =
    useFontSize();
  const [hoveredPreset, setHoveredPreset] = useState<FontSizePreset | null>(null);

  const displayPreset = hoveredPreset ?? preset;
  const displayOption = getFontSizeOption(displayPreset);
  const isHoverPreview = hoveredPreset !== null && hoveredPreset !== preset;
  const sliderPct = (index / (FONT_SIZE_OPTIONS.length - 1)) * 100;

  function applyPreset(next: FontSizePreset) {
    updatePreset(next);
    onChanged?.(next);
  }

  return (
    <div className={`${compact ? 'space-y-3.5' : 'flex-1 flex flex-col gap-3.5'} font-chrome-lock`}>
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-semibold text-[#1C1C1E]">界面字号</span>
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums transition ${
              isHoverPreview
                ? 'bg-[#007AFF]/12 text-[#0055B3]'
                : 'bg-[#F2F2F7] text-[#52525B]'
            }`}
          >
            {isHoverPreview ? `预览 ${displayOption.label}` : option.label} ·{' '}
            {displayOption.percent}%
          </span>
        </div>

        <button
          type="button"
          disabled={preset === DEFAULT_FONT_SIZE_PRESET}
          onClick={() => {
            reset();
            onChanged?.(DEFAULT_FONT_SIZE_PRESET);
          }}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#007AFF] hover:underline disabled:text-[#AEAEB2] disabled:no-underline disabled:cursor-not-allowed cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3 h-3" />
          恢复默认
        </button>
      </div>

      {/* Tactile A- / Slider / A+ Stepper */}
      <div className="rounded-xl bg-[#F2F2F7]/85 border border-black/[0.06] px-3 py-2.5 space-y-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={!canStepDown}
            onClick={() => {
              stepDown();
              if (index > 0) onChanged?.(getPresetByIndex(index - 1));
            }}
            aria-label="减小字体"
            title="减小一号字体"
            className="w-[32px] h-[32px] rounded-lg bg-white border border-black/10 text-[#1C1C1E] hover:bg-[#FAFAFC] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center shrink-0 cursor-pointer transition"
          >
            <span className="text-[12px] font-semibold leading-none">A-</span>
          </button>

          <div className="relative flex-1 flex items-center h-6">
            {/* Base track */}
            <div className="absolute left-1.5 right-1.5 h-1 rounded-full bg-black/[0.12] pointer-events-none" />
            {/* Filled Apple Blue track */}
            <div
              className="absolute left-1.5 h-1 rounded-full bg-[#007AFF] pointer-events-none transition-all duration-150"
              style={{ width: `calc((100% - 12px) * ${sliderPct / 100})` }}
            />
            {/* Snap tick dots */}
            <div className="absolute left-1.5 right-1.5 flex items-center justify-between pointer-events-none">
              {FONT_SIZE_OPTIONS.map((opt, idx) => (
                <span
                  key={opt.key}
                  className={`w-2 h-2 rounded-full transition-colors ${
                    idx <= index ? 'bg-[#007AFF]' : 'bg-[#C7C7CC]'
                  }`}
                />
              ))}
            </div>
            <input
              type="range"
              min={0}
              max={FONT_SIZE_OPTIONS.length - 1}
              step={1}
              value={index}
              aria-label="调节界面字体大小"
              onChange={(e) => applyPreset(getPresetByIndex(Number(e.target.value)))}
              className="font-size-slider relative z-10"
            />
          </div>

          <button
            type="button"
            disabled={!canStepUp}
            onClick={() => {
              stepUp();
              if (index < FONT_SIZE_OPTIONS.length - 1) onChanged?.(getPresetByIndex(index + 1));
            }}
            aria-label="增大字体"
            title="增大一号字体"
            className="w-[32px] h-[32px] rounded-lg bg-white border border-black/10 text-[#1C1C1E] hover:bg-[#FAFAFC] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center shrink-0 cursor-pointer transition"
          >
            <span className="text-[15px] font-bold leading-none">A+</span>
          </button>
        </div>

        {/* 5 Preset Quick Chips (hover previews live sample; click applies globally) */}
        <div
          className="grid grid-cols-5 gap-1"
          onMouseLeave={() => setHoveredPreset(null)}
        >
          {FONT_SIZE_OPTIONS.map((opt) => {
            const selected = opt.key === preset;
            const hovering = opt.key === hoveredPreset;
            return (
              <button
                key={opt.key}
                type="button"
                onMouseEnter={() => setHoveredPreset(opt.key)}
                onFocus={() => setHoveredPreset(opt.key)}
                onBlur={() => setHoveredPreset(null)}
                onClick={() => applyPreset(opt.key)}
                className={`py-1.5 px-1 rounded-lg text-center transition cursor-pointer border ${
                  selected
                    ? 'bg-white border-[#007AFF]/45 text-[#0055B3] shadow-xs font-semibold'
                    : hovering
                      ? 'bg-white/80 border-black/10 text-[#1C1C1E]'
                      : 'bg-transparent border-transparent text-[#52525B] hover:bg-white/60'
                }`}
              >
                <div className="text-xs leading-tight">{opt.label}</div>
                <div className="text-[10px] tabular-nums opacity-75 mt-0.5">{opt.percent}%</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Sample Preview Card (Exemplifies exact scaled typography without deforming chrome) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-[#52525B]">
            示例效果{isHoverPreview ? '（悬停预览 · 点击生效）' : '（实时同步）'}
          </span>
          <span className="text-[#8E8E93] tabular-nums">
            正文 {displayOption.metrics.bodyPx} · 辅助 {displayOption.metrics.auxPx}
          </span>
        </div>

        <div
          data-preview-size={displayPreset}
          className="font-preview-scope rounded-xl border border-black/[0.08] bg-white divide-y divide-black/[0.06] overflow-hidden"
        >
          {/* Preview Row 1: Realistic Checklist + Summary Item */}
          <div className={compact ? 'px-3 py-2.5 space-y-1.5' : 'px-3.5 py-2.5 space-y-1.5'}>
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-[#1C1C1E] truncate">
                增值税及附加税费申报
              </div>
              <span className="px-2 py-0.5 rounded-full bg-[#FF3B30]/10 text-[#D70015] text-xs font-medium whitespace-nowrap tabular-nums shrink-0">
                剩 3 工作日
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-[#52525B] flex-wrap tabular-nums">
              <span>征期 12-01 – 12-15</span>
              <span className="inline-flex items-center gap-1 text-[#6E6E73]">
                林会计
                <ArrowRight className="w-3 h-3 text-[#AEAEB2]" />
                王经理
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-black/[0.05]">
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="text-xs text-[#52525B]">USD</span>
                <span className="text-base font-bold text-[#1C1C1E]">7.1865</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="btn-sm btn-success pointer-events-none select-none">
                  一键办结
                </span>
                <span className="btn-sm btn-secondary pointer-events-none select-none">
                  进入复核
                </span>
              </div>
            </div>
          </div>

          {/* Preview Row 2: Mini Calendar Cell Preview */}
          <div className="px-3 py-2 bg-[#FAFAFC]/70 flex items-center gap-2.5">
            <div className="flex items-center gap-1 shrink-0">
              <span className="inline-flex items-center justify-center w-[var(--cal-day-badge,28px)] h-[var(--cal-day-badge,28px)] rounded-full bg-[#FF3B30] text-white text-sm font-semibold tabular-nums">
                15
              </span>
              <span className="text-xs font-medium text-[#FF3B30]">休</span>
            </div>
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <div className="w-full px-1.5 py-0.5 rounded-r-md rounded-l-[2px] bg-[#FF3B30]/10 border-l-2 border-l-[#FF3B30] text-[#D70015] text-xs font-medium truncate">
                税务截止 · 纳税申报
              </div>
              <div className="w-full px-1.5 py-0.5 rounded-r-md rounded-l-[2px] bg-[#34C759]/12 border-l-2 border-l-[#34C759] text-[#1D7A36] text-xs font-medium truncate flex items-center gap-1">
                <Check className="w-3 h-3 shrink-0" />
                <span className="truncate tabular-nums">退税 7.1865 · 已同步</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Scope Guardrail Caption */}
      <p className={`text-xs text-[#6E6E73] leading-relaxed ${compact ? '' : 'mt-auto'}`}>
        {displayOption.description}。范围限定在 92%–124%，仅调节正文、日历与表格字号，顶栏与控件结构保持稳定不变形。
      </p>
    </div>
  );
}

interface FontSizeToolbarButtonProps {
  onNotify?: (msg: string) => void;
}

export function FontSizeToolbarButton({ onNotify }: FontSizeToolbarButtonProps) {
  const { preset, option } = useFontSize();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onDocDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDocDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDocDown);
    };
  }, [open]);

  const isCustom = preset !== DEFAULT_FONT_SIZE_PRESET;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`字体大小调节（当前：${option.label} ${option.percent}%）`}
        title={`字体大小调节（当前：${option.label} ${option.percent}%）`}
        onClick={() => setOpen((v) => !v)}
        className={`btn-md relative w-[32px] h-[32px] px-0 rounded-[8px] sm:w-[36px] sm:h-[36px] sm:rounded-[10px] md:w-auto md:px-[14px] ${open ? 'btn-active-nav' : 'btn-secondary'}`}
      >
        <span className="font-semibold tracking-tight leading-none text-[13px] sm:text-[14px]">Aa</span>
        <span className="hidden md:inline">字号</span>
        {isCustom && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 md:static w-1.5 h-1.5 rounded-full bg-[#007AFF] shrink-0"
          />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="字体大小调节与示例效果"
          className="font-chrome-lock fixed left-3 right-3 top-[60px] w-auto sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 z-50 sm:w-[368px] sm:max-w-[calc(100vw-24px)] rounded-2xl bg-white/95 backdrop-blur-xl border border-black/10 shadow-[0_18px_44px_rgba(0,0,0,0.16)] p-4"
        >
          <FontSizeControlPanel
            compact
            onChanged={(next) => {
              const nextOpt = getFontSizeOption(next);
              onNotify?.(`界面字号已切换为「${nextOpt.label} (${nextOpt.percent}%)」`);
            }}
          />
        </div>
      )}
    </div>
  );
}

interface FontSizeSettingsCardProps {
  onNotify?: (msg: string) => void;
}

export function FontSizeSettingsCard({ onNotify }: FontSizeSettingsCardProps) {
  return (
    <div className="ios-card p-4 sm:p-5 flex flex-col gap-3.5 h-full">
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <Type className="w-4 h-4 text-[#007AFF] shrink-0" strokeWidth={1.75} />
        <h2 className="text-base font-semibold text-[#1C1C1E]">显示字号与阅读舒适度</h2>
        <span className="text-xs text-[#8E8E93]">仅当前浏览器生效</span>
      </div>
      <FontSizeControlPanel
        onChanged={(next) => {
          const nextOpt = getFontSizeOption(next);
          onNotify?.(`界面字号已切换为「${nextOpt.label} (${nextOpt.percent}%)」`);
        }}
      />
    </div>
  );
}
