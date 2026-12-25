import { useState } from 'react';
import { Check, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  CARE_COPY,
  CARE_PERSONAS,
  CARE_PERSONA_ORDER,
  interpolateCareCopy,
} from './careCopy';
import { playCareChime } from './careEngine';
import { Pet3DFigurine } from './Pet3DFigurine';
import type { CarePersonaId, CarePetExpr, CarePreferences, CareStyleId } from './types';

interface CareStylePickerProps {
  value: CarePreferences;
  userName: string;
  compact?: boolean;
  showSilentButton?: boolean;
  onChange: (patch: Partial<CarePreferences>) => void;
}

const EXPR_TABS: ReadonlyArray<{ key: CarePetExpr; label: string }> = [
  { key: 'idle', label: '日常待机' },
  { key: 'celebrate', label: '完成撒花' },
  { key: 'overtime', label: '加班陪伴' },
];

export function CareStylePicker({
  value,
  userName,
  compact = false,
  showSilentButton = true,
  onChange,
}: CareStylePickerProps) {
  const [hoveredId, setHoveredId] = useState<CarePersonaId | null>(null);
  const [previewExpr, setPreviewExpr] = useState<CarePetExpr>('celebrate');
  const [quoteIdx, setQuoteIdx] = useState(0);

  const displayName = value.nickname.trim() || userName || '林会计';
  const activePersona: CarePersonaId | null = value.style === 'silent' ? null : value.style;

  function selectStyle(style: CareStyleId) {
    onChange({ style, hasChosenStyle: true });
    setQuoteIdx((n) => n + 1);
    if (style !== 'silent') {
      playCareChime('poke', value.soundEnabled);
    }
  }

  return (
    <div className="space-y-3.5 [overflow-anchor:none]">
      {/* 2x2 Live 3D Persona Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 sm:auto-rows-fr gap-3">
        {CARE_PERSONA_ORDER.map((id) => {
          const meta = CARE_PERSONAS[id];
          const selected = value.style === id;
          const hovered = hoveredId === id;
          const mood = hovered || selected ? 'celebrate' : 'idle';
          return (
            <div
              key={id}
              role="button"
              tabIndex={0}
              onMouseEnter={() => setHoveredId(id)}
              onMouseLeave={() => setHoveredId((prev) => (prev === id ? null : prev))}
              onClick={() => selectStyle(id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  selectStyle(id);
                }
              }}
              className="care-tilt-card relative rounded-2xl border p-3.5 cursor-pointer flex items-center gap-3.5 text-left"
              style={{
                borderColor: selected
                  ? meta.accent
                  : hovered
                    ? meta.accentBorder
                    : 'rgba(0, 0, 0, 0.09)',
                backgroundColor: selected ? meta.accentSoft : '#FFFFFF',
                boxShadow: selected
                  ? `0 8px 22px -6px ${meta.auraColor}, 0 0 0 1.5px ${meta.accent}`
                  : hovered
                    ? `0 6px 16px -6px ${meta.auraColor}`
                    : '0 1px 2px rgba(0, 0, 0, 0.03)',
              }}
            >
              {selected && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-3 right-3 w-5 h-5 rounded-full flex items-center justify-center text-white"
                  style={{ backgroundColor: meta.accent }}
                >
                  <Check className="w-3 h-3" strokeWidth={2.5} />
                </span>
              )}

              <div
                className="w-[78px] h-[78px] rounded-2xl flex items-center justify-center shrink-0"
                style={{
                  background: `radial-gradient(circle at 50% 42%, ${meta.accentSoft} 0%, transparent 78%)`,
                }}
              >
                <Pet3DFigurine
                  persona={id}
                  mood={mood}
                  size={compact ? 70 : 76}
                  motionEnabled={value.motionEnabled}
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-col items-start gap-1 pr-6">
                  <span className="text-sm font-semibold text-[#1C1C1E] leading-tight">
                    {meta.name}
                  </span>
                  <span
                    className="text-[11px] px-2 py-0.5 rounded-full font-medium shrink-0"
                    style={{ backgroundColor: meta.accentSoft, color: meta.accent }}
                  >
                    {meta.petName}
                  </span>
                </div>
                <p className="text-xs text-[#6E6E73] leading-snug">{meta.tagline}</p>
                <p className="text-xs text-[#1C1C1E] leading-relaxed font-medium">
                  「{meta.sampleQuote}」
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live 3-State 3D Expression Preview Bar */}
      {activePersona ? (
        (() => {
          const meta = CARE_PERSONAS[activePersona];
          const bank = CARE_COPY[activePersona];
          const lineByExpr: Record<CarePetExpr, string> = {
            idle: interpolateCareCopy(
              bank.greetings.morning[quoteIdx % bank.greetings.morning.length],
              { name: displayName, todoHint: '今日有 2 项临期申报', offTime: value.offworkTime }
            ),
            celebrate: interpolateCareCopy(
              bank.actions.tax[quoteIdx % bank.actions.tax.length],
              { name: displayName }
            ),
            overtime: interpolateCareCopy(
              bank.greetings.overtime[quoteIdx % bank.greetings.overtime.length],
              { name: displayName, offTime: value.offworkTime }
            ),
          };
          return (
            <div
              className="rounded-2xl border p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3.5"
              style={{ borderColor: meta.accentBorder, backgroundColor: meta.accentSoft }}
            >
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 shrink-0">
                {EXPR_TABS.map((tab) => {
                  const isActive = previewExpr === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setPreviewExpr(tab.key);
                        playCareChime('poke', value.soundEnabled);
                      }}
                      className="flex flex-col items-center gap-1 p-1.5 rounded-xl border transition-[background-color,border-color,opacity] duration-150 cursor-pointer"
                      style={{
                        backgroundColor: isActive ? '#FFFFFF' : 'transparent',
                        borderColor: isActive ? meta.accent : 'transparent',
                        opacity: isActive ? 1 : 0.72,
                      }}
                    >
                      <Pet3DFigurine
                        persona={activePersona}
                        mood={tab.key}
                        size={56}
                        motionEnabled={value.motionEnabled}
                      />
                      <span
                        className="text-[11px] font-medium"
                        style={{ color: isActive ? meta.accent : '#52525B' }}
                      >
                        {tab.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2 h-[28px]">
                  <span
                    className="text-xs font-semibold truncate min-w-0"
                    style={{ color: meta.accent }}
                    title={`${meta.petName} · 3D 三态预览`}
                  >
                    {meta.petName} · 3D 三态预览
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const order: CarePetExpr[] = ['idle', 'celebrate', 'overtime'];
                      setPreviewExpr(order[(order.indexOf(previewExpr) + 1) % order.length]);
                      setQuoteIdx((n) => n + 1);
                    }}
                    className="h-[28px] px-2.5 rounded-lg border bg-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-85 transition-opacity shrink-0"
                    style={{ borderColor: meta.accentBorder, color: meta.accent }}
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>换一态看看</span>
                  </button>
                </div>
                <p
                  className="text-sm font-medium text-[#1C1C1E] leading-[1.6] h-[4.8em] overflow-hidden line-clamp-3"
                  title={`「${lineByExpr[previewExpr]}」`}
                >
                  「{lineByExpr[previewExpr]}」
                </p>
              </div>
            </div>
          );
        })()
      ) : (
        <div className="rounded-2xl border border-black/[0.08] bg-[#FAFAFC] p-3.5 min-h-[120px] flex items-center gap-3">
          <span className="w-8 h-8 rounded-xl bg-white border border-black/[0.08] flex items-center justify-center shrink-0 text-[#007AFF]">
            <ShieldCheck className="w-4 h-4" />
          </span>
          <div className="text-xs leading-relaxed">
            <div className="font-semibold text-[#1C1C1E]">当前已选：极简静默模式</div>
            <div className="text-[#6E6E73]">
              关闭全部问候、3D 庆祝悬浮与角落手办，保持 100% 原生冷静商务界面。
            </div>
          </div>
        </div>
      )}

      {/* Personal Nickname & Work Schedule */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-medium text-[#6E6E73] mb-1">
            专属称呼（留空默认用姓名）
          </label>
          <input
            type="text"
            maxLength={16}
            value={value.nickname}
            onChange={(e) => onChange({ nickname: e.target.value })}
            placeholder={userName || '例如：林会计'}
            className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm focus:border-[#007AFF] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#6E6E73] mb-1">平时下班时刻</label>
          <input
            type="time"
            value={value.offworkTime}
            onChange={(e) => onChange({ offworkTime: e.target.value || '18:00' })}
            className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm tabular-nums focus:border-[#007AFF] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#6E6E73] mb-1">晚间加班关怀起始</label>
          <input
            type="time"
            value={value.overtimeTime}
            onChange={(e) => onChange({ overtimeTime: e.target.value || '19:30' })}
            className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm tabular-nums focus:border-[#007AFF] focus:outline-none"
          />
        </div>
      </div>

      {showSilentButton && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs text-[#6E6E73]">
          <span>仅对当前登录账号生效，不影响同空间其他同事，也不会写入审计日志。</span>
          <button
            type="button"
            onClick={() => selectStyle(value.style === 'silent' ? 'cute' : 'silent')}
            className="font-medium text-[#52525B] hover:text-[#1C1C1E] underline underline-offset-4 cursor-pointer shrink-0"
          >
            {value.style === 'silent' ? '恢复开启关怀风格' : '暂不需要，保持极简静默'}
          </button>
        </div>
      )}
    </div>
  );
}
