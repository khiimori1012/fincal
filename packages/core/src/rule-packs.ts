import {
  buildHolidayMap,
  calculateArticle109Deadline,
  daysInMonth,
  firstWorkdayOfMonth,
  formatYmd,
  lastWorkdayOfMonth,
  nextWorkdayOnOrAfter,
  pad2,
  thirdWednesdayOfMonth,
  type HolidayMap,
} from './holidays.js';
import type {
  CityProfile,
  FxBenchmarkConfig,
  FxPolicy,
  GeneratedOccurrenceDraft,
  NoticeImportEntry,
  OnboardingFinanceTemplates,
  ReminderPreset,
  ReminderRule,
  RulePackDefinition,
  TaxpayerType,
  TrackCategory,
} from './types.js';

/**
 * Escalating multi-level reminder strategy:
 * Further away -> low frequency (info); approaching -> medium (warning, 2x/day);
 * deadline day -> high frequency (urgent, 3x/day). All auto-silenced upon filing.
 */
export const ESCALATING_TAX_REMINDERS: ReminderRule[] = [
  { type: 'calendar_days_before', offset: 7, time: '09:00', level: 'info', label: '一级预警 · T-7 天准备资料' },
  { type: 'workdays_before', offset: 3, time: '09:00', level: 'info', label: '一级预警 · 距截止 3 工作日' },
  { type: 'workdays_before', offset: 1, time: '09:00', level: 'warning', label: '二级临期 · 前 1 工作日早间' },
  { type: 'workdays_before', offset: 1, time: '15:00', level: 'warning', label: '二级临期 · 前 1 工作日下午复核催办' },
  { type: 'on_deadline', offset: 0, time: '09:00', level: 'urgent', label: '三级紧急 · 截止日早间红灯' },
  { type: 'on_deadline', offset: 0, time: '13:30', level: 'urgent', label: '三级紧急 · 截止日午后第 2 次催办' },
  { type: 'on_deadline', offset: 0, time: '16:00', level: 'urgent', label: '三级紧急 · 关账前终极催办' },
];

export const ESCALATING_STATS_REMINDERS: ReminderRule[] = [
  { type: 'calendar_days_before', offset: 5, time: '09:00', level: 'info', label: '一级预警 · 统计窗口开启' },
  { type: 'workdays_before', offset: 2, time: '09:00', level: 'info', label: '一级预警 · 距统计截止 2 工作日' },
  { type: 'workdays_before', offset: 1, time: '09:00', level: 'warning', label: '二级临期 · 前 1 工作日早间' },
  { type: 'workdays_before', offset: 1, time: '15:00', level: 'warning', label: '二级临期 · 前 1 工作日下午复核' },
  { type: 'on_deadline', offset: 0, time: '09:00', level: 'urgent', label: '三级紧急 · 截止日早间催办' },
  { type: 'on_deadline', offset: 0, time: '14:30', level: 'urgent', label: '三级紧急 · 截止日下午终极催办' },
];

export const DEFAULT_TAX_REMINDERS: ReminderRule[] = ESCALATING_TAX_REMINDERS;

export const DEFAULT_STATS_REMINDERS: ReminderRule[] = ESCALATING_STATS_REMINDERS;

export function buildRemindersForPreset(
  category: TrackCategory,
  preset: ReminderPreset = 'escalating',
  baseTime = '09:00'
): ReminderRule[] {
  const t = /^\d{2}:\d{2}$/.test(baseTime) ? baseTime : '09:00';
  if (category === 'fx_rebate') {
    return [{ type: 'on_deadline', offset: 0, time: '09:30', level: 'info', label: '当月汇率中间价确认' }];
  }
  if (category === 'note') {
    return [{ type: 'on_deadline', offset: 0, time: t, level: 'info', label: '日常备注当日提醒' }];
  }
  if (preset === 'compact') {
    return [
      { type: 'workdays_before', offset: 1, time: t, level: 'warning', label: '二级临期 · 前 1 工作日提醒' },
      { type: 'on_deadline', offset: 0, time: t, level: 'urgent', label: '三级紧急 · 截止日当天催办' },
    ];
  }
  if (preset === 'standard') {
    return [
      { type: 'calendar_days_before', offset: 7, time: t, level: 'info', label: '一级预警 · 提前 7 天准备' },
      { type: 'workdays_before', offset: 1, time: t, level: 'warning', label: '二级临期 · 前 1 工作日提醒' },
      { type: 'on_deadline', offset: 0, time: t, level: 'urgent', label: '三级紧急 · 截止日早间催办' },
      { type: 'on_deadline', offset: 0, time: '15:00', level: 'urgent', label: '三级紧急 · 截止日下午复核' },
    ];
  }
  // escalating
  const list = category === 'stats' ? ESCALATING_STATS_REMINDERS : ESCALATING_TAX_REMINDERS;
  return list.map((r) => (r.time === '09:00' ? { ...r, time: t } : { ...r }));
}

