import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Search, X } from 'lucide-react';
import {
  FINANCE_TRACK_CATEGORIES,
  type OccurrenceStatus,
  type TrackCategory,
} from '@cc/core';
import { api, CATEGORY_STYLE, STATUS_STYLE, type OccurrenceItem } from '../api';

interface SearchModalProps {
  workspaceId: string;
  initialOccurrences?: OccurrenceItem[];
  onClose: () => void;
  onSelectResult: (periodKey: string, occId: string) => void;
}

interface SearchHit {
  id: string;
  periodKey: string;
  category: TrackCategory;
  title: string;
  description: string;
  startDate: string;
  deadlineDate: string;
  status: OccurrenceStatus;
  note: string;
  receiptNo: string;
  preparerName: string;
  reviewerName: string;
}

export function SearchModal({
  workspaceId,
  initialOccurrences = [],
  onClose,
  onSelectResult,
}: SearchModalProps) {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<'all' | TrackCategory>('all');
  const [status, setStatus] = useState<'all' | 'open' | 'filed' | 'voided'>('all');
  // Pre-seed frame 1 immediately from already loaded occurrences -> zero layout jump / jank!
  const [results, setResults] = useState<SearchHit[]>(() =>
    initialOccurrences.map((o) => ({
      id: o.id,
      periodKey: o.periodKey,
      category: o.category,
      title: o.title,
      description: o.description,
      startDate: o.startDate,
      deadlineDate: o.deadlineDate,
      status: o.status,
      note: o.note,
      receiptNo: o.receiptNo,
      preparerName: o.preparerName,
      reviewerName: o.reviewerName,
    }))
  );
  const [fetching, setFetching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    const delay = q.trim() === '' ? 0 : 120;
    const timer = window.setTimeout(async () => {
      setFetching(true);
      try {
        const res = await api.searchOccurrences(workspaceId, { q, category, status });
        if (!cancelled) setResults(res.results);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setFetching(false);
      }
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [workspaceId, q, category, status]);

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/30 flex items-start justify-center p-4 pt-[10vh]"
    >
      {/* Solid white surface with zero expensive double backdrop-blur -> instant 60fps open */}
      <div className="w-full max-w-2xl bg-white rounded-2xl border border-black/10 shadow-[0_20px_50px_rgba(0,0,0,0.16)] overflow-hidden">
        {/* Search Input Header */}
        <div className="px-4 py-3 border-b border-black/[0.06] flex items-center gap-3">
          <Search className="w-4 h-4 text-[#52525B] shrink-0" strokeWidth={1.75} />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索事项标题、税种、统计报表、备注、回执号、汇率或月份（如 2027-02）..."
            className="flex-1 min-w-0 h-[32px] bg-transparent text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ('')}
              className="text-sm text-[#52525B] hover:text-[#1C1C1E] cursor-pointer"
            >
              清空
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-[32px] h-[32px] rounded-full hover:bg-[#F2F2F7] flex items-center justify-center text-[#52525B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter Chips */}
        <div className="px-4 py-2.5 bg-[#FAFAFC] border-b border-black/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`h-[28px] px-3 rounded-lg font-medium border inline-flex items-center justify-center transition cursor-pointer ${
                category === 'all'
                  ? 'bg-[#007AFF]/12 text-[#0055B3] border-[#007AFF]/35'
                  : 'bg-white border-black/10 text-[#52525B] hover:text-[#1C1C1E]'
              }`}
            >
              全部类型
            </button>
            {FINANCE_TRACK_CATEGORIES.map((k) => {
              const st = CATEGORY_STYLE[k];
              return (
                <button
                  key={k}
                  type="button"
                  title={st.label}
                  onClick={() => setCategory(k)}
                  className={`h-[28px] px-2.5 rounded-lg font-medium border inline-flex items-center gap-1.5 transition cursor-pointer ${
                    category === k
                      ? 'bg-[#007AFF]/12 text-[#0055B3] border-[#007AFF]/35'
                      : 'bg-white border-black/10 text-[#52525B] hover:text-[#1C1C1E]'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${st.dot}`} />
                  {st.short}
                </button>
              );
            })}
            <span className="w-px h-4 bg-black/12 mx-0.5" aria-hidden="true" />
            <button
              type="button"
              title={CATEGORY_STYLE.note.label}
              onClick={() => setCategory('note')}
              className={`h-[28px] px-2.5 rounded-lg font-medium border inline-flex items-center gap-1.5 transition cursor-pointer ${
                category === 'note'
                  ? 'bg-[#34C759]/12 text-[#1D7A36] border-[#34C759]/35'
                  : 'bg-white border-black/10 text-[#52525B] hover:text-[#1C1C1E]'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${CATEGORY_STYLE.note.dot}`} />
              {CATEGORY_STYLE.note.short}
            </button>
          </div>

          <div className="inline-flex items-center h-[28px] rounded-lg bg-[#E5E5EA]/75 p-[2px] box-border">
            {(
              [
                ['all', '全部'],
                ['open', '未归档'],
                ['filed', '已归档'],
                ['voided', '已作废'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatus(k)}
                className={`h-[24px] px-2.5 rounded-md font-medium inline-flex items-center justify-center transition cursor-pointer ${
                  status === k ? 'bg-white text-[#1C1C1E] shadow-xs' : 'text-[#52525B]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Results List */}
        <div className="max-h-[52vh] overflow-y-auto divide-y divide-black/[0.06]">
          {results.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#52525B]">
              {fetching ? '检索中...' : '未找到匹配的日历事件，可尝试切换关键词或清空筛选条件'}
            </div>
          ) : (
            results.map((hit) => {
              const cat = CATEGORY_STYLE[hit.category];
              const st = STATUS_STYLE[hit.status];
              return (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => {
                    onSelectResult(hit.periodKey, hit.id);
                    onClose();
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-[#F2F2F7]/70 transition flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${cat.pill}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${cat.dot}`} />
                        {cat.short}
                      </span>
                      <span className="text-sm font-medium text-[#1C1C1E] truncate">
                        {hit.title}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#52525B] tabular-nums">
                      <span>
                        {hit.startDate === hit.deadlineDate
                          ? hit.deadlineDate
                          : `${hit.startDate} 至 ${hit.deadlineDate}`}
                      </span>
                      {hit.receiptNo && <span>回执：{hit.receiptNo}</span>}
                      {hit.note && <span className="truncate max-w-xs">{hit.note}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${st.pill}`}
                    >
                      {st.label}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#AEAEB2]" />
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 bg-[#FAFAFC] border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs text-[#52525B]">
          <span>
            共命中 {results.length} 条记录{fetching ? '（同步中...）' : ''}（支持跨 2026 / 2027 全年检索）
          </span>
          <span className="hidden sm:inline">点击条目跳转月份并打开详情 · Esc 关闭</span>
        </div>
      </div>
    </div>
  );
}
