import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_REGION_PROFILES,
  applyEnterpriseTaxProfileToPack,
  buildCityTaxPack,
  buildHolidayMap,
  buildRegionTaxPack,
  buildScheduledHolidayWindows,
  buildTianjin2027DraftPack,
  calculateArticle109Deadline,
  CHINA_CITY_PROFILES,
  computeRemindersForOccurrence,
  countWorkdaysUntil,
  DEFAULT_CN_HOLIDAYS,
  DEFAULT_TAX_REMINDERS,
  detectDefaultRegionFromLocale,
  findLunarDateInGregorianYear,
  firstWorkdayOfMonth,
  generateFinanceTemplateOccurrences,
  generateOccurrencesFromPack,
  generateStrongPassword,
  getHolidayMapForRegion,
  getThanksgivingDate,
  GLOBAL_COUNTRY_GROUPS,
  GLOBAL_REGION_PROFILES,
  hasCustomExactReminders,
  isQuarterHourTime,
  isValidTimeHHmm,
  isValidYmdDate,
  isWorkday,
  parseNoticeOrCsv,
  REMINDER_HOURS,
  REMINDER_QUARTER_MINUTES,
  resolveActiveHolidayGreeting,
  shanghaiNowParts,
  shanghaiTodayYmd,
  snapToQuarterHour,
  subtractWorkdays,
  thirdWednesdayOfMonth,
  TIANJIN_2026_TAX_PACK,
  validateAndNormalizeReminderRules,
  validateStrongPassword,
  validateTransition,
} from '../src/index.js';

const holidays = buildHolidayMap();

test('workday calculation respects China holidays and weekend makeup workdays', () => {
  // 2026-12-15 (Tue) -> 1 workday before is 2026-12-14 (Mon)
  assert.equal(subtractWorkdays('2026-12-15', 1, holidays), '2026-12-14');
  // 2026-12-14 (Mon) -> 1 workday before is 2026-12-11 (Fri), skipping weekend
  assert.equal(subtractWorkdays('2026-12-14', 1, holidays), '2026-12-11');
  // 2026-10-10 is Saturday makeup workday for National Day
  assert.equal(isWorkday('2026-10-10', holidays), true);
  // 2026-10-12 (Mon) -> 1 workday before is 2026-10-10 (Sat makeup workday!)
  assert.equal(subtractWorkdays('2026-10-12', 1, holidays), '2026-10-10');
  // 2026-02-24 (Tue, first workday after Spring Festival) -> 1 workday before is 2026-02-14 (Sat makeup!)
  assert.equal(subtractWorkdays('2026-02-24', 1, holidays), '2026-02-14');
});

test('firstWorkdayOfMonth handles New Year makeup day & National Day', () => {
  // Jan 1-3 holiday, Jan 4 (Sun) is makeup workday
  assert.equal(firstWorkdayOfMonth(2026, 1, holidays), '2026-01-04');
  // Oct 1-7 holiday -> Oct 8 is first workday
  assert.equal(firstWorkdayOfMonth(2026, 10, holidays), '2026-10-08');
  // Dec 1, 2026 is Tuesday
  assert.equal(firstWorkdayOfMonth(2026, 12, holidays), '2026-12-01');
});

test('countWorkdaysUntil computes exact working days remaining', () => {
  // 2026-12-10 (Thu) -> 2026-12-15 (Tue): Fri 11, Mon 14, Tue 15 = 3 workdays
  assert.equal(countWorkdaysUntil('2026-12-10', '2026-12-15', holidays), 3);
  assert.equal(countWorkdaysUntil('2026-12-15', '2026-12-15', holidays), 0);
  assert.equal(countWorkdaysUntil('2026-12-16', '2026-12-15', holidays), -1);
});