export const CHINA_CITY_PROFILES: CityProfile[] = [
  {
    code: 'CN-120000',
    name: '天津市',
    socialSecurityWindow: '每月 1 日至月末最后一日',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 31,
    propertyTaxMonths: [4, 10],
    propertyTaxNote: '房产税/城镇土地使用税（按半年：4 月、10 月申报）',
    disabilityFundMonths: [9, 10],
    disabilityFundNote: '残疾人就业保障金（通常每年 9–10 月申报）',
    officialUrl: 'https://tianjin.chinatax.gov.cn/Calendar.shtml',
    verified2026: true,
    note: '内置 2026 官方已核验征期 + 2027 推算版（社保月末截止）',
  },
  {
    code: 'CN-110000',
    name: '北京市',
    socialSecurityWindow: '每月 10 日至 25 日',
    socialSecurityStartDay: 10,
    socialSecurityEndDay: 25,
    propertyTaxMonths: [4, 10],
    propertyTaxNote: '房产税/城镇土地使用税（按半年：4 月、10 月 1–15 日）',
    disabilityFundMonths: [8, 9],
    disabilityFundNote: '残疾人就业保障金（通常 8–9 月审核申报）',
    officialUrl: 'https://beijing.chinatax.gov.cn/',
    verified2026: false,
    note: '国家税总标准征期 + 北京地方社保（10–25 日）与半年房产税口径',
  },
  {
    code: 'CN-310000',
    name: '上海市',
    socialSecurityWindow: '每月 1 日至 25 日',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 25,
    propertyTaxMonths: [5, 11],
    propertyTaxNote: '房产税/城镇土地使用税（上海按半年：5 月、11 月申报）',
    disabilityFundMonths: [8, 9],
    disabilityFundNote: '残疾人就业保障金（通常 8–9 月集中申报）',
    officialUrl: 'https://shanghai.chinatax.gov.cn/',
    verified2026: false,
    note: '国家税总标准征期 + 上海 5/11 月房产税与 25 日社保口径',
  },
  {
    code: 'CN-440000',
    name: '广东省（不含深圳）',
    socialSecurityWindow: '每月 1 日至 25 日',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 25,
    propertyTaxMonths: [10, 12],
    propertyTaxNote: '房产税/城镇土地使用税（广东从价计征多在 10–12 月集中申报）',
    disabilityFundMonths: [8, 11],
    disabilityFundNote: '残疾人就业保障金（广东通常 8–11 月申报）',
    officialUrl: 'https://guangdong.chinatax.gov.cn/',
    verified2026: false,
    note: '国家税总标准征期 + 广东地方社保及四季度房产税口径',
  },
  {
    code: 'CN-440300',
    name: '深圳市（计划单列市）',
    socialSecurityWindow: '每月 1 日至 25 日',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 25,
    propertyTaxMonths: [1, 4, 7, 10],
    propertyTaxNote: '房产税/城镇土地使用税（深圳按季申报：1/4/7/10 月）',
    disabilityFundMonths: [5, 9],
    disabilityFundNote: '残疾人就业保障金（深圳通常 5–9 月申报）',
    officialUrl: 'https://shenzhen.chinatax.gov.cn/',
    verified2026: false,
    note: '独立税务局口径：含按季房产税、25 日社保与 5–9 月残保金',
  },
  {
    code: 'CN-330000',
    name: '浙江省',
    socialSecurityWindow: '每月 1 日至 25 日',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 25,
    propertyTaxMonths: [5, 11],
    propertyTaxNote: '房产税/城镇土地使用税（按半年/地方规定申报）',
    disabilityFundMonths: [7, 10],
    disabilityFundNote: '残疾人就业保障金（通常 7–10 月申报）',
    officialUrl: 'https://zhejiang.chinatax.gov.cn/',
    verified2026: false,
    note: '国家税总标准征期 + 浙江地方社保与残保金常规口径',
  },
  {
    code: 'CN-320000',
    name: '江苏省',
    socialSecurityWindow: '每月 1 日至 25 日',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 25,
    propertyTaxMonths: [4, 10],
    propertyTaxNote: '房产税/城镇土地使用税（江苏常规按半年 4 月、10 月申报）',
    disabilityFundMonths: [5, 10],
    disabilityFundNote: '残疾人就业保障金（通常 5–10 月申报）',
    officialUrl: 'https://jiangsu.chinatax.gov.cn/',
    verified2026: false,
    note: '国家税总标准征期 + 江苏地方社保与半年房产税口径',
  },
  {
    code: 'CN-500000',
    name: '重庆市',
    socialSecurityWindow: '每月 1 日至 25 日',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 25,
    propertyTaxMonths: [1, 4, 7, 10],
    propertyTaxNote: '房产税/城镇土地使用税（按季申报）',
    disabilityFundMonths: [5, 10],
    disabilityFundNote: '残疾人就业保障金（年度集中申报）',
    officialUrl: 'https://chongqing.chinatax.gov.cn/',
    verified2026: false,
    note: '国家税总标准征期 + 重庆社保与按季地方税口径',
  },
  {
    code: 'CN-510000',
    name: '四川省',
    socialSecurityWindow: '每月 1 日至 25 日',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 25,
    propertyTaxMonths: [4, 10],
    propertyTaxNote: '房产税/城镇土地使用税（常规按半年 4 月、10 月申报）',
    disabilityFundMonths: [5, 9],
    disabilityFundNote: '残疾人就业保障金（通常 5–9 月申报）',
    officialUrl: 'https://sichuan.chinatax.gov.cn/',
    verified2026: false,
    note: '国家税总标准征期 + 四川地方社保与残保金口径',
  },
  {
    code: 'CN-370000',
    name: '山东省',
    socialSecurityWindow: '每月 1 日至 25 日',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 25,
    propertyTaxMonths: [1, 4, 7, 10],
    propertyTaxNote: '房产税/城镇土地使用税（按季申报）',
    disabilityFundMonths: [5, 9],
    disabilityFundNote: '残疾人就业保障金（常规年度申报）',
    officialUrl: 'https://shandong.chinatax.gov.cn/',
    verified2026: false,
    note: '国家税总标准征期 + 山东按季地方税与社保口径',
  },
  {
    code: 'CN-350000',
    name: '福建省',
    socialSecurityWindow: '每月 1 日至 25 日',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 25,
    propertyTaxMonths: [4, 10],
    propertyTaxNote: '房产税/城镇土地使用税（常规按半年申报）',
    disabilityFundMonths: [5, 9],
    disabilityFundNote: '残疾人就业保障金（常规 5–9 月申报）',
    officialUrl: 'https://fujian.chinatax.gov.cn/',
    verified2026: false,
    note: '国家税总标准征期 + 福建地方社保与残保金口径',
  },
  {
    code: 'CN-420000',
    name: '湖北省',
    socialSecurityWindow: '每月 1 日至 25 日',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 25,
    propertyTaxMonths: [4, 10],
    propertyTaxNote: '房产税/城镇土地使用税（按半年申报）',
    disabilityFundMonths: [6, 10],
    disabilityFundNote: '残疾人就业保障金（常规 6–10 月申报）',
    officialUrl: 'https://hubei.chinatax.gov.cn/',
    verified2026: false,
    note: '国家税总标准征期 + 湖北地方社保与残保金口径',
  },
  {
    code: 'CN-000000',
    name: '全国通用标准',
    socialSecurityWindow: '每月 1 日至月末最后一日',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 31,
    propertyTaxMonths: [4, 10],
    propertyTaxNote: '房产税/城镇土地使用税（请按主管税务机关核定周期微调）',
    disabilityFundMonths: [8, 10],
    disabilityFundNote: '残疾人就业保障金（按各地通知周期申报）',
    officialUrl: 'https://www.chinatax.gov.cn/',
    verified2026: false,
    note: '按国家税务总局《征管法》109 条标准顺延规则生成，适配全国任意地区',
  },
];

