import { buildHolidayMap, DEFAULT_CN_HOLIDAYS, type HolidayMap } from './holidays.js';
import { buildCityTaxPack, CHINA_CITY_PROFILES, ESCALATING_TAX_REMINDERS } from './rule-packs.js';
import type {
  CityProfile,
  HolidayEntry,
  RulePackDefinition,
  RulePackRule,
} from './types.js';

/**
 * Public / bank holidays (2026 & 2027) for 8 major international jurisdictions
 * so deadline rollover (`next_workday`) strictly respects each country's own holidays.
 */
export const GLOBAL_HOLIDAYS_BY_COUNTRY: Record<string, HolidayEntry[]> = {
  US: [
    // 2026 Federal Holidays (OPM / IRS observed)
    { date: '2026-01-01', year: 2026, name: "New Year's Day", type: 'holiday' },
    { date: '2026-01-19', year: 2026, name: 'Martin Luther King Jr. Day', type: 'holiday' },
    { date: '2026-02-16', year: 2026, name: "Washington's Birthday", type: 'holiday' },
    { date: '2026-05-25', year: 2026, name: 'Memorial Day', type: 'holiday' },
    { date: '2026-06-19', year: 2026, name: 'Juneteenth National Independence Day', type: 'holiday' },
    { date: '2026-07-03', year: 2026, name: 'Independence Day (Observed)', type: 'holiday' },
    { date: '2026-09-07', year: 2026, name: 'Labor Day', type: 'holiday' },
    { date: '2026-10-12', year: 2026, name: 'Columbus Day', type: 'holiday' },
    { date: '2026-11-11', year: 2026, name: 'Veterans Day', type: 'holiday' },
    { date: '2026-11-26', year: 2026, name: 'Thanksgiving Day', type: 'holiday' },
    { date: '2026-12-25', year: 2026, name: 'Christmas Day', type: 'holiday' },
    // 2027 Federal Holidays
    { date: '2027-01-01', year: 2027, name: "New Year's Day", type: 'holiday' },
    { date: '2027-01-18', year: 2027, name: 'Martin Luther King Jr. Day', type: 'holiday' },
    { date: '2027-02-15', year: 2027, name: "Washington's Birthday", type: 'holiday' },
    { date: '2027-05-31', year: 2027, name: 'Memorial Day', type: 'holiday' },
    { date: '2027-06-18', year: 2027, name: 'Juneteenth (Observed)', type: 'holiday' },
    { date: '2027-07-05', year: 2027, name: 'Independence Day (Observed)', type: 'holiday' },
    { date: '2027-09-06', year: 2027, name: 'Labor Day', type: 'holiday' },
    { date: '2027-10-11', year: 2027, name: 'Columbus Day', type: 'holiday' },
    { date: '2027-11-11', year: 2027, name: 'Veterans Day', type: 'holiday' },
    { date: '2027-11-25', year: 2027, name: 'Thanksgiving Day', type: 'holiday' },
    { date: '2027-12-24', year: 2027, name: 'Christmas Day (Observed)', type: 'holiday' },
  ],
  GB: [
    // 2026 UK (England & Wales) Bank Holidays
    { date: '2026-01-01', year: 2026, name: "New Year's Day", type: 'holiday' },
    { date: '2026-04-03', year: 2026, name: 'Good Friday', type: 'holiday' },
    { date: '2026-04-06', year: 2026, name: 'Easter Monday', type: 'holiday' },
    { date: '2026-05-04', year: 2026, name: 'Early May Bank Holiday', type: 'holiday' },
    { date: '2026-05-25', year: 2026, name: 'Spring Bank Holiday', type: 'holiday' },
    { date: '2026-08-31', year: 2026, name: 'Summer Bank Holiday', type: 'holiday' },
    { date: '2026-12-25', year: 2026, name: 'Christmas Day', type: 'holiday' },
    { date: '2026-12-28', year: 2026, name: 'Boxing Day (Substitute)', type: 'holiday' },
    // 2027 UK Bank Holidays
    { date: '2027-01-01', year: 2027, name: "New Year's Day", type: 'holiday' },
    { date: '2027-03-26', year: 2027, name: 'Good Friday', type: 'holiday' },
    { date: '2027-03-29', year: 2027, name: 'Easter Monday', type: 'holiday' },
    { date: '2027-05-03', year: 2027, name: 'Early May Bank Holiday', type: 'holiday' },
    { date: '2027-05-31', year: 2027, name: 'Spring Bank Holiday', type: 'holiday' },
    { date: '2027-08-30', year: 2027, name: 'Summer Bank Holiday', type: 'holiday' },
    { date: '2027-12-27', year: 2027, name: 'Christmas Day (Substitute)', type: 'holiday' },
    { date: '2027-12-28', year: 2027, name: 'Boxing Day (Substitute)', type: 'holiday' },
  ],
  CA: [
    // 2026 Canada Federal Statutory Holidays
    { date: '2026-01-01', year: 2026, name: "New Year's Day", type: 'holiday' },
    { date: '2026-04-03', year: 2026, name: 'Good Friday', type: 'holiday' },
    { date: '2026-05-18', year: 2026, name: 'Victoria Day', type: 'holiday' },
    { date: '2026-07-01', year: 2026, name: 'Canada Day', type: 'holiday' },
    { date: '2026-09-07', year: 2026, name: 'Labour Day', type: 'holiday' },
    { date: '2026-09-30', year: 2026, name: 'National Day for Truth and Reconciliation', type: 'holiday' },
    { date: '2026-10-12', year: 2026, name: 'Thanksgiving Day', type: 'holiday' },
    { date: '2026-11-11', year: 2026, name: 'Remembrance Day', type: 'holiday' },
    { date: '2026-12-25', year: 2026, name: 'Christmas Day', type: 'holiday' },
    { date: '2026-12-26', year: 2026, name: 'Boxing Day', type: 'holiday' },
    // 2027 Canada Federal Statutory Holidays
    { date: '2027-01-01', year: 2027, name: "New Year's Day", type: 'holiday' },
    { date: '2027-03-26', year: 2027, name: 'Good Friday', type: 'holiday' },
    { date: '2027-05-24', year: 2027, name: 'Victoria Day', type: 'holiday' },
    { date: '2027-07-01', year: 2027, name: 'Canada Day', type: 'holiday' },
    { date: '2027-09-06', year: 2027, name: 'Labour Day', type: 'holiday' },
    { date: '2027-09-30', year: 2027, name: 'National Day for Truth and Reconciliation', type: 'holiday' },
    { date: '2027-10-11', year: 2027, name: 'Thanksgiving Day', type: 'holiday' },
    { date: '2027-11-11', year: 2027, name: 'Remembrance Day', type: 'holiday' },
    { date: '2027-12-25', year: 2027, name: 'Christmas Day', type: 'holiday' },
    { date: '2027-12-27', year: 2027, name: 'Christmas / Boxing Day (Observed)', type: 'holiday' },
  ],
  AU: [
    // 2026 Australia National Public Holidays
    { date: '2026-01-01', year: 2026, name: "New Year's Day", type: 'holiday' },
    { date: '2026-01-26', year: 2026, name: 'Australia Day', type: 'holiday' },
    { date: '2026-04-03', year: 2026, name: 'Good Friday', type: 'holiday' },
    { date: '2026-04-06', year: 2026, name: 'Easter Monday', type: 'holiday' },
    { date: '2026-04-25', year: 2026, name: 'Anzac Day', type: 'holiday' },
    { date: '2026-12-25', year: 2026, name: 'Christmas Day', type: 'holiday' },
    { date: '2026-12-28', year: 2026, name: 'Boxing Day (Observed)', type: 'holiday' },
    // 2027 Australia National Public Holidays
    { date: '2027-01-01', year: 2027, name: "New Year's Day", type: 'holiday' },
    { date: '2027-01-26', year: 2027, name: 'Australia Day', type: 'holiday' },
    { date: '2027-03-26', year: 2027, name: 'Good Friday', type: 'holiday' },
    { date: '2027-03-29', year: 2027, name: 'Easter Monday', type: 'holiday' },
    { date: '2027-04-26', year: 2027, name: 'Anzac Day (Observed)', type: 'holiday' },
    { date: '2027-12-27', year: 2027, name: 'Christmas Day (Observed)', type: 'holiday' },
    { date: '2027-12-28', year: 2027, name: 'Boxing Day (Observed)', type: 'holiday' },
  ],
  SG: [
    // 2026 Singapore Public Holidays (MOM)
    { date: '2026-01-01', year: 2026, name: "New Year's Day", type: 'holiday' },
    { date: '2026-02-17', year: 2026, name: 'Chinese New Year', type: 'holiday' },
    { date: '2026-02-18', year: 2026, name: 'Chinese New Year (Day 2)', type: 'holiday' },
    { date: '2026-03-21', year: 2026, name: 'Hari Raya Puasa', type: 'holiday' },
    { date: '2026-04-03', year: 2026, name: 'Good Friday', type: 'holiday' },
    { date: '2026-05-01', year: 2026, name: 'Labour Day', type: 'holiday' },
    { date: '2026-05-27', year: 2026, name: 'Hari Raya Haji', type: 'holiday' },
    { date: '2026-05-31', year: 2026, name: 'Vesak Day', type: 'holiday' },
    { date: '2026-06-01', year: 2026, name: 'Vesak Day (Observed)', type: 'holiday' },
    { date: '2026-08-09', year: 2026, name: 'National Day', type: 'holiday' },
    { date: '2026-08-10', year: 2026, name: 'National Day (Observed)', type: 'holiday' },
    { date: '2026-11-08', year: 2026, name: 'Deepavali', type: 'holiday' },
    { date: '2026-11-09', year: 2026, name: 'Deepavali (Observed)', type: 'holiday' },
    { date: '2026-12-25', year: 2026, name: 'Christmas Day', type: 'holiday' },
    // 2027 Singapore Public Holidays (projected)
    { date: '2027-01-01', year: 2027, name: "New Year's Day", type: 'holiday' },
    { date: '2027-02-06', year: 2027, name: 'Chinese New Year', type: 'holiday' },
    { date: '2027-02-07', year: 2027, name: 'Chinese New Year (Day 2)', type: 'holiday' },
    { date: '2027-02-08', year: 2027, name: 'Chinese New Year (Observed)', type: 'holiday' },
    { date: '2027-03-10', year: 2027, name: 'Hari Raya Puasa', type: 'holiday' },
    { date: '2027-03-26', year: 2027, name: 'Good Friday', type: 'holiday' },
    { date: '2027-05-01', year: 2027, name: 'Labour Day', type: 'holiday' },
    { date: '2027-05-17', year: 2027, name: 'Hari Raya Haji', type: 'holiday' },
    { date: '2027-05-20', year: 2027, name: 'Vesak Day', type: 'holiday' },
    { date: '2027-08-09', year: 2027, name: 'National Day', type: 'holiday' },
    { date: '2027-10-28', year: 2027, name: 'Deepavali', type: 'holiday' },
    { date: '2027-12-25', year: 2027, name: 'Christmas Day', type: 'holiday' },
  ],
  HK: [
    // 2026 Hong Kong General Holidays
    { date: '2026-01-01', year: 2026, name: '元旦 / First Day of January', type: 'holiday' },
    { date: '2026-02-17', year: 2026, name: '農曆年初一 / Lunar New Year', type: 'holiday' },
    { date: '2026-02-18', year: 2026, name: '農曆年初二 / 2nd Day of LNY', type: 'holiday' },
    { date: '2026-02-19', year: 2026, name: '農曆年初三 / 3rd Day of LNY', type: 'holiday' },
    { date: '2026-04-03', year: 2026, name: '耶穌受難節 / Good Friday', type: 'holiday' },
    { date: '2026-04-04', year: 2026, name: '耶穌受難節翌日', type: 'holiday' },
    { date: '2026-04-06', year: 2026, name: '清明節翌日 / Ching Ming', type: 'holiday' },
    { date: '2026-04-07', year: 2026, name: '復活節星期一翌日', type: 'holiday' },
    { date: '2026-05-01', year: 2026, name: '勞動節 / Labour Day', type: 'holiday' },
    { date: '2026-05-25', year: 2026, name: '佛誕翌日 / Buddha Birthday', type: 'holiday' },
    { date: '2026-06-19', year: 2026, name: '端午節 / Tuen Ng Festival', type: 'holiday' },
    { date: '2026-07-01', year: 2026, name: '香港特別行政區成立紀念日', type: 'holiday' },
    { date: '2026-09-26', year: 2026, name: '中秋節翌日', type: 'holiday' },
    { date: '2026-10-01', year: 2026, name: '國慶日 / National Day', type: 'holiday' },
    { date: '2026-10-19', year: 2026, name: '重陽節翌日 / Chung Yeung', type: 'holiday' },
    { date: '2026-12-25', year: 2026, name: '聖誕節 / Christmas Day', type: 'holiday' },
    { date: '2026-12-26', year: 2026, name: '聖誕節後第一個周日', type: 'holiday' },
    // 2027 Hong Kong General Holidays
    { date: '2027-01-01', year: 2027, name: '元旦 / First Day of January', type: 'holiday' },
    { date: '2027-02-06', year: 2027, name: '農曆年初一 / Lunar New Year', type: 'holiday' },
    { date: '2027-02-08', year: 2027, name: '農曆年初三 / 3rd Day of LNY', type: 'holiday' },
    { date: '2027-02-09', year: 2027, name: '農曆年初四（補假）', type: 'holiday' },
    { date: '2027-03-26', year: 2027, name: '耶穌受難節 / Good Friday', type: 'holiday' },
    { date: '2027-03-29', year: 2027, name: '復活節星期一 / Easter Monday', type: 'holiday' },
    { date: '2027-04-05', year: 2027, name: '清明節 / Ching Ming Festival', type: 'holiday' },
    { date: '2027-05-01', year: 2027, name: '勞動節 / Labour Day', type: 'holiday' },
    { date: '2027-05-13', year: 2027, name: '佛誕 / Buddha Birthday', type: 'holiday' },
    { date: '2027-06-09', year: 2027, name: '端午節 / Tuen Ng Festival', type: 'holiday' },
    { date: '2027-07-01', year: 2027, name: '香港特別行政區成立紀念日', type: 'holiday' },
    { date: '2027-09-16', year: 2027, name: '中秋節翌日', type: 'holiday' },
    { date: '2027-10-01', year: 2027, name: '國慶日 / National Day', type: 'holiday' },
    { date: '2027-10-08', year: 2027, name: '重陽節 / Chung Yeung Festival', type: 'holiday' },
    { date: '2027-12-25', year: 2027, name: '聖誕節 / Christmas Day', type: 'holiday' },
    { date: '2027-12-27', year: 2027, name: '聖誕節後第一個周日', type: 'holiday' },
  ],
  JP: [
    // 2026 Japan National Holidays
    { date: '2026-01-01', year: 2026, name: '元日', type: 'holiday' },
    { date: '2026-01-12', year: 2026, name: '成人の日', type: 'holiday' },
    { date: '2026-02-11', year: 2026, name: '建国記念の日', type: 'holiday' },
    { date: '2026-02-23', year: 2026, name: '天皇誕生日', type: 'holiday' },
    { date: '2026-03-20', year: 2026, name: '春分の日', type: 'holiday' },
    { date: '2026-04-29', year: 2026, name: '昭和の日', type: 'holiday' },
    { date: '2026-05-03', year: 2026, name: '憲法記念日', type: 'holiday' },
    { date: '2026-05-04', year: 2026, name: 'みどりの日', type: 'holiday' },
    { date: '2026-05-05', year: 2026, name: 'こどもの日', type: 'holiday' },
    { date: '2026-05-06', year: 2026, name: '振替休日', type: 'holiday' },
    { date: '2026-07-20', year: 2026, name: '海の日', type: 'holiday' },
    { date: '2026-08-11', year: 2026, name: '山の日', type: 'holiday' },
    { date: '2026-09-21', year: 2026, name: '敬老の日', type: 'holiday' },
    { date: '2026-09-22', year: 2026, name: '国民の休日', type: 'holiday' },
    { date: '2026-09-23', year: 2026, name: '秋分の日', type: 'holiday' },
    { date: '2026-10-12', year: 2026, name: 'スポーツの日', type: 'holiday' },
    { date: '2026-11-03', year: 2026, name: '文化の日', type: 'holiday' },
    { date: '2026-11-23', year: 2026, name: '勤労感謝の日', type: 'holiday' },
    // 2027 Japan National Holidays
    { date: '2027-01-01', year: 2027, name: '元日', type: 'holiday' },
    { date: '2027-01-11', year: 2027, name: '成人の日', type: 'holiday' },
    { date: '2027-02-11', year: 2027, name: '建国記念の日', type: 'holiday' },
    { date: '2027-02-23', year: 2027, name: '天皇誕生日', type: 'holiday' },
    { date: '2027-03-22', year: 2027, name: '春分の日（振替休日）', type: 'holiday' },
    { date: '2027-04-29', year: 2027, name: '昭和の日', type: 'holiday' },
    { date: '2027-05-03', year: 2027, name: '憲法記念日', type: 'holiday' },
    { date: '2027-05-04', year: 2027, name: 'みどりの日', type: 'holiday' },
    { date: '2027-05-05', year: 2027, name: 'こどもの日', type: 'holiday' },
    { date: '2027-07-19', year: 2027, name: '海の日', type: 'holiday' },
    { date: '2027-08-11', year: 2027, name: '山の日', type: 'holiday' },
    { date: '2027-09-20', year: 2027, name: '敬老の日', type: 'holiday' },
    { date: '2027-09-23', year: 2027, name: '秋分の日', type: 'holiday' },
    { date: '2027-10-11', year: 2027, name: 'スポーツの日', type: 'holiday' },
    { date: '2027-11-03', year: 2027, name: '文化の日', type: 'holiday' },
    { date: '2027-11-23', year: 2027, name: '勤労感謝の日', type: 'holiday' },
  ],
  DE: [
    // 2026 Germany Federal Public Holidays
    { date: '2026-01-01', year: 2026, name: 'Neujahr', type: 'holiday' },
    { date: '2026-04-03', year: 2026, name: 'Karfreitag', type: 'holiday' },
    { date: '2026-04-06', year: 2026, name: 'Ostermontag', type: 'holiday' },
    { date: '2026-05-01', year: 2026, name: 'Tag der Arbeit', type: 'holiday' },
    { date: '2026-05-14', year: 2026, name: 'Christi Himmelfahrt', type: 'holiday' },
    { date: '2026-05-25', year: 2026, name: 'Pfingstmontag', type: 'holiday' },
    { date: '2026-10-03', year: 2026, name: 'Tag der Deutschen Einheit', type: 'holiday' },
    { date: '2026-12-25', year: 2026, name: '1. Weihnachtstag', type: 'holiday' },
    { date: '2026-12-26', year: 2026, name: '2. Weihnachtstag', type: 'holiday' },
    // 2027 Germany Federal Public Holidays
    { date: '2027-01-01', year: 2027, name: 'Neujahr', type: 'holiday' },
    { date: '2027-03-26', year: 2027, name: 'Karfreitag', type: 'holiday' },
    { date: '2027-03-29', year: 2027, name: 'Ostermontag', type: 'holiday' },
    { date: '2027-05-01', year: 2027, name: 'Tag der Arbeit', type: 'holiday' },
    { date: '2027-05-06', year: 2027, name: 'Christi Himmelfahrt', type: 'holiday' },
    { date: '2027-05-17', year: 2027, name: 'Pfingstmontag', type: 'holiday' },
    { date: '2027-10-03', year: 2027, name: 'Tag der Deutschen Einheit', type: 'holiday' },
    { date: '2027-12-25', year: 2027, name: '1. Weihnachtstag', type: 'holiday' },
    { date: '2027-12-26', year: 2027, name: '2. Weihnachtstag', type: 'holiday' },
  ],
};

