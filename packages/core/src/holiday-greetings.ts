import type { HolidayEntry } from './types.js';
import {
  addDays,
  buildHolidayMap,
  dayOfWeekIso,
  daysInMonth,
  formatYmd,
  isWorkday,
  parseYmd,
  subtractWorkdays,
  type HolidayMap,
} from './holidays.js';

export type HolidayGreetingKey =
  | 'new_year'
  | 'spring_festival'
  | 'lantern_festival'
  | 'valentines'
  | 'qingming'
  | 'labor_day'
  | 'dragon_boat'
  | 'qixi'
  | 'mid_autumn'
  | 'national_day'
  | 'halloween'
  | 'thanksgiving'
  | 'christmas';

export type HolidayParticleEffect =
  | 'snow_aurora'
  | 'fireworks'
  | 'lanterns'
  | 'petals'
  | 'spring_rain'
  | 'starlight'
  | 'maple_glow';

export type HolidayOriginCategory = 'cn_statutory' | 'cn_traditional' | 'international';

export interface HolidayGreetingPalette {
  bgFrom: string;
  bgVia: string;
  bgTo: string;
  borderStops: [string, string, string, string];
  accentHex: string;
  ctaFrom: string;
  ctaVia: string;
  ctaTo: string;
  glowRgba: string;
}

export interface HolidayLuckyBlessing {
  tag: string;
  text: string;
}

export interface HolidayGreetingTheme {
  key: HolidayGreetingKey;
  name: string;
  shortLabel: string;
  emoji: string;
  category: HolidayOriginCategory;
  priority: number;
  effect: HolidayParticleEffect;
  editionLabel: string;
  headline: string;
  subtitle: string;
  preHolidayHeadline?: string;
  preHolidaySubtitle?: string;
  ctaLabel: string;
  defaultBusinessTip: string;
  blessings: HolidayLuckyBlessing[];
  palette: HolidayGreetingPalette;
}

export interface ScheduledHolidayWindow {
  key: HolidayGreetingKey;
  year: number;
  holidayStartDate: string;
  holidayEndDate: string;
  holidayDays: number;
  triggerDates: string[];
  isMergedMidAutumnNational?: boolean;
  source: 'cn_holidays_table' | 'lunar_algorithm' | 'gregorian_rule';
}

export interface ResolvedHolidayGreeting {
  key: HolidayGreetingKey;
  year: number;
  cycleId: string;
  mode: 'pre_holiday_workday' | 'holiday_workday' | 'preview';
  autoPopup: boolean;
  isPreHoliday: boolean;
  isMergedMidAutumnNational: boolean;
  holidayStartDate: string;
  holidayEndDate: string;
  holidayDays: number;
  triggerDates: string[];
  daysUntilHoliday: number;
  dateBadgeText: string;
  headline: string;
  subtitle: string;
  businessTip: string;
  ctaLabel: string;
  theme: HolidayGreetingTheme;
  source: ScheduledHolidayWindow['source'];
}