export function buildCityTaxPack(
  regionCode: string,
  year: number,
  holidayMap: HolidayMap = buildHolidayMap()
): RulePackDefinition {
  if (regionCode === 'CN-120000' && year === 2026) {
    return TIANJIN_2026_TAX_PACK;
  }
  const city =
    CHINA_CITY_PROFILES.find((c) => c.code === regionCode) ??
    CHINA_CITY_PROFILES[CHINA_CITY_PROFILES.length - 1];

  const base2026Overrides = TIANJIN_2026_TAX_PACK.rules[0].deadlineOverrides!;
  const overrides: Record<string, string> = {};
  for (let m = 1; m <= 12; m++) {
    const key = `${year}-${pad2(m)}`;
    if (year === 2026 && base2026Overrides[key]) {
      overrides[key] = base2026Overrides[key];
    } else {
      overrides[key] = calculateArticle109Deadline(year, m, 1, 15, holidayMap).deadline;
    }
  }

  return {
    packId: `${city.code.toLowerCase()}-tax-${year}`,
    regionCode: city.code,
    regionName: city.name,
    category: 'tax',
    year,
    status: city.verified2026 && year === 2026 ? 'verified_official' : 'draft_predicted',
    sourceName:
      year === 2026
        ? `${city.name} 2026 征期包（国家税总 2026 统一征期 + ${city.socialSecurityWindow} 地方社保口径）`
        : `${city.name} ${year} 推算征期包（基于国办节假日与 109 条顺延 + ${city.socialSecurityWindow} 地方社保口径）`,
    sourceUrl: city.officialUrl,
    notes: `${city.note}。${city.propertyTaxNote}；${city.disabilityFundNote}。`,
    rules: [
      {
        ruleCode: 'tj_monthly_tax',
        category: 'tax',
        title: '按月申报税费（增值税/消费税/个税及附征税费）',
        description: `${city.name}按月申报主税种（以主管税务机关正式通知为准）。`,
        frequency: 'monthly',
        windowStartDay: 1,
        defaultDeadlineDay: 15,
        deadlineOverrides: overrides,
        rolloverPolicy: 'cn_tax_article_109',
        requireDualReview: true,
        defaultReminders: ESCALATING_TAX_REMINDERS,
      },
      {
        ruleCode: 'tj_quarterly_tax',
        category: 'tax',
        title: '按季大征期申报（企业所得税预缴/印花税/环保税等）',
        description: `${city.name}季度大征期集中申报（1/4/7/10 月）。`,
        frequency: 'quarterly',
        months: [1, 4, 7, 10],
        windowStartDay: 1,
        defaultDeadlineDay: 15,
        deadlineOverrides: {
          [`${year}-01`]: overrides[`${year}-01`],
          [`${year}-04`]: overrides[`${year}-04`],
          [`${year}-07`]: overrides[`${year}-07`],
          [`${year}-10`]: overrides[`${year}-10`],
        },
        rolloverPolicy: 'cn_tax_article_109',
        requireDualReview: true,
        defaultReminders: ESCALATING_TAX_REMINDERS,
      },
      {
        ruleCode: 'tj_social_security',
        category: 'social_security',
        title: `企业社会保险费申报缴纳（${city.name}：${city.socialSecurityWindow}）`,
        description: `${city.name}企业职工社会保险费当月申报缴费窗口。`,
        frequency: 'monthly',
        windowStartDay: city.socialSecurityStartDay,
        defaultDeadlineDay: city.socialSecurityEndDay,
        rolloverPolicy: city.socialSecurityEndDay < 31 ? 'next_workday' : 'none',
        requireDualReview: true,
        defaultReminders: ESCALATING_TAX_REMINDERS,
      },
      {
        ruleCode: 'city_property_tax',
        category: 'tax',
        title: city.propertyTaxNote,
        description: `${city.name}地方房产税与城镇土地使用税常规征期提醒。`,
        frequency: 'quarterly',
        months: city.propertyTaxMonths,
        windowStartDay: 1,
        defaultDeadlineDay: 15,
        rolloverPolicy: 'cn_tax_article_109',
        requireDualReview: true,
        defaultReminders: ESCALATING_TAX_REMINDERS,
      },
      {
        ruleCode: 'city_disability_fund',
        category: 'tax',
        title: city.disabilityFundNote,
        description: `${city.name}年度残疾人就业保障金申报窗口（截至 ${city.disabilityFundMonths[1]} 月底）。`,
        frequency: 'annual',
        months: [city.disabilityFundMonths[1]],
        windowStartDay: 1,
        defaultDeadlineDay: 31,
        rolloverPolicy: 'none',
        requireDualReview: true,
        defaultReminders: ESCALATING_TAX_REMINDERS,
      },
      {
        ruleCode: 'tj_cit_annual',
        category: 'tax',
        title: `企业所得税年度汇算清缴（${year - 1} 年度）`,
        description: '法定申报期 1 月 1 日至 5 月 31 日。',
        frequency: 'annual',
        months: [5],
        windowStartDay: 1,
        defaultDeadlineDay: 31,
        deadlineOverrides: { [`${year}-05`]: `${year}-05-31` },
        rolloverPolicy: 'none',
        requireDualReview: true,
        defaultReminders: ESCALATING_TAX_REMINDERS,
      },
    ],
  };
}