export const GLOBAL_REGION_PROFILES: CityProfile[] = [
  {
    code: 'US-FED',
    name: '美国 · 联邦税务 (US IRS)',
    countryCode: 'US',
    countryName: '美国',
    countryNameEn: 'United States',
    flag: '🇺🇸',
    taxAuthority: 'IRS (Internal Revenue Service)',
    currency: 'USD',
    timezone: 'America/New_York',
    isInternational: true,
    fiscalYearNote: '自然年度（1月1日–12月31日）联邦通用口径；州税与销售税可按需追加自定义规则',
    highlights: [
      '月度联邦薪资税预缴（Form 941 Deposit · 每月15日）',
      '季度 Form 941 薪资季报（1/4/7/10 月末）与预估税（1/4/6/9 月15日）',
      '年度 W-2 / 1099-NEC（1/31）、S-Corp/合伙（3/15）、C-Corp/个人 1040（4/15）',
    ],
    socialSecurityWindow: '月度薪资税预缴每月 15 日；Form 941 季报 1/4/7/10 月末',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 15,
    propertyTaxMonths: [],
    propertyTaxNote: '各州销售税与州税请结合注册州追加自定义周期规则',
    disabilityFundMonths: [1, 1],
    disabilityFundNote: '年度 W-2 与 1099-NEC 申报（1月31日截止）',
    officialUrl: 'https://www.irs.gov/filing/individuals/when-to-file',
    verified2026: false,
    note: '内置美国 IRS 联邦税、薪资税 Form 941、预估税与 W-2/1099/1120/1040 标准日历（按美国联邦节假日顺延）',
  },
  {
    code: 'GB-UK',
    name: '英国 · HMRC 财税 (UK)',
    countryCode: 'GB',
    countryName: '英国',
    countryNameEn: 'United Kingdom',
    flag: '🇬🇧',
    taxAuthority: 'HMRC (HM Revenue & Customs)',
    currency: 'GBP',
    timezone: 'Europe/London',
    isInternational: true,
    fiscalYearNote: '英国个人税务年度为 4月6日–次年4月5日；VAT 季报按每季结束后 1个月+7天',
    highlights: [
      '月度 PAYE & 国民保险电子缴款（每月22日）',
      '季度 VAT Return 申报与缴款（标准自然季 2/5/8/11 月7日）',
      'Self Assessment 个人报税（1/31）、预缴款（7/31）及 P11D（7/6）',
    ],
    socialSecurityWindow: 'PAYE & National Insurance 电子缴款每月 22 日截止',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 22,
    propertyTaxMonths: [],
    propertyTaxNote: '公司税（Corporation Tax）按财年结束后 9 个月零 1 天缴纳、12 个月内申报',
    disabilityFundMonths: [7, 7],
    disabilityFundNote: '雇主福利申报 Form P11D（7月6日截止）',
    officialUrl: 'https://www.gov.uk/browse/business/business-tax',
    verified2026: false,
    note: '内置英国 HMRC PAYE、VAT 季报、Self Assessment 与 P11D 标准日历（按英国银行假日顺延）',
  },
  {
    code: 'CA-FED',
    name: '加拿大 · CRA 联邦 (Canada)',
    countryCode: 'CA',
    countryName: '加拿大',
    countryNameEn: 'Canada',
    flag: '🇨🇦',
    taxAuthority: 'CRA (Canada Revenue Agency)',
    currency: 'CAD',
    timezone: 'America/Toronto',
    isInternational: true,
    fiscalYearNote: '自然年度（1月1日–12月31日）联邦口径；魁北克省 QST 等省级税可追加规则',
    highlights: [
      '月度 Payroll 薪资预扣缴款（CPP/EI/个税 · 每月15日）',
      '季度 GST/HST 申报与缴款（1/4/7/10 月末）',
      '年度 T4/T5（2/28）、个人 T1（4/30）、自雇 T1（6/15）、公司 T2（6/30）',
    ],
    socialSecurityWindow: '月度 Payroll 预扣（CPP/EI/Tax）次月 15 日截止',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 15,
    propertyTaxMonths: [],
    propertyTaxNote: '省级销售税（PST/QST）可按所在省追加自定义规则',
    disabilityFundMonths: [2, 2],
    disabilityFundNote: '年度 T4/T5 信息申报表（2月底截止）',
    officialUrl: 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/important-dates-corporations.html',
    verified2026: false,
    note: '内置加拿大 CRA 薪资预扣、GST/HST 季报与 T4/T1/T2 联邦日历（按加拿大法定假日顺延）',
  },
  {
    code: 'AU-FED',
    name: '澳大利亚 · ATO 财税 (Australia)',
    countryCode: 'AU',
    countryName: '澳大利亚',
    countryNameEn: 'Australia',
    flag: '🇦🇺',
    taxAuthority: 'ATO (Australian Taxation Office)',
    currency: 'AUD',
    timezone: 'Australia/Sydney',
    isInternational: true,
    fiscalYearNote: '澳洲财年为每年 7月1日–次年6月30日（EOFY）',
    highlights: [
      '季度 BAS（Business Activity Statement · 2/4/7/10 月28日）',
      '季度 Superannuation Guarantee 养老金缴款（1/4/7/10 月28日）',
      '年度 STP 终结申报（7/14）、FBT（5/21）、EOFY 所得税申报（10/31）',
    ],
    socialSecurityWindow: 'Superannuation Guarantee 养老金按季于 1/4/7/10 月 28 日截止',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 28,
    propertyTaxMonths: [],
    propertyTaxNote: '各州 Payroll Tax 按州起征点与月/年频次可另行添加',
    disabilityFundMonths: [7, 7],
    disabilityFundNote: 'STP（Single Touch Payroll）年度终结（7月14日）',
    officialUrl: 'https://www.ato.gov.au/tax-and-super-professionals/prepare-and-lodge/lodgment-program-dates',
    verified2026: false,
    note: '内置澳大利亚 ATO BAS、Super 养老金、STP 与 EOFY 年度报税日历（按澳洲国家假日顺延）',
  },
  {
    code: 'SG-NAT',
    name: '新加坡 · IRAS & CPF (Singapore)',
    countryCode: 'SG',
    countryName: '新加坡',
    countryNameEn: 'Singapore',
    flag: '🇸🇬',
    taxAuthority: 'IRAS / CPF Board',
    currency: 'SGD',
    timezone: 'Asia/Singapore',
    isInternational: true,
    fiscalYearNote: '公司税 ECI 须于财年结束后 3 个月内提交，Form C-S/C 统一于每年 11月30日截止',
    highlights: [
      '月度 CPF 公积金缴纳（次月14日截止）',
      '季度 GST 消费税申报与缴款（1/4/7/10 月末）',
      '年度 AIS/IR8A（3/1）、个人报税 e-Filing（4/18）、公司税 Form C-S/C（11/30）',
    ],
    socialSecurityWindow: 'CPF 公积金每月 14 日截止（逢假日顺延至下一工作日）',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 14,
    propertyTaxMonths: [],
    propertyTaxNote: 'ACRA 公司年审按财年结束后 7 个月内完成',
    disabilityFundMonths: [3, 3],
    disabilityFundNote: '雇主薪资申报 AIS / Form IR8A（3月1日截止）',
    officialUrl: 'https://www.iras.gov.sg/taxes/corporate-income-tax',
    verified2026: false,
    note: '内置新加坡 CPF、GST 季报、IR8A、个人税与公司税 Form C-S/C 日历（按新加坡公共假日顺延）',
  },
  {
    code: 'HK-SAR',
    name: '中国香港 · IRD & MPF (Hong Kong)',
    countryCode: 'HK',
    countryName: '中国香港',
    countryNameEn: 'Hong Kong',
    flag: '🇭🇰',
    taxAuthority: '香港税务局 IRD / 积金局 MPFA',
    currency: 'HKD',
    timezone: 'Asia/Hong_Kong',
    isInternational: true,
    fiscalYearNote: '香港课税年度为 4月1日–次年3月31日；无增值税/消费税',
    highlights: [
      '月度强积金 MPF 供款（次月10日截止）',
      '年度雇主报税表 BIR56A / IR56B（4月初发出，通常5月初1个月内提交）',
      '利得税表 BIR51/52（基准5月初，D/M/N 结账期可享整批延期）与个人报税 BIR60（6月初）',
    ],
    socialSecurityWindow: '强积金 MPF 供款日为次月 10 日（逢公众假期顺延）',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 10,
    propertyTaxMonths: [],
    propertyTaxNote: '商业登记证（BR）与公司注册处周年申报表 NAR1 可按成立周年日追加',
    disabilityFundMonths: [5, 5],
    disabilityFundNote: '雇主报税表 BIR56A / IR56B 年度申报',
    officialUrl: 'https://www.ird.gov.hk/chi/tax/bus.htm',
    verified2026: false,
    note: '内置香港强积金 MPF、雇主报税表、利得税与个人报税基准日历（按香港公众假期顺延）',
  },
  {
    code: 'JP-NAT',
    name: '日本 · 国税庁 NTA (Japan)',
    countryCode: 'JP',
    countryName: '日本',
    countryNameEn: 'Japan',
    flag: '🇯🇵',
    taxAuthority: '国税庁 (NTA)',
    currency: 'JPY',
    timezone: 'Asia/Tokyo',
    isInternational: true,
    fiscalYearNote: '日本标准法人多为 3月决算（5月31日申报）；个人所得税为自然年度',
    highlights: [
      '月度源泉所得税纳付（每月10日）与社会保险料纳付（月末）',
      '年度法定调书/给与支付报告书（1/31）、个人确定申告（3/15）、个人消费税（3/31）',
      '法人税与消费税确定申告（3月决算法人标准 5/31）与劳动保险年度更新（7/10）',
    ],
    socialSecurityWindow: '社会保险料（健康保险/厚生年金）次月末纳付；源泉税每月 10 日',
    socialSecurityStartDay: 1,
    socialSecurityEndDay: 31,
    propertyTaxMonths: [],
    propertyTaxNote: '非 3 月决算法人可直接在规则包修改法人税申报月份',
    disabilityFundMonths: [7, 7],
    disabilityFundNote: '劳动保险年度更新（每年 6/1–7/10）',
    officialUrl: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/index2.htm',
    verified2026: false,
    note: '内置日本源泉所得税、社会保险、确定申告与 3月决算法人税标准日历（按日本法定祝日顺延）',
  },
  {
    code: 'DE-FED',
    name: '德国 · Finanzamt / ELSTER (Germany)',
    countryCode: 'DE',
    countryName: '德国',
    countryNameEn: 'Germany',
    flag: '🇩🇪',
    taxAuthority: 'Finanzamt / ELSTER',
    currency: 'EUR',
    timezone: 'Europe/Berlin',
    isInternational: true,
    fiscalYearNote: '自然年度（1月1日–12月31日）；如申请 Dauerfristverlängerung 可顺延 1 个月',
    highlights: [
      '月度增值税预申报 UStVA & 工资税 Lohnsteuer（次月10日截止）',
      '月度社会保险 Sozialversicherung 缴款（月末倒数第3个银行工作日）',
      '季度所得税预缴（3/6/9/12 月10日）与年度税务申报（自报标准 7/31）',
    ],
    socialSecurityWindow: '社会保险（Sozialversicherung）于月末倒数第 3 个银行工作日缴款',
    socialSecurityStartDay: 20,
    socialSecurityEndDay: 27,
    propertyTaxMonths: [],
    propertyTaxNote: '若聘请 Steuerberater（税务师），年度报税期限通常可延至次年 2 月底或 4 月底',
    disabilityFundMonths: [7, 7],
    disabilityFundNote: '年度所得税/公司税自报标准截止日（7月31日）',
    officialUrl: 'https://www.elster.de/',
    verified2026: false,
    note: '内置德国 ELSTER 增值税预申报 UStVA、工资税、社保与季度预缴标准日历（按德国联邦假日顺延）',
  },
];