test('Tianjin 2026 verified pack generates exact official monthly deadlines', () => {
  const occurrences = generateOccurrencesFromPack(TIANJIN_2026_TAX_PACK, holidays);
  const monthly = occurrences.filter((o) => o.ruleCode === 'tj_monthly_tax');
  assert.equal(monthly.length, 12);
  const byPeriod = Object.fromEntries(monthly.map((o) => [o.periodKey, o.deadlineDate]));
  assert.equal(byPeriod['2026-01'], '2026-01-20');
  assert.equal(byPeriod['2026-02'], '2026-02-24');
  assert.equal(byPeriod['2026-05'], '2026-05-22');
  assert.equal(byPeriod['2026-10'], '2026-10-26');
  assert.equal(byPeriod['2026-12'], '2026-12-15');
});

test('2027 draft pack applies Article 109 holiday rollover accurately', () => {
  const feb = calculateArticle109Deadline(2027, 2, 1, 15, holidays);
  assert.equal(feb.deadline, '2027-02-24');
  assert.equal(feb.extended, true);

  // Aug 15, 2027 is Sunday -> rolls to Aug 16 Monday
  const aug = calculateArticle109Deadline(2027, 8, 1, 15, holidays);
  assert.equal(aug.deadline, '2027-08-16');

  // Sep 15, 2027 is Mid-Autumn Festival -> rolls to Sep 16
  const sep = calculateArticle109Deadline(2027, 9, 1, 15, holidays);
  assert.equal(sep.deadline, '2027-09-16');

  const pack2027 = buildTianjin2027DraftPack(holidays);
  assert.equal(pack2027.status, 'draft_predicted');
  const occ = generateOccurrencesFromPack(pack2027, holidays);
  assert.ok(occ.length >= 25);
});

test('maker-checker workflow enforces anti-self-review and solo-mode override', () => {
  // Preparer cannot self-review in strict dual mode
  const selfReview = validateTransition({
    currentStatus: 'preparer_checked',
    action: 'reviewer_approve',
    actorId: 'u-lin',
    actorRole: 'admin',
    preparerCheckedById: 'u-lin',
    requireDualReview: true,
    allowSoloMode: false,
  });
  assert.equal(selfReview.ok, false);
  assert.equal(selfReview.errorCode, 'SELF_REVIEW_FORBIDDEN');

  // Reviewer role different user succeeds
  const validReview = validateTransition({
    currentStatus: 'preparer_checked',
    action: 'reviewer_approve',
    actorId: 'u-wang',
    actorRole: 'reviewer',
    preparerCheckedById: 'u-lin',
    requireDualReview: true,
    allowSoloMode: false,
  });
  assert.equal(validReview.ok, true);
  assert.equal(validReview.nextStatus, 'reviewer_approved');

  // Quick complete blocked in strict dual mode
  const blockedQuick = validateTransition({
    currentStatus: 'pending',
    action: 'quick_complete',
    actorId: 'u-lin',
    actorRole: 'preparer',
    preparerCheckedById: null,
    requireDualReview: true,
    allowSoloMode: false,
  });
  assert.equal(blockedQuick.ok, false);
  assert.equal(blockedQuick.errorCode, 'DUAL_REVIEW_REQUIRED');

  // Quick complete allowed in solo mode
  const allowedSolo = validateTransition({
    currentStatus: 'pending',
    action: 'quick_complete',
    actorId: 'u-lin',
    actorRole: 'preparer',
    preparerCheckedById: null,
    requireDualReview: true,
    allowSoloMode: true,
  });
  assert.equal(allowedSolo.ok, true);
  assert.equal(allowedSolo.nextStatus, 'filed');

  // Reject requires reason
  const noReason = validateTransition({
    currentStatus: 'preparer_checked',
    action: 'reviewer_reject',
    actorId: 'u-wang',
    actorRole: 'reviewer',
    preparerCheckedById: 'u-lin',
    requireDualReview: true,
    allowSoloMode: false,
    comment: '   ',
  });
  assert.equal(noReason.ok, false);
  assert.equal(noReason.errorCode, 'REJECT_REASON_REQUIRED');
});

