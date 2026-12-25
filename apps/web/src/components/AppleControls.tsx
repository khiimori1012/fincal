import { Check } from 'lucide-react';

interface AppleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}

/**
 * Authentic Apple iOS toggle switch (38x22px, #34C759 green active, smooth thumb slide).
 */
export function AppleSwitch({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
}: AppleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
      className={`relative inline-flex items-center w-10 h-6 rounded-full p-0.5 shrink-0 transition-colors duration-200 focus:outline-none ${
        checked ? 'bg-[#34C759]' : 'bg-[#D1D1D6]'
      } ${disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span
        className={`inline-block w-5 h-5 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.22)] transition-transform duration-200 ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

interface AppleCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}

/**
 * Authentic Apple iOS circular check control (20x20px, #007AFF active with crisp SVG check).
 */
export function AppleCheckbox({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
}: AppleCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
      className={`inline-flex items-center justify-center w-5 h-5 rounded-full border-[1.5px] shrink-0 transition-colors duration-150 focus:outline-none ${
        checked
          ? 'bg-[#007AFF] border-[#007AFF] text-white'
          : 'bg-white border-[#C7C7CC] hover:border-[#8E8E93] text-transparent'
      } ${disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <Check className="w-3 h-3" strokeWidth={2.75} />
    </button>
  );
}
