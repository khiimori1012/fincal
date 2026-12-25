import { useEffect, useRef, useState } from 'react';
import { ExternalLink, HelpCircle, X } from 'lucide-react';

export interface HelpLink {
  label: string;
  href: string;
}

interface HelpPopoverProps {
  title: string;
  steps: string[];
  links?: HelpLink[];
  note?: string;
}

export function HelpPopover({ title, steps, links, note }: HelpPopoverProps) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    function onDocClick(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDocClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDocClick);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="relative inline-flex items-center">
      <button
        type="button"
        title={`查看「${title}」配置指引`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#8E8E93] hover:text-[#007AFF] hover:bg-[#007AFF]/10 transition cursor-pointer"
      >
        <HelpCircle className="w-4 h-4" strokeWidth={1.75} />
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/25"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-black/10 shadow-xl overflow-hidden text-left">
            <div className="px-4 py-3 border-b border-black/[0.06] flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#1C1C1E]">{title}</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-[32px] h-[32px] rounded-full hover:bg-[#F2F2F7] flex items-center justify-center text-[#6E6E73] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-sm text-[#3A3A3C] leading-relaxed">
              <ol className="list-decimal pl-4 space-y-1.5">
                {steps.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ol>
              {note && (
                <div className="rounded-xl bg-[#F2F2F7] px-3 py-2 text-[#6E6E73]">{note}</div>
              )}
              {links && links.length > 0 && (
                <div className="pt-2 border-t border-black/[0.06] flex flex-wrap gap-2">
                  {links.map((lk) => (
                    <a
                      key={lk.href}
                      href={lk.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-sm btn-secondary text-[#007AFF]"
                    >
                      <span>{lk.label}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