test('reminder engine computes escalating multi-level trigger dates (higher frequency near deadline)', () => {
  const rems = computeRemindersForOccurrence('occ-1', '2026-12-15', DEFAULT_TAX_REMINDERS, holidays);
  assert.equal(rems.length, 7);
  // T-7 info, T-3 workday (Dec 10) info, T-1 workday (Dec 14) 2x warning, T-0 (Dec 15) 3x urgent
  assert.equal(rems[0].triggerDate, '2026-12-08');
  assert.equal(rems[0].level, 'info');
  assert.equal(rems[1].triggerDate, '2026-12-10');
  assert.equal(rems[2].triggerDate, '2026-12-14');
  assert.equal(rems[2].triggerTime, '09:00');
  assert.equal(rems[3].triggerDate, '2026-12-14');
  assert.equal(rems[3].triggerTime, '15:00');
  assert.equal(rems[3].level, 'warning');
  assert.equal(rems[4].triggerDate, '2026-12-15');
  assert.equal(rems[4].triggerTime, '09:00');
  assert.equal(rems[5].triggerDate, '2026-12-15');
  assert.equal(rems[5].triggerTime, '13:30');
  assert.equal(rems[6].triggerDate, '2026-12-15');
  assert.equal(rems[6].triggerTime, '16:00');
  assert.equal(rems[6].level, 'urgent');
});

test('multi-city China tax rule packs reflect local social security and property tax differences', () => {
  assert.ok(CHINA_CITY_PROFILES.length >= 13);
  const bj = buildCityTaxPack('CN-110000', 2026, holidays);
  const sh = buildCityTaxPack('CN-310000', 2026, holidays);
  const bjSs = bj.rules.find((r) => r.ruleCode === 'tj_social_security')!;
  const shProp = sh.rules.find((r) => r.ruleCode === 'city_property_tax')!;
  assert.equal(bjSs.windowStartDay, 10);
  assert.equal(bjSs.defaultDeadlineDay, 25);
  assert.deepEqual(shProp.months, [5, 11]);
});

test('parseNoticeOrCsv parses both CSV and Chinese official notice text', () => {
  const prose =
    '国家税务总局关于明确2027年度申报纳税期限的通知：1月申报纳税期限截至1月15日，2月顺延至2月24日，5月顺延至5月22日，10月顺延至10月26日。';
  const fromProse = parseNoticeOrCsv(prose, 2027, 'tax');
  assert.equal(fromProse.length, 4);
  assert.equal(fromProse[1].deadlineDate, '2027-02-24');
  assert.equal(fromProse[3].deadlineDate, '2027-10-26');

  const csv = `category,title,start_date,deadline_date,description
stats,统计一套表月报,2027-01-01,2027-01-08,元旦顺延
tax,按月申报税费,2027-01-01,2027-01-15,常规征期`;
  const fromCsv = parseNoticeOrCsv(csv);
  assert.equal(fromCsv.length, 2);
  assert.equal(fromCsv[0].category, 'stats');
  assert.equal(fromCsv[0].deadlineDate, '2027-01-08');
});

test('strong password validator enforces 8-64 chars, upper/lower/digit/special, no whitespace, and generator passes', () => {
  assert.equal(validateStrongPassword('').valid, false);
  assert.equal(validateStrongPassword('123456').valid, false);
  assert.equal(validateStrongPassword('demo123456').valid, false);
  assert.equal(validateStrongPassword('Abcdef12').valid, false); // missing special
  assert.equal(validateStrongPassword('abcdef12!').valid, false); // missing upper
  assert.equal(validateStrongPassword('ABCDEF12!').valid, false); // missing lower
  assert.equal(validateStrongPassword('Abcdefgh!').valid, false); // missing digit
  assert.equal(validateStrongPassword('Ab1!xyz').valid, false); // < 8 chars
  assert.equal(validateStrongPassword('Abcd 1234!').valid, false); // whitespace
  assert.equal(validateStrongPassword('A'.repeat(62) + 'a1!').valid, false); // > 64 chars

  const ok = validateStrongPassword('TaxSafe@2026');
  assert.equal(ok.valid, true);
  assert.equal(ok.level, 'strong');
  assert.equal(ok.score, 4);
  assert.equal(ok.missing.length, 0);

  for (let i = 0; i < 20; i++) {
    const generated = generateStrongPassword(14);
    assert.equal(generated.length, 14);
    assert.equal(validateStrongPassword(generated).valid, true);
  }
});