export const DEFAULT_FX_REMINDERS: ReminderRule[] = [
  { type: 'on_deadline', offset: 0, time: '09:30', level: 'info', label: '当月出口退税汇率中间价确认' },
];

export const DEFAULT_NOTE_REMINDERS: ReminderRule[] = [
  { type: 'on_deadline', offset: 0, time: '09:00', level: 'info', label: '日常备注当日提醒' },
];

/**
 * Verified 2026 Tianjin Municipal Tax Calendar Pack
 * Source verified 2026-12-10: https://tianjin.chinatax.gov.cn/Calendar.shtml
 */
export const TIANJIN_2026_TAX_PACK: RulePackDefinition = {
  packId: 'cn-tj-tax-2026',
  regionCode: 'CN-120000',
  regionName: '天津市',
  category: 'tax',
  year: 2026,
  status: 'verified_official',
  sourceName: '国家税务总局天津市税务局征期日历',
  sourceUrl: 'https://tianjin.chinatax.gov.cn/Calendar.shtml',
  verifiedAt: '2026-12-10',
  notes: '已核对天津税务局 2026 全年 12 个月官方征期表（含春节 2/24、清明 4/20、五一 5/22、国庆 10/26 顺延及社保费月末截止）。',
  rules: [
    {
      ruleCode: 'tj_monthly_tax',
      category: 'tax',
      title: '按月申报税费（增值税/消费税/个税及附征税费）',
      description: '增值税、消费税、个人所得税、土地增值税、资源税、文化事业建设费及附征税费（按月申报）。',
      frequency: 'monthly',
      windowStartDay: 1,
      defaultDeadlineDay: 15,
      deadlineOverrides: {
        '2026-01': '2026-01-20',
        '2026-02': '2026-02-24',
        '2026-03': '2026-03-16',
        '2026-04': '2026-04-20',
        '2026-05': '2026-05-22',
        '2026-06': '2026-06-15',
        '2026-07': '2026-07-15',
        '2026-08': '2026-08-17',
        '2026-09': '2026-09-15',
        '2026-10': '2026-10-26',
        '2026-11': '2026-11-16',
        '2026-12': '2026-12-15',
      },
      rolloverPolicy: 'cn_tax_article_109',
      requireDualReview: true,
      defaultReminders: DEFAULT_TAX_REMINDERS,
    },
    {
      ruleCode: 'tj_quarterly_tax',
      category: 'tax',
      title: '按季大征期申报（企业所得税预缴/印花税/环保税等）',
      description: '按季申报的增值税、企业所得税预缴、印花税、资源税、环境保护税等季度集中申报。',
      frequency: 'quarterly',
      months: [1, 4, 7, 10],
      windowStartDay: 1,
      defaultDeadlineDay: 15,
      deadlineOverrides: {
        '2026-01': '2026-01-20',
        '2026-04': '2026-04-20',
        '2026-07': '2026-07-15',
        '2026-10': '2026-10-26',
      },
      rolloverPolicy: 'cn_tax_article_109',
      requireDualReview: true,
      defaultReminders: DEFAULT_TAX_REMINDERS,
    },
    {
      ruleCode: 'tj_social_security',
      category: 'social_security',
      title: '企业及机关事业单位社会保险费申报缴纳',
      description: '天津市企业职工社会保险费当月申报缴费窗口（截至当月最后一日）。',
      frequency: 'monthly',
      windowStartDay: 1,
      defaultDeadlineDay: 31,
      rolloverPolicy: 'none',
      requireDualReview: true,
      defaultReminders: [
        { type: 'calendar_days_before', offset: 7, time: '09:00', level: 'info', label: '社保缴费提前预警' },
        { type: 'workdays_before', offset: 1, time: '09:00', level: 'warning', label: '社保截止前 1 工作日提醒' },
        { type: 'on_deadline', offset: 0, time: '09:00', level: 'urgent', label: '社保费截止日催办' },
      ],
    },
    {
      ruleCode: 'tj_cit_annual',
      category: 'tax',
      title: '企业所得税年度汇算清缴（上年度）',
      description: '法定申报期 1 月 1 日至 5 月 31 日，建议提前准备审计报告与纳税调整台账。',
      frequency: 'annual',
      months: [5],
      windowStartDay: 1,
      defaultDeadlineDay: 31,
      deadlineOverrides: { '2026-05': '2026-05-31' },
      rolloverPolicy: 'none',
      requireDualReview: true,
      defaultReminders: [
        { type: 'calendar_days_before', offset: 15, time: '09:00', level: 'info', label: '年度汇算清缴提前 15 天预警' },
        { type: 'workdays_before', offset: 1, time: '09:00', level: 'warning', label: '汇算清缴截止前 1 工作日提醒' },
        { type: 'on_deadline', offset: 0, time: '09:00', level: 'urgent', label: '汇算清缴截止日催办' },
      ],
    },
  ],
};

/**
 * Generates predicted 2027 Tianjin Tax Rule Pack based on 2027 State Council holidays + Article 109.
 */