export const HOLIDAY_GREETING_THEMES: Record<HolidayGreetingKey, HolidayGreetingTheme> = {
  new_year: {
    key: 'new_year',
    name: '元旦',
    shortLabel: '元旦',
    emoji: '🎆',
    category: 'cn_statutory',
    priority: 100,
    effect: 'fireworks',
    editionLabel: 'NEW YEAR EDITION',
    headline: 'Happy New Year · 元旦快乐',
    preHolidayHeadline: '序启新章 · 提前祝元旦快乐',
    subtitle: '岁末收官，新程启幕。感谢一年来的精准同行，愿新岁所有申报皆顺遂、每笔款项皆如期。',
    preHolidaySubtitle: '元旦假期将至，请提前核对年末关账与新年度规则包，祝你和团队跨年喜乐、万事胜意。',
    ctaLabel: '收下祝福，开启新岁工作台',
    defaultBusinessTip: '元旦假期后第 1 个工作日将自动刷新新年度首期外汇基准价与 1 月征期提醒。',
    blessings: [
      { tag: '🎆 新年上上签', text: '旧岁圆满收官，新岁账实相符、申报全绿灯 ✨' },
      { tag: '🌟 开门红运签', text: '开年第一笔回款秒到账，全年零逾期、零差错 🎯' },
      { tag: '🥂 准点下班签', text: '新的一年效率翻倍、报表不返工、天天准点收工 🥂' },
      { tag: '📈 汇率给力签', text: '结汇总踩高点，出口退税一路畅通稳稳落袋 💹' },
      { tag: '🏆 保 A 护身签', text: '纳税信用稳稳守住 A 级，每次复核一次通过 🛡️' },
      { tag: '🧭 破局顺意签', text: '新年度计划条条落地，所有卡点迎刃而解 🧭' },
      { tag: '✨ 财源广进签', text: '客户爽快付款不扯皮，现金流充沛又安心 💰' },
      { tag: '🌅 晨光焕新签', text: '把去年的疲惫留在 12 月 31 日，轻装奔赴新一年 🌅' },
      { tag: '🎁 惊喜敲门签', text: '年初许下的小目标，今年都会悄悄加倍兑现 🎁' },
      { tag: '☕ 从容自洽签', text: '征期不慌张、对账不焦躁，手边常有热茶与好心情 ☕' },
      { tag: '✈️ 远行顺畅签', text: '元旦小假说走就走，车票好抢、天气晴朗、旅途舒心 ✈️' },
      { tag: '💫 平安喜乐签', text: '新岁山高水长，家人安康，所求皆如愿、所行皆坦途 💫' },
    ],
    palette: {
      bgFrom: '#0b1026',
      bgVia: '#12183a',
      bgTo: '#0c1024',
      borderStops: ['#ffd773', '#fb7185', '#60a5fa', '#ffe8a3'],
      accentHex: '#fbbf24',
      ctaFrom: '#d97706',
      ctaVia: '#ea580c',
      ctaTo: '#b45309',
      glowRgba: 'rgba(251, 191, 36, 0.34)',
    },
  },
  spring_festival: {
    key: 'spring_festival',
    name: '春节',
    shortLabel: '春节',
    emoji: '🧧',
    category: 'cn_statutory',
    priority: 110,
    effect: 'lanterns',
    editionLabel: 'SPRING FESTIVAL',
    headline: '新春大吉 · 阖家团圆',
    preHolidayHeadline: '金岁迎春 · 提前祝新春大吉',
    subtitle: '万家灯火共团圆，感谢一整年的辛勤坚守。愿新春诸事顺遂，福暖四季，阖家安康。',
    preHolidaySubtitle: '春节长假即将开启！建议节前完成待复核事项归档，安心享受团圆佳节，提前拜个早年。',
    ctaLabel: '接住福气，完成节前收尾',
    defaultBusinessTip: '春节法定长假已自动计入顺延算法，2 月税务征期与复核提醒将按国办放假表智能后移。',
    blessings: [
      { tag: '🧧 鸿运当头签', text: '新春开红盘，财源滚滚来，报表一次过审 🏮' },
      { tag: '🏮 阖家团圆签', text: '节前清空所有待办，安心回家吃顿热腾腾的年夜饭 ✨' },
      { tag: '✨ 退税秒到签', text: '新岁无加班、无逾期，每一笔出口退税都稳稳落袋 🎊' },
      { tag: '🐟 锦鲤附体签', text: '对账分毫不差，银行流水一拉就平，幸运拉满 🐟' },
      { tag: '🧨 爆竹迎财签', text: '旧岁烦恼随炮声散尽，新春订单爆满、回款爽快 🧨' },
      { tag: '🥟 暖胃暖心签', text: '抢票顺顺利利，高速一路畅通，饺子馅香、红包鼓鼓 🥟' },
      { tag: '🏅 全年保 A 签', text: '税务、统计、外汇全线零差错，复核点赞一路绿灯 🏅' },
      { tag: '🌺 春风得意签', text: '节后返工不犯困，2 月顺延征期从容稳稳拿下 🌺' },
      { tag: '🍊 大吉大利签', text: '手捧砂糖橘，心无未结账，假期手机静音彻底充电 🍊' },
      { tag: '🐉 龙马精神签', text: '身体倍儿棒、睡眠香甜，有精力搞钱更有心情生活 🐉' },
      { tag: '💰 八方来财签', text: '正财稳、偏财旺，奖金年终奖年年创新高 💰' },
      { tag: '🌟 岁岁常欢签', text: '所念皆相逢，家人康健长乐，四季烟火皆温柔 🌟' },
    ],
    palette: {
      bgFrom: '#23080d',
      bgVia: '#2d0b13',
      bgTo: '#1b070b',
      borderStops: ['#ffd97d', '#ef4444', '#f59e0b', '#fff0b8'],
      accentHex: '#fbbf24',
      ctaFrom: '#b91c1c',
      ctaVia: '#dc2626',
      ctaTo: '#991b1b',
      glowRgba: 'rgba(239, 68, 68, 0.42)',
    },
  },
  lantern_festival: {
    key: 'lantern_festival',
    name: '元宵节',
    shortLabel: '元宵',
    emoji: '🏮',
    category: 'cn_traditional',
    priority: 70,
    effect: 'lanterns',
    editionLabel: 'LANTERN FESTIVAL',
    headline: '花灯如昼 · 元宵喜乐',
    subtitle: '月上柳梢，灯火阑珊。愿圆月映照前路，新一年每一份奔赴都圆满甘甜。',
    ctaLabel: '收下花灯祝福，进入日历',
    defaultBusinessTip: '元宵节为正常工作日，请留意本月税务征期与统计申报窗口进度。',
    blessings: [
      { tag: '🏮 圆满上上签', text: '人月两团圆，本月申报与对账全线丝滑过关 🌕' },
      { tag: '✨ 暖灯顺意签', text: '灯火可亲，前程似锦，效率与心情一起发光 ✨' },
      { tag: '🥣 甜糯好运签', text: '日子如汤圆般甜糯圆满，工作节奏稳稳拿捏 🏮' },
      { tag: '🌕 月满盈仓签', text: '开春首个大征期轻松收尾，零补报、零返工 🌕' },
      { tag: '🎐 猜谜秒中签', text: '难题一眼看穿，疑难账目三分钟理清头绪 🎐' },
      { tag: '🌸 迎春启旺签', text: '过完元宵好运正式拉满，新订单接踵而至 🌸' },
      { tag: '💫 孔明祈愿签', text: '放飞一盏天灯，愿今年所盼之事全数落袋为安 💫' },
      { tag: '🍵 慢享良宵签', text: '白天干练高效，傍晚赏灯吃汤圆，松弛又惬意 🍵' },
      { tag: '📊 账平心安签', text: '借贷必相等、明细全核对，复核一键通过不卡壳 📊' },
      { tag: '🌟 福星高照签', text: '遇贵人相助、逢良友同行，团队协作默契满分 🌟' },
      { tag: '🎉 喜乐常伴签', text: '人间烟火处，年味正浓时，愿你笑口常开 🎉' },
      { tag: '🚀 节后起飞签', text: '收心不费力，开春状态满格，全年业绩节节高 🚀' },
    ],
    palette: {
      bgFrom: '#1f0e09',
      bgVia: '#29130b',
      bgTo: '#160b08',
      borderStops: ['#fde047', '#f97316', '#fb7185', '#fef08a'],
      accentHex: '#fb923c',
      ctaFrom: '#c2410c',
      ctaVia: '#ea580c',
      ctaTo: '#9a3412',
      glowRgba: 'rgba(249, 115, 22, 0.36)',
    },
  },
  valentines: {
    key: 'valentines',
    name: '情人节',
    shortLabel: '情人节',
    emoji: '🌹',
    category: 'international',
    priority: 40,
    effect: 'petals',
    editionLabel: "VALENTINE'S DAY",
    headline: "Happy Valentine's · 浪漫相伴",
    subtitle: '愿工作高效从容，下班奔赴所爱。祝你被温柔与偏爱环绕，生活常有心动微光。',
    ctaLabel: '收下浪漫祝福，进入日历',
    defaultBusinessTip: '今日如遇重要申报节点，建议提早完成提交复核，晚上安心赴约。',
    blessings: [
      { tag: '🌹 偏爱满格签', text: '早早清完待办清单，准点奔赴浪漫晚餐 💐' },
      { tag: '✨ 心动常伴签', text: '愿工作顺风顺水，爱与惊喜总在不经意间敲门 💝' },
      { tag: '🥂 温柔如期签', text: '数字严谨有序，生活炽热浪漫 ✨' },
      { tag: '💌 双向奔赴签', text: '你认真对待工作，好运和爱人也同样偏爱你 💌' },
      { tag: '🍫 甜蜜加倍签', text: '今天不碰糟心事，只收鲜花、巧克力与好消息 🍫' },
      { tag: '💎 闪耀自信签', text: '无需刻意迎合，松弛发光的你本身就足够迷人 💎' },
      { tag: '🎀 准时赴约签', text: '下午五点半准时合上电脑，今晚谁也别想找你改表 🎀' },
      { tag: '🌷 细水长流签', text: '愿身边有懂你辛苦的人，餐桌有热汤，回家有灯光 🌷' },
      { tag: '🌟 好运桃花签', text: '人缘爆棚，客户好说话、同事超配合、生活甜度超标 🌟' },
      { tag: '🎶 浪漫微醺签', text: '挑一家心仪小馆，举杯敬自己这一年的专业与可爱 🎶' },
      { tag: '💗 满心欢喜签', text: '无论有人相伴还是自在独行，今天都要好好宠爱自己 💗' },
      { tag: '🕊️ 平安顺遂签', text: '愿岁月温柔以待，所爱隔山海亦能奔赴相拥 🕊️' },
    ],
    palette: {
      bgFrom: '#1f0a17',
      bgVia: '#2a0f22',
      bgTo: '#160812',
      borderStops: ['#fbcfe8', '#f43f5e', '#f59e0b', '#fda4af'],
      accentHex: '#f472b6',
      ctaFrom: '#be185d',
      ctaVia: '#e11d48',
      ctaTo: '#9d174d',
      glowRgba: 'rgba(244, 63, 94, 0.36)',
    },
  },
  qingming: {
    key: 'qingming',
    name: '清明节',
    shortLabel: '清明',
    emoji: '🌿',
    category: 'cn_statutory',
    priority: 90,
    effect: 'spring_rain',
    editionLabel: 'QINGMING FESTIVAL',
    headline: '春和景明 · 清明安康',
    preHolidayHeadline: '气清景明 · 提前祝清明安康',
    subtitle: '细雨润春芽，清风拂新绿。愿春日踏青舒心安然，山河岁月皆温柔。',
    preHolidaySubtitle: '清明小长假将至，节前清点好季度申报准备工作，祝你春日出行平安顺意。',
    ctaLabel: '收下春意问候，进入日历',
    defaultBusinessTip: '清明假期已自动排除工作日计数，4 月大征期与季报顺延日已同步校准。',
    blessings: [
      { tag: '🌿 春和景明签', text: '心旷神怡，诸事清朗，4 月季报稳稳推进 🌱' },
      { tag: '🍃 踏青安康签', text: '一路春风相伴，家人平安健康，节后元气满满 ☀️' },
      { tag: '✨ 顺风顺水签', text: '繁杂尽散，条理分明，每一步都走得踏实从容 🌿' },
      { tag: '🌧️ 润物无声签', text: '细雨涤尘，思路澄明，一季度数据盘点一次理顺 🌧️' },
      { tag: '🍵 明前新茶签', text: '泡一杯清香春茶，假期放空大脑，把疲惫清空 🍵' },
      { tag: '🌸 见花欢喜签', text: '踏青赏花天气正好，随手一拍都是春日大片 🌸' },
      { tag: '⛵ 轻舟过山签', text: '再忙的 4 月汇算与季报，提前排好节点也能游刃有余 ⛵' },
      { tag: '🕊️ 岁月静好签', text: '思念化作温柔力量，珍惜眼前人与当下好春光 🕊️' },
      { tag: '💚 翡翠顺心签', text: '心态松弛不内耗，事事有回音、件件有着落 💚' },
      { tag: '🚲 慢游自在签', text: '小假不赶场、不堵车，睡到自然醒就是顶配度假 🚲' },
      { tag: '🌤️ 拨云见日签', text: '积压的琐事统统理清，迎来一整个清爽顺遂的春天 🌤️' },
      { tag: '🌱 向上生长签', text: '像春日新芽一样攒足底气，二季度稳步开花结果 🌱' },
    ],
    palette: {
      bgFrom: '#071b18',
      bgVia: '#0b2621',
      bgTo: '#061513',
      borderStops: ['#6ee7b7', '#2dd4bf', '#fde68a', '#34d399'],
      accentHex: '#34d399',
      ctaFrom: '#047857',
      ctaVia: '#059669',
      ctaTo: '#065f46',
      glowRgba: 'rgba(16, 185, 129, 0.34)',
    },
  },
  labor_day: {
    key: 'labor_day',
    name: '劳动节',
    shortLabel: '五一',
    emoji: '☀️',
    category: 'cn_statutory',
    priority: 95,
    effect: 'starlight',
    editionLabel: 'LABOR DAY',
    headline: '致敬实干 · 五一快乐',
    preHolidayHeadline: '致敬每一份坚守 · 提前祝五一快乐',
    subtitle: '每一份准时归档的背后，都是专业与担当。愿五一假期彻底放松，奔赴山海与好天气。',
    preHolidaySubtitle: '五一长假即将开启！提前检查节前待办与 5 月顺延安排，祝你假期愉快、充能满满。',
    ctaLabel: '收下致敬祝福，进入日历',
    defaultBusinessTip: '五一长假与调休补班已自动入表，5 月税务征期顺延截止日已按国家规定更新。',
    blessings: [
      { tag: '☀️ 满分假期签', text: '节前把活干漂亮，假期手机静音畅玩到底 🏖️' },
      { tag: '🏆 专业勋章签', text: '你的细致守护了每一次合规，愿努力皆有丰厚回响 ✨' },
      { tag: '🌟 满电回归签', text: '好风好景好心情，节后工作顺风顺水 🌈' },
      { tag: '✈️ 旅途顺畅签', text: '去哪儿都不排队、不堵车，吃喝玩乐样样踩中好评 ✈️' },
      { tag: '💼 劳有所得签', text: '每一份专业付出都被看见，升职加薪好运悄悄靠近 💼' },
      { tag: '🌊 奔赴山海签', text: '放下电脑和 Excel，去吹吹海风、看看落日与星空 🌊' },
      { tag: '🎯 汇算轻松签', text: '5 月汇算清缴与顺延征期条理清晰，节后照单推进不慌张 🎯' },
      { tag: '🍦 盛夏甜意签', text: '立夏将至，烦恼清零，只有冰饮、晚风和好天气 🍦' },
      { tag: '🛡️ 零压护航签', text: '重要节点系统替你盯着，五天长假放心彻底撒欢 🛡️' },
      { tag: '📸 出片神器签', text: '相机随手一拍都是质感大片，朋友圈点赞刷屏 📸' },
      { tag: '🔋 深度回血签', text: '睡够好觉、吃顿大餐，把电量充回 100% 🔋' },
      { tag: '🌈 万事胜意签', text: '致敬踏实发光的自己，愿热爱的事业与自在生活兼得 🌈' },
    ],
    palette: {
      bgFrom: '#09162a',
      bgVia: '#102340',
      bgTo: '#081223',
      borderStops: ['#fde047', '#38bdf8', '#fb923c', '#fef08a'],
      accentHex: '#38bdf8',
      ctaFrom: '#0284c7',
      ctaVia: '#2563eb',
      ctaTo: '#1d4ed8',
      glowRgba: 'rgba(56, 189, 248, 0.34)',
    },
  },
  dragon_boat: {
    key: 'dragon_boat',
    name: '端午节',
    shortLabel: '端午',
    emoji: '🐉',
    category: 'cn_statutory',
    priority: 92,
    effect: 'starlight',
    editionLabel: 'DRAGON BOAT FESTIVAL',
    headline: '粽香安康 · 端午吉祥',
    preHolidayHeadline: '艾草清香 · 提前祝端午安康',
    subtitle: '仲夏蝉鸣，龙舟竞渡。愿你事业如龙舟乘风破浪，生活似糯粽甜润安康。',
    preHolidaySubtitle: '端午小长假临近，祝你和家人端午安康，一举高“粽”，万事皆顺。',
    ctaLabel: '收下端午安康，进入日历',
    defaultBusinessTip: '端午法定假期已自动联动 6 月申报与年中外汇基准日，节后无需担心漏报。',
    blessings: [
      { tag: '🐉 一举高粽签', text: '百事顺心、核对全中，年中关账轻松拿捏 🌿' },
      { tag: '🍃 岁岁安康签', text: '家人安泰，仲夏清欢，每一天都有好胃口与好心情 ✨' },
      { tag: '✨ 乘风破浪签', text: '外贸订单旺、结汇汇率佳，上半年漂亮收官 🌊' },
      { tag: '🎋 艾草纳福签', text: '驱走水逆与焦躁，留住一整个夏天的清风与顺遂 🎋' },
      { tag: '🚣 龙舟夺魁签', text: '项目推进如龙舟破浪，团队齐心一路领先 🚣' },
      { tag: '🍙 甜咸皆宜签', text: '不管爱吃甜粽还是肉粽，今年都能尝到丰收的甜头 🍙' },
      { tag: '💎 翡翠护佑签', text: '半年报零差错，复核一次过，绩效稳居前列 💎' },
      { tag: '🌧️ 仲夏解暑签', text: '燥热散去、账目清朗，空调西瓜配好剧 🍉' },
      { tag: '🌟 顺水行舟签', text: '跨境收汇畅通无阻，海关与银行流程一路绿灯 🌟' },
      { tag: '🎁 锦囊妙计签', text: '遇到棘手口径难题，总能秒查到权威依据迎刃而解 🎁' },
      { tag: '🏮 河灯祈安签', text: '放一盏仲夏河灯，愿所爱之人岁岁平安无忧 🏮' },
      { tag: '☀️ 盛夏高光签', text: '上半年耕耘见喜，下半年继续闪闪发光 ☀️' },
    ],
    palette: {
      bgFrom: '#061a16',
      bgVia: '#0b2922',
      bgTo: '#051512',
      borderStops: ['#fde047', '#10b981', '#22d3ee', '#fef08a'],
      accentHex: '#10b981',
      ctaFrom: '#047857',
      ctaVia: '#0d9488',
      ctaTo: '#065f46',
      glowRgba: 'rgba(16, 185, 129, 0.36)',
    },
  },
  qixi: {
    key: 'qixi',
    name: '七夕节',
    shortLabel: '七夕',
    emoji: '🌌',
    category: 'cn_traditional',
    priority: 55,
    effect: 'starlight',
    editionLabel: 'QIXI FESTIVAL',
    headline: '星河鹊桥 · 七夕今宵',
    subtitle: '银河清浅，星辉满天。愿所念之人皆在身旁，所盼之事终将如愿。',
    ctaLabel: '收下星河祝福，进入日历',
    defaultBusinessTip: '七夕当日正常办公，建议把核心待办前置至下午前完结，留出美好夜晚。',
    blessings: [
      { tag: '🌌 星河璀璨签', text: '工作效率拉满，准时奔赴属于你的星辰与浪漫 ✨' },
      { tag: '💫 良辰美景签', text: '愿日子清甜、心事皆安、所爱隔山海亦能相逢 🌙' },
      { tag: '✨ 顺心顺意签', text: '所有细碎努力都在悄悄攒成闪亮的好运 🌠' },
      { tag: '🐦 喜鹊报喜签', text: '好消息成双成对来敲门，工作生活双丰收 🐦' },
      { tag: '🌙 晚风温柔签', text: '夏末晚风轻拂，今晚不聊报表，只谈星光与欢喜 🌙' },
      { tag: '💝 巧手慧心签', text: '乞巧得灵犀，复杂表格和公式统统手到擒来 💝' },
      { tag: '🌠 许愿必灵签', text: '抬头看看银河，心里默念的愿望正在加速赶来 🌠' },
      { tag: '💐 满室生香签', text: '被鲜花、赞美与好心情包围，平凡日子也闪闪发光 💐' },
      { tag: '🥂 默契满分签', text: '生活中遇知己，工作中遇神队友，处处舒心 🥂' },
      { tag: '💎 珍贵偏爱签', text: '愿你永远保有热爱与松弛，被世界温柔相待 💎' },
      { tag: '🎶 良宵尽兴签', text: '早早收工打卡，赴一场久违的浪漫约会或美食局 🎶' },
      { tag: '🌸 岁岁相依签', text: '朝朝暮暮皆欢喜，所念皆安、所行皆甜 🌸' },
    ],
    palette: {
      bgFrom: '#0c0d29',
      bgVia: '#19143d',
      bgTo: '#0a0b22',
      borderStops: ['#e9d5ff', '#f472b6', '#60a5fa', '#fde68a'],
      accentHex: '#c084fc',
      ctaFrom: '#7c3aed',
      ctaVia: '#db2777',
      ctaTo: '#6d28d9',
      glowRgba: 'rgba(192, 132, 252, 0.36)',
    },
  },
  mid_autumn: {
    key: 'mid_autumn',
    name: '中秋节',
    shortLabel: '中秋',
    emoji: '🌕',
    category: 'cn_statutory',
    priority: 96,
    effect: 'starlight',
    editionLabel: 'MID-AUTUMN FESTIVAL',
    headline: '皓月当空 · 中秋团圆',
    preHolidayHeadline: '金桂飘香 · 提前祝中秋团圆',
    subtitle: '清辉万里共此时，桂影浮动满人间。愿花好月圆人安康，事业丰收步步高。',
    preHolidaySubtitle: '中秋佳节将至！节前完成关键待办核对，祝你和家人赏月欢聚、阖家美满。',
    ctaLabel: '收下月圆祝福，进入日历',
    defaultBusinessTip: '中秋假期已自动接入工作日历，9 月征期与月末外管局汇率日已精准校准。',
    blessings: [
      { tag: '🌕 花好月圆签', text: '团圆美满，事事周全，报表和月饼一样圆润完美 🥮' },
      { tag: '✨ 桂香盈袖签', text: '秋高气爽好时节，回款顺畅、业绩节节攀升 🌙' },
      { tag: '🏮 喜乐常安签', text: '但愿人长久，加班不常有，所愿皆成真 ✨' },
      { tag: '🐇 玉兔送福签', text: '金秋好运奔你而来，三季度结账轻松满分收官 🐇' },
      { tag: '🥮 甜而不腻签', text: '生活像流心月饼般丰盈甘甜，烦恼通通退散 🥮' },
      { tag: '🌼 满城桂香签', text: '漫步桂花树下，清风拂面，心里踏实又安宁 🌼' },
      { tag: '🥂 把酒赏月签', text: '和家人好友围坐一桌，笑声比今晚的月光更明亮 🥂' },
      { tag: '🎯 账实圆满签', text: '单证齐全、核销秒过，每一笔外贸业务皆大欢喜 🎯' },
      { tag: '🌃 万里清辉签', text: '哪怕远行在外，抬头同赏一轮明月，牵挂皆安好 🌃' },
      { tag: '🏆 硕果累累签', text: '春种夏耘秋收，上半年铺垫的成果开始集中兑现 🏆' },
      { tag: '🍵 清茶伴月签', text: '卸下一周忙碌，泡一壶好茶，慢慢享受秋夜松弛感 🍵' },
      { tag: '💫 岁岁团圆签', text: '年年中秋人长健，事事顺遂无缺憾 💫' },
    ],
    palette: {
      bgFrom: '#0b1029',
      bgVia: '#151c42',
      bgTo: '#090d22',
      borderStops: ['#fef08a', '#f59e0b', '#818cf8', '#fde68a'],
      accentHex: '#fbbf24',
      ctaFrom: '#b45309',
      ctaVia: '#d97706',
      ctaTo: '#92400e',
      glowRgba: 'rgba(245, 158, 11, 0.38)',
    },
  },
  national_day: {
    key: 'national_day',
    name: '国庆节',
    shortLabel: '国庆',
    emoji: '🇨🇳',
    category: 'cn_statutory',
    priority: 105,
    effect: 'fireworks',
    editionLabel: 'NATIONAL DAY',
    headline: '山河锦绣 · 国庆华诞',
    preHolidayHeadline: '华灯映九州 · 提前祝国庆快乐',
    subtitle: '盛世华章，锦绣山河。愿家国同庆、岁物丰成，祝你尽享秋日黄金周。',
    preHolidaySubtitle: '国庆黄金周即将到来！建议节前清空 9 月末待办与外管局汇率归档，安心开启长假。',
    ctaLabel: '收下盛典祝福，进入日历',
    defaultBusinessTip: '国庆长假与调休补班已自动同步，10 月大征期将按税法自动顺延至节后对应工作日。',
    blessings: [
      { tag: '🎆 锦绣鸿运签', text: '长假旅途顺畅不堵车，10 月大征期节后从容应对 🇨🇳' },
      { tag: '✨ 盛世丰收签', text: '四季度开门红，业务增长与合规评级双双保 A 🏆' },
      { tag: '🌟 满载而归签', text: '看遍秋日好山河，满血归来一切顺遂 🎇' },
      { tag: '✈️ 黄金畅行签', text: '机票划算、酒店升级、景点晴空万里，玩得尽兴 ✈️' },
      { tag: '🏮 华灯璀璨签', text: '家国同庆好时节，烟火绚烂、心里满是踏实与骄傲 🏮' },
      { tag: '🛡️ 节前清零签', text: '9 月底待办与外管局汇率提前归档完毕，七天放心关机 🛡️' },
      { tag: '🍁 秋色满分签', text: '去追一场金秋胡杨或漫山红叶，把相册塞满快乐 🍁' },
      { tag: '🍜 寻味四方签', text: '吃遍地道好味道，假期只涨快乐不涨烦恼 🍜' },
      { tag: '🚀 冲刺助力签', text: '休整蓄力完毕，四季度收官业绩一路长虹 🚀' },
      { tag: '💰 财气盈门签', text: '金秋十月喜事连连，大单签约、回款顺畅 💰' },
      { tag: '🎉 欢聚时刻签', text: '久别好友相聚言欢，家人团圆热热闹闹 🎉' },
      { tag: '☀️ 国泰民安签', text: '山河无恙，烟火寻常，愿你与所爱之人常安常乐 ☀️' },
    ],
    palette: {
      bgFrom: '#23080d',
      bgVia: '#300b13',
      bgTo: '#1a060a',
      borderStops: ['#fde047', '#ef4444', '#f97316', '#fef08a'],
      accentHex: '#f59e0b',
      ctaFrom: '#b91c1c',
      ctaVia: '#dc2626',
      ctaTo: '#991b1b',
      glowRgba: 'rgba(220, 38, 38, 0.42)',
    },
  },
  halloween: {
    key: 'halloween',
    name: '万圣节',
    shortLabel: '万圣节',
    emoji: '🎃',
    category: 'international',
    priority: 45,
    effect: 'maple_glow',
    editionLabel: 'HALLOWEEN NIGHT',
    headline: 'Happy Halloween · 奇趣星夜',
    subtitle: '不捣蛋、只送好运！愿所有 Bug、错账与逾期风险统统退散，奇思妙想常伴左右。',
    ctaLabel: '收下好运糖果，进入日历',
    defaultBusinessTip: '外贸提示：欧美客户陆续进入万圣节活动周，同时请留意 10 月末外管局月终汇率归档。',
    blessings: [
      { tag: '🎃 退散水逆签', text: '逾期退散、错账退散，只留满满的顺心和糖果 🍬' },
      { tag: '✨ 灵光闪现签', text: '复杂难题一键理顺，今天效率高到像施了魔法 🪄' },
      { tag: '🌙 奇趣欢愉签', text: '严肃专业之外，别忘了给自己一点轻松有趣的小奖励 🎃' },
      { tag: '🍬 甜度超标签', text: '不给糖就捣蛋？今天不用捣蛋也有好运糖果掉进怀里 🍬' },
      { tag: '🪄 一键平账签', text: '挥挥魔杖，10 月末关账与外管局汇率核对秒速齐平 🪄' },
      { tag: '🔮 预见顺遂签', text: '水晶球显示：你接下来的两个月申报全绿灯、心情超明朗 🔮' },
      { tag: '🕯️ 南瓜暖光签', text: '秋夜微凉，手边有热拿铁与暖灯光，从容不迫 🕯️' },
      { tag: '🦇 告别焦虑签', text: '把所有精神内耗打包塞进南瓜灯，今晚睡个踏实好觉 🦇' },
      { tag: '⭐ 惊艳出场签', text: '工作方案亮眼出彩，随手一交就赢得全场好评 ⭐' },
      { tag: '💜 紫气东来签', text: '霓虹星夜护体，贵人运与灵感值同步飙升 💜' },
      { tag: '🎉 开心做自己签', text: '偶有童心最迷人，今天允许自己多一点快乐任性 🎉' },
      { tag: '🌟 护航满分签', text: '奇思妙想不断，严谨底线不丢，酷飒又专业 🌟' },
    ],
    palette: {
      bgFrom: '#160b26',
      bgVia: '#221038',
      bgTo: '#11081e',
      borderStops: ['#fb923c', '#a855f7', '#f59e0b', '#c084fc'],
      accentHex: '#fb923c',
      ctaFrom: '#9333ea',
      ctaVia: '#ea580c',
      ctaTo: '#7e22ce',
      glowRgba: 'rgba(168, 85, 247, 0.38)',
    },
  },
  thanksgiving: {
    key: 'thanksgiving',
    name: '感恩节',
    shortLabel: '感恩节',
    emoji: '🍁',
    category: 'international',
    priority: 50,
    effect: 'maple_glow',
    editionLabel: 'THANKSGIVING DAY',
    headline: 'Happy Thanksgiving · 感恩同行',
    subtitle: '秋枫暖烛，感谢一路信任与并肩。愿每一份专业付出都被看见，岁末温暖丰盈。',
    ctaLabel: '收下暖心谢意，进入日历',
    defaultBusinessTip: '外贸收汇提醒：美国感恩节期间当地银行休市，美元跨境汇款与信用证交单可能顺延 1 个工作日。',
    blessings: [
      { tag: '🍁 暖秋丰收签', text: '感恩同行，客户回款爽快，年底冲刺顺风顺水 🍂' },
      { tag: '🕯️ 温暖常伴签', text: '被值得的人信赖，做有价值的事，心里总有光 ✨' },
      { tag: '🥂 满载喜悦签', text: '今年种下的每一颗种子，都在悄悄结出好果实 🍁' },
      { tag: '🌾 仓廪丰盈签', text: '一分耕耘一分收获，年末业绩与荷包双双鼓起来 🌾' },
      { tag: '🤝 贵人相助签', text: '感谢并肩作战的伙伴，也祝你一路常遇通透靠谱的贵人 🤝' },
      { tag: '💛 致敬自己签', text: '最该感谢的还有这一年认真靠谱、扛住压力的你自己 💛' },
      { tag: '✈️ 跨境顺达签', text: '避开欧美银行休市小波动，外贸收汇结汇稳稳落袋 ✈️' },
      { tag: '☕ 暖冬治愈签', text: '初冬渐寒，愿身边常有热饮、暖风与贴心问候 ☕' },
      { tag: '📜 顺遂收官签', text: '11 月申报稳稳过关，提前为年终关账铺平红毯 📜' },
      { tag: '🌟 心怀感恩签', text: '常念微小确幸，好运也会更偏爱懂得欣赏生活的你 🌟' },
      { tag: '🍲 热气腾腾签', text: '今晚约顿热乎大餐，好好犒劳辛苦了一整周的胃 🍲' },
      { tag: '✨ 岁末安暖签', text: '感恩所有不期而遇的善意，愿你来年更丰盈自在 ✨' },
    ],
    palette: {
      bgFrom: '#1f1108',
      bgVia: '#2c180b',
      bgTo: '#170d06',
      borderStops: ['#fde68a', '#ea580c', '#f59e0b', '#fed7aa'],
      accentHex: '#f59e0b',
      ctaFrom: '#b45309',
      ctaVia: '#c2410c',
      ctaTo: '#92400e',
      glowRgba: 'rgba(234, 88, 12, 0.36)',
    },
  },
  christmas: {
    key: 'christmas',
    name: '圣诞节',
    shortLabel: '圣诞',
    emoji: '🎄',
    category: 'international',
    priority: 60,
    effect: 'snow_aurora',
    editionLabel: 'CHRISTMAS EDITION',
    headline: 'Merry Christmas · 圣诞快乐',
    preHolidayHeadline: '星辉映雪 · 提前祝圣诞快乐',
    subtitle: '极光映雪，星火可亲。感谢这一年的每一次到访与同行，愿圣诞的温暖星辉点亮冬夜，祝你喜乐安康、万事胜意。',
    preHolidaySubtitle: '圣诞佳节将至，欧美市场陆续步入假期模式。提前祝你圣诞快乐，愿年末收官从容圆满。',
    ctaLabel: '收下祝福，开启圣诞之旅',
    defaultBusinessTip: '外贸与关账提醒：欧美主要银行与海关 12/25–12/26 陆续休市，出口收汇与年终结汇请提前安排。',
    blessings: [
      { tag: '✨ 星辰上上签', text: '每一份认真奔赴，都会在岁末收到意想不到的礼物 ✨' },
      { tag: '🌟 极光顺遂签', text: '年终关账一次过、所有合规台账全绿灯保 A 🎄' },
      { tag: '🎁 暖冬丰收签', text: '旧岁所有努力都在悄悄结果，新年业绩与心情双丰收 🥂' },
      { tag: '❄️ 平安喜乐签', text: '灯火可亲，家人安康，所求皆如愿，所行皆坦途 ❄️' },
      { tag: '🔔 奇迹降临签', text: '保持热爱与好奇，下一个拐角正藏着属于你的高光时刻 ⭐' },
      { tag: '🧦 圣诞袜满签', text: '把年终奖、好汇率、零差错统统塞进你的圣诞袜里 🧦' },
      { tag: '🕯️ 冬夜暖光签', text: '窗外飘雪微寒，手边台账井井有条，心里满是笃定与温暖 🕯️' },
      { tag: '🦌 驯鹿加急签', text: '年底收尾回款像驯鹿雪橇一样准时飞奔到账 🦌' },
      { tag: '🍷 热红酒微醺签', text: '准点结束一天工作，捧一杯肉桂热红酒，尽享冬日仪式感 🍷' },
      { tag: '🏆 年度 MVP 签', text: '这一年的严谨守护满分收官，明年继续稳稳开挂 🏆' },
      { tag: '🌠 极光许愿签', text: '在璀璨极光下许个愿：身体健康、荷包丰盈、自由自在 🌠' },
      { tag: '🎄 岁岁如愿签', text: '愿圣诞的星辉照亮一整年的好兆头，顺心顺意跨向新年 🎄' },
    ],
    palette: {
      bgFrom: '#071127',
      bgVia: '#09152e',
      bgTo: '#0b1327',
      borderStops: ['#ffe091', '#38d9a9', '#e83e5c', '#ffecae'],
      accentHex: '#fbbf24',
      ctaFrom: '#c81e3a',
      ctaVia: '#e12d4b',
      ctaTo: '#b91c34',
      glowRgba: 'rgba(246, 196, 92, 0.36)',
    },
  },
};