test('workflow supports soft-void with admin/reason guardrails and blocks direct filing of voided items', () => {
  // Preparer cannot void in team mode
  const prepVoid = validateTransition({
    currentStatus: 'filed',
    action: 'void',
    actorId: 'u-lin',
    actorRole: 'preparer',
    preparerCheckedById: 'u-lin',
    requireDualReview: true,
    allowSoloMode: false,
    comment: '作废测试',
  });
  assert.equal(prepVoid.ok, false);
  assert.equal(prepVoid.errorCode, 'FORBIDDEN_ROLE');

  // Admin void without reason rejected
  const noReasonVoid = validateTransition({
    currentStatus: 'filed',
    action: 'void',
    actorId: 'u-wang',
    actorRole: 'admin',
    preparerCheckedById: 'u-lin',
    requireDualReview: true,
    allowSoloMode: false,
    comment: '   ',
  });
  assert.equal(noReasonVoid.ok, false);
  assert.equal(noReasonVoid.errorCode, 'REASON_REQUIRED');

  // Admin void with reason succeeds
  const okVoid = validateTransition({
    currentStatus: 'filed',
    action: 'void',
    actorId: 'u-wang',
    actorRole: 'admin',
    preparerCheckedById: 'u-lin',
    requireDualReview: true,
    allowSoloMode: false,
    comment: '重复申报需作废留痕',
  });
  assert.equal(okVoid.ok, true);
  assert.equal(okVoid.nextStatus, 'voided');

  // Voided item cannot be directly filed or quick-completed even in solo mode
  const fileVoided = validateTransition({
    currentStatus: 'voided',
    action: 'mark_filed',
    actorId: 'u-wang',
    actorRole: 'admin',
    preparerCheckedById: 'u-lin',
    requireDualReview: false,
    allowSoloMode: true,
  });
  assert.equal(fileVoided.ok, false);
  assert.equal(fileVoided.errorCode, 'INVALID_TRANSITION');

  const quickVoided = validateTransition({
    currentStatus: 'voided',
    action: 'quick_complete',
    actorId: 'u-wang',
    actorRole: 'admin',
    preparerCheckedById: 'u-lin',
    requireDualReview: false,
    allowSoloMode: true,
  });
  assert.equal(quickVoided.ok, false);
  assert.equal(quickVoided.errorCode, 'INVALID_TRANSITION');

  // Reviewer/admin can reopen a voided item back to pending
  const reopenVoided = validateTransition({
    currentStatus: 'voided',
    action: 'reopen',
    actorId: 'u-wang',
    actorRole: 'admin',
    preparerCheckedById: 'u-lin',
    requireDualReview: true,
    allowSoloMode: false,
    comment: '重新开启补报',
  });
  assert.equal(reopenVoided.ok, true);
  assert.equal(reopenVoided.nextStatus, 'pending');
});

test('thirdWednesdayOfMonth rolls over to 4th Wednesday when 3rd Wednesday falls on statutory holiday', () => {
  // 2026-12-16 is a normal Wednesday -> unchanged
  assert.equal(thirdWednesdayOfMonth(2026, 12, holidays), '2026-12-16');
  // 2026-02-18 (3rd Wed) falls in Spring Festival (Feb 15-23) -> rolls to 4th Wednesday 2026-02-25
  assert.equal(thirdWednesdayOfMonth(2026, 2, holidays), '2026-02-25');
  // 2027-09-15 (3rd Wed) is Mid-Autumn Festival -> rolls to 4th Wednesday 2027-09-22
  assert.equal(thirdWednesdayOfMonth(2027, 9, holidays), '2027-09-22');
});