export function buildTianjin2027DraftPack(
  holidayMap: HolidayMap = buildHolidayMap()
): RulePackDefinition {
  const overrides: Record<string, string> = {};
  for (let m = 1; m <= 12; m++) {
    const key = `2027-${pad2(m)}`;
    const calc = calculateArticle109Deadline(2027, m, 1, 15, holidayMap);
    overrides[key] = calc.deadline;
  }
  return {
    packId: 'cn-tj-tax-2027',
    regionCode: 'CN-120000',
    regionName: '天津市',
    category: 'tax',
    year: 2027,
    status: 'draft_predicted',
    sourceName: '基于 2027 国办节假日与《征管法实施细则》109 条推算（待税总正式公告核验）',
    sourceUrl: 'https://tianjin.chinatax.gov.cn/Calendar.shtml',
    notes: '12 月中下旬国家税务总局及天津市税务局发布 2027 正式征期通知后，可通过“粘贴公告一键核验”切换为官方已核验状态。',
    rules: [
      {
        ruleCode: 'tj_monthly_tax',
        category: 'tax',
        title: '按月申报税费（增值税/消费税/个税及附征税费）',
        description: '2027 年度按月申报主税种（推算版，以主管税务机关正式通知为准）。',
        frequency: 'monthly',
        windowStartDay: 1,
        defaultDeadlineDay: 15,
        deadlineOverrides: overrides,
        rolloverPolicy: 'cn_tax_article_109',
        requireDualReview: true,
        defaultReminders: DEFAULT_TAX_REMINDERS,
      },
      {
        ruleCode: 'tj_quarterly_tax',
        category: 'tax',
        title: '按季大征期申报（企业所得税预缴/印花税/环保税等）',
        description: '2027 季度大征期集中申报（1/4/7/10 月）。',
        frequency: 'quarterly',
        months: [1, 4, 7, 10],
        windowStartDay: 1,
        defaultDeadlineDay: 15,
        deadlineOverrides: {
          '2027-01': overrides['2027-01'],
          '2027-04': overrides['2027-04'],
          '2027-07': overrides['2027-07'],
          '2027-10': overrides['2027-10'],
        },
        rolloverPolicy: 'cn_tax_article_109',
        requireDualReview: true,
        defaultReminders: DEFAULT_TAX_REMINDERS,
      },
      {
        ruleCode: 'tj_social_security',
        category: 'social_security',
        title: '企业及机关事业单位社会保险费申报缴纳',
        description: '当月 1 日至当月最后一日完成申报缴费。',
        frequency: 'monthly',
        windowStartDay: 1,
        defaultDeadlineDay: 31,
        rolloverPolicy: 'none',
        requireDualReview: true,
        defaultReminders: DEFAULT_TAX_REMINDERS,
      },
      {
        ruleCode: 'tj_cit_annual',
        category: 'tax',
        title: '企业所得税年度汇算清缴（2026 年度）',
        description: '1 月 1 日至 5 月 31 日完成上年度企业所得税年度汇算清缴。',
        frequency: 'annual',
        months: [5],
        windowStartDay: 1,
        defaultDeadlineDay: 31,
        deadlineOverrides: { '2027-05': '2027-05-31' },
        rolloverPolicy: 'none',
        requireDualReview: true,
        defaultReminders: DEFAULT_TAX_REMINDERS,
      },
    ],
  };
}

export function generateOccurrencesFromPack(
  pack: RulePackDefinition,
  holidayMap: HolidayMap = buildHolidayMap()
): GeneratedOccurrenceDraft[] {
  const results: GeneratedOccurrenceDraft[] = [];

  for (const rule of pack.rules) {
    const months =
      rule.months ??
      (rule.frequency === 'monthly'
        ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
        : rule.frequency === 'quarterly'
          ? [1, 4, 7, 10]
          : [5]);

    for (const month of months) {
      const periodKey = `${pack.year}-${pad2(month)}`;
      const maxD = daysInMonth(pack.year, month);
      const startDay = Math.min(rule.windowStartDay, maxD);
      const startDate = formatYmd(pack.year, month, startDay);
      const nominalDay = Math.min(rule.defaultDeadlineDay, maxD);
      const nominalDate = formatYmd(pack.year, month, nominalDay);

      let deadlineDate = rule.deadlineOverrides?.[periodKey] ?? nominalDate;
      let isRolloverExtended = false;
      let rolloverReason: string | undefined;

      if (!rule.deadlineOverrides?.[periodKey]) {
        if (rule.rolloverPolicy === 'cn_tax_article_109') {
          const calc = calculateArticle109Deadline(
            pack.year,
            month,
            startDay,
            nominalDay,
            holidayMap
          );
          deadlineDate = calc.deadline;
          isRolloverExtended = calc.extended;
          rolloverReason = calc.reason;
        } else if (rule.rolloverPolicy === 'next_workday') {
          const rolled = nextWorkdayOnOrAfter(nominalDate, holidayMap);
          deadlineDate = rolled;
          if (rolled !== nominalDate) {
            isRolloverExtended = true;
            rolloverReason = '截止日逢非工作日顺延至下一工作日';
          }
        }
      } else if (deadlineDate !== nominalDate) {
        isRolloverExtended = true;
        rolloverReason = '法定节假日顺延';
      }

      results.push({
        ruleCode: rule.ruleCode,
        periodKey,
        category: rule.category,
        title: rule.title,
        description: rule.description ?? '',
        startDate,
        deadlineDate,
        requireDualReview: rule.requireDualReview,
        reminders: rule.defaultReminders,
        isRolloverExtended,
        rolloverReason,
      });
    }
  }

  return results;
}

export const DEFAULT_FX_BENCHMARKS: FxBenchmarkConfig[] = [
  {
    code: 'cfets_first_workday',
    enabled: true,
    label: '中国外汇交易中心（CFETS）中间价 · 每月第 1 个工作日（出口退税常用）',
  },
  {
    code: 'cfets_first_calendar_day',
    enabled: false,
    label: '中国外汇交易中心（CFETS）中间价 · 每月 1 日',
  },
  {
    code: 'customs_third_wednesday',
    enabled: false,
    label: '海关总署计征汇率 · 每月第 3 个星期三（次月进出口报关计税适用）',
  },
  {
    code: 'safe_month_end_usd',
    enabled: false,
    label: '国家外汇管理局各种货币对美元折算率 · 每月末最后一个工作日（次月适用）',
  },
  {
    code: 'boc_custom_day',
    enabled: false,
    label: '中国银行现汇买入/折算价 · 自定义每月指定日期',
    customDay: 1,
  },
];