/**
 * China cities enriched with country-level metadata while keeping all legacy fields intact.
 */
export const ENRICHED_CHINA_PROFILES: CityProfile[] = CHINA_CITY_PROFILES.map((c) => ({
  ...c,
  countryCode: 'CN',
  countryName: '中国大陆',
  countryNameEn: 'China Mainland',
  flag: '🇨🇳',
  taxAuthority: '国家税务总局 (STA)',
  currency: 'CNY',
  timezone: 'Asia/Shanghai',
  isInternational: false,
  fiscalYearNote: '自然年度（1月1日–12月31日）；月/季主税按《征管法》109 条顺延',
  highlights: [
    '月度/季度主税征期（每月15日，遇国办长假自动顺延）',
    `企业社会保险费（${c.socialSecurityWindow}）`,
    '年度企业所得税汇算清缴（5月31日）与工商年报公示（6月30日）',
  ],
}));

/**
 * Unified region catalog across all 9 core jurisdictions (CN multi-city + 8 global regions).
 */
export const ALL_REGION_PROFILES: CityProfile[] = [
  ...ENRICHED_CHINA_PROFILES,
  ...GLOBAL_REGION_PROFILES,
];

export interface CountryGroupOption {
  countryCode: string;
  countryName: string;
  countryNameEn: string;
  flag: string;
  taxAuthority: string;
  currency: string;
  defaultRegionCode: string;
  regions: CityProfile[];
}