test('holiday greetings strictly trigger on pre-holiday workdays and never on statutory off-days', () => {
  // 2026 Spring Festival is Feb 15-23; Feb 14 (Sat) is makeup workday -> triggers on Feb 13 & Feb 14!
  const feb13 = resolveActiveHolidayGreeting({ today: '2026-02-13', holidays: DEFAULT_CN_HOLIDAYS });
  assert.equal(feb13?.key, 'spring_festival');
  assert.equal(feb13?.mode, 'pre_holiday_workday');

  // Feb 14 is both Valentine's Day & Spring Festival makeup workday -> Spring Festival statutory pre-holiday wins!
  const feb14 = resolveActiveHolidayGreeting({ today: '2026-02-14', holidays: DEFAULT_CN_HOLIDAYS });
  assert.equal(feb14?.key, 'spring_festival');
  assert.equal(feb14?.daysUntilHoliday, 1);

  // On actual Spring Festival off-days (Feb 15, Feb 17) -> NEVER auto-pops up!
  assert.equal(resolveActiveHolidayGreeting({ today: '2026-02-15', holidays: DEFAULT_CN_HOLIDAYS }), null);
  assert.equal(resolveActiveHolidayGreeting({ today: '2026-02-17', holidays: DEFAULT_CN_HOLIDAYS }), null);

  // 2027 New Year (Jan 1-3) triggers on Dec 30 & Dec 31 of 2026!
  const dec30 = resolveActiveHolidayGreeting({ today: '2026-12-30', holidays: DEFAULT_CN_HOLIDAYS });
  assert.equal(dec30?.key, 'new_year');
  assert.equal(dec30?.year, 2027);
  const dec31 = resolveActiveHolidayGreeting({ today: '2026-12-31', holidays: DEFAULT_CN_HOLIDAYS });
  assert.equal(dec31?.key, 'new_year');
  assert.equal(dec31?.daysUntilHoliday, 1);
  // Jan 1 2027 itself (off-day) -> null
  assert.equal(resolveActiveHolidayGreeting({ today: '2027-01-01', holidays: DEFAULT_CN_HOLIDAYS }), null);
});

test('international & lunar holidays auto-resolve across years and shift weekend dates to preceding workday', () => {
  // 2026 Lantern Festival (Lunar Jan 15) = 2026-03-03 (Tue, workday)
  assert.equal(findLunarDateInGregorianYear(2026, 1, 15), '2026-03-03');
  assert.equal(
    resolveActiveHolidayGreeting({ today: '2026-03-03', holidays: DEFAULT_CN_HOLIDAYS })?.key,
    'lantern_festival'
  );

  // 2026 Thanksgiving = 4th Thu of Nov = 2026-11-26; 2027 = 2027-11-25
  assert.equal(getThanksgivingDate(2026), '2026-11-26');
  assert.equal(getThanksgivingDate(2027), '2027-11-25');
  assert.equal(
    resolveActiveHolidayGreeting({ today: '2026-11-26', holidays: DEFAULT_CN_HOLIDAYS })?.key,
    'thanksgiving'
  );

  // 2026 Halloween is Sat 2026-10-31 -> shifts to Fri 2026-10-30 workday; Sat itself returns null
  assert.equal(
    resolveActiveHolidayGreeting({ today: '2026-10-30', holidays: DEFAULT_CN_HOLIDAYS })?.key,
    'halloween'
  );
  assert.equal(resolveActiveHolidayGreeting({ today: '2026-10-31', holidays: DEFAULT_CN_HOLIDAYS }), null);

  // 2026 Christmas Eve (Thu) & Christmas Day (Fri) are workdays; 2027 Christmas Day is Sat -> only Fri Dec 24 triggers
  assert.equal(
    resolveActiveHolidayGreeting({ today: '2026-12-24', holidays: DEFAULT_CN_HOLIDAYS })?.key,
    'christmas'
  );
  assert.equal(
    resolveActiveHolidayGreeting({ today: '2026-12-25', holidays: DEFAULT_CN_HOLIDAYS })?.key,
    'christmas'
  );
  const xmas2027 = buildScheduledHolidayWindows(2027, DEFAULT_CN_HOLIDAYS).find((w) => w.key === 'christmas');
  assert.deepEqual(xmas2027?.triggerDates, ['2027-12-24']);

  // Preview mode works on any date regardless of workday
  const preview = resolveActiveHolidayGreeting({
    today: '2026-02-17',
    holidays: DEFAULT_CN_HOLIDAYS,
    previewKey: 'christmas',
  });
  assert.equal(preview?.key, 'christmas');
  assert.equal(preview?.mode, 'preview');
  assert.ok((preview?.theme.blessings.length ?? 0) >= 12, 'Each holiday should have at least 12 lucky blessings');
});