/**
 * Generates occurrences for one or multiple enabled official FX benchmark profiles.
 */
export function generateMultiFxBenchmarkOccurrences(
  year: number,
  benchmarks: FxBenchmarkConfig[],
  holidayMap: HolidayMap = buildHolidayMap()
): GeneratedOccurrenceDraft[] {
  const active = benchmarks.filter((b) => b.enabled);
  const drafts: GeneratedOccurrenceDraft[] = [];

  for (const bm of active) {
    for (let m = 1; m <= 12; m++) {
      const periodKey = `${year}-${pad2(m)}`;
      let targetDate: string;
      let title: string;
      let desc: string;

      switch (bm.code) {
        case 'cfets_first_workday':
          targetDate = firstWorkdayOfMonth(year, m, holidayMap);
          title = `${m} 月出口退税汇率中间价确认（CFETS 首个工作日）`;
          desc = '口径：中国人民银行授权中国外汇交易中心公布的当月第 1 个工作日人民币汇率中间价。';
          break;
        case 'cfets_first_calendar_day':
          targetDate = formatYmd(year, m, 1);
          title = `${m} 月出口退税汇率中间价确认（CFETS 每月 1 日）`;
          desc = '口径：中国外汇交易中心每月 1 日人民币汇率中间价（非工作日顺取最近公布日）。';
          break;
        case 'customs_third_wednesday':
          targetDate = thirdWednesdayOfMonth(year, m, holidayMap);
          title = `${m} 月海关计征汇率公布日（第 3 个周三，下月适用）`;
          desc = '口径：海关总署按每月第 3 个星期三中国银行折算价公布，适用于次月进出口货物计税。';
          break;
        case 'safe_month_end_usd':
          targetDate = lastWorkdayOfMonth(year, m, holidayMap);
          title = `${m} 月末外管局对美元折算率公布日（下月适用）`;
          desc = '口径：国家外汇管理局每月末最后工作日发布《各种货币对美元折算率表》，供非美元外币折算使用。';
          break;
        case 'boc_custom_day': {
          const day = Math.min(Math.max(1, bm.customDay || 1), daysInMonth(year, m));
          targetDate = formatYmd(year, m, day);
          title = `${m} 月中国银行折算汇率确认（每月 ${day} 日）`;
          desc = `口径：企业自定义每月 ${day} 日中国银行现汇买入/中间价核算基准。`;
          break;
        }
      }

      drafts.push({
        ruleCode: bm.code === 'cfets_first_workday' ? 'fx_rebate_monthly' : `fx_${bm.code}`,
        periodKey,
        category: 'fx_rebate',
        title,
        description: desc,
        startDate: targetDate,
        deadlineDate: targetDate,
        requireDualReview: false,
        reminders: DEFAULT_FX_REMINDERS,
      });
    }
  }

  return drafts;
}

/**
 * Generates monthly export tax rebate FX benchmark occurrences for a whole year.
 */
export function generateFxRebateOccurrences(
  year: number,
  policy: FxPolicy,
  customDay = 1,
  holidayMap: HolidayMap = buildHolidayMap()
): GeneratedOccurrenceDraft[] {
  const drafts: GeneratedOccurrenceDraft[] = [];
  for (let m = 1; m <= 12; m++) {
    const periodKey = `${year}-${pad2(m)}`;
    let targetDate: string;
    let policyDesc: string;

    if (policy === 'first_workday') {
      targetDate = firstWorkdayOfMonth(year, m, holidayMap);
      policyDesc = '当月第 1 个工作日中国外汇交易中心中间价';
    } else if (policy === 'first_calendar_day') {
      targetDate = formatYmd(year, m, 1);
      policyDesc = '当月 1 日人民币汇率中间价';
    } else {
      const clamped = Math.min(Math.max(1, customDay), daysInMonth(year, m));
      targetDate = formatYmd(year, m, clamped);
      policyDesc = `每月 ${clamped} 日自定义汇率基准日`;
    }

    drafts.push({
      ruleCode: 'fx_rebate_monthly',
      periodKey,
      category: 'fx_rebate',
      title: `${m} 月出口退税汇率中间价确认`,
      description: `按本企业外贸核算口径（${policyDesc}），核对并锁定 USD/EUR/JPY 人民币汇率中间价。`,
      startDate: targetDate,
      deadlineDate: targetDate,
      requireDualReview: false,
      reminders: DEFAULT_FX_REMINDERS,
    });
  }
  return drafts;
}

/**
 * Generates recurring reporting/compliance occurrences for any track category
 * (defaults to `stats`, e.g. monthly 1-7 with workday rollover).
 */
export function generateRecurringStatsOccurrences(
  year: number,
  opts: {
    ruleCode: string;
    category?: TrackCategory;
    title: string;
    description?: string;
    frequency: 'monthly' | 'quarterly' | 'annual';
    months?: number[];
    windowStartDay: number;
    deadlineDay: number;
    rolloverPolicy: 'none' | 'next_workday' | 'cn_tax_article_109';
    requireDualReview: boolean;
  },
  holidayMap: HolidayMap = buildHolidayMap()
): GeneratedOccurrenceDraft[] {
  const category: TrackCategory = opts.category ?? 'stats';
  const defaultDesc =
    category === 'stats'
      ? '统计联网直报 / 一套表企业自定义周期窗口。'
      : '企业自定义周期申报/合规规则窗口。';
  const pack: RulePackDefinition = {
    packId: `custom-${category}-${year}`,
    regionCode: 'CUSTOM',
    regionName: '企业自定义',
    category,
    year,
    status: 'custom',
    sourceName: category === 'stats' ? '企业统计报表周期规则' : '企业自定义周期规则',
    rules: [
      {
        ruleCode: opts.ruleCode,
        category,
        title: opts.title,
        description: opts.description ?? defaultDesc,
        frequency: opts.frequency,
        months: opts.months,
        windowStartDay: opts.windowStartDay,
        defaultDeadlineDay: opts.deadlineDay,
        rolloverPolicy: opts.rolloverPolicy,
        requireDualReview: opts.requireDualReview,
        defaultReminders:
          category === 'stats'
            ? DEFAULT_STATS_REMINDERS
            : buildRemindersForPreset(category, 'escalating'),
      },
    ],
  };
  return generateOccurrencesFromPack(pack, holidayMap);
}

