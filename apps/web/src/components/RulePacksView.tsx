import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileUp,
  Globe,
  Layers,
  Lock,
  MapPin,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALL_REGION_PROFILES,
  GLOBAL_COUNTRY_GROUPS,
  type NoticeImportEntry,
  type TrackCategory,
  type WorkspaceRole,
} from '@cc/core';
import {
  api,
  CATEGORY_STYLE,
  type RecurringRuleRow,
  type RegionOption,
  type RulePackRow,
} from '../api';
import { HelpPopover } from './HelpPopover';
import { AppleSelect } from './AppleSelect';
import { AppleCheckbox } from './AppleControls';
import type { ToastTone } from './ToastNotification';

interface RulePacksViewProps {
  workspaceId: string;
  myRole: WorkspaceRole;
  onNotify: (msg: string, tone?: ToastTone) => void;
  onDataUpdated: () => void;
}

const SAMPLE_NOTICE =
  '国家税务总局关于明确2027年度申报纳税期限的通知：1月申报纳税期限截至1月15日，2月顺延至2月24日，5月顺延至5月22日，8月顺延至8月16日，9月顺延至9月16日，10月顺延至10月26日。';

export function RulePacksView({
  workspaceId,
  myRole,
  onNotify,
  onDataUpdated,
}: RulePacksViewProps) {
  const isAdmin = myRole === 'admin';
  const canEditBusiness = myRole !== 'viewer';
  const [packs, setPacks] = useState<RulePackRow[]>([]);
  const [recurringRules, setRecurringRules] = useState<RecurringRuleRow[]>([]);
  const [cities, setCities] = useState<RegionOption[]>(ALL_REGION_PROFILES);
  const [selectedCityCode, setSelectedCityCode] = useState('US-FED');
  const [loading, setLoading] = useState(true);

  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleCategory, setRuleCategory] = useState<TrackCategory>('stats');
  const [ruleTitle, setRuleTitle] = useState('');
  const [ruleYear, setRuleYear] = useState(2027);
  const [ruleFreq, setRuleFreq] = useState<'monthly' | 'quarterly' | 'annual'>('quarterly');
  const [startDay, setStartDay] = useState(1);
  const [deadlineDay, setDeadlineDay] = useState(10);
  const [rollover, setRollover] = useState<'next_workday' | 'cn_tax_article_109' | 'none'>(
    'next_workday'
  );
  const [deletingRuleId, setDeletingRuleId] = useState<string | null>(null);

  const [rawText, setRawText] = useState('');
  const [importYear, setImportYear] = useState(2027);
  const [importCat, setImportCat] = useState<TrackCategory>('tax');
  const [updateExistingTax, setUpdateExistingTax] = useState(true);
  const [previewRows, setPreviewRows] = useState<NoticeImportEntry[]>([]);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [res, regRes] = await Promise.all([
        api.getRulePacks(workspaceId),
        api.getRegions().catch(() => ({ regions: ALL_REGION_PROFILES })),
      ]);
      setPacks(res.packs);
      setRecurringRules(res.recurringRules);
      if (regRes.regions?.length) setCities(regRes.regions);
    } finally {
      setLoading(false);
    }
  }

  async function handleInstallCityPack() {
    const city = cities.find((c) => c.code === selectedCityCode);
    if (!city) return;
    setBusy(true);
    try {
      if (isAdmin) {
        const res = await api.installCityPack(workspaceId, city.code);
        onNotify(`已切换并安装「${res.regionName}」2026–2027 税务与地方社保规则包（生成 ${res.generatedCount} 条事项）`);
        await load();
        onDataUpdated();
      } else {
        await api.submitChangeRequest(workspaceId, {
          changeType: 'city_pack_install',
          title: `切换安装城市规则包：${city.name}`,
          summary: `社保窗口：${city.socialSecurityWindow}；${city.propertyTaxNote}`,
          payload: { regionCode: city.code },
        });
        onNotify(`切换「${city.name}」规则包申请已提交管理员审批`);
        onDataUpdated();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    load();
  }, [workspaceId]);

  async function handleVerifyPack(pack: RulePackRow) {
    setBusy(true);
    try {
      await api.verifyRulePack(workspaceId, pack.id);
      onNotify(`${pack.regionName} ${pack.year} 规则包已切换为“官方已核验”状态`);
      await load();
      onDataUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '核验失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  function startEditRule(r: RecurringRuleRow) {
    setEditingRuleId(r.id);
    setDeletingRuleId(null);
    setRuleCategory(r.category || 'stats');
    setRuleTitle(r.title);
    setRuleYear(Number(r.recurrence.year) || 2027);
    setRuleFreq(
      r.recurrence.frequency === 'quarterly' || r.recurrence.frequency === 'annual'
        ? r.recurrence.frequency
        : 'monthly'
    );
    setStartDay(Number(r.recurrence.windowStartDay) || 1);
    setDeadlineDay(Number(r.recurrence.deadlineDay) || 7);
    setRollover(
      r.recurrence.rolloverPolicy === 'none' || r.recurrence.rolloverPolicy === 'cn_tax_article_109'
        ? r.recurrence.rolloverPolicy
        : 'next_workday'
    );
  }

  function resetRuleForm() {
    setEditingRuleId(null);
    setRuleCategory('stats');
    setRuleTitle('');
    setRuleYear(2027);
    setRuleFreq('quarterly');
    setStartDay(1);
    setDeadlineDay(10);
    setRollover('next_workday');
  }

  async function handleDeleteRule(r: RecurringRuleRow) {
    setBusy(true);
    try {
      const res = await api.deleteRecurringRule(workspaceId, r.id);
      if (editingRuleId === r.id) resetRuleForm();
      setDeletingRuleId(null);
      onNotify(
        `已删除规则「${r.title}」（清理 ${res.removedPending} 期未锁定待办，已归档与手工锁定事项均保留）`
      );
      await load();
      onDataUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '删除规则失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateRecurring(e: React.FormEvent) {
    e.preventDefault();
    if (!ruleTitle.trim()) return;
    setBusy(true);
    try {
      const freqLabel =
        ruleFreq === 'quarterly' ? '按季' : ruleFreq === 'annual' ? '按年' : '按月';
      const payload = {
        year: ruleYear,
        category: ruleCategory,
        title: ruleTitle.trim(),
        frequency: ruleFreq,
        windowStartDay: startDay,
        deadlineDay,
        rolloverPolicy: rollover,
        requireDualReview: ruleCategory !== 'note' && ruleCategory !== 'fx_rebate',
      };
      if (editingRuleId) {
        if (isAdmin) {
          const res = await api.updateRecurringRule(workspaceId, editingRuleId, {
            ...payload,
            syncPendingOccurrences: true,
          });
          resetRuleForm();
          onNotify(
            `规则修改已保存并标记防覆盖（更新 ${res.updatedCount} 期、新增 ${res.insertedCount} 期${res.skippedManualCount > 0 ? `，保留 ${res.skippedManualCount} 期单期手工锁定` : ''}）`
          );
          await load();
          onDataUpdated();
        } else {
          await api.submitChangeRequest(workspaceId, {
            changeType: 'recurring_rule_update',
            title: `修改周期规则：${ruleTitle.trim()}`,
            summary: `${ruleYear} 年 ${freqLabel}，每期 ${startDay} 日至 ${deadlineDay} 日`,
            payload: { itemId: editingRuleId, ...payload },
          });
          resetRuleForm();
          onNotify('规则修改申请已提交管理员审批，批准后自动生效并保护单期手工锁定事项');
          onDataUpdated();
        }
      } else if (isAdmin) {
        const res = await api.createRecurringRule(workspaceId, payload);
        resetRuleForm();
        onNotify(`已创建自定义周期规则并生成 ${ruleYear} 年 ${res.generatedCount} 期日历（已标记防覆盖）`);
        await load();
        onDataUpdated();
      } else {
        await api.submitChangeRequest(workspaceId, {
          changeType: 'recurring_stats_rule',
          title: `新增周期规则：${ruleTitle.trim()}`,
          summary: `${ruleYear} 年 ${freqLabel}，每期 ${startDay} 日至 ${deadlineDay} 日`,
          payload,
        });
        resetRuleForm();
        onNotify('已提交管理员审批，管理员在「待办」批准后自动生成全年日历');
        onDataUpdated();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '提交失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handlePreviewImport() {
    if (!rawText.trim()) return;
    setBusy(true);
    try {
      const res = await api.previewImport(workspaceId, {
        rawText,
        year: importYear,
        defaultCategory: importCat,
      });
      setPreviewRows(res.entries);
      if (res.entries.length === 0) {
        onNotify('未识别到有效日期，请检查公告文本或 CSV 格式', 'warning');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyImport() {
    if (previewRows.length === 0) return;
    setBusy(true);
    try {
      if (isAdmin) {
        const res = await api.applyImport(workspaceId, {
          entries: previewRows,
          updateExistingTax,
        });
        setPreviewRows([]);
        setRawText('');
        onNotify(`批量导入完成：新增 ${res.inserted} 条，更新 ${res.updated} 条`);
        onDataUpdated();
      } else {
        await api.submitChangeRequest(workspaceId, {
          changeType: 'notice_import',
          title: `批量导入 ${importYear} 年度公告/CSV（共 ${previewRows.length} 条）`,
          summary: `包含 ${previewRows.slice(0, 3).map((r) => `${r.periodKey} 截止 ${r.deadlineDate}`).join('、')}${previewRows.length > 3 ? ' 等' : ''}`,
          payload: { entries: previewRows, updateExistingTax },
        });
        setPreviewRows([]);
        setRawText('');
        onNotify('批量导入方案已提交管理员审批，批准后将自动写入日历');
        onDataUpdated();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导入失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Left: Annual Tax Rule Packs + Custom Stats Rule Generator */}
        <div className="flex flex-col gap-4">
          <div className="ios-card p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Layers className="w-4 h-4 text-[#007AFF] shrink-0" strokeWidth={1.75} />
                <h2 className="text-base font-semibold text-[#1C1C1E]">年度税务规则包与城市口径</h2>
                <HelpPopover
                  title="官方征期日历来源指引"
                  steps={[
                    '国家税务总局每年 12 月中下旬会发布次年度《关于明确年度申报纳税期限的通知》。',
                    '天津市企业可对照天津市税务局官网「征期日历」核对每月主税种、社保费及汇算清缴期。',
                    '未发布前系统已按《税收征管法实施细则》第 109 条生成推算版，公告出炉后粘贴右侧即可核验转正。',
                  ]}
                  links={[
                    { label: '天津市税务局征期日历', href: 'https://tianjin.chinatax.gov.cn/Calendar.shtml' },
                    { label: '国家税务总局官网', href: 'https://www.chinatax.gov.cn/' },
                  ]}
                />
              </div>
            </div>

            {loading ? (
              <div className="text-sm text-[#8E8E93] py-3">加载中...</div>
            ) : (
              <div className="rounded-xl border border-black/[0.08] divide-y divide-black/[0.06] overflow-hidden bg-white">
                {packs.map((pack) => {
                  const verified = pack.status === 'verified_official';
                  return (
                    <div
                      key={pack.id}
                      className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-[#1C1C1E]">
                            {pack.regionName} {pack.year} 年度税务征期包
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                              verified
                                ? 'bg-[#34C759]/14 text-[#1D7A36]'
                                : 'bg-[#FF9500]/14 text-[#9A4E00]'
                            }`}
                          >
                            {verified && <CheckCircle2 className="w-3 h-3" />}
                            {verified ? `官方已核验 (${pack.verifiedAt})` : '推算版 · 待核验'}
                          </span>
                        </div>
                        <p className="text-xs text-[#6E6E73] truncate">{pack.sourceName}</p>
                      </div>
                      {!verified && isAdmin && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleVerifyPack(pack)}
                          className="btn-sm btn-active-nav shrink-0"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          核验转正
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Global & Multi-City Rule Pack Switcher / Installer */}
            <div className="pt-2.5 border-t border-black/[0.06] space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {GLOBAL_COUNTRY_GROUPS.map((g) => {
                  const isMatch =
                    selectedCityCode === g.defaultRegionCode ||
                    (g.countryCode === 'CN' && selectedCityCode.startsWith('CN-'));
                  return (
                    <button
                      key={g.countryCode}
                      type="button"
                      onClick={() => setSelectedCityCode(g.defaultRegionCode)}
                      className={`px-2 py-1 rounded-lg border text-xs font-medium transition cursor-pointer ${
                        isMatch
                          ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#0055B3]'
                          : 'border-black/[0.08] bg-white text-[#3A3A3C] hover:bg-[#F2F2F7]'
                      }`}
                    >
                      {g.flag} {g.countryName}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#52525B] shrink-0">
                  <Globe className="w-3.5 h-3.5 text-[#007AFF] shrink-0" strokeWidth={1.75} />
                  <span>切换国家/地区包（9 国 · {cities.length} 套口径）</span>
                </div>
                <div className="w-full sm:w-auto sm:flex-1 sm:min-w-[180px]">
                  <AppleSelect
                    value={selectedCityCode}
                    onChange={setSelectedCityCode}
                    options={cities.map((c) => ({
                      value: c.code,
                      label: `${c.flag ? `${c.flag} ` : ''}${c.name}`,
                      sublabel: `${c.taxAuthority ? `${c.taxAuthority} · ` : ''}${c.socialSecurityWindow}`,
                    }))}
                  />
                </div>
                <button
                  type="button"
                  disabled={!canEditBusiness || busy}
                  onClick={handleInstallCityPack}
                  className="btn-md btn-primary shrink-0"
                >
                  {isAdmin ? '切换安装' : '申请切换'}
                </button>
              </div>
              {(() => {
                const c = cities.find((x) => x.code === selectedCityCode);
                if (!c) return null;
                return (
                  <div className="rounded-lg bg-[#FAFAFC] border border-black/[0.06] px-3 py-2 text-xs text-[#52525B] space-y-1 leading-relaxed">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#1C1C1E]">
                        {c.flag ? `${c.flag} ` : ''}{c.name} · {c.socialSecurityWindow}
                      </span>
                      <a
                        href={c.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#007AFF] hover:underline font-medium shrink-0"
                      >
                        官方税务局
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <div className="text-[#6E6E73]">
                      {c.propertyTaxNote} · {c.disabilityFundNote}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Custom Recurring Rule Generator & Editor */}
          <div className="ios-card p-4 sm:p-5 space-y-3.5 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Plus className="w-4 h-4 text-[#007AFF] shrink-0" strokeWidth={1.75} />
                <h2 className="text-base font-semibold text-[#1C1C1E]">
                  自定义周期规则（新增 / 修改 · 防覆盖）
                </h2>
                <HelpPopover
                  title="自定义周期规则与防覆盖说明"
                  steps={[
                    '可为税务补充事项、地方社保、统计联网直报、发票/结账/资金等任意赛道新增或修改周期规则（按月/按季/按年）。',
                    '修改或新建的规则会打上「手工规则 · 防覆盖」标识，切换城市包或每日自动刷新均不会覆盖您的自定义规则。',
                    '修改规则同步刷新未来待办期次时，单期已被手工锁定的事项也会严格保留不被覆写。',
                  ]}
                  links={[{ label: '国家统计局官网', href: 'https://www.stats.gov.cn/' }]}
                />
              </div>
              {!isAdmin && (
                <span className="text-xs text-[#007AFF] font-medium">经办可提报 · 需审批</span>
              )}
            </div>

            {recurringRules.length > 0 && (
              <div className="divide-y divide-black/[0.06] rounded-xl border border-black/[0.08] overflow-hidden bg-white">
                {recurringRules.map((r) => {
                  const cat = CATEGORY_STYLE[r.category] ?? CATEGORY_STYLE.stats;
                  const freqText =
                    r.recurrence.frequency === 'quarterly'
                      ? '按季'
                      : r.recurrence.frequency === 'annual'
                        ? '按年'
                        : '按月';
                  const isEditingThis = editingRuleId === r.id;
                  return (
                    <div
                      key={r.id}
                      className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                        isEditingThis ? 'bg-[#007AFF]/[0.05]' : ''
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap flex-1">
                        <span className={`px-1.5 py-0.5 rounded-md text-[11px] font-medium shrink-0 ${cat.pill}`}>
                          {cat.short}
                        </span>
                        <span className="text-sm font-medium text-[#1C1C1E]">{r.title}</span>
                        <span className="text-[#6E6E73] tabular-nums">
                          {freqText} · {r.recurrence.windowStartDay ?? 1}–{r.recurrence.deadlineDay ?? 7} 日
                        </span>
                        {r.manualOverride && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#5856D6]/12 text-[#4338CA] text-[11px] font-medium">
                            <Lock className="w-2.5 h-2.5" />
                            手工规则 · 防覆盖
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {deletingRuleId === r.id ? (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteRule(r)}
                              className="btn-xs btn-danger"
                            >
                              确认删除
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setDeletingRuleId(null)}
                              className="btn-xs btn-secondary"
                            >
                              取消
                            </button>
                          </>
                        ) : (
                          <>
                            {canEditBusiness && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => startEditRule(r)}
                                className="btn-xs btn-secondary"
                              >
                                <Pencil className="w-3 h-3" />
                                修改
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setDeletingRuleId(r.id)}
                                className="btn-xs btn-danger-outline"
                                title="删除此周期规则（已归档和手工锁定事项保留）"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <form
              onSubmit={handleCreateRecurring}
              className="space-y-2.5 pt-1"
            >
              {editingRuleId && (
                <div className="rounded-lg bg-[#5856D6]/[0.08] border border-[#5856D6]/25 px-3 py-2 flex items-center justify-between gap-2 text-xs text-[#3730A3]">
                  <span>
                    正在修改周期规则：<strong>{ruleTitle}</strong>（保存后将同步更新未来未锁定待办）
                  </span>
                  <button
                    type="button"
                    onClick={resetRuleForm}
                    className="inline-flex items-center gap-0.5 text-[#4338CA] hover:underline font-medium shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    取消修改
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">事项赛道</label>
                  <AppleSelect
                    disabled={!canEditBusiness}
                    value={ruleCategory}
                    onChange={(v) => setRuleCategory(v as TrackCategory)}
                    options={[
                      { value: 'stats', label: '统计申报' },
                      { value: 'tax', label: '税务申报' },
                      { value: 'social_security', label: '社保公积金' },
                      { value: 'invoice', label: '发票管理' },
                      { value: 'treasury', label: '资金/发薪' },
                      { value: 'closing', label: '结账/年报' },
                      { value: 'other', label: '其他待办' },
                      { value: 'note', label: '日常备注' },
                    ]}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                    {editingRuleId ? '规则名称' : '新规则 / 报表名称'}
                  </label>
                  <input
                    required
                    disabled={!canEditBusiness}
                    value={ruleTitle}
                    onChange={(e) => setRuleTitle(e.target.value)}
                    placeholder="例如：地方工会经费季报 / 外贸企业统计月报"
                    className="w-full h-[36px] rounded-[10px] border border-black/12 px-3 text-sm disabled:bg-[#F2F2F7]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">年度</label>
                  <input
                    type="number"
                    disabled={!canEditBusiness}
                    value={ruleYear}
                    onChange={(e) => setRuleYear(Number(e.target.value))}
                    className="w-full h-[36px] rounded-[10px] border border-black/12 px-2.5 text-sm tabular-nums disabled:bg-[#F2F2F7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">频率</label>
                  <AppleSelect
                    disabled={!canEditBusiness}
                    value={ruleFreq}
                    onChange={(v) => setRuleFreq(v as 'monthly' | 'quarterly' | 'annual')}
                    options={[
                      { value: 'monthly', label: '按月' },
                      { value: 'quarterly', label: '按季' },
                      { value: 'annual', label: '按年' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">起报日</label>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    disabled={!canEditBusiness}
                    value={startDay}
                    onChange={(e) => setStartDay(Number(e.target.value))}
                    className="w-full h-[36px] rounded-[10px] border border-black/12 px-2.5 text-sm tabular-nums disabled:bg-[#F2F2F7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">截止日</label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    disabled={!canEditBusiness}
                    value={deadlineDay}
                    onChange={(e) => setDeadlineDay(Number(e.target.value))}
                    className="w-full h-[36px] rounded-[10px] border border-black/12 px-2.5 text-sm tabular-nums disabled:bg-[#F2F2F7]"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-full sm:w-auto sm:flex-1 sm:min-w-[200px]">
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">遇节假日顺延策略</label>
                  <AppleSelect
                    disabled={!canEditBusiness}
                    value={rollover}
                    onChange={(v) => setRollover(v as 'next_workday' | 'cn_tax_article_109' | 'none')}
                    options={[
                      { value: 'next_workday', label: '截止日逢休假日自动顺延至下一工作日' },
                      { value: 'cn_tax_article_109', label: '按《征管法》109 条长假天数顺延' },
                      { value: 'none', label: '不顺延（固定自然日）' },
                    ]}
                  />
                </div>
                <button
                  type="submit"
                  disabled={!canEditBusiness || busy}
                  className="btn-md btn-primary shrink-0"
                >
                  {editingRuleId
                    ? isAdmin
                      ? '保存规则修改'
                      : '提交修改审批'
                    : isAdmin
                      ? '新增规则并生成日历'
                      : '提交管理员审批'}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right: Notice Prose / CSV Batch Importer */}
        <div className="ios-card p-4 sm:p-5 flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <FileUp className="w-4 h-4 text-[#007AFF] shrink-0" strokeWidth={1.75} />
              <h2 className="text-base font-semibold text-[#1C1C1E]">粘贴官方征期公告 / CSV 导入</h2>
              <HelpPopover
                title="公告解析与 CSV 格式说明"
                steps={[
                  '直接复制官方征期通知原文（含“X月顺延至X月X日”或“截至X月X日”），点击解析预览即可自动抽取。',
                  '也支持 Excel 另存为 CSV 后粘贴：category,title,start_date,deadline_date,description（类型填 tax/invoice/social_security/treasury/closing/stats/fx_rebate/other/note）。',
                  '经办人可先解析核对无误后「提交管理员审批」，避免误改全员日历。',
                ]}
              />
            </div>
            {canEditBusiness && (
              <button
                type="button"
                onClick={() => setRawText(SAMPLE_NOTICE)}
                className="text-xs text-[#007AFF] hover:underline font-medium cursor-pointer shrink-0"
              >
                填入 2027 样例
              </button>
            )}
          </div>

          <p className="text-xs text-[#52525B] leading-relaxed">
            支持粘贴税务局年度征期通知全文自动识别顺延日期，或 CSV 文本（
            <code className="break-all">category,title,start_date,deadline_date,description</code>）。
          </p>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">默认年份</label>
              <input
                type="number"
                disabled={!canEditBusiness}
                value={importYear}
                onChange={(e) => setImportYear(Number(e.target.value))}
                className="w-full h-[36px] rounded-[10px] border border-black/12 px-3 text-sm tabular-nums disabled:bg-[#F2F2F7]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">默认事项类型</label>
              <AppleSelect
                disabled={!canEditBusiness}
                value={importCat}
                onChange={(v) => setImportCat(v as TrackCategory)}
                options={[
                  { value: 'tax', label: '税务申报' },
                  { value: 'invoice', label: '发票管理' },
                  { value: 'social_security', label: '社保公积金' },
                  { value: 'treasury', label: '资金/发薪' },
                  { value: 'closing', label: '结账/年报' },
                  { value: 'stats', label: '统计申报' },
                  { value: 'fx_rebate', label: '外汇/退税' },
                  { value: 'other', label: '其他待办' },
                  { value: 'note', label: '日常备注（独立）' },
                ]}
              />
            </div>
          </div>

          <textarea
            rows={7}
            disabled={!canEditBusiness}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="粘贴官方征期通知原文，或 CSV 表格内容..."
            className="w-full flex-1 min-h-[160px] rounded-xl border border-black/12 p-3 text-sm focus:border-[#007AFF] focus:outline-none disabled:bg-[#F2F2F7]"
          />

          <div className="flex items-center justify-between flex-wrap gap-3 pt-1 border-t border-black/[0.06]">
            <div
              onClick={() => canEditBusiness && setUpdateExistingTax((v) => !v)}
              className={`flex items-center gap-2 text-xs text-[#48484A] ${
                canEditBusiness ? 'cursor-pointer' : 'opacity-60'
              }`}
            >
              <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                <AppleCheckbox
                  disabled={!canEditBusiness}
                  checked={updateExistingTax}
                  onChange={setUpdateExistingTax}
                  ariaLabel="若同月已存在推算版征期直接覆写截止日"
                />
              </div>
              <span>若同月已存在按月/按季征期，直接覆写并锁定防自动刷新</span>
            </div>
            <button
              type="button"
              disabled={!canEditBusiness || busy || !rawText.trim()}
              onClick={handlePreviewImport}
              className="btn-md btn-primary"
            >
              解析预览
            </button>
          </div>

          {previewRows.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-black/[0.06]">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#1C1C1E]">
                  共识别 {previewRows.length} 条记录
                </span>
                <button
                  type="button"
                  disabled={!canEditBusiness || busy}
                  onClick={handleApplyImport}
                  className={`btn-md ${isAdmin ? 'btn-success' : 'btn-primary'}`}
                >
                  {isAdmin ? '确认写入日历' : '提交管理员审批'}
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto border border-black/[0.08] rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#FAFAFC] border-b border-black/[0.06] text-[#8E8E93]">
                    <tr>
                      <th className="py-2 px-3">期间</th>
                      <th className="py-2 px-3">事项</th>
                      <th className="py-2 px-3">截止日</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06]">
                    {previewRows.map((row, idx) => (
                      <tr key={`${row.periodKey}-${idx}`}>
                        <td className="py-2 px-3 tabular-nums">{row.periodKey}</td>
                        <td className="py-2 px-3">{row.title}</td>
                        <td className="py-2 px-3 tabular-nums font-semibold text-[#D70015]">
                          {row.deadlineDate}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
  );
}