test('social security belongs to social_security track and enterprise profile + finance templates work', () => {
  const bj = buildCityTaxPack('CN-110000', 2026, holidays);
  const bjSs = bj.rules.find((r) => r.ruleCode === 'tj_social_security')!;
  assert.equal(bjSs.category, 'social_security');
  assert.equal(
    TIANJIN_2026_TAX_PACK.rules.find((r) => r.ruleCode === 'tj_social_security')?.category,
    'social_security'
  );

  const tailored = applyEnterpriseTaxProfileToPack(bj, {
    taxpayerType: 'small_scale',
    includeSocialSecurity: true,
    includePropertyTax: false,
    includeDisabilityFund: false,
  });
  assert.ok(tailored.rules.some((r) => r.ruleCode === 'tj_monthly_tax' && r.title.includes('个人所得税')));
  assert.ok(tailored.rules.some((r) => r.ruleCode === 'tj_quarterly_tax' && r.title.includes('小规模')));
  assert.equal(tailored.rules.some((r) => r.ruleCode === 'city_property_tax'), false);
  assert.equal(tailored.rules.some((r) => r.ruleCode === 'city_disability_fund'), false);

  const tpls = generateFinanceTemplateOccurrences(
    2026,
    {
      includeInvoiceCheck: true,
      includePayroll: true,
      payrollDay: 15,
      includeClosing: true,
      closingDay: 28,
      includeAnnualReport: true,
    },
    holidays
  );
  assert.equal(tpls.filter((t) => t.category === 'invoice').length, 12);
  assert.equal(tpls.filter((t) => t.category === 'treasury').length, 12);
  assert.equal(tpls.filter((t) => t.ruleCode === 'tpl_monthly_closing').length, 12);
  const annual = tpls.find((t) => t.ruleCode === 'tpl_annual_report');
  assert.equal(annual?.deadlineDate, '2026-06-30');
  assert.equal(annual?.category, 'closing');
});

test('shanghaiTodayYmd and shanghaiNowParts produce deterministic UTC+8 YYYY-MM-DD independent of ICU locale', () => {
  // 2026-12-31 16:30:05 UTC is 2027-01-01 00:30:05 Asia/Shanghai
  const crossYearUtc = new Date('2026-12-31T16:30:05Z');
  assert.equal(shanghaiTodayYmd(crossYearUtc), '2027-01-01');
  const parts = shanghaiNowParts(crossYearUtc);
  assert.equal(parts.year, 2027);
  assert.equal(parts.month, 1);
  assert.equal(parts.day, 1);
  assert.equal(parts.ym, '2027-01');
  assert.equal(parts.hhmm, '00:30');
  assert.equal(parts.datetime, '2027-01-01 00:30:05');
  assert.match(shanghaiTodayYmd(), /^\d{4}-\d{2}-\d{2}$/);
});

test('exact_date reminder computation, chronological sorting, triggerKey uniqueness, and mixed relative + exact_date rules', () => {
  assert.equal(REMINDER_HOURS.length, 24);
  assert.equal(REMINDER_HOURS[0], '00');
  assert.equal(REMINDER_HOURS[23], '23');
  assert.deepEqual(REMINDER_QUARTER_MINUTES, ['00', '15', '30', '45']);

  const computed = computeRemindersForOccurrence(
    'occ-100',
    '2026-12-25',
    [
      { type: 'exact_date', date: '2026-12-25', offset: 0, time: '16:45', level: 'urgent', label: '下午终极核对' },
      { type: 'on_deadline', offset: 0, time: '09:00', level: 'urgent' },
      { type: 'exact_date', date: '2026-12-24', offset: 0, time: '14:15', level: 'warning' },
      { type: 'workdays_before', offset: 2, time: '10:30', level: 'info' },
    ],
    holidays
  );

  assert.equal(computed.length, 4);
  // Sorted chronologically: 2026-12-23 10:30 -> 2026-12-24 14:15 -> 2026-12-25 09:00 -> 2026-12-25 16:45
  assert.deepEqual(
    computed.map((c) => `${c.triggerDate} ${c.triggerTime}`),
    [
      '2026-12-23 10:30',
      '2026-12-24 14:15',
      '2026-12-25 09:00',
      '2026-12-25 16:45',
    ]
  );
  assert.equal(computed[1].triggerKey, 'occ-100:exact_date:2026-12-24:14:15');
  assert.equal(computed[1].label, '自定义定点提醒');
  assert.equal(computed[3].triggerKey, 'occ-100:exact_date:2026-12-25:16:45');
  assert.equal(computed[3].label, '下午终极核对');
  assert.equal(new Set(computed.map((c) => c.triggerKey)).size, 4);
});

