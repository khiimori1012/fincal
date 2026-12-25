import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface AppleSelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface AppleSelectProps {
  value: string;
  options: AppleSelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  size?: 'md' | 'sm';
  className?: string;
  placeholder?: string;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
  ready: boolean;
}

/**
 * Apple iOS / macOS styled custom dropdown select.
 * Replaces jarring native browser <select> popups with centered typography,
 * consistent 36px height, portaled rounded menu (avoids overflow clipping and
 * narrow-trigger label truncation), checkmark, and backdrop/Escape dismiss.
 */
export function AppleSelect({
  value,
  options,
  onChange,
  disabled = false,
  size = 'md',
  className = '',
  placeholder = '请选择',
}: AppleSelectProps) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;

    const rect = btn.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 8;
    const gap = 6;

    if (rect.bottom < 0 || rect.top > viewportH || rect.right < 0 || rect.left > viewportW) {
      setOpen(false);
      return;
    }

    const maxAllowedHeight = 256;
    const spaceBelow = viewportH - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const menuEl = menuRef.current;
    const naturalHeight = menuEl
      ? Math.min(menuEl.scrollHeight + 2, maxAllowedHeight)
      : maxAllowedHeight;

    const openUpward = spaceBelow < naturalHeight && spaceAbove > spaceBelow;
    const availableHeight = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(96, Math.min(maxAllowedHeight, availableHeight));

    const maxViewportWidth = Math.max(160, viewportW - margin * 2);
    const maxWidth = Math.min(maxViewportWidth, Math.max(rect.width, 440));
    const measuredWidth = menuEl ? Math.min(menuEl.offsetWidth, maxWidth) : rect.width;
    const effectiveWidth = Math.max(rect.width, measuredWidth);
    const left = Math.max(margin, Math.min(rect.left, viewportW - margin - effectiveWidth));

    setMenuPos({
      top: openUpward ? undefined : rect.bottom + gap,
      bottom: openUpward ? viewportH - rect.top + gap : undefined,
      left,
      minWidth: rect.width,
      maxWidth,
      maxHeight,
      ready: true,
    });
  }, []);

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }

    updatePosition();

    const onScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, options.length, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDocDown);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onDocDown);
    };
  }, [open]);

  const active = options.find((o) => o.value === value);

  const menuNode =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            role="listbox"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: menuPos?.top,
              bottom: menuPos?.bottom,
              left: menuPos?.left ?? 0,
              minWidth: menuPos?.minWidth,
              maxWidth: menuPos?.maxWidth ?? 'min(440px, calc(100vw - 16px))',
              maxHeight: menuPos?.maxHeight ?? 256,
              width: 'max-content',
              visibility: menuPos?.ready ? 'visible' : 'hidden',
            }}
            className="z-[80] bg-white/95 backdrop-blur-xl rounded-xl border border-black/10 shadow-[0_12px_32px_rgba(0,0,0,0.12)] p-1 overflow-y-auto cc-slim-scroll"
          >
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full rounded-lg px-2.5 py-2 text-left text-sm flex items-center justify-between gap-2 transition cursor-pointer ${
                    selected
                      ? 'bg-[#007AFF]/10 text-[#0055B3] font-medium'
                      : 'text-[#1C1C1E] hover:bg-[#F2F2F7]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate leading-snug">{opt.label}</div>
                    {opt.sublabel && (
                      <div className="text-xs text-[#8E8E93] truncate mt-0.5">{opt.sublabel}</div>
                    )}
                  </div>
                  <span className="w-4 h-4 shrink-0 flex items-center justify-center">
                    {selected && <Check className="w-4 h-4 text-[#007AFF]" strokeWidth={2} />}
                  </span>
                </button>
              );
            })}
          </div>,
          document.body
        )
      : null;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`w-full ${size === 'sm' ? 'h-[32px] rounded-[8px]' : 'h-[36px] rounded-[10px]'} border px-3 text-sm leading-none flex items-center justify-between gap-2 transition box-border ${
          disabled
            ? 'bg-[#F2F2F7] border-black/10 text-[#8E8E93] cursor-not-allowed'
            : open
              ? 'bg-white border-[#007AFF] ring-2 ring-[#007AFF]/15 text-[#1C1C1E] cursor-pointer'
              : 'bg-white border-black/12 hover:border-black/20 text-[#1C1C1E] cursor-pointer'
        }`}
      >
        <span className="truncate text-left min-w-0">{active ? active.label : placeholder}</span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-[#8E8E93] transition-transform duration-150 ${
            open ? 'rotate-180 text-[#007AFF]' : ''
          }`}
          strokeWidth={1.75}
        />
      </button>

      {menuNode}
    </div>
  );
}