export const GLOBAL_COUNTRY_GROUPS: CountryGroupOption[] = [
  {
    countryCode: 'CN',
    countryName: '中国大陆',
    countryNameEn: 'China Mainland',
    flag: '🇨🇳',
    taxAuthority: '国家税务总局 (STA)',
    currency: 'CNY',
    defaultRegionCode: 'CN-000000',
    regions: ENRICHED_CHINA_PROFILES,
  },
  ...GLOBAL_REGION_PROFILES.map((r) => ({
    countryCode: r.countryCode!,
    countryName: r.countryName!,
    countryNameEn: r.countryNameEn!,
    flag: r.flag!,
    taxAuthority: r.taxAuthority!,
    currency: r.currency!,
    defaultRegionCode: r.code,
    regions: [r],
  })),
];

export function isChinaRegionCode(regionCode: string | undefined | null): boolean {
  return !regionCode || regionCode.startsWith('CN-');
}

export function getCountryCodeForRegion(regionCode: string | undefined | null): string {
  if (!regionCode) return 'CN';
  const found = ALL_REGION_PROFILES.find((r) => r.code === regionCode);
  if (found?.countryCode) return found.countryCode;
  if (regionCode.startsWith('CN-')) return 'CN';
  return regionCode.slice(0, 2).toUpperCase();
}