export const ALL_HOLIDAY_GREETING_KEYS: readonly HolidayGreetingKey[] = [
  'new_year',
  'spring_festival',
  'lantern_festival',
  'valentines',
  'qingming',
  'labor_day',
  'dragon_boat',
  'qixi',
  'mid_autumn',
  'national_day',
  'halloween',
  'thanksgiving',
  'christmas',
] as const;

let cachedLunarFormatter: Intl.DateTimeFormat | null = null;
function getLunarFormatter(): Intl.DateTimeFormat {
  if (!cachedLunarFormatter) {
    cachedLunarFormatter = new Intl.DateTimeFormat('en-US-u-ca-chinese', {
      month: 'numeric',
      day: 'numeric',
      timeZone: 'UTC',
    });
  }
  return cachedLunarFormatter;
}

/**
 * Finds the Gregorian YYYY-MM-DD for a non-leap Chinese lunar month/day within the given Gregorian year.
 * Uses Node/Browser native ICU Chinese calendar (zero external dependencies, works for any year).
 */
export function findLunarDateInGregorianYear(
  gregorianYear: number,
  lunarMonth: number,
  lunarDay: number
): string | null {
  const fmt = getLunarFormatter();
  const targetM = String(lunarMonth);
  const targetD = String(lunarDay);
  // Scan all days of the Gregorian year (max 366 iterations, < 1ms)
  for (let m = 1; m <= 12; m++) {
    const maxD = daysInMonth(gregorianYear, m);
    for (let d = 1; d <= maxD; d++) {
      const dt = new Date(Date.UTC(gregorianYear, m - 1, d));
      const parts = fmt.formatToParts(dt);
      const pm = parts.find((p) => p.type === 'month')?.value;
      const pd = parts.find((p) => p.type === 'day')?.value;
      if (pm === targetM && pd === targetD) {
        return formatYmd(gregorianYear, m, d);
      }
    }
  }
  return null;
}

