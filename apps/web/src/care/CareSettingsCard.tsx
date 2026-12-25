import { HeartHandshake, Play } from 'lucide-react';
import { AppleSwitch } from '../components/AppleControls';
import { CARE_PERSONAS, CARE_PERSONA_ORDER } from './careCopy';
import { useCarePreferences } from './careStore';
import { Pet3DFigurine } from './Pet3DFigurine';
import type { CareGreetingSlot, CarePreferences, CareStyleId } from './types';

export type CarePreviewScenario =
  | { type: 'greeting'; slot: CareGreetingSlot }
  | { type: 'celebrate' }
  | { type: 'trophy' };

interface CareSettingsCardProps {
  userId: string;
  userName: string;
  onNotify?: (msg: string) => void;
  onPreviewScenario?: (scenario: CarePreviewScenario) => void;
}

export function CareSettingsCard({
  userId,
  userName,
  onNotify,
  onPreviewScenario,
}: CareSettingsCardProps) {
  const { prefs, updatePrefs } = useCarePreferences(userId);
  const isSilent = prefs.style === 'silent';

  function applyPatch(patch: Partial<CarePreferences>, toastText?: string) {
    updatePrefs({ ...patch, hasChosenStyle: true });
    if (toastText) onNotify?.(toastText);
  }

  function handleSelectStyle(style: CareStyleId) {
    const label = style === 'silent' ? '极简静默模式' : `${CARE_PERSONAS[style].name}（${CARE_PERSONAS[style].petName}）`;
    applyPatch({ style, bannerCollapsed: false, cornerCollapsed: false }, `已切换关怀风格：${label}`);
  }

  return (
    <div className="ios-card p-4 sm:p-5 flex flex-col gap-3.5 h-full">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <HeartHandshake className="w-4 h-4 text-[#007AFF] shrink-0" strokeWidth={1.75} />
          <h2 className="text-base font-semibold text-[#1C1C1E]">暖心关怀与 3D 小搭档</h2>
          <span className="text-xs text-[#8E8E93]">仅当前账号生效</span>
        </div>
      </div>

      {/* 5-Way Style Selector — Apple Segmented Control */}
      <div className="rounded-xl bg-[#F2F2F7] p-1 grid grid-cols-2 sm:grid-cols-5 gap-1">
        {CARE_PERSONA_ORDER.map((id) => {
          const meta = CARE_PERSONAS[id];
          const selected = prefs.style === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectStyle(id)}
              className={`rounded-lg px-2 py-2 flex flex-col items-center gap-1 transition cursor-pointer text-center ${
                selected
                  ? 'bg-white shadow-xs ring-1 ring-black/[0.06]'
                  : 'bg-transparent hover:bg-white/60'
              }`}
            >
              <Pet3DFigurine
                persona={id}
                mood={selected ? 'celebrate' : 'idle'}
                size={40}
                motionEnabled={false}
              />
              <div className="leading-tight">
                <div
                  className="text-xs font-semibold"
                  style={{ color: selected ? meta.accent : '#1C1C1E' }}
                >
                  {meta.name}
                </div>
                <div className="text-[11px] text-[#6E6E73]">{meta.shortPetName}</div>
              </div>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => handleSelectStyle('silent')}
          className={`rounded-lg px-2 py-2 flex flex-col items-center justify-center gap-1 transition cursor-pointer text-center ${
            isSilent
              ? 'bg-white shadow-xs ring-1 ring-black/[0.06]'
              : 'bg-transparent hover:bg-white/60'
          }`}
        >
          <span className="w-[40px] h-[40px] rounded-full bg-[#E5E5EA]/70 text-[#52525B] flex items-center justify-center text-xs font-semibold">
            静默
          </span>
          <div className="leading-tight">
            <div className={`text-xs font-semibold ${isSilent ? 'text-[#007AFF]' : 'text-[#1C1C1E]'}`}>
              极简静默
            </div>
            <div className="text-[11px] text-[#6E6E73]">关闭关怀</div>
          </div>
        </button>
      </div>

      {!isSilent && (
        <>
          {/* Intensity + Nickname + Schedule */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">专属称呼</label>
              <input
                type="text"
                maxLength={16}
                value={prefs.nickname}
                onChange={(e) => applyPatch({ nickname: e.target.value })}
                placeholder={userName || '默认姓名'}
                className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm focus:border-[#007AFF] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">平时下班时刻</label>
              <input
                type="time"
                value={prefs.offworkTime}
                onChange={(e) => applyPatch({ offworkTime: e.target.value || '18:00' })}
                className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm tabular-nums focus:border-[#007AFF] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">加班关怀起始</label>
              <input
                type="time"
                value={prefs.overtimeTime}
                onChange={(e) => applyPatch({ overtimeTime: e.target.value || '19:30' })}
                className="w-full h-[36px] rounded-[10px] border border-black/12 bg-white px-3 text-sm tabular-nums focus:border-[#007AFF] focus:outline-none"
              />
            </div>
          </div>

          {/* Switches — Flat Hairline Group */}
          <div className="divide-y divide-black/[0.06] rounded-xl border border-black/[0.08] bg-white overflow-hidden text-xs">
            <div className="px-3.5 py-2 flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-[#1C1C1E]">完整 3D 桌宠模式</div>
                <div className="text-[#6E6E73]">关闭后切为「轻量文字」，仅保留温和问候与简洁文字浮层</div>
              </div>
              <AppleSwitch
                checked={prefs.intensity === 'full'}
                onChange={(checked) => applyPatch({ intensity: checked ? 'full' : 'light' })}
                ariaLabel="切换完整 3D 桌宠模式"
              />
            </div>

            <div className="px-3.5 py-2 flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-[#1C1C1E]">轻量矢量粒子与弹跳动效</div>
                <div className="text-[#6E6E73]">均为有限次播放并自动释放 DOM，待机零 CPU 占用</div>
              </div>
              <AppleSwitch
                checked={prefs.motionEnabled}
                onChange={(checked) => applyPatch({ motionEnabled: checked })}
                ariaLabel="开关轻动效"
              />
            </div>

            <div className="px-3.5 py-2 flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-[#1C1C1E]">轻柔提示音效（默认静音）</div>
                <div className="text-[#6E6E73]">仅完成归档或戳一戳时播放极轻风铃音，办公室建议保持关闭</div>
              </div>
              <AppleSwitch
                checked={prefs.soundEnabled}
                onChange={(checked) => applyPatch({ soundEnabled: checked })}
                ariaLabel="开关轻柔提示音"
              />
            </div>
          </div>

          {/* 5 One-Click Live Preview Triggers */}
          {onPreviewScenario && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 mt-auto">
              <span className="text-xs text-[#6E6E73] mr-1">试看效果：</span>
              <button
                type="button"
                onClick={() => onPreviewScenario({ type: 'greeting', slot: 'morning' })}
                className="btn-sm btn-secondary"
              >
                <Play className="w-3 h-3 shrink-0" />
                早安
              </button>
              <button
                type="button"
                onClick={() => onPreviewScenario({ type: 'celebrate' })}
                className="btn-sm btn-secondary"
              >
                <Play className="w-3 h-3 shrink-0" />
                完成辛苦了
              </button>
              <button
                type="button"
                onClick={() => onPreviewScenario({ type: 'greeting', slot: 'offwork' })}
                className="btn-sm btn-secondary"
              >
                <Play className="w-3 h-3 shrink-0" />
                下班
              </button>
              <button
                type="button"
                onClick={() => onPreviewScenario({ type: 'greeting', slot: 'overtime' })}
                className="btn-sm btn-secondary"
              >
                <Play className="w-3 h-3 shrink-0" />
                加班
              </button>
              <button
                type="button"
                onClick={() => onPreviewScenario({ type: 'trophy' })}
                className="btn-sm btn-secondary"
              >
                <Play className="w-3 h-3 shrink-0" />
                月度通关
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