export function findRegionProfile(regionCode: string | undefined | null): CityProfile {
  if (regionCode) {
    const found = ALL_REGION_PROFILES.find((r) => r.code === regionCode);
    if (found) return found;
  }
  return ENRICHED_CHINA_PROFILES[ENRICHED_CHINA_PROFILES.length - 1];
}

export function getHolidayMapForRegion(
  regionCode: string,
  cnHolidayEntries?: HolidayEntry[]
): HolidayMap {
  if (isChinaRegionCode(regionCode)) {
    return buildHolidayMap(
      cnHolidayEntries && cnHolidayEntries.length > 0 ? cnHolidayEntries : DEFAULT_CN_HOLIDAYS
    );
  }
  const countryCode = getCountryCodeForRegion(regionCode);
  const entries = GLOBAL_HOLIDAYS_BY_COUNTRY[countryCode] ?? [];
  return buildHolidayMap(entries);
}

/**
 * All rule codes generated by international packs, so region switches cleanly
 * prune/regenerate pending system rules without touching filed or manually locked items.
 */
export const GLOBAL_SYSTEM_RULE_CODES = [
  // US
  'global_us_payroll_monthly',
  'global_us_form941_quarterly',
  'global_us_estimated_tax',
  'global_us_w2_1099',
  'global_us_scorp_partnership',
  'global_us_ccorp_individual',
  // UK
  'global_gb_paye_monthly',
  'global_gb_vat_quarterly',
  'global_gb_self_assessment',
  'global_gb_p11d_annual',
  'global_gb_poa_second',
  // CA
  'global_ca_payroll_monthly',
  'global_ca_gst_hst_quarterly',
  'global_ca_t4_t5_annual',
  'global_ca_t1_personal',
  'global_ca_t1_self_employed',
  'global_ca_t2_corporate',
  // AU
  'global_au_bas_quarterly',
  'global_au_super_quarterly',
  'global_au_fbt_annual',
  'global_au_stp_finalisation',
  'global_au_eofy_tax_return',
  // SG
  'global_sg_cpf_monthly',
  'global_sg_gst_quarterly',
  'global_sg_ais_ir8a',
  'global_sg_personal_tax',
  'global_sg_corporate_form_cs',
  // HK
  'global_hk_mpf_monthly',
  'global_hk_employer_bir56a',
  'global_hk_profits_tax_base',
  'global_hk_individual_bir60',
  // JP
  'global_jp_withholding_monthly',
  'global_jp_social_ins_monthly',
  'global_jp_hotei_chosho',
  'global_jp_kakutei_shinkoku',
  'global_jp_individual_vat',
  'global_jp_corp_tax_mar',
  'global_jp_labor_ins_annual',
  // DE
  'global_de_ustva_lohnsteuer',
  'global_de_sozialversicherung',
  'global_de_quarterly_prepay',
  'global_de_annual_return',
] as const;

export const CHINA_SYSTEM_RULE_CODES = [
  'tj_monthly_tax',
  'tj_quarterly_tax',
  'tj_social_security',
  'city_property_tax',
  'city_disability_fund',
  'tj_cit_annual',
] as const;

export const ALL_SYSTEM_TAX_PACK_RULE_CODES = [
  ...CHINA_SYSTEM_RULE_CODES,
  ...GLOBAL_SYSTEM_RULE_CODES,
] as const;

