import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { TrackCategory, WorkspaceRole } from '@cc/core';
import {
  api,
  CATEGORY_STYLE,
  getAuditActionMeta,
  ROLE_LABELS,
  STATUS_STYLE,
  type WorkspaceAuditLogItem,
} from '../api';

interface AuditLogViewProps {
  workspaceId: string;
  workspaceName: string;
  onBackHome: () => void;
  onOpenOccurrence: (periodKey: string, occId: string) => void;
  onOpenExport: () => void;
}

type AuditScope = 'all' | 'sensitive' | 'workflow' | 'item' | 'config';

const SCOPE_OPTIONS: Array<{ key: AuditScope; label: string }> = [
  { key: 'all', label: '全部记录' },
  { key: 'sensitive', label: '敏感操作（删·作废·重开）' },
  { key: 'workflow', label: '复核与归档流转' },
  { key: 'item', label: '事项增改删与汇率' },
  { key: 'config', label: '规则与空间配置' },
];

const SNAPSHOT_FIELD_LABELS: Record<string, string> = {
  title: '事项标题',
  category: '事项类型',
  periodKey: '归属期间',
  status: '原状态',
  startDate: '窗口开始',
  deadlineDate: '法定截止日',
  receiptNo: '申报回执号',
  preparerCheckedAt: '经办核对时间',
  reviewerApprovedAt: '复核确认时间',
  filedAt: '实际归档时间',
  note: '事项备注',
  fxRates: '汇率快照',
  reason: '操作原因',
  nextStatus: '目标状态',
  applySummary: '变更结果',
  regionName: '城市规则包',
  generatedCount: '生成事项数',
};