/** Computes US Thanksgiving (4th Thursday of November) for any Gregorian year. */
export function getThanksgivingDate(year: number): string {
  const nov1Dow = dayOfWeekIso(formatYmd(year, 11, 1)); // 1=Mon..4=Thu..7=Sun
  const offsetToFirstThu = (4 - nov1Dow + 7) % 7;
  const fourthThuDay = 1 + offsetToFirstThu + 21;
  return formatYmd(year, 11, fourthThuDay);
}

function classifyStatutoryHolidayName(name: string): HolidayGreetingKey | null {
  if (name.includes('元旦')) return 'new_year';
  if (name.includes('春节') || name.includes('除夕')) return 'spring_festival';
  if (name.includes('清明')) return 'qingming';
  if (name.includes('劳动')) return 'labor_day';
  if (name.includes('端午')) return 'dragon_boat';
  if (name.includes('国庆')) return 'national_day';
  if (name.includes('中秋')) return 'mid_autumn';
  return null;
}

function diffDays(fromYmd: string, toYmd: string): number {
  const a = parseYmd(fromYmd);
  const b = parseYmd(toYmd);
  const ms =
    Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day);
  return Math.round(ms / 86400000);
}

/**
 * Builds all scheduled domestic & international holiday trigger windows for a given year
 * (and next year's New Year's Day so late December accurately triggers pre-New-Year workdays).
 *
 * Core Rule:
 * - Statutory holidays NEVER trigger on off-days; they strictly trigger on the last 2 workdays
 *   strictly preceding the holiday start date (`subtractWorkdays(H_start, 2)` and `subtractWorkdays(H_start, 1)`).
 * - Non-statutory holidays (Christmas, Thanksgiving, Lantern, Valentine's, Qixi, Halloween)
 *   trigger on the holiday date(s) if workday; if all nominal dates fall on weekend/off-days,
 *   they automatically shift forward to the last preceding workday (e.g. Friday).
 */