export interface EnterpriseTaxProfileFilter {
  taxpayerType?: TaxpayerType;
  includeSocialSecurity?: boolean;
  includePropertyTax?: boolean;
  includeDisabilityFund?: boolean;
}

/**
 * Tailors a city tax/social-security rule pack to the enterprise taxpayer profile
 * (general vs small-scale taxpayer, optional social security / property tax / disability fund).
 */
export function applyEnterpriseTaxProfileToPack(
  pack: RulePackDefinition,
  profile: EnterpriseTaxProfileFilter = {}
): RulePackDefinition {
  const taxpayerType = profile.taxpayerType ?? 'general';
  const includeSocialSecurity = profile.includeSocialSecurity ?? true;
  const includePropertyTax = profile.includePropertyTax ?? true;
  const includeDisabilityFund = profile.includeDisabilityFund ?? true;

  const filteredRules = pack.rules
    .filter((rule) => {
      if (
        (rule.ruleCode === 'tj_social_security' ||
          (rule.ruleCode.startsWith('global_') && rule.category === 'social_security')) &&
        !includeSocialSecurity
      ) {
        return false;
      }
      if (rule.ruleCode === 'city_property_tax' && !includePropertyTax) return false;
      if (rule.ruleCode === 'city_disability_fund' && !includeDisabilityFund) return false;
      return true;
    })
    .map((rule) => {
      if (taxpayerType === 'small_scale' && rule.ruleCode === 'tj_monthly_tax') {
        return {
          ...rule,
          title: '按月个人所得税扣缴申报（小规模纳税人）',
          description:
            '小规模纳税人增值税按季申报，但全员全额扣缴个人所得税仍须按月在法定征期内办理。',
        };
      }
      if (taxpayerType === 'small_scale' && rule.ruleCode === 'tj_quarterly_tax') {
        return {
          ...rule,
          title: '按季申报税费（小规模增值税/企税预缴/印花税等）',
          description: '小规模纳税人季度集中申报（1/4/7/10 月）：增值税、企业所得税预缴及印花税等。',
        };
      }
      return rule;
    });

  return {
    ...pack,
    rules: filteredRules,
  };
}

export const ONBOARDING_FINANCE_TEMPLATE_CODES = [
  'tpl_invoice_verify',
  'tpl_monthly_payroll',
  'tpl_monthly_closing',
  'tpl_annual_report',
] as const;

/**
 * Generates common enterprise finance recurring milestones (invoice verification/clearing,
 * monthly payroll, monthly closing, and annual enterprise publicity report).
 */
export function generateFinanceTemplateOccurrences(
  year: number,
  templates: OnboardingFinanceTemplates = {},
  holidayMap: HolidayMap = buildHolidayMap()
): GeneratedOccurrenceDraft[] {
  const drafts: GeneratedOccurrenceDraft[] = [];

  if (templates.includeInvoiceCheck) {
    for (let m = 1; m <= 12; m++) {
      const periodKey = `${year}-${pad2(m)}`;
      const maxD = daysInMonth(year, m);
      const startDate = formatYmd(year, m, Math.min(25, maxD));
      const deadlineDate = lastWorkdayOfMonth(year, m, holidayMap);
      drafts.push({
        ruleCode: 'tpl_invoice_verify',
        periodKey,
        category: 'invoice',
        title: '月末进项专票勾选认证与税务清卡核对',
        description: '核对当月抵扣联勾选确认、销项发票开具及税务数字账户抄报清卡状态。',
        startDate: startDate <= deadlineDate ? startDate : deadlineDate,
        deadlineDate,
        requireDualReview: false,
        reminders: DEFAULT_TAX_REMINDERS,
      });
    }
  }

  if (templates.includePayroll) {
    const payrollDay = Math.min(28, Math.max(1, Math.round(templates.payrollDay || 15)));
    for (let m = 1; m <= 12; m++) {
      const periodKey = `${year}-${pad2(m)}`;
      const maxD = daysInMonth(year, m);
      const clampedDay = Math.min(payrollDay, maxD);
      const nominalDate = formatYmd(year, m, clampedDay);
      const rolledDate = nextWorkdayOnOrAfter(nominalDate, holidayMap);
      const startDay = Math.max(1, clampedDay - 2);
      const startDate = formatYmd(year, m, startDay);
      drafts.push({
        ruleCode: 'tpl_monthly_payroll',
        periodKey,
        category: 'treasury',
        title: `员工月度工资发放与个税算薪核对（每月 ${clampedDay} 日）`,
        description: `按每月 ${clampedDay} 日发薪口径核对考勤、五险一金扣款与代扣个税，确认资金头寸并复核发放。`,
        startDate: startDate <= rolledDate ? startDate : rolledDate,
        deadlineDate: rolledDate,
        requireDualReview: true,
        reminders: DEFAULT_TAX_REMINDERS,
        isRolloverExtended: rolledDate !== nominalDate,
        rolloverReason:
          rolledDate !== nominalDate ? '发薪日逢非工作日顺延至下一工作日（如企业习惯提前发放可手工调整）' : undefined,
      });
    }
  }

  if (templates.includeClosing) {
    const closingDay = Math.min(31, Math.max(1, Math.round(templates.closingDay || 28)));
    for (let m = 1; m <= 12; m++) {
      const periodKey = `${year}-${pad2(m)}`;
      const maxD = daysInMonth(year, m);
      const clampedDay = Math.min(closingDay, maxD);
      const deadlineDate = formatYmd(year, m, clampedDay);
      const startDay = Math.max(1, clampedDay - 3);
      const startDate = formatYmd(year, m, startDay);
      drafts.push({
        ruleCode: 'tpl_monthly_closing',
        periodKey,
        category: 'closing',
        title: '月末结账、成本结转与财务报表出具',
        description: '完成银行对账、费用计提摊销、损益结转与月度三大财务报表核对。',
        startDate,
        deadlineDate,
        requireDualReview: false,
        reminders: DEFAULT_TAX_REMINDERS,
      });
    }
  }

  if (templates.includeAnnualReport) {
    const periodKey = `${year}-06`;
    drafts.push({
      ruleCode: 'tpl_annual_report',
      periodKey,
      category: 'closing',
      title: `市场监管工商企业年报公示（${year - 1} 年度）`,
      description: '法定公示期为每年 1 月 1 日至 6 月 30 日，逾期未报将被列入经营异常名录。',
      startDate: `${year}-06-01`,
      deadlineDate: `${year}-06-30`,
      requireDualReview: true,
      reminders: DEFAULT_TAX_REMINDERS,
    });
  }

  return drafts;
}

