import { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, ShieldCheck, X } from 'lucide-react';
import { shanghaiNowParts } from '@cc/core';
import { api } from '../api';

interface AuditExportModalProps {
  workspaceId: string;
  initialYear: number;
  onClose: () => void;
}

export function AuditExportModal({
  workspaceId,
  initialYear,
  onClose,
}: AuditExportModalProps) {
  const [year, setYear] = useState(initialYear);
  const [downloading, setDownloading] = useState<'excel' | 'report' | null>(null);
  const [error, setError] = useState('');
  const [data, setData] = useState<{
    workspaceName: string;
    summary: {
      totalItems: number;
      filedCount: number;
      voidedCount: number;
      sensitiveAuditCount: number;
      onTimeRate: number;
      dualReviewRate: number;
    };
    auditCount: number;
  } | null>(null);

  const curYear = shanghaiNowParts().year;
  const yearChoices = Array.from(new Set([curYear, curYear + 1, initialYear])).sort((a, b) => a - b);

  useEffect(() => {
    api.getExportSummary(workspaceId, year).then(setData).catch(() => setData(null));
  }, [workspaceId, year]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleDownloadExcel() {
    setError('');
    setDownloading('excel');
    try {
      const blob = await api.downloadComplianceExcel(workspaceId, year);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `compliance-audit-${year}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : '导出 Excel 失败');
    } finally {
      setDownloading(null);
    }
  }

  async function handleOpenReport() {
    setError('');
    setDownloading('report');
    // Open tab synchronously within user click gesture so Safari/iOS popup blockers allow it
    const reportWin = window.open('', '_blank');
    if (reportWin) {
      reportWin.document.write(
        '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>正在生成归档打印件...</title></head><body style="font-family:-apple-system,sans-serif;padding:32px;color:#52525B;">正在加载 A4 归档打印件，请稍候...</body></html>'
      );
      reportWin.document.close();
    }
    try {
      const html = await api.fetchComplianceReportHtml(workspaceId, year);
      if (reportWin && !reportWin.closed) {
        reportWin.document.open();
        reportWin.document.write(html);
        reportWin.document.close();
      } else {
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `compliance-report-${year}.html`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    } catch (err) {
      if (reportWin && !reportWin.closed) {
        reportWin.close();
      }
      setError(err instanceof Error ? err.message : '加载归档打印件失败');
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg ios-card overflow-hidden">
        <div className="px-5 py-4 border-b border-black/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#248A3D]" />
            <h2 className="text-base font-semibold text-[#1C1C1E]">保 A 级合规申报留痕台账导出</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-[32px] h-[32px] rounded-full hover:bg-[#F2F2F7] flex items-center justify-center text-[#6E6E73] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-[#6E6E73]">选择归档统计年度</span>
            <div className="inline-flex items-center h-[36px] rounded-[10px] bg-[#E5E5EA]/80 p-[3px] text-xs font-medium box-border">
              {yearChoices.map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => setYear(y)}
                  className={`h-[30px] px-3 rounded-[7px] tabular-nums inline-flex items-center justify-center leading-none transition cursor-pointer ${
                    year === y ? 'bg-white text-[#1C1C1E] shadow-xs font-semibold' : 'text-[#6E6E73]'
                  }`}
                >
                  {y} 年
                </button>
              ))}
            </div>
          </div>

          {data && (
            <div className="space-y-2.5">
              <div className="text-xs font-medium text-[#52525B]">
                {data.workspaceName} · {year} 年度合规台账概览
              </div>
              <div className="rounded-xl border border-black/[0.08] overflow-hidden grid grid-cols-3 divide-x divide-black/[0.06] bg-white text-center">
                <div className="py-2.5 px-2">
                  <div className="text-lg font-bold text-[#1D7A36] tabular-nums">
                    {data.summary.onTimeRate}%
                  </div>
                  <div className="text-xs text-[#6E6E73] mt-0.5">按期申报率</div>
                </div>
                <div className="py-2.5 px-2">
                  <div className="text-lg font-bold text-[#1C1C1E] tabular-nums">
                    {data.summary.filedCount}/{data.summary.totalItems}
                  </div>
                  <div className="text-xs text-[#6E6E73] mt-0.5">已归档 / 全年</div>
                </div>
                <div className="py-2.5 px-2">
                  <div className="text-lg font-bold text-[#007AFF] tabular-nums">
                    {data.summary.dualReviewRate}%
                  </div>
                  <div className="text-xs text-[#6E6E73] mt-0.5">双人复核覆盖</div>
                </div>
              </div>
              <p className="text-xs text-[#52525B] leading-relaxed">
                导出内容包含：合规汇总页、全年税务/统计/汇率申报明细表（含经办核对时间、复核确认时间、申报回执号）及{' '}
                {data.auditCount} 条不可篡改审计留痕
                {data.summary.voidedCount > 0 ? `（含 ${data.summary.voidedCount} 项已作废留痕）` : ''}
                {data.summary.sensitiveAuditCount > 0
                  ? `，其中含 ${data.summary.sensitiveAuditCount} 条敏感操作（删除/作废/重开）将在 A4 打印件与 Excel 中单列摘要。`
                  : '。'}
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-[#FF3B30]/10 border border-[#FF3B30]/25 px-3 py-2 text-xs text-[#C41E15]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={downloading !== null}
              onClick={handleDownloadExcel}
              className="btn-md btn-primary w-full"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>{downloading === 'excel' ? '生成中...' : '下载 Excel (.xlsx)'}</span>
            </button>
            <button
              type="button"
              disabled={downloading !== null}
              onClick={handleOpenReport}
              className="btn-md btn-secondary w-full"
            >
              <FileText className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>{downloading === 'report' ? '加载中...' : 'A4 归档打印件 / PDF'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