export function buildScheduledHolidayWindows(
  year: number,
  holidays: HolidayEntry[]
): ScheduledHolidayWindow[] {
  const holidayMap = buildHolidayMap(holidays);
  const windows: ScheduledHolidayWindow[] = [];

  // 1. Extract China statutory off-day spans from SQLite/official holidays table
  // Include `year` AND `year + 1` Jan New Year so Dec 30/31 of `year` triggers next year's New Year!
  const relevantOffDays = holidays
    .filter((h) => h.type === 'holiday' && (h.year === year || (h.year === year + 1 && h.name.includes('元旦'))))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const grouped = new Map<string, { key: HolidayGreetingKey; year: number; dates: string[]; names: Set<string> }>();
  for (const h of relevantOffDays) {
    const key = classifyStatutoryHolidayName(h.name);
    if (!key) continue;
    const bucketId = `${h.year}:${key}`;
    const existing = grouped.get(bucketId) ?? {
      key,
      year: h.year,
      dates: [],
      names: new Set<string>(),
    };
    existing.dates.push(h.date);
    existing.names.add(h.name);
    grouped.set(bucketId, existing);
  }

  // Merge Mid-Autumn & National Day if their off-day ranges touch/overlap in the same year
  const maBucket = grouped.get(`${year}:mid_autumn`);
  const ndBucket = grouped.get(`${year}:national_day`);
  let mergedMaNd = false;
  if (maBucket && ndBucket) {
    const maEnd = maBucket.dates[maBucket.dates.length - 1];
    const ndStart = ndBucket.dates[0];
    const ndEnd = ndBucket.dates[ndBucket.dates.length - 1];
    const maStart = maBucket.dates[0];
    if (
      (diffDays(maEnd, ndStart) <= 1 && diffDays(maEnd, ndStart) >= -10) ||
      (diffDays(ndEnd, maStart) <= 1 && diffDays(ndEnd, maStart) >= -10)
    ) {
      mergedMaNd = true;
      const mergedDates = Array.from(new Set([...maBucket.dates, ...ndBucket.dates])).sort();
      ndBucket.dates = mergedDates;
      grouped.delete(`${year}:mid_autumn`);
    }
  }

  const pushStatutory = (
    key: HolidayGreetingKey,
    targetYear: number,
    startDate: string,
    endDate: string,
    holidayDays: number,
    source: ScheduledHolidayWindow['source'],
    isMergedMidAutumnNational = false
  ) => {
    const d1 = subtractWorkdays(startDate, 1, holidayMap);
    const d2 = subtractWorkdays(startDate, 2, holidayMap);
    const triggerDates = Array.from(new Set([d2, d1])).sort();
    windows.push({
      key,
      year: targetYear,
      holidayStartDate: startDate,
      holidayEndDate: endDate,
      holidayDays,
      triggerDates,
      isMergedMidAutumnNational,
      source,
    });
  };

  for (const bucket of grouped.values()) {
    const sorted = Array.from(new Set(bucket.dates)).sort();
    const start = sorted[0];
    const end = sorted[sorted.length - 1];
    const hasMergedName = Array.from(bucket.names).some(
      (n) => n.includes('中秋') && n.includes('国庆')
    );
    pushStatutory(
      bucket.key,
      bucket.year,
      start,
      end,
      sorted.length,
      'cn_holidays_table',
      bucket.key === 'national_day' && (mergedMaNd || hasMergedName)
    );
  }

  // Fallback statutory anchors if future year (e.g., 2028+) hasn't been synced into SQLite yet
  const hasKeyYear = (k: HolidayGreetingKey, y: number) =>
    windows.some((w) => w.key === k && w.year === y);

  if (!hasKeyYear('new_year', year)) {
    const d = formatYmd(year, 1, 1);
    pushStatutory('new_year', year, d, d, 1, 'gregorian_rule');
  }
  if (!hasKeyYear('new_year', year + 1)) {
    const d = formatYmd(year + 1, 1, 1);
    pushStatutory('new_year', year + 1, d, d, 1, 'gregorian_rule');
  }
  if (!hasKeyYear('spring_festival', year)) {
    const cny = findLunarDateInGregorianYear(year, 1, 1);
    if (cny) {
      const eve = addDays(cny, -1);
      pushStatutory('spring_festival', year, eve, addDays(cny, 6), 8, 'lunar_algorithm');
    }
  }
  if (!hasKeyYear('qingming', year)) {
    const d = formatYmd(year, 4, 4);
    pushStatutory('qingming', year, d, d, 1, 'gregorian_rule');
  }
  if (!hasKeyYear('labor_day', year)) {
    const d = formatYmd(year, 5, 1);
    pushStatutory('labor_day', year, d, d, 1, 'gregorian_rule');
  }
  if (!hasKeyYear('dragon_boat', year)) {
    const db = findLunarDateInGregorianYear(year, 5, 5);
    if (db) pushStatutory('dragon_boat', year, db, db, 1, 'lunar_algorithm');
  }
  if (!hasKeyYear('mid_autumn', year) && !mergedMaNd) {
    const ma = findLunarDateInGregorianYear(year, 8, 15);
    if (ma) pushStatutory('mid_autumn', year, ma, ma, 1, 'lunar_algorithm');
  }
  if (!hasKeyYear('national_day', year)) {
    pushStatutory('national_day', year, formatYmd(year, 10, 1), formatYmd(year, 10, 7), 7, 'gregorian_rule');
  }

  // 2. Non-statutory domestic traditional & international holidays:
  // Trigger on nominal date(s) if workday; if nominal date(s) fall on weekend/off-day,
  // shift cleanly to the last preceding workday so staff actually see it at work!
  const pushWorkdayObservance = (
    key: HolidayGreetingKey,
    nominalDates: string[],
    source: ScheduledHolidayWindow['source']
  ) => {
    const sorted = Array.from(new Set(nominalDates)).sort();
    if (sorted.length === 0) return;
    const workdayMatches = sorted.filter((d) => isWorkday(d, holidayMap));
    const triggerDates =
      workdayMatches.length > 0
        ? workdayMatches
        : [subtractWorkdays(sorted[0], 1, holidayMap)];
    windows.push({
      key,
      year,
      holidayStartDate: sorted[0],
      holidayEndDate: sorted[sorted.length - 1],
      holidayDays: sorted.length,
      triggerDates,
      source,
    });
  };

  const lantern = findLunarDateInGregorianYear(year, 1, 15);
  if (lantern) pushWorkdayObservance('lantern_festival', [lantern], 'lunar_algorithm');

  pushWorkdayObservance('valentines', [formatYmd(year, 2, 14)], 'gregorian_rule');

  const qixi = findLunarDateInGregorianYear(year, 7, 7);
  if (qixi) pushWorkdayObservance('qixi', [qixi], 'lunar_algorithm');

  pushWorkdayObservance('halloween', [formatYmd(year, 10, 31)], 'gregorian_rule');
  pushWorkdayObservance('thanksgiving', [getThanksgivingDate(year)], 'gregorian_rule');
  pushWorkdayObservance(
    'christmas',
    [formatYmd(year, 12, 24), formatYmd(year, 12, 25)],
    'gregorian_rule'
  );

  return windows;
}