function safeParseObj(raw: string): Record<string, unknown> {
  if (!raw || raw === '{}') return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function formatSnapshotValue(key: string, val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (key === 'status' && typeof val === 'string') {
    return STATUS_STYLE[val as keyof typeof STATUS_STYLE]?.label ?? val;
  }
  if (key === 'category' && typeof val === 'string') {
    return CATEGORY_STYLE[val as TrackCategory]?.label ?? val;
  }
  if (typeof val === 'boolean') return val ? '是' : '否';
  if (typeof val === 'object') {
    try {
      return JSON.stringify(val);
    } catch {
      return String(val);
    }
  }
  return String(val);
}

function extractReadableEntries(rawJson: string): Array<{ label: string; value: string }> {
  const obj = safeParseObj(rawJson);
  const preferredOrder = [
    'title',
    'category',
    'periodKey',
    'status',
    'startDate',
    'deadlineDate',
    'receiptNo',
    'preparerCheckedAt',
    'reviewerApprovedAt',
    'filedAt',
    'note',
    'fxRates',
    'reason',
    'applySummary',
  ];
  const seen = new Set<string>();
  const rows: Array<{ label: string; value: string }> = [];

  for (const key of preferredOrder) {
    if (key in obj) {
      seen.add(key);
      const formatted = formatSnapshotValue(key, obj[key]);
      if (formatted) {
        rows.push({ label: SNAPSHOT_FIELD_LABELS[key] ?? key, value: formatted });
      }
    }
  }

  for (const [key, val] of Object.entries(obj)) {
    if (seen.has(key)) continue;
    if (
      key === 'id' ||
      key === 'itemId' ||
      key === 'ruleCode' ||
      key === 'preparerId' ||
      key === 'reviewerId' ||
      key === 'filedById' ||
      key === 'createdAt' ||
      key === 'updatedAt' ||
      key === 'deleted' ||
      key === 'requireDualReview' ||
      key === 'isRolloverExtended'
    ) {
      continue;
    }
    const formatted = formatSnapshotValue(key, val);
    if (formatted) {
      rows.push({ label: SNAPSHOT_FIELD_LABELS[key] ?? key, value: formatted });
    }
  }
  return rows;
}

export function AuditLogView({
  workspaceId,
  workspaceName,
  onBackHome,
  onOpenOccurrence,
  onOpenExport,
}: AuditLogViewProps) {
  const [scope, setScope] = useState<AuditScope>('all');
  const [year, setYear] = useState<'all' | '2026' | '2027'>('all');
  const [q, setQ] = useState('');
  const [logs, setLogs] = useState<WorkspaceAuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [sensitiveCount, setSensitiveCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const fetchLogs = useCallback(
    async (offset: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError('');
      try {
        const res = await api.getWorkspaceAuditLogs(workspaceId, {
          scope,
          year,
          q,
          limit: 40,
          offset,
        });
        setLogs((prev) => (append ? [...prev, ...res.logs] : res.logs));
        setTotal(res.total);
        setSensitiveCount(res.sensitiveCount);
        setHasMore(res.hasMore);
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载审计日志失败');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [workspaceId, scope, year, q]
  );

  useEffect(() => {
    const delay = q.trim() ? 180 : 0;
    const timer = window.setTimeout(() => {
      fetchLogs(0, false);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [fetchLogs, q]);

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-4">
      {/* Flat Borderless Page Header (Matches Settings & Todo Views) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackHome}
            className="btn-md btn-secondary shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            返回月历
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base font-semibold text-[#1C1C1E] truncate">
                空间不可篡改审计日志
              </h1>
              <span className="text-xs text-[#6E6E73] truncate">{workspaceName}</span>
            </div>
            <p className="text-sm text-[#52525B] mt-0.5">
              只追加、不可删改；物理删除或作废均永久保留完整字段前后快照与操作留痕
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => fetchLogs(0, false)}
            disabled={loading}
            className="btn-md btn-secondary"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </button>
          <button
            type="button"
            onClick={onOpenExport}
            className="btn-md btn-primary"
          >
            <Download className="w-4 h-4 shrink-0" />
            导出审计台账
          </button>
        </div>
      </div>

      {/* Unified Flat Hairline KPI Strip */}
      <div className="ios-card overflow-hidden grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-black/[0.06]">
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-[#52525B]">当前筛选命中记录</div>
            <div className="text-lg font-bold text-[#1C1C1E] tabular-nums mt-0.5">{total} 条</div>
          </div>
          <ShieldCheck className="w-5 h-5 text-[#007AFF] shrink-0" strokeWidth={1.75} />
        </div>

        <button
          type="button"
          onClick={() => setScope(scope === 'sensitive' ? 'all' : 'sensitive')}
          className={`px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
            scope === 'sensitive' ? 'bg-[#FF3B30]/[0.05]' : 'hover:bg-[#FAFAFC]'
          }`}
        >
          <div>
            <div className="text-xs text-[#52525B]">敏感操作留痕（删除 / 作废 / 重开）</div>
            <div
              className={`text-lg font-bold tabular-nums mt-0.5 ${
                sensitiveCount > 0 ? 'text-[#C41E15]' : 'text-[#1D7A36]'
              }`}
            >
              {sensitiveCount} 条
            </div>
          </div>
          <ShieldAlert
            className={`w-5 h-5 shrink-0 ${
              sensitiveCount > 0 ? 'text-[#D70015]' : 'text-[#1D7A36]'
            }`}
            strokeWidth={1.75}
          />
        </button>

        <div className="px-4 py-3 flex flex-col justify-center">
          <div className="text-xs text-[#52525B]">内控留痕护栏状态</div>
          <div className="text-sm font-medium text-[#1D7A36] mt-0.5 truncate">
            已归档事项禁止物理删除 · 删改留整行快照
          </div>
        </div>
      </div>

      {/* Unified Filter Toolbar + Audit Timeline List */}
      <div className="ios-card overflow-hidden">
        <div className="px-4 py-3 border-b border-black/[0.06] bg-[#FAFAFC]/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {SCOPE_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setScope(opt.key)}
                  className={`h-[28px] px-2.5 rounded-lg text-xs font-medium border inline-flex items-center justify-center transition cursor-pointer ${
                    scope === opt.key
                      ? opt.key === 'sensitive'
                        ? 'bg-[#FF3B30]/10 text-[#C41E15] border-[#FF3B30]/35'
                        : 'bg-[#007AFF]/12 text-[#0055B3] border-[#007AFF]/35'
                      : 'bg-white border-black/10 text-[#52525B] hover:text-[#1C1C1E]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative w-full sm:w-64 max-w-full">
                <Search className="w-3.5 h-3.5 text-[#8E8E93] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="搜索操作人、事项、回执号或原因..."
                  className="w-full h-[28px] pl-8 pr-2.5 rounded-lg border border-black/12 bg-white text-xs focus:border-[#007AFF] focus:outline-none"
                />
              </div>

              <div className="inline-flex items-center h-[28px] rounded-lg bg-[#E5E5EA]/75 p-[2px] text-xs font-medium box-border">
                {(
                  [
                    ['all', '全部'],
                    ['2026', '2026'],
                    ['2027', '2027'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setYear(k)}
                    className={`h-[24px] px-2.5 rounded-md tabular-nums inline-flex items-center justify-center transition cursor-pointer ${
                      year === k ? 'bg-white text-[#1C1C1E] shadow-xs font-semibold' : 'text-[#52525B]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {error && (
          <div className="px-4 py-3 text-sm text-[#C41E15] bg-[#FF3B30]/10 border-b border-[#FF3B30]/20">
            {error}
          </div>
        )}

        {loading && logs.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#6E6E73]">正在加载审计日志...</div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#6E6E73]">
            当前筛选条件下暂无审计记录。
          </div>
        ) : (
          <div className="divide-y divide-black/[0.06]">
            {logs.map((log) => {
              const meta = getAuditActionMeta(log.action);
              const roleLabel = ROLE_LABELS[log.actorRole as WorkspaceRole] ?? log.actorRole;
              const catMeta = log.occurrenceCategory
                ? CATEGORY_STYLE[log.occurrenceCategory as TrackCategory]
                : null;
              const beforeEntries = extractReadableEntries(log.beforeJson);
              const afterEntries = extractReadableEntries(log.afterJson);
              const hasSnapshot = beforeEntries.length > 0 || afterEntries.length > 0;
              const isExpanded = expandedIds.has(log.id);
              const isDeletedOcc = Boolean(log.occurrenceId) && !log.occurrenceExists;

              return (
                <div
                  key={log.id}
                  className={`px-4 py-2.5 space-y-1.5 transition-colors ${
                    meta.sensitive ? 'bg-[#FF3B30]/[0.02]' : 'bg-white hover:bg-[#FAFAFC]/70'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-semibold ${meta.pill}`}
                      >
                        {meta.label}
                      </span>
                      <span className="text-sm font-medium text-[#1C1C1E]">
                        {log.actorName}
                        <span className="ml-1 font-normal text-xs text-[#6E6E73]">
                          ({roleLabel})
                        </span>
                      </span>
                      {catMeta && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${catMeta.pill}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${catMeta.dot}`} />
                          {catMeta.short}
                        </span>
                      )}
                      {log.occurrenceTitle && (
                        <span className="text-sm text-[#1C1C1E] font-medium truncate max-w-full sm:max-w-md">
                          「{log.occurrenceTitle}」
                        </span>
                      )}
                      {isDeletedOcc && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-[#FF3B30]/10 text-[#C41E15]">
                          <Trash2 className="w-3 h-3" />
                          原事项已物理删除
                        </span>
                      )}
                      {log.occurrenceExists && log.occurrenceStatus === 'voided' && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-black/[0.06] text-[#71717A] line-through">
                          已作废
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {log.occurrenceExists && log.occurrenceId && log.occurrencePeriodKey && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenOccurrence(log.occurrencePeriodKey, log.occurrenceId)
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#007AFF] hover:underline cursor-pointer"
                        >
                          查看事项
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                      <span className="text-xs text-[#6E6E73] tabular-nums">
                        {log.createdAt.replace('T', ' ').slice(0, 19)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 min-w-0">
                      <span className="text-[#3F3F46] break-words">
                        {log.comment || '无附加说明'}
                      </span>
                      <span className="text-[#8E8E93] tabular-nums">
                        #{log.id}
                        {log.occurrencePeriodKey ? ` · ${log.occurrencePeriodKey}` : ''}
                      </span>
                    </div>

                    {hasSnapshot && (
                      <button
                        type="button"
                        onClick={() => toggleExpand(log.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#52525B] hover:text-[#1C1C1E] shrink-0 cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        {isExpanded ? '收起快照' : '前后快照'}
                      </button>
                    )}
                  </div>

                  {isExpanded && hasSnapshot && (
                    <div className="mt-1.5 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-black/[0.06] rounded-xl bg-[#FAFAFC] border border-black/[0.07] overflow-hidden text-xs">
                      <div className="p-3 space-y-1 min-w-0">
                        <div className="font-semibold text-[#52525B]">变更前快照 (before)</div>
                        {beforeEntries.length === 0 ? (
                          <div className="text-[#8E8E93]">无</div>
                        ) : (
                          <dl className="space-y-0.5">
                            {beforeEntries.map((item) => (
                              <div key={item.label} className="flex gap-2">
                                <dt className="text-[#6E6E73] shrink-0 w-20 sm:w-24">{item.label}：</dt>
                                <dd className="text-[#1C1C1E] break-all tabular-nums">
                                  {item.value}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </div>
                      <div className="p-3 space-y-1 min-w-0">
                        <div className="font-semibold text-[#52525B]">变更后快照 (after)</div>
                        {afterEntries.length === 0 ? (
                          <div className="text-[#8E8E93]">无</div>
                        ) : (
                          <dl className="space-y-0.5">
                            {afterEntries.map((item) => (
                              <div key={item.label} className="flex gap-2">
                                <dt className="text-[#6E6E73] shrink-0 w-20 sm:w-24">{item.label}：</dt>
                                <dd className="text-[#1C1C1E] break-all tabular-nums">
                                  {item.value}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {hasMore && (
          <div className="px-4 py-3 border-t border-black/[0.06] text-center bg-[#FAFAFC]">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => fetchLogs(logs.length, true)}
              className="btn-sm btn-secondary"
            >
              {loadingMore ? '加载中...' : `加载更多（已显示 ${logs.length} / ${total} 条）`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
