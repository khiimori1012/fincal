import {
  addDays,
  buildHolidayMap,
  computeRemindersForOccurrence,
  type HolidayEntry,
  type ReminderRule,
} from '@cc/core';

export interface IcsOccurrenceRow {
  id: string;
  category: string;
  title: string;
  description: string;
  start_date: string;
  deadline_date: string;
  status: string;
  reminders_json: string;
  notify_enabled?: number;
  notify_channels_json?: string;
  fx_rates_json: string;
  note: string;
  updated_at: string;
}

const CAT_PREFIX: Record<string, string> = {
  tax: '[税务申报]',
  invoice: '[发票管理]',
  social_security: '[社保公积金]',
  treasury: '[资金发薪]',
  closing: '[结账年报]',
  stats: '[统计申报]',
  fx_rebate: '[外汇退税]',
  other: '[其他待办]',
  note: '[日常备注]',
};

function escapeIcsText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/**
 * RFC 5545 Section 3.1 line folding: fold lines to max 75 UTF-8 octets
 * without splitting multi-byte UTF-8 characters.
 */
function foldIcsLine(line: string): string {
  if (Buffer.byteLength(line, 'utf8') <= 75) return line;
  const out: string[] = [];
  let chunk = '';
  let bytes = 0;
  const maxFirst = 75;
  const maxCont = 74; // leading space takes 1 byte

  for (const ch of line) {
    const chBytes = Buffer.byteLength(ch, 'utf8');
    const limit = out.length === 0 ? maxFirst : maxCont;
    if (bytes + chBytes > limit && chunk.length > 0) {
      out.push(out.length === 0 ? chunk : ' ' + chunk);
      chunk = ch;
      bytes = chBytes;
    } else {
      chunk += ch;
      bytes += chBytes;
    }
  }
  if (chunk.length > 0) {
    out.push(out.length === 0 ? chunk : ' ' + chunk);
  }
  return out.join('\r\n');
}