test('validateAndNormalizeReminderRules, 15-minute helpers, snapToQuarterHour, and hasCustomExactReminders', () => {
  assert.equal(isValidYmdDate('2026-12-23'), true);
  assert.equal(isValidYmdDate('2024-02-29'), true);
  assert.equal(isValidYmdDate('2026-02-29'), false);
  assert.equal(isValidYmdDate('2026-02-30'), false);
  assert.equal(isValidYmdDate('2026-13-01'), false);

  assert.equal(isValidTimeHHmm('00:00'), true);
  assert.equal(isValidTimeHHmm('23:59'), true);
  assert.equal(isValidTimeHHmm('24:00'), false);
  assert.equal(isQuarterHourTime('09:00'), true);
  assert.equal(isQuarterHourTime('14:15'), true);
  assert.equal(isQuarterHourTime('15:30'), true);
  assert.equal(isQuarterHourTime('16:45'), true);
  assert.equal(isQuarterHourTime('09:07'), false);
  assert.equal(isQuarterHourTime('14:20'), false);

  assert.equal(snapToQuarterHour('09:07'), '09:00');
  assert.equal(snapToQuarterHour('09:08'), '09:15');
  assert.equal(snapToQuarterHour('14:22'), '14:15');
  assert.equal(snapToQuarterHour('14:23'), '14:30');
  assert.equal(snapToQuarterHour('23:55'), '23:45');
  assert.equal(snapToQuarterHour('bad'), '09:00');

  assert.equal(hasCustomExactReminders(DEFAULT_TAX_REMINDERS), false);
  assert.equal(
    hasCustomExactReminders([
      { type: 'exact_date', date: '2026-12-24', offset: 0, time: '14:15', level: 'warning' },
    ]),
    true
  );

  const validRes = validateAndNormalizeReminderRules([
    { type: 'exact_date', date: '2026-12-24', offset: 99, time: '14:15', level: 'warning', label: '  午后核对  ' },
    { type: 'exact_date', date: '2026-12-25', offset: 0, time: '16:45', level: 'urgent' },
  ]);
  assert.equal(validRes.ok, true);
  if (validRes.ok) {
    assert.equal(validRes.rules.length, 2);
    assert.equal(validRes.rules[0].offset, 0);
    assert.equal(validRes.rules[0].label, '午后核对');
    assert.equal(validRes.rules[1].label, '自定义定点提醒');
  }

  // Reject non-15-min times
  for (const badTime of ['09:07', '14:20', '25:00']) {
    const badTimeRes = validateAndNormalizeReminderRules([
      { type: 'exact_date', date: '2026-12-24', offset: 0, time: badTime, level: 'info' },
    ]);
    assert.equal(badTimeRes.ok, false);
    if (!badTimeRes.ok) {
      assert.match(badTimeRes.error, /15 分钟/);
    }
  }

  // Reject invalid calendar dates
  for (const badDate of ['2026-02-30', '2026-13-01', '2026/12/24', '']) {
    const badDateRes = validateAndNormalizeReminderRules([
      { type: 'exact_date', date: badDate, offset: 0, time: '09:00', level: 'info' },
    ]);
    assert.equal(badDateRes.ok, false);
  }

  // Reject empty array
  const emptyRes = validateAndNormalizeReminderRules([]);
  assert.equal(emptyRes.ok, false);
  if (!emptyRes.ok) {
    assert.match(emptyRes.error, /至少保留 1 条提醒/);
  }

  // Reject duplicate exact date + time
  const dupeRes = validateAndNormalizeReminderRules([
    { type: 'exact_date', date: '2026-12-24', offset: 0, time: '14:15', level: 'warning' },
    { type: 'exact_date', date: '2026-12-24', offset: 0, time: '14:15', level: 'urgent' },
  ]);
  assert.equal(dupeRes.ok, false);
  if (!dupeRes.ok) {
    assert.match(dupeRes.error, /重复/);
  }
});

