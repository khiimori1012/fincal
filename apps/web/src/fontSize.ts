export type FontSizePreset = 'compact' | 'standard' | 'comfortable' | 'large' | 'xlarge';

export interface FontSizeOption {
  key: FontSizePreset;
  label: string;
  shortLabel: string;
  percent: number;
  description: string;
  metrics: {
    bodyPx: string;
    auxPx: string;
    btnPx: string;
  };
}

export const FONT_SIZE_STORAGE_KEY = 'cc_font_size_preset_v1';
export const DEFAULT_FONT_SIZE_PRESET: FontSizePreset = 'standard';
export const FONT_SIZE_CHANGE_EVENT = 'cc:font-size-change';

export const FONT_SIZE_OPTIONS: readonly FontSizeOption[] = [
  {
    key: 'compact',
    label: '紧凑',
    shortLabel: '紧',
    percent: 92,
    description: '单屏信息更紧凑，适合高密度排期浏览',
    metrics: { bodyPx: '11.5px', auxPx: '10px', btnPx: '13px' },
  },
  {
    key: 'standard',
    label: '标准',
    shortLabel: '标',
    percent: 100,
    description: '系统默认比例，兼顾清晰度与排版密度',
    metrics: { bodyPx: '12.3px', auxPx: '10.5px', btnPx: '14px' },
  },
  {
    key: 'comfortable',
    label: '舒适',
    shortLabel: '适',
    percent: 108,
    description: '温和放大正文与日期数字，久看更轻松',
    metrics: { bodyPx: '13.3px', auxPx: '11.5px', btnPx: '14px' },
  },
  {
    key: 'large',
    label: '大号',
    shortLabel: '大',
    percent: 116,
    description: '清晰大字模式，适合高分屏与财务核对',
    metrics: { bodyPx: '14.3px', auxPx: '12.5px', btnPx: '14.5px' },
  },
  {
    key: 'xlarge',
    label: '超大',
    shortLabel: '特',
    percent: 124,
    description: '护眼上限档位，字号醒目且不破坏布局',
    metrics: { bodyPx: '15.3px', auxPx: '13px', btnPx: '15px' },
  },
] as const;

const VALID_PRESETS = new Set<string>(FONT_SIZE_OPTIONS.map((o) => o.key));

export function isValidFontSizePreset(value: unknown): value is FontSizePreset {
  return typeof value === 'string' && VALID_PRESETS.has(value);
}

export function getFontSizeOption(preset: FontSizePreset): FontSizeOption {
  return FONT_SIZE_OPTIONS.find((o) => o.key === preset) ?? FONT_SIZE_OPTIONS[1];
}

export function getFontSizeIndex(preset: FontSizePreset): number {
  const idx = FONT_SIZE_OPTIONS.findIndex((o) => o.key === preset);
  return idx >= 0 ? idx : 1;
}

export function getPresetByIndex(index: number): FontSizePreset {
  const clamped = Math.max(0, Math.min(FONT_SIZE_OPTIONS.length - 1, Math.round(index)));
  return FONT_SIZE_OPTIONS[clamped].key;
}

export function loadSavedFontSize(): FontSizePreset {
  try {
    const raw = window.localStorage.getItem(FONT_SIZE_STORAGE_KEY);
    if (isValidFontSizePreset(raw)) return raw;
  } catch {
    // ignore storage access issues
  }
  return DEFAULT_FONT_SIZE_PRESET;
}

export function applyFontSizeToDocument(preset: FontSizePreset): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-font-size', preset);
}

export function setFontSizePreset(preset: FontSizePreset): void {
  applyFontSizeToDocument(preset);
  try {
    window.localStorage.setItem(FONT_SIZE_STORAGE_KEY, preset);
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<FontSizePreset>(FONT_SIZE_CHANGE_EVENT, { detail: preset }));
  }
}

export function initFontSize(): FontSizePreset {
  const saved = loadSavedFontSize();
  applyFontSizeToDocument(saved);
  return saved;
}