function buildGlobalRules(regionCode: string, year: number): RulePackRule[] {
  const prevYear = year - 1;
  switch (regionCode) {
    case 'US-FED':
      return [
        {
          ruleCode: 'global_us_payroll_monthly',
          category: 'social_security',
          title: '美国联邦月度薪资税预缴（Federal Payroll Tax Deposit）',
          description: 'Monthly depositor payroll tax deposit (federal income tax, Social Security & Medicare) due on the 15th of the following month (IRS EFTPS).',
          frequency: 'monthly',
          windowStartDay: 1,
          defaultDeadlineDay: 15,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_us_form941_quarterly',
          category: 'tax',
          title: '美国季度薪资税申报（IRS Form 941 Quarterly）',
          description: 'Employer Quarterly Federal Tax Return due last day of the month following each quarter (Jan 31, Apr 30, Jul 31, Oct 31).',
          frequency: 'quarterly',
          months: [1, 4, 7, 10],
          windowStartDay: 1,
          defaultDeadlineDay: 31,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_us_estimated_tax',
          category: 'tax',
          title: '美国联邦季度预估税（Estimated Tax · Form 1040-ES / 1120-W）',
          description: 'Quarterly federal estimated tax payments due Jan 15, Apr 15, Jun 15, and Sep 15.',
          frequency: 'quarterly',
          months: [1, 4, 6, 9],
          windowStartDay: 1,
          defaultDeadlineDay: 15,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_us_w2_1099',
          category: 'closing',
          title: `美国年度 W-2 / 1099-NEC 申报与发放（${prevYear} 年度）`,
          description: `Furnish and e-file Form W-2 and Form 1099-NEC for tax year ${prevYear} by January 31.`,
          frequency: 'annual',
          months: [1],
          windowStartDay: 10,
          defaultDeadlineDay: 31,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_us_scorp_partnership',
          category: 'tax',
          title: `美国 S-Corp / 合伙企业年度报税（Form 1120-S / 1065 · ${prevYear}）`,
          description: `Calendar-year S-Corporation (Form 1120-S) and Partnership (Form 1065) federal returns or extension Form 7004 due March 15.`,
          frequency: 'annual',
          months: [3],
          windowStartDay: 1,
          defaultDeadlineDay: 15,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_us_ccorp_individual',
          category: 'tax',
          title: `美国 C-Corp / 个人年度联邦报税（Form 1120 / 1040 · ${prevYear}）`,
          description: `Federal income tax filing deadline for C-Corporations (Form 1120) and Individuals (Form 1040) due April 15.`,
          frequency: 'annual',
          months: [4],
          windowStartDay: 1,
          defaultDeadlineDay: 15,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
      ];

    case 'GB-UK':
      return [
        {
          ruleCode: 'global_gb_paye_monthly',
          category: 'social_security',
          title: '英国 HMRC 月度 PAYE 与国民保险缴款（PAYE & NIC）',
          description: 'Monthly PAYE Income Tax and National Insurance electronic payment due to HMRC by the 22nd (19th if paying by post).',
          frequency: 'monthly',
          windowStartDay: 6,
          defaultDeadlineDay: 22,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_gb_vat_quarterly',
          category: 'tax',
          title: '英国季度 VAT 申报与缴款（HMRC Quarterly VAT Return）',
          description: 'Standard calendar-quarter VAT Return & payment due 1 month + 7 days after quarter end (Feb 7, May 7, Aug 7, Nov 7).',
          frequency: 'quarterly',
          months: [2, 5, 8, 11],
          windowStartDay: 1,
          defaultDeadlineDay: 7,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_gb_self_assessment',
          category: 'tax',
          title: `英国 Self Assessment 个人年度在线报税与缴款（${prevYear - 1}/${String(prevYear).slice(2)} 税年）`,
          description: 'HMRC Self Assessment online tax return filing, balancing payment, and 1st Payment on Account due January 31.',
          frequency: 'annual',
          months: [1],
          windowStartDay: 1,
          defaultDeadlineDay: 31,
          rolloverPolicy: 'none',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_gb_p11d_annual',
          category: 'closing',
          title: '英国雇主福利申报（HMRC Form P11D & P11D(b)）',
          description: 'Report end-of-year employee expenses and benefits to HMRC by July 6 (Class 1A NIC payment due July 22).',
          frequency: 'annual',
          months: [7],
          windowStartDay: 1,
          defaultDeadlineDay: 6,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_gb_poa_second',
          category: 'tax',
          title: '英国 Self Assessment 第二期预缴税款（2nd Payment on Account）',
          description: 'Second Self Assessment Payment on Account due to HMRC by July 31.',
          frequency: 'annual',
          months: [7],
          windowStartDay: 15,
          defaultDeadlineDay: 31,
          rolloverPolicy: 'none',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
      ];

    case 'CA-FED':
      return [
        {
          ruleCode: 'global_ca_payroll_monthly',
          category: 'social_security',
          title: '加拿大月度薪资预扣缴款（CRA Payroll · CPP/EI/Tax）',
          description: 'Regular remitter payroll source deductions (CPP, EI, and federal/provincial income tax) due to CRA by the 15th of the next month.',
          frequency: 'monthly',
          windowStartDay: 1,
          defaultDeadlineDay: 15,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_ca_gst_hst_quarterly',
          category: 'tax',
          title: '加拿大季度 GST/HST 申报与缴款（CRA Quarterly GST/HST）',
          description: 'Quarterly GST/HST return and payment due one month after the end of each reporting period (Jan 31, Apr 30, Jul 31, Oct 31).',
          frequency: 'quarterly',
          months: [1, 4, 7, 10],
          windowStartDay: 1,
          defaultDeadlineDay: 31,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_ca_t4_t5_annual',
          category: 'closing',
          title: `加拿大年度 T4 / T5 申报与发放（${prevYear} 年度）`,
          description: `File and distribute ${prevYear} T4 (employment) and T5 (investment) information returns to CRA by the last day of February.`,
          frequency: 'annual',
          months: [2],
          windowStartDay: 1,
          defaultDeadlineDay: 31,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_ca_t1_personal',
          category: 'tax',
          title: `加拿大个人所得税年度申报与缴款（CRA T1 · ${prevYear}）`,
          description: `Personal income tax filing and balance-owing payment deadline for tax year ${prevYear} due April 30.`,
          frequency: 'annual',
          months: [4],
          windowStartDay: 1,
          defaultDeadlineDay: 30,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_ca_t1_self_employed',
          category: 'tax',
          title: `加拿大自雇人士 T1 报税截止（Self-Employed T1 · ${prevYear}）`,
          description: `Filing deadline for self-employed individuals and spouses/partners due June 15 (note: taxes owing are still due April 30).`,
          frequency: 'annual',
          months: [6],
          windowStartDay: 1,
          defaultDeadlineDay: 15,
          rolloverPolicy: 'next_workday',
          requireDualReview: false,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_ca_t2_corporate',
          category: 'tax',
          title: `加拿大公司所得税 T2 年度申报（Calendar-Year T2 · ${prevYear}）`,
          description: `Corporate T2 income tax return due 6 months after fiscal year-end (June 30 for Dec 31 year-end corporations).`,
          frequency: 'annual',
          months: [6],
          windowStartDay: 1,
          defaultDeadlineDay: 30,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
      ];

    case 'AU-FED':
      return [
        {
          ruleCode: 'global_au_bas_quarterly',
          category: 'tax',
          title: '澳大利亚季度 BAS 申报与缴款（ATO Quarterly BAS）',
          description: 'Quarterly Business Activity Statement (GST & PAYG withholding) due Feb 28 (Q2), Apr 28 (Q3), Jul 28 (Q4), and Oct 28 (Q1).',
          frequency: 'quarterly',
          months: [2, 4, 7, 10],
          windowStartDay: 1,
          defaultDeadlineDay: 28,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_au_super_quarterly',
          category: 'social_security',
          title: '澳大利亚季度养老金缴款（Superannuation Guarantee）',
          description: 'Quarterly employer Superannuation Guarantee contributions due Jan 28, Apr 28, Jul 28, and Oct 28.',
          frequency: 'quarterly',
          months: [1, 4, 7, 10],
          windowStartDay: 1,
          defaultDeadlineDay: 28,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_au_fbt_annual',
          category: 'tax',
          title: '澳大利亚雇员附加福利税（ATO FBT Return）',
          description: 'Fringe Benefits Tax (FBT) annual return (Apr 1–Mar 31 FBT year) due May 21 for self-lodgers.',
          frequency: 'annual',
          months: [5],
          windowStartDay: 1,
          defaultDeadlineDay: 21,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_au_stp_finalisation',
          category: 'closing',
          title: `澳大利亚年度 STP 薪资终结申报（Single Touch Payroll Finalisation · FY${year}）`,
          description: 'Employers must complete end-of-financial-year Single Touch Payroll (STP) finalisation declaration by July 14.',
          frequency: 'annual',
          months: [7],
          windowStartDay: 1,
          defaultDeadlineDay: 14,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_au_eofy_tax_return',
          category: 'tax',
          title: `澳大利亚财年所得税申报（ATO EOFY Income Tax Return · FY${year}）`,
          description: 'Self-lodger income tax return deadline for the Australian financial year ending June 30 (due October 31).',
          frequency: 'annual',
          months: [10],
          windowStartDay: 1,
          defaultDeadlineDay: 31,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
      ];

    case 'SG-NAT':
      return [
        {
          ruleCode: 'global_sg_cpf_monthly',
          category: 'social_security',
          title: '新加坡月度 CPF 公积金缴纳（CPF Contribution）',
          description: 'Monthly CPF contributions due by the 14th of the following month (rolls to next working day on weekends/public holidays).',
          frequency: 'monthly',
          windowStartDay: 1,
          defaultDeadlineDay: 14,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_sg_gst_quarterly',
          category: 'tax',
          title: '新加坡季度 GST 消费税申报与缴款（IRAS Quarterly GST）',
          description: 'Quarterly GST return and payment due 1 month after the end of the accounting period (Jan 31, Apr 30, Jul 31, Oct 31).',
          frequency: 'quarterly',
          months: [1, 4, 7, 10],
          windowStartDay: 1,
          defaultDeadlineDay: 31,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_sg_ais_ir8a',
          category: 'closing',
          title: `新加坡雇主年度薪资申报（IRAS AIS / Form IR8A · YA${year}）`,
          description: 'Employers submit employee employment income information (AIS or Form IR8A) by March 1.',
          frequency: 'annual',
          months: [3],
          windowStartDay: 1,
          defaultDeadlineDay: 1,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_sg_personal_tax',
          category: 'tax',
          title: `新加坡个人所得税电子申报（IRAS Individual e-Filing · YA${year}）`,
          description: 'Individual income tax e-Filing deadline with IRAS due April 18 (paper filing due April 15).',
          frequency: 'annual',
          months: [4],
          windowStartDay: 1,
          defaultDeadlineDay: 18,
          rolloverPolicy: 'none',
          requireDualReview: false,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_sg_corporate_form_cs',
          category: 'tax',
          title: `新加坡企业所得税年度申报（IRAS Form C-S / Form C · YA${year}）`,
          description: 'Corporate Income Tax e-Filing (Form C-S / Form C-S Lite / Form C) due November 30.',
          frequency: 'annual',
          months: [11],
          windowStartDay: 1,
          defaultDeadlineDay: 30,
          rolloverPolicy: 'none',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
      ];

    case 'HK-SAR':
      return [
        {
          ruleCode: 'global_hk_mpf_monthly',
          category: 'social_security',
          title: '香港月度强积金供款（MPF Monthly Contribution）',
          description: '香港雇主及雇员强积金供款日为次月 10 日（逢周六、公众假期或烈风警告日顺延至下一工作日）。',
          frequency: 'monthly',
          windowStartDay: 1,
          defaultDeadlineDay: 10,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_hk_employer_bir56a',
          category: 'closing',
          title: `香港年度雇主报税表（IRD BIR56A / IR56B · ${prevYear}/${String(year).slice(2)}）`,
          description: '税务局通常于每年 4 月初发出雇主报税表，须于发出日起 1 个月内（基准 5 月初）提交。',
          frequency: 'annual',
          months: [5],
          windowStartDay: 1,
          defaultDeadlineDay: 2,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_hk_profits_tax_base',
          category: 'tax',
          title: `香港利得税报税表基准核对（IRD BIR51 / BIR52 · ${prevYear}/${String(year).slice(2)}）`,
          description: '税务局一般于 4 月初批量发出利得税表（基准 1 个月内提交；如委任税务代表且属 D/M/N 结账期，可按整批延期计划顺延并可手工锁定实际日期）。',
          frequency: 'annual',
          months: [5],
          windowStartDay: 1,
          defaultDeadlineDay: 2,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_hk_individual_bir60',
          category: 'tax',
          title: `香港个别人士报税表（IRD BIR60 · ${prevYear}/${String(year).slice(2)}）`,
          description: '税务局一般于 5 月初发出个别人士报税表，纸本基准 1 个月内（6 月初）提交，使用税务易 eTAX 可自动延展 1 个月至 7 月初。',
          frequency: 'annual',
          months: [6],
          windowStartDay: 1,
          defaultDeadlineDay: 2,
          rolloverPolicy: 'next_workday',
          requireDualReview: false,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
      ];

    case 'JP-NAT':
      return [
        {
          ruleCode: 'global_jp_withholding_monthly',
          category: 'tax',
          title: '日本月度源泉所得税纳付（源泉所得税・復興特別所得税）',
          description: '原則として給与・報酬支払月の翌月 10 日までに納付（土日祝の場合は翌営業日；納期の特例適用事業者は 1/20・7/10）。',
          frequency: 'monthly',
          windowStartDay: 1,
          defaultDeadlineDay: 10,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_jp_social_ins_monthly',
          category: 'social_security',
          title: '日本月度社会保险料纳付（健康保険・厚生年金保険料）',
          description: '当月分の社会保険料は原則として翌月末日までに納付（土日祝の場合は翌営業日）。',
          frequency: 'monthly',
          windowStartDay: 20,
          defaultDeadlineDay: 31,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_jp_hotei_chosho',
          category: 'closing',
          title: `日本年度法定调书与给与支付报告书（法定調書・給与支払報告書 · ${prevYear}）`,
          description: '前年分の法定調書合計表（税務署）および給与支払報告書（市区町村）は 1 月 31 日提出期限。',
          frequency: 'annual',
          months: [1],
          windowStartDay: 10,
          defaultDeadlineDay: 31,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_jp_kakutei_shinkoku',
          category: 'tax',
          title: `日本个人所得税确定申告（所得税の確定申告 · ${prevYear} 年分）`,
          description: '個人所得税・贈与税の確定申告および納付期限（原則 2 月 16 日～3 月 15 日）。',
          frequency: 'annual',
          months: [3],
          windowStartDay: 1,
          defaultDeadlineDay: 15,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_jp_individual_vat',
          category: 'tax',
          title: `日本个人事业主消费税申报（個人事業者の消費税確定申告 · ${prevYear}）`,
          description: '個人課税事業者の消費税および地方消費税の確定申告・納付期限（原則 3 月 31 日）。',
          frequency: 'annual',
          months: [3],
          windowStartDay: 15,
          defaultDeadlineDay: 31,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_jp_corp_tax_mar',
          category: 'tax',
          title: `日本法人税与消费税确定申告（3月決算法人標準 · ${year}）`,
          description: '3月決算法人の法人税・地方法人税・消費税の確定申告および納付期限（事業年度終了から 2 か月以内：5 月 31 日）。',
          frequency: 'annual',
          months: [5],
          windowStartDay: 1,
          defaultDeadlineDay: 31,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_jp_labor_ins_annual',
          category: 'social_security',
          title: `日本劳动保险年度更新（労働保険の年度更新 · ${year}）`,
          description: '労災保険・雇用保険の年度更新申告および納付期間（6 月 1 日～7 月 10 日）。',
          frequency: 'annual',
          months: [7],
          windowStartDay: 1,
          defaultDeadlineDay: 10,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
      ];

    case 'DE-FED':
      return [
        {
          ruleCode: 'global_de_ustva_lohnsteuer',
          category: 'tax',
          title: '德国月度增值税预申报与工资税（UStVA & Lohnsteuer · ELSTER）',
          description: 'Umsatzsteuer-Voranmeldung und Lohnsteuer-Anmeldung bis zum 10. des Folgemonats über ELSTER (ohne Dauerfristverlängerung).',
          frequency: 'monthly',
          windowStartDay: 1,
          defaultDeadlineDay: 10,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_de_sozialversicherung',
          category: 'social_security',
          title: '德国月度社会保险缴款（Sozialversicherung · 银行倒数第3工作日）',
          description: 'Gesamtsozialversicherungsbeitrag fällig am drittletzten Bankarbeitstag des laufenden Monats (Richtwert 27., bitte lokal prüfen).',
          frequency: 'monthly',
          windowStartDay: 20,
          defaultDeadlineDay: 27,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_de_quarterly_prepay',
          category: 'tax',
          title: '德国季度所得税/公司税预缴（ESt / KSt Vorauszahlung）',
          description: 'Vierteljährliche Einkommensteuer- und Körperschaftsteuer-Vorauszahlungen am 10. März, 10. Juni, 10. September und 10. Dezember.',
          frequency: 'quarterly',
          months: [3, 6, 9, 12],
          windowStartDay: 1,
          defaultDeadlineDay: 10,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
        {
          ruleCode: 'global_de_annual_return',
          category: 'tax',
          title: `德国年度税务申报基准截止（ESt / KSt / USt Jahreserklärung · ${prevYear}）`,
          description: `Reguläre Abgabefrist ohne Steuerberater für das Steuerjahr ${prevYear} bis 31. Juli (mit Steuerberater gelten gesetzliche Fristverlängerungen).`,
          frequency: 'annual',
          months: [7],
          windowStartDay: 1,
          defaultDeadlineDay: 31,
          rolloverPolicy: 'next_workday',
          requireDualReview: true,
          defaultReminders: ESCALATING_TAX_REMINDERS,
        },
      ];

    default:
      return [];
  }
}

export function buildGlobalRegionTaxPack(
  regionCode: string,
  year: number
): RulePackDefinition {
  const profile = findRegionProfile(regionCode);
  const rules = buildGlobalRules(profile.code, year);
  return {
    packId: `${profile.code.toLowerCase()}-tax-${year}`,
    regionCode: profile.code,
    regionName: profile.name,
    category: 'tax',
    year,
    status: 'draft_predicted',
    sourceName: `${profile.flag ?? ''} ${profile.name} ${year} 合规基准日历（${profile.taxAuthority ?? 'Official Tax Authority'}）`.trim(),
    sourceUrl: profile.officialUrl,
    notes: `${profile.note}。免责提示：各地具体截止日可能因财年/实体类型/延期政策而异，请以官方税务机关最新公告为准。`,
    rules,
  };
}

/**
 * Unified region tax pack builder: supports all China cities (CN-*) AND all 8 global core regions.
 */
export function buildRegionTaxPack(
  regionCode: string,
  year: number,
  holidayMap?: HolidayMap
): RulePackDefinition {
  if (isChinaRegionCode(regionCode)) {
    return buildCityTaxPack(regionCode, year, holidayMap ?? buildHolidayMap(DEFAULT_CN_HOLIDAYS));
  }
  return buildGlobalRegionTaxPack(regionCode, year);
}

export interface DetectedRegionResult {
  regionCode: string;
  countryCode: string;
  countryName: string;
  flag: string;
  source: 'timezone' | 'locale' | 'fallback';
  matchedValue: string;
}

const TIMEZONE_TO_REGION: Array<{ test: RegExp; regionCode: string }> = [
  { test: /^Asia\/(Shanghai|Chongqing|Harbin|Urumqi|Kashgar)/i, regionCode: 'CN-000000' },
  { test: /^Asia\/Hong_Kong/i, regionCode: 'HK-SAR' },
  { test: /^Asia\/Singapore/i, regionCode: 'SG-NAT' },
  { test: /^Asia\/Tokyo/i, regionCode: 'JP-NAT' },
  { test: /^Europe\/London/i, regionCode: 'GB-UK' },
  { test: /^Europe\/(Berlin|Busingen)/i, regionCode: 'DE-FED' },
  { test: /^Australia\//i, regionCode: 'AU-FED' },
  {
    test: /^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Montreal|Moncton|Whitehorse|Yellowknife|Dawson)/i,
    regionCode: 'CA-FED',
  },
  {
    test: /^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Indianapolis|Kentucky|Boise|Juneau|Sitka|Nome|Adak|Metlakatla)|^Pacific\/Honolulu|^US\//i,
    regionCode: 'US-FED',
  },
];

const LOCALE_REGION_TO_CODE: Record<string, string> = {
  CN: 'CN-000000',
  US: 'US-FED',
  GB: 'GB-UK',
  UK: 'GB-UK',
  CA: 'CA-FED',
  AU: 'AU-FED',
  SG: 'SG-NAT',
  HK: 'HK-SAR',
  JP: 'JP-NAT',
  DE: 'DE-FED',
};

/**
 * Automatically detects the user's most likely financial compliance region
 * from browser IANA timezone first, then BCP-47 locale list, with clean fallback.
 */
export function detectDefaultRegionFromLocale(opts?: {
  timeZone?: string;
  language?: string;
  languages?: readonly string[];
}): DetectedRegionResult {
  const tz = (opts?.timeZone || '').trim();
  if (tz) {
    for (const entry of TIMEZONE_TO_REGION) {
      if (entry.test.test(tz)) {
        const p = findRegionProfile(entry.regionCode);
        return {
          regionCode: p.code,
          countryCode: p.countryCode || 'CN',
          countryName: p.countryName || p.name,
          flag: p.flag || '🌍',
          source: 'timezone',
          matchedValue: tz,
        };
      }
    }
  }

  const localeCandidates: string[] = [];
  if (Array.isArray(opts?.languages)) {
    localeCandidates.push(...opts.languages);
  }
  if (opts?.language) {
    localeCandidates.push(opts.language);
  }

  for (const raw of localeCandidates) {
    const cleaned = (raw || '').trim();
    if (!cleaned) continue;
    const parts = cleaned.replace(/_/g, '-').split('-');
    // Match explicit region subtag e.g. en-US, en-GB, zh-HK, zh-CN, en-AU, en-SG, de-DE
    for (let i = parts.length - 1; i >= 1; i--) {
      const sub = parts[i].toUpperCase();
      if (sub.length === 2 && LOCALE_REGION_TO_CODE[sub]) {
        const p = findRegionProfile(LOCALE_REGION_TO_CODE[sub]);
        return {
          regionCode: p.code,
          countryCode: p.countryCode || 'CN',
          countryName: p.countryName || p.name,
          flag: p.flag || '🌍',
          source: 'locale',
          matchedValue: cleaned,
        };
      }
    }
    // Language-only fallback for unmistakable languages
    const lang = parts[0].toLowerCase();
    if (lang === 'ja') {
      const p = findRegionProfile('JP-NAT');
      return {
        regionCode: p.code,
        countryCode: 'JP',
        countryName: p.countryName || p.name,
        flag: p.flag || '🇯🇵',
        source: 'locale',
        matchedValue: cleaned,
      };
    }
    if (lang === 'de') {
      const p = findRegionProfile('DE-FED');
      return {
        regionCode: p.code,
        countryCode: 'DE',
        countryName: p.countryName || p.name,
        flag: p.flag || '🇩🇪',
        source: 'locale',
        matchedValue: cleaned,
      };
    }
  }

  const fallback = findRegionProfile('US-FED');
  return {
    regionCode: fallback.code,
    countryCode: fallback.countryCode || 'US',
    countryName: fallback.countryName || fallback.name,
    flag: fallback.flag || '🇺🇸',
    source: 'fallback',
    matchedValue: tz || localeCandidates[0] || 'default',
  };
}