test('global 9-country compliance packs generate valid 2026-2027 schedules with country holiday rollovers', () => {
  assert.equal(GLOBAL_COUNTRY_GROUPS.length, 9);
  assert.equal(GLOBAL_REGION_PROFILES.length, 8);
  assert.equal(ALL_REGION_PROFILES.length, CHINA_CITY_PROFILES.length + GLOBAL_REGION_PROFILES.length);

  for (const region of GLOBAL_REGION_PROFILES) {
    const hm = getHolidayMapForRegion(region.code);
    for (const year of [2026, 2027]) {
      const pack = buildRegionTaxPack(region.code, year, hm);
      assert.ok(pack.rules.length >= 4, `${region.code} ${year} should have >=4 rules`);
      const occs = generateOccurrencesFromPack(pack, hm);
      assert.ok(occs.length >= 10, `${region.code} ${year} should generate >=10 occurrences`);
      for (const o of occs) {
        assert.match(o.startDate, /^\d{4}-\d{2}-\d{2}$/);
        assert.match(o.deadlineDate, /^\d{4}-\d{2}-\d{2}$/);
        assert.ok(o.startDate <= o.deadlineDate, `${region.code} ${o.ruleCode} start<=deadline`);
      }
    }
  }

  // US IRS Form 941 Q4 2026 due Jan 31, 2026 (Saturday) -> rolls to Monday 2026-02-02
  const usHm = getHolidayMapForRegion('US-FED');
  const us2026 = generateOccurrencesFromPack(buildRegionTaxPack('US-FED', 2026, usHm), usHm);
  const usForm941Jan = us2026.find((o) => o.ruleCode === 'global_us_form941_quarterly' && o.periodKey === '2026-01');
  assert.equal(usForm941Jan?.deadlineDate, '2026-02-02');
  assert.equal(usForm941Jan?.isRolloverExtended, true);

  // Toggling includeSocialSecurity=false filters international social_security rules cleanly
  const sgNoCpf = applyEnterpriseTaxProfileToPack(buildRegionTaxPack('SG-NAT', 2026), {
    includeSocialSecurity: false,
  });
  assert.equal(sgNoCpf.rules.some((r) => r.ruleCode === 'global_sg_cpf_monthly'), false);
  assert.ok(sgNoCpf.rules.some((r) => r.ruleCode === 'global_sg_gst_quarterly'));
});

test('detectDefaultRegionFromLocale accurately detects all 9 countries from timezone and locale', () => {
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'America/New_York' }).regionCode, 'US-FED');
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'Europe/London' }).regionCode, 'GB-UK');
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'America/Toronto' }).regionCode, 'CA-FED');
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'Australia/Sydney' }).regionCode, 'AU-FED');
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'Asia/Singapore' }).regionCode, 'SG-NAT');
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'Asia/Hong_Kong' }).regionCode, 'HK-SAR');
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'Asia/Tokyo' }).regionCode, 'JP-NAT');
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'Europe/Berlin' }).regionCode, 'DE-FED');
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'Asia/Shanghai' }).regionCode, 'CN-000000');

  // Locale fallbacks when timezone is UTC/unknown
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'UTC', languages: ['en-GB'] }).regionCode, 'GB-UK');
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'UTC', languages: ['zh-HK'] }).regionCode, 'HK-SAR');
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'UTC', language: 'ja' }).regionCode, 'JP-NAT');
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'UTC', language: 'de' }).regionCode, 'DE-FED');
  assert.equal(detectDefaultRegionFromLocale({ timeZone: 'Etc/UTC' }).regionCode, 'US-FED');
});