/**
 * Parses either structured CSV lines OR pasted Chinese tax/statistics notice prose
 * into normalized NoticeImportEntry rows.
 *
 * Supported CSV format (header optional):
 *   category,title,start_date,deadline_date,description
 *   tax,按月申报税费,2027-01-01,2027-01-15,1月征期
 *
 * Supported Chinese notice text format:
 *   "2027年1月申报纳税期限截至1月15日，2月顺延至2月24日，5月顺延至5月22日..."
 */
export function parseNoticeOrCsv(
  rawText: string,
  fallbackYear = 2027,
  defaultCategory: TrackCategory = 'tax'
): NoticeImportEntry[] {
  const text = rawText.trim();
  if (!text) return [];

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Check CSV style: lines with commas & YYYY-MM-DD dates
  const csvEntries: NoticeImportEntry[] = [];
  for (const line of lines) {
    if (/^(category|类型|分类|事项类型|赛道|类别)\s*,/i.test(line)) continue;
    const cols = line.split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));
    if (cols.length >= 4 && /^\d{4}-\d{2}-\d{2}$/.test(cols[2]) && /^\d{4}-\d{2}-\d{2}$/.test(cols[3])) {
      const catRaw = cols[0].toLowerCase();
      const category: TrackCategory =
        catRaw === 'stats' || catRaw.includes('统计')
          ? 'stats'
          : catRaw === 'fx_rebate' || catRaw.includes('汇率') || catRaw.includes('外汇') || catRaw.includes('退税')
            ? 'fx_rebate'
            : catRaw === 'invoice' || catRaw.includes('发票') || catRaw.includes('清卡') || catRaw.includes('认证')
              ? 'invoice'
              : catRaw === 'social_security' || catRaw.includes('社保') || catRaw.includes('公积金')
                ? 'social_security'
                : catRaw === 'treasury' || catRaw.includes('资金') || catRaw.includes('发薪') || catRaw.includes('工资') || catRaw.includes('付款')
                  ? 'treasury'
                  : catRaw === 'closing' || catRaw.includes('结账') || catRaw.includes('关账') || catRaw.includes('年报') || catRaw.includes('审计')
                    ? 'closing'
                    : catRaw === 'other' || catRaw.includes('其他') || catRaw.includes('待办')
                      ? 'other'
                      : catRaw === 'note' || catRaw.includes('备注')
                        ? 'note'
                        : 'tax';
      csvEntries.push({
        periodKey: cols[3].slice(0, 7),
        category,
        title: cols[1] || '导入申报事项',
        startDate: cols[2],
        deadlineDate: cols[3],
        description: cols[4] ?? '',
      });
    }
  }
  if (csvEntries.length > 0) {
    return csvEntries;
  }

  // 2. Parse Chinese tax notice prose
  const yearMatch = text.match(/(20\d{2})\s*年/);
  const year = yearMatch ? Number(yearMatch[1]) : fallbackYear;
  const parsed: NoticeImportEntry[] = [];
  const seenMonths = new Set<number>();

  // Pattern A: "2月...顺延至2月24日" or "1月...截至1月15日" or "3月：3月15日"
  const regex =
    /(\d{1,2})\s*月[^。\n；;]{0,28}?(?:顺延至|截至|截止至|至|为|：|:)\s*(?:(\d{1,2})\s*月)?\s*(\d{1,2})\s*日/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const monthNum = Number(m[1]);
    const targetMonth = m[2] ? Number(m[2]) : monthNum;
    const targetDay = Number(m[3]);
    if (monthNum < 1 || monthNum > 12 || targetMonth < 1 || targetMonth > 12 || targetDay < 1 || targetDay > 31) {
      continue;
    }
    if (seenMonths.has(monthNum)) continue;
    seenMonths.add(monthNum);

    const periodKey = `${year}-${pad2(monthNum)}`;
    const startDate = formatYmd(year, monthNum, 1);
    const deadlineDate = formatYmd(year, targetMonth, Math.min(targetDay, daysInMonth(year, targetMonth)));
    parsed.push({
      periodKey,
      category: defaultCategory,
      title:
        defaultCategory === 'tax'
          ? '按月申报税费（公告导入核验）'
          : defaultCategory === 'stats'
            ? '统计申报（公告导入）'
            : '导入申报事项',
      startDate,
      deadlineDate,
      description: `从公告原文解析：${m[0]}`,
    });
  }

  return parsed.sort((a, b) => a.periodKey.localeCompare(b.periodKey));
}
