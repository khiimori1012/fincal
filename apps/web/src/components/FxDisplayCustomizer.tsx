import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import {
  DEFAULT_FX_DISPLAY_CONFIG,
  FX_CURRENCY_CATALOG,
  FX_CURRENCY_MAP,
  FX_DISPLAY_MAX_LIMIT,
  FX_DISPLAY_MIN_LIMIT,
  normalizeFxDisplayConfig,
  type FxCurrencyCode,
  type FxDisplayConfig,
} from '@cc/core';
import { AppleCheckbox } from './AppleControls';

interface FxDisplayEditorProps {
  value: FxDisplayConfig;
  disabled?: boolean;
  onChange: (next: FxDisplayConfig) => void;
}

const LIMIT_PRESETS = [2, 4, 6, 8, 10] as const;

export function FxDisplayEditor({ value, disabled = false, onChange }: FxDisplayEditorProps) {
  const normalized = normalizeFxDisplayConfig(value);

  function setMaxDisplay(nextLimit: number) {
    const clamped = Math.min(
      FX_DISPLAY_MAX_LIMIT,
      Math.max(FX_DISPLAY_MIN_LIMIT, Math.round(nextLimit))
    );
    onChange({ ...normalized, maxDisplay: clamped });
  }

  function toggleCurrency(code: FxCurrencyCode) {
    if (disabled) return;
    const exists = normalized.currencies.includes(code);
    if (exists) {
      if (normalized.currencies.length <= 1) return; // keep at least 1 currency
      onChange({
        ...normalized,
        currencies: normalized.currencies.filter((c) => c !== code),
      });
    } else {
      onChange({
        ...normalized,
        currencies: [...normalized.currencies, code],
      });
    }
  }

  function moveCurrency(idx: number, delta: -1 | 1) {
    if (disabled) return;
    const target = idx + delta;
    if (target < 0 || target >= normalized.currencies.length) return;
    const next = [...normalized.currencies];
    const [picked] = next.splice(idx, 1);
    next.splice(target, 0, picked);
    onChange({ ...normalized, currencies: next });
  }

  function resetDefault() {
    if (disabled) return;
    onChange({
      currencies: [...DEFAULT_FX_DISPLAY_CONFIG.currencies],
      maxDisplay: DEFAULT_FX_DISPLAY_CONFIG.maxDisplay,
    });
  }

  const visibleCount = Math.min(normalized.currencies.length, normalized.maxDisplay);
  const overflowCount = Math.max(0, normalized.currencies.length - normalized.maxDisplay);

  return (
    <div className="space-y-3">
      {/* Max Display Limit Control — Flat Single-Row Strip */}
      <div className="rounded-xl border border-black/[0.08] bg-[#FAFAFC] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
          <span className="text-sm font-medium text-[#1C1C1E]">卡片显示上限</span>
          <span className="text-xs text-[#6E6E73]">
            最多直显 {normalized.maxDisplay} 个，超出折叠为「+N」
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <div className="inline-flex items-center h-[28px] rounded-lg bg-black/[0.05] p-[2px] box-border">
            {LIMIT_PRESETS.map((n) => (
              <button
                key={n}
                type="button"
                disabled={disabled}
                onClick={() => setMaxDisplay(n)}
                className={`h-[24px] px-2 rounded-md text-xs font-medium tabular-nums inline-flex items-center justify-center transition cursor-pointer ${
                  normalized.maxDisplay === n
                    ? 'bg-white text-[#007AFF] shadow-xs font-semibold'
                    : 'text-[#52525B] hover:text-[#1C1C1E]'
                }`}
              >
                {n}个
              </button>
            ))}
          </div>
          <div className="inline-flex items-center h-[28px] rounded-lg border border-black/12 bg-white divide-x divide-black/10 overflow-hidden box-border">
            <button
              type="button"
              disabled={disabled || normalized.maxDisplay <= FX_DISPLAY_MIN_LIMIT}
              onClick={() => setMaxDisplay(normalized.maxDisplay - 1)}
              aria-label="减少显示上限"
              className="w-[28px] h-full hover:bg-[#F2F2F7] flex items-center justify-center text-[#1C1C1E] disabled:opacity-40 cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              type="number"
              min={FX_DISPLAY_MIN_LIMIT}
              max={FX_DISPLAY_MAX_LIMIT}
              disabled={disabled}
              value={normalized.maxDisplay}
              onChange={(e) => setMaxDisplay(Number(e.target.value) || FX_DISPLAY_MIN_LIMIT)}
              className="w-9 h-full bg-white text-center text-xs font-semibold tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
            <button
              type="button"
              disabled={disabled || normalized.maxDisplay >= FX_DISPLAY_MAX_LIMIT}
              onClick={() => setMaxDisplay(normalized.maxDisplay + 1)}
              aria-label="增加显示上限"
              className="w-[28px] h-full hover:bg-[#F2F2F7] flex items-center justify-center text-[#1C1C1E] disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Selected Order Preview — Compact Flat Tags */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-[#1C1C1E]">
            已选展示顺序（共 {normalized.currencies.length} 个 · 卡片直显前 {visibleCount} 个
            {overflowCount > 0 ? `，其余 ${overflowCount} 个折叠` : ''}）
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={resetDefault}
            className="inline-flex items-center gap-1 text-[#007AFF] hover:underline font-medium cursor-pointer disabled:opacity-40"
          >
            <RotateCcw className="w-3 h-3" />
            恢复默认
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {normalized.currencies.map((code, idx) => {
            const meta = FX_CURRENCY_MAP[code];
            const isOverflow = idx >= normalized.maxDisplay;
            return (
              <div
                key={code}
                className={`inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md border text-xs tabular-nums ${
                  isOverflow
                    ? 'bg-[#F2F2F7] border-black/[0.08] text-[#6E6E73]'
                    : 'bg-[#007AFF]/[0.07] border-[#007AFF]/20 text-[#0055B3] font-medium'
                }`}
              >
                <span className="opacity-65">{idx + 1}.</span>
                <span>{meta.cfetsCardLabel}</span>
                {isOverflow && (
                  <span className="px-1 rounded bg-black/[0.06] text-[10px] text-[#6E6E73]">
                    折叠
                  </span>
                )}
                {!disabled && (
                  <div className="inline-flex items-center ml-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveCurrency(idx, -1)}
                      title="左移"
                      className="p-0.5 rounded hover:bg-black/[0.08] disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === normalized.currencies.length - 1}
                      onClick={() => moveCurrency(idx, 1)}
                      title="右移"
                      className="p-0.5 rounded hover:bg-black/[0.08] disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={normalized.currencies.length <= 1}
                      onClick={() => toggleCurrency(code)}
                      title="移除"
                      className="p-0.5 rounded hover:bg-black/[0.08] disabled:opacity-25 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* All 10 Official Currencies Picker — Flat Hairline 2-Column Matrix */}
      <div className="space-y-1.5">
        <div className="text-xs font-medium text-[#52525B]">
          勾选需要关注的官方币种（CFETS 中间价与外管局对美元折算率同步支持）
        </div>
        <div className="rounded-xl border border-black/[0.08] overflow-hidden grid grid-cols-1 sm:grid-cols-2 gap-px bg-black/[0.06]">
          {FX_CURRENCY_CATALOG.map((item) => {
            const checked = normalized.currencies.includes(item.code);
            const isLast = checked && normalized.currencies.length <= 1;
            return (
              <div
                key={item.code}
                onClick={() => !disabled && !isLast && toggleCurrency(item.code)}
                className={`flex items-center gap-2.5 px-3 py-2 transition-colors ${
                  disabled || isLast ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                } ${
                  checked
                    ? 'bg-[#F4F9FF] hover:bg-[#EBF4FF]'
                    : 'bg-white hover:bg-[#FAFAFC]'
                }`}
              >
                <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                  <AppleCheckbox
                    disabled={disabled || isLast}
                    checked={checked}
                    onChange={() => toggleCurrency(item.code)}
                    ariaLabel={`${item.code} ${item.zhName}`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-[#1C1C1E] leading-tight truncate">
                    {item.code} · {item.zhName}
                  </div>
                  <div className="text-[11px] text-[#6E6E73] leading-tight tabular-nums mt-0.5">
                    {item.cfetsPairLabel} / {item.safePairLabel}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface FxDisplayModalProps {
  initialValue: FxDisplayConfig;
  saving?: boolean;
  onClose: () => void;
  onSave: (next: FxDisplayConfig) => Promise<void>;
}

export function FxDisplayModal({
  initialValue,
  saving = false,
  onClose,
  onSave,
}: FxDisplayModalProps) {
  const [draft, setDraft] = useState<FxDisplayConfig>(() =>
    normalizeFxDisplayConfig(initialValue)
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-3 sm:p-5"
    >
      <div className="w-full max-w-xl max-h-[90vh] bg-white rounded-2xl border border-black/10 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-black/[0.06] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-[#007AFF] shrink-0" />
            <h2 className="text-base font-semibold text-[#1C1C1E] truncate">
              自定义汇率展示币种与数量上限
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-[32px] h-[32px] rounded-full hover:bg-[#F2F2F7] flex items-center justify-center text-[#52525B] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <FxDisplayEditor value={draft} disabled={saving} onChange={setDraft} />
        </div>

        <div className="px-5 py-3.5 border-t border-black/[0.06] bg-[#FAFAFC] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="btn-md btn-secondary"
          >
            取消
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onSave(draft)}
            className="btn-md btn-primary"
          >
            {saving ? '保存中...' : '保存显示设置'}
          </button>
        </div>
      </div>
    </div>
  );
}