function formatShortCnDate(ymd: string): string {
  const { month, day } = parseYmd(ymd);
  return `${month}月${day}日`;
}

function formatGreetingFromWindow(
  win: ScheduledHolidayWindow,
  today: string,
  mode: ResolvedHolidayGreeting['mode'],
  customBusinessTip?: string
): ResolvedHolidayGreeting {
  const theme = HOLIDAY_GREETING_THEMES[win.key];
  const daysUntil = diffDays(today, win.holidayStartDate);
  const isPreHoliday = mode === 'pre_holiday_workday' || daysUntil > 0;

  let headline = isPreHoliday && theme.preHolidayHeadline ? theme.preHolidayHeadline : theme.headline;
  let subtitle = isPreHoliday && theme.preHolidaySubtitle ? theme.preHolidaySubtitle : theme.subtitle;

  if (win.isMergedMidAutumnNational) {
    headline = isPreHoliday
      ? '月满华诞 · 提前祝中秋国庆双节同庆'
      : '月满华诞 · 中秋国庆双节同庆';
    subtitle =
      '皓月映华灯，双节共团圆。节前请核对好月末结账与关键待办，祝你和家人双节快乐、旅途顺心。';
  }

  const rangeText =
    win.holidayStartDate === win.holidayEndDate
      ? formatShortCnDate(win.holidayStartDate)
      : `${formatShortCnDate(win.holidayStartDate)}–${formatShortCnDate(win.holidayEndDate)}`;

  let dateBadgeText = `${win.year} ${theme.editionLabel} · ${rangeText}`;
  if (mode === 'pre_holiday_workday' && theme.category === 'cn_statutory') {
    const countdownLabel =
      daysUntil === 1 ? '明日放假' : daysUntil > 1 ? `距放假 ${daysUntil} 天` : '节前工作日';
    dateBadgeText = `${win.year} ${theme.name}倒计时 · ${rangeText}（共${win.holidayDays}天 · ${countdownLabel}）`;
  } else if (mode === 'pre_holiday_workday' && daysUntil > 0) {
    dateBadgeText = `${win.year} ${theme.editionLabel} · ${rangeText}（节前工作日预热）`;
  }

  return {
    key: win.key,
    year: win.year,
    cycleId: `${win.year}-${win.key}`,
    mode,
    autoPopup: mode !== 'preview',
    isPreHoliday,
    isMergedMidAutumnNational: Boolean(win.isMergedMidAutumnNational),
    holidayStartDate: win.holidayStartDate,
    holidayEndDate: win.holidayEndDate,
    holidayDays: win.holidayDays,
    triggerDates: win.triggerDates,
    daysUntilHoliday: Math.max(0, daysUntil),
    dateBadgeText,
    headline,
    subtitle,
    businessTip: customBusinessTip || theme.defaultBusinessTip,
    ctaLabel: theme.ctaLabel,
    theme,
    source: win.source,
  };
}