/** Converts YYYY-MM-DD + HH:mm in Asia/Shanghai (+08:00) to UTC iCal stamp YYYYMMDDTHHMMSSZ */
function shanghaiLocalToUtcStamp(ymd: string, hhmm: string): string {
  const dt = new Date(`${ymd}T${hhmm}:00+08:00`);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  const h = String(dt.getUTCHours()).padStart(2, '0');
  const mi = String(dt.getUTCMinutes()).padStart(2, '0');
  const s = String(dt.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${h}${mi}${s}Z`;
}

function compactDate(ymd: string): string {
  return ymd.replace(/-/g, '');
}

export function generateIcsFeed(opts: {
  calendarName: string;
  occurrences: IcsOccurrenceRow[];
  holidays: HolidayEntry[];
}): string {
  const holidayMap = buildHolidayMap(opts.holidays);
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

  const rawLines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FinCal//CN Tax & Finance Calendar//ZH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `NAME:${escapeIcsText(opts.calendarName)}`,
    `X-WR-CALNAME:${escapeIcsText(opts.calendarName)}`,
    'X-WR-TIMEZONE:Asia/Shanghai',
    'REFRESH-INTERVAL;VALUE=DURATION:PT30M',
    'X-PUBLISHED-TTL:PT30M',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Shanghai',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0800',
    'TZOFFSETTO:+0800',
    'TZNAME:CST',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];

  for (const occ of opts.occurrences) {
    const isFiled = occ.status === 'filed';
    const isVoided = occ.status === 'voided';
    const isSilenced = isFiled || isVoided;
    const notifyEnabled = occ.notify_enabled === undefined ? true : Boolean(occ.notify_enabled);
    let notifyChannels: string[] = [];
    try {
      const parsed = JSON.parse(occ.notify_channels_json || '[]');
      if (Array.isArray(parsed)) {
        notifyChannels = parsed.filter((v): v is string => typeof v === 'string');
      }
    } catch {
      notifyChannels = [];
    }
    const icsAlarmEnabled =
      notifyEnabled && (notifyChannels.length === 0 || notifyChannels.includes('ics'));
    const prefix = isVoided
      ? '[已作废]'
      : isFiled
        ? '[已申报]'
        : (CAT_PREFIX[occ.category] ?? '[财历提醒]');
    const summary = `${prefix} ${occ.title}`;

    const descParts: string[] = [];
    descParts.push(`申报窗口：${occ.start_date} 至 ${occ.deadline_date}`);
    descParts.push(`当前状态：${statusLabelZh(occ.status)}`);
    if (occ.description) descParts.push(`事项说明：${occ.description}`);
    if (occ.fx_rates_json) {
      try {
        const fx = JSON.parse(occ.fx_rates_json);
        const rateBits =
          fx.quoteUnit === 'USD'
            ? [
                fx.cny ? `CNY/USD ${fx.cny}` : '',
                fx.eur ? `EUR/USD ${fx.eur}` : '',
                fx.jpy ? `JPY/USD ${fx.jpy}` : '',
              ].filter(Boolean)
            : [
                fx.usd ? `USD/CNY ${fx.usd}` : '',
                fx.eur ? `EUR/CNY ${fx.eur}` : '',
                fx.jpy ? `100JPY/CNY ${fx.jpy}` : '',
              ].filter(Boolean);
        if (rateBits.length > 0) descParts.push(`基准汇率：${rateBits.join(' | ')}`);
      } catch {
        // ignore invalid fx json
      }
    }
    if (occ.note) descParts.push(`备注：${occ.note}`);
    if (isFiled) {
      descParts.push('提示：该事项已申报归档，已自动移除全部提醒闹钟。');
    } else if (isVoided) {
      descParts.push('提示：该事项已作废留痕，已自动移除全部提醒闹钟。');
    } else if (!notifyEnabled) {
      descParts.push('提示：该事项已关闭到期提醒通知。');
    } else if (!icsAlarmEnabled) {
      descParts.push('提示：该事项未启用系统日历 (.ics) 提醒通道，已隐藏日历闹钟。');
    }

    const dtStart = compactDate(occ.deadline_date);
    const dtEnd = compactDate(addDays(occ.deadline_date, 1));

    rawLines.push('BEGIN:VEVENT');
    rawLines.push(`UID:${occ.id}@compliance-calendar.local`);
    rawLines.push(`DTSTAMP:${nowStamp}`);
    rawLines.push(`DTSTART;VALUE=DATE:${dtStart}`);
    rawLines.push(`DTEND;VALUE=DATE:${dtEnd}`);
    rawLines.push(`SUMMARY:${escapeIcsText(summary)}`);
    rawLines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    rawLines.push(isVoided ? 'STATUS:CANCELLED' : 'STATUS:CONFIRMED');
    rawLines.push('TRANSP:TRANSPARENT');
    rawLines.push('SEQUENCE:0');
    rawLines.push(`CATEGORIES:${escapeIcsText(occ.category)}`);

    // Emit VALARM blocks ONLY when NOT filed/voided and notifications + .ics channel are enabled
    if (!isSilenced && icsAlarmEnabled) {
      let reminderRules: ReminderRule[] = [];
      try {
        reminderRules = JSON.parse(occ.reminders_json || '[]');
      } catch {
        reminderRules = [];
      }
      const computed = computeRemindersForOccurrence(
        occ.id,
        occ.deadline_date,
        reminderRules,
        holidayMap
      );
      for (const rem of computed) {
        const triggerUtc = shanghaiLocalToUtcStamp(rem.triggerDate, rem.triggerTime);
        rawLines.push('BEGIN:VALARM');
        rawLines.push('ACTION:DISPLAY');
        rawLines.push(`TRIGGER;VALUE=DATE-TIME:${triggerUtc}`);
        rawLines.push(
          `DESCRIPTION:${escapeIcsText(`${rem.label} - ${occ.title}（截止 ${occ.deadline_date}）`)}`
        );
        rawLines.push('END:VALARM');
      }
    }

    rawLines.push('END:VEVENT');
  }

  rawLines.push('END:VCALENDAR');
  return rawLines.map(foldIcsLine).join('\r\n') + '\r\n';
}

function statusLabelZh(status: string): string {
  switch (status) {
    case 'pending':
      return '待经办核对';
    case 'preparer_checked':
      return '经办已核对，待复核确认';
    case 'reviewer_approved':
      return '复核已通过，待完成申报';
    case 'filed':
      return '已申报归档（已停催）';
    case 'voided':
      return '已作废（已停催）';
    default:
      return status;
  }
}
