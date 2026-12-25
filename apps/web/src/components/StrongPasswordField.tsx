import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Eye, EyeOff, KeyRound } from 'lucide-react';
import {
  generateStrongPassword,
  PASSWORD_MAX_LENGTH,
  validateStrongPassword,
} from '@cc/core';

interface StrongPasswordFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  autoComplete?: string;
  size?: 'md' | 'sm';
  allowGenerate?: boolean;
  onGenerated?: (pwd: string) => void;
  showChecklist?: boolean;
  hideChecklistWhenEmpty?: boolean;
}

const STRENGTH_META = {
  empty: { label: '待设置', textColor: 'text-[#8E8E93]', barColor: 'bg-black/[0.08]' },
  weak: { label: '弱', textColor: 'text-[#C41E15]', barColor: 'bg-[#FF3B30]' },
  medium: { label: '中', textColor: 'text-[#A85500]', barColor: 'bg-[#FF9500]' },
  strong: { label: '强', textColor: 'text-[#1D7A36]', barColor: 'bg-[#248A3D]' },
} as const;

export function StrongPasswordField({
  label,
  value,
  onChange,
  placeholder = '8–64 位，须含大小写字母、数字和特殊字符',
  required = false,
  disabled = false,
  autoComplete = 'new-password',
  size = 'md',
  allowGenerate = true,
  onGenerated,
  showChecklist = true,
  hideChecklistWhenEmpty = false,
}: StrongPasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const [generatedNote, setGeneratedNote] = useState('');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const result = validateStrongPassword(value);
  const strength = STRENGTH_META[result.level];
  const shouldRenderChecklist = showChecklist && (!hideChecklistWhenEmpty || value.length > 0);

  async function handleGenerate() {
    const pwd = generateStrongPassword(14);
    onChange(pwd);
    onGenerated?.(pwd);
    setVisible(true);
    let note = '已生成强密码';
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(pwd);
        note = '已生成并复制';
      }
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts
    }
    setGeneratedNote(note);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setGeneratedNote('');
      timerRef.current = null;
    }, 2400);
  }

  const heightCls = size === 'sm' ? 'h-[36px] rounded-[10px]' : 'h-[40px] rounded-[10px]';
  const rules = [
    { key: 'len', ok: result.checks.minLength && result.checks.maxLength, text: '8–64 位' },
    { key: 'upper', ok: result.checks.hasUpper, text: '大写字母 A-Z' },
    { key: 'lower', ok: result.checks.hasLower, text: '小写字母 a-z' },
    { key: 'num', ok: result.checks.hasNumber, text: '数字 0-9' },
    { key: 'special', ok: result.checks.hasSpecial, text: '特殊字符 !@#$' },
  ];

  return (
    <div>
      {(label || allowGenerate) && (
        <div className="flex items-center justify-between gap-2 min-h-[18px] mb-1">
          {label ? (
            <label className="text-xs font-medium text-[#6E6E73] leading-[18px]">{label}</label>
          ) : (
            <span />
          )}
          {allowGenerate && !disabled && (
            <button
              type="button"
              onClick={handleGenerate}
              className="inline-flex items-center gap-1 text-xs font-medium leading-[18px] text-[#007AFF] hover:text-[#0055B3] transition cursor-pointer"
            >
              <KeyRound className="w-3 h-3 shrink-0" />
              {generatedNote || '一键生成强密码'}
            </button>
          )}
        </div>
      )}

      <div className="relative">
        <input
          type={visible ? 'text' : 'password'}
          required={required}
          disabled={disabled}
          maxLength={PASSWORD_MAX_LENGTH}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full ${heightCls} border border-black/12 bg-white pl-3 pr-10 text-sm focus:border-[#007AFF] focus:outline-none disabled:bg-[#F2F2F7]`}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? '隐藏密码' : '显示密码'}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#8E8E93] hover:text-[#1C1C1E] transition cursor-pointer disabled:opacity-40"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>

      {shouldRenderChecklist && (
        <div className="mt-2 rounded-xl border border-black/[0.06] bg-[#FAFAFC] px-3 py-2.5 space-y-2">
          <div className="flex items-center gap-2.5">
            <div className="grid grid-cols-4 gap-1.5 flex-1">
              {[1, 2, 3, 4].map((seg) => (
                <div
                  key={seg}
                  className={`h-1.5 rounded-full transition-colors ${
                    result.score >= seg ? strength.barColor : 'bg-black/[0.08]'
                  }`}
                />
              ))}
            </div>
            <span className={`text-xs font-medium shrink-0 ${strength.textColor}`}>
              强度：{strength.label}
            </span>
          </div>

          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {rules.map((r) => (
              <span
                key={r.key}
                className={`inline-flex items-center gap-1 transition-colors ${
                  r.ok ? 'text-[#1D7A36] font-medium' : 'text-[#6E6E73]'
                }`}
              >
                {r.ok ? (
                  <Check className="w-3.5 h-3.5 shrink-0 text-[#248A3D]" strokeWidth={2.25} />
                ) : (
                  <span className="w-3.5 h-3.5 inline-flex items-center justify-center shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#AEAEB2]" />
                  </span>
                )}
                {r.text}
              </span>
            ))}
            {!result.checks.noWhitespace && (
              <span className="inline-flex items-center gap-1 text-[#C41E15] font-medium">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                不能包含空格
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