/**
 * Resolves the active holiday greeting for `today` (YYYY-MM-DD, Asia/Shanghai).
 *
 * - When `previewKey` is supplied, always returns that holiday for live inspection.
 * - Otherwise, strictly enforces WORKDAY-ONLY automatic triggering:
 *   - Statutory off-days & weekends return `null` (nobody is at the office!).
 *   - On workdays matching one or more scheduled windows, returns the highest-priority holiday
 *     (China statutory pre-holiday > China traditional > International).
 */
export function resolveActiveHolidayGreeting(opts: {
  today: string;
  holidays: HolidayEntry[];
  previewKey?: HolidayGreetingKey | null;
  businessTipResolver?: (win: ScheduledHolidayWindow) => string | undefined;
}): ResolvedHolidayGreeting | null {
  const { today, holidays, previewKey, businessTipResolver } = opts;
  const { year } = parseYmd(today);
  const holidayMap: HolidayMap = buildHolidayMap(holidays);
  const windows = buildScheduledHolidayWindows(year, holidays);

  if (previewKey && HOLIDAY_GREETING_THEMES[previewKey]) {
    const matched =
      windows.find((w) => w.key === previewKey && w.year === year) ??
      windows.find((w) => w.key === previewKey) ?? {
        key: previewKey,
        year,
        holidayStartDate: today,
        holidayEndDate: today,
        holidayDays: 1,
        triggerDates: [today],
        source: 'gregorian_rule' as const,
      };
    return formatGreetingFromWindow(
      matched,
      today,
      'preview',
      businessTipResolver?.(matched)
    );
  }

  // Strict workday guard: NEVER auto-popup on holidays or regular weekends
  if (!isWorkday(today, holidayMap)) {
    return null;
  }

  const hits = windows
    .filter((w) => w.triggerDates.includes(today))
    .sort((a, b) => {
      const pa = HOLIDAY_GREETING_THEMES[a.key].priority;
      const pb = HOLIDAY_GREETING_THEMES[b.key].priority;
      if (pb !== pa) return pb - pa;
      return a.holidayStartDate.localeCompare(b.holidayStartDate);
    });

  if (hits.length === 0) return null;
  const winner = hits[0];
  const isPre =
    HOLIDAY_GREETING_THEMES[winner.key].category === 'cn_statutory' ||
    today < winner.holidayStartDate;

  return formatGreetingFromWindow(
    winner,
    today,
    isPre ? 'pre_holiday_workday' : 'holiday_workday',
    businessTipResolver?.(winner)
  );
}
