import type {
  CareActionKind,
  CareGreetingSlot,
  CarePersonaId,
  CarePersonaMeta,
} from './types';

export const CARE_PERSONA_ORDER: readonly CarePersonaId[] = [
  'cute',
  'cool',
  'quirky',
  'tea',
] as const;

export const CARE_PERSONAS: Record<CarePersonaId, CarePersonaMeta> = {
  cute: {
    id: 'cute',
    name: '可爱软萌',
    petName: '小财猫 · 团团',
    shortPetName: '团团',
    tagline: '奶油樱粉 3D 招财猫 / 撒花夸夸 / 抱星星夜灯陪加班',
    accent: '#E26384',
    accentSoft: 'rgba(226, 99, 132, 0.09)',
    accentBorder: 'rgba(226, 99, 132, 0.34)',
    auraColor: 'rgba(244, 114, 182, 0.28)',
    particleColors: ['#F472B6', '#FB7185', '#FBBF24', '#FBCFE8'],
    particleShape: 'petal_star',
    sampleQuote: '辛苦啦！又稳稳搞定一项大事，团团给你举起今日最佳小金星。',
  },
  cool: {
    id: 'cool',
    name: '高冷傲娇',
    petName: '银眸黑猫 · 霜霜',
    shortPetName: '霜霜',
    tagline: '丝绒灰蓝 3D 单片镜黑猫 / 嘴硬心软 / 加班递热美式',
    accent: '#475569',
    accentSoft: 'rgba(71, 85, 105, 0.09)',
    accentBorder: 'rgba(71, 85, 105, 0.34)',
    auraColor: 'rgba(96, 165, 250, 0.24)',
    particleColors: ['#94A3B8', '#60A5FA', '#CBD5E1', '#475569'],
    particleShape: 'cross_star',
    sampleQuote: '嗯，这次归档还算利索。零逾期是常规操作，但——干得不错。',
  },
  quirky: {
    id: 'quirky',
    name: '欢脱神经',
    petName: '戏精小鸭 · 财嘎嘎',
    shortPetName: '财嘎嘎',
    tagline: '歪眼镜领带 3D 打工鸭 / 发疯解压 / 提马灯困到打哈欠',
    accent: '#EA580C',
    accentSoft: 'rgba(234, 88, 12, 0.09)',
    accentBorder: 'rgba(234, 88, 12, 0.36)',
    auraColor: 'rgba(250, 204, 21, 0.30)',
    particleColors: ['#F97316', '#FACC15', '#38BDF8', '#FB7185'],
    particleShape: 'confetti_bolt',
    sampleQuote: '报完啦！恭喜你又一次从征期战场全须全尾杀出来了！速给自己鼓三秒掌！',
  },
  tea: {
    id: 'tea',
    name: '温润茶系',
    petName: '小兔前辈 · 清茶',
    shortPetName: '清茶',
    tagline: '羊脂白瓷 3D 垂耳兔 / 捧青瓷茶盏 / 暖光小灯笼陪夜',
    accent: '#2F7D57',
    accentSoft: 'rgba(47, 125, 87, 0.09)',
    accentBorder: 'rgba(47, 125, 87, 0.34)',
    auraColor: 'rgba(52, 211, 153, 0.25)',
    particleColors: ['#34D399', '#6EE7B7', '#A7F3D0', '#2F7D57'],
    particleShape: 'leaf_ripple',
    sampleQuote: '又落定一件心头事，辛苦了。进度向前迈了一步，顺手喝口温水歇歇眼。',
  },
};

interface PersonaCopyBank {
  greetings: Record<CareGreetingSlot, readonly string[]>;
  actions: Record<CareActionKind, readonly string[]>;
  combo: readonly string[];
  trophy: readonly string[];
  todoEmpty: string;
  pokes: readonly string[];
  fluster: string;
  bubbleShift: Record<'offwork' | 'overtime' | 'makeup' | 'morning', string>;
}

export const CARE_COPY: Record<CarePersonaId, PersonaCopyBank> = {
  cute: {
    greetings: {
      morning: [
        '早安呀，{name}！先喝口温水慢慢醒神，{todoHint}，团团陪你一项一项轻松搞定。',
        '早上好，{name}！新的一天慢慢来就好，有团团守着截止日，完全不用慌张呀。',
        '早安 {name}，今天也要元气满满哦，手头的事项我们按顺序稳稳推进。',
      ],
      taxrush: [
        '征期小冲刺开始啦，{name} 别紧张，清单都排得清清楚楚，你每次都能稳稳拿满分的。',
        '这几天申报有点密，团团把元气分你一半，一项项勾掉心里就会踏实很多呀。',
      ],
      makeup: [
        '补班日辛苦啦，给最认真的 {name} 一个大抱抱！今天早点把事清完，回家好好奖励自己。',
        '调休补班确实有点累人，{name} 慢慢来不着急，团团一直陪在你手边。',
      ],
      lunch: [
        '午饭时间到咯，{name} 先把报表放一放，好好吃顿热乎饭、闭眼歇十分钟再继续呀。',
        '干饭时间到啦！空着肚子对账最费神，先去吃顿喜欢的午饭充充电吧。',
      ],
      afternoon_tea: [
        '下午三点啦，盯屏幕好久咯，起身伸个懒腰、喝口温水看看远处吧。',
        '午后容易犯困，{name} 稍微歇两分钟眨眨眼睛，效率反而更高哦。',
      ],
      offwork: [
        '到点下班啦（{offTime}）！今天的工作做得漂漂亮亮，快合上电脑去吃点好吃的，辛苦一整天咯。',
        '已经 {offTime} 啦，不急的事项放心留给明天，别太累着自己，早点回家休息呀。',
      ],
      overtime: [
        '这么晚还在核对账目吗，{name}？团团抱着小星星夜灯陪你呢，记得垫垫肚子，忙完这一条就早点回家呀。',
        '晚间加班真的超级辛苦，{name} 别硬撑，把眼前最紧要的收尾完就早点走吧。',
      ],
      latenight: [
        '夜深啦，小星星夜灯和团团都在陪着你。再重要的表也没有你休息重要，保存好进度早点睡呀。',
        '已经这么晚咯，眼睛肯定酸了，能留到明早的放心放下，早点休息明天思路更顺。',
      ],
      holiday_work: [
        '假期还在惦记工作呀，真是太负责的 {name} 啦。处理完赶紧关掉页面，好好享受假期吧。',
      ],
      pre_holiday: [
        '明天就要放假啦，{name}！今天把节前关键事项稳稳收个尾，就能彻彻底底放松咯。',
      ],
      special_day: [
        '{specialName}快乐呀，{name}！愿你报表次次一次过，生活天天甜滋滋的。',
      ],
    },
    actions: {
      tax: [
        '辛苦啦！税报稳稳归档，又一次漂亮守住零逾期，奖励一颗闪亮小金星。',
        '太利索啦！这项税务申报顺利交卷，团团在旁边给你疯狂鼓掌。',
      ],
      invoice: ['发票事项核对完毕，账票清清爽爽，辛苦最细心的 {name} 啦。'],
      social_security: ['社保公积金事项妥妥办结，又少了一件挂心事，辛苦咯。'],
      treasury: ['资金与发薪节点安排得明明白白，有你在大家都超安心。'],
      closing: ['结账归档又向前迈了一大步，辛苦啦，记得喝口温水润润喉。'],
      stats: ['统计报表妥妥交卷啦！数字清清爽爽，{name} 真的超级靠谱。'],
      fx_rebate: ['本月汇率核对搞定啦！少操一份心，离轻松下班又近了一大步。'],
      other: ['这一项也稳稳归档啦，辛苦 {name}，给自己点个大大的赞。'],
      note: ['又划掉一件日常备忘，离轻松下班更近一步咯，辛苦啦。'],
      preparer_check: [
        '经办核对交好啦，已经轻轻喊复核人来接棒，你先喘口气喝口温水吧。',
      ],
      reviewer_approve: ['复核通过啦！有你把关超级安心，辛苦最细心的复核大大。'],
      reviewer_reject: ['已退回经办补充，细心多核对一遍，后面就能省心一整年，不着急呀。'],
      fx_sync: ['官方汇率已经自动同步好啦，少抄一行数字，轻松一点点。'],
      approval_done: ['业务配置审批处理好啦，团队协作又顺畅了一步，辛苦咯。'],
    },
    combo: [
      '哇！今天已经一口气搞定 {count} 项啦，效率拉满，快晃晃肩膀喝口水！',
      '今日连结 {count} 项！{name} 今天状态也太好了吧，记得歇一歇眼睛呀。',
    ],
    trophy: [
      '{monthLabel} 合规事项全部清空归档！满分收官，真的超级辛苦你，今天值得一杯最爱的奶茶。',
    ],
    todoEmpty: '所有待办都清清爽爽啦，安心喝口热茶歇一会儿吧。',
    pokes: [
      '今日财务好运签：凭证一次平，回执秒通过。',
      '别忘了眨眨眼睛、把肩膀往下沉一沉，松口气呀。',
      '你已经很认真啦，偶尔慢慢来也没关系的。',
      '喝一口温水吧，大脑润一润，数字看得更清楚哦。',
      '{countdown}',
    ],
    fluster: '哎呀别一直戳团团脸颊啦，小元宝发卡都要晃歪了——快去休息三分钟！',
    bubbleShift: {
      morning: '早安呀，新的一天我陪你一起稳稳推进。',
      makeup: '补班日辛苦啦，今天早点收尾回家哦。',
      offwork: '到点啦，准备合上电脑去吃点好吃的吧！',
      overtime: '这么晚还亮着屏，我抱着小星星夜灯陪你呢。',
    },
  },

  cool: {
    greetings: {
      morning: [
        '早，{name}。{todoHint}，按优先级推进就好——顺便，别空腹喝咖啡。',
        '上线了？清单已经排好，按部就班来就行，没什么能难住你的。',
      ],
      taxrush: [
        '征期高峰到了。核对仔细点，小数点别看串行——不过以你的水准，问题不大。',
      ],
      makeup: [
        '调休补班确实让人提不起劲。效率拉高一点，早完事早走人，别干耗着。',
      ],
      lunch: ['到饭点了，{name}。饿着肚子对账最容易看错数，先去吃饭。'],
      afternoon_tea: ['盯了半天数字了，抬头看远十秒。眼睛累坏了谁来帮我看台账。'],
      offwork: [
        '时间到了（{offTime}）。不急的明天再说——今天我不批你的加班，准点走人。',
      ],
      overtime: [
        '都这个点了还亮着屏幕？热咖啡放这儿了，把眼前这一条归档完立刻收工。',
      ],
      latenight: ['深夜看数字最容易出岔子。听劝，保存好进度，关机睡觉。'],
      holiday_work: [
        '法定假期还来上线？敬业归敬业，把这件处理完立刻去休息，别没完没了。',
      ],
      pre_holiday: ['明天放假。今天把关键节点压实收尾，假期里就别再惦记表格了。'],
      special_day: ['{specialName}快乐，{name}。祝你节奏从容，全年零逾期。'],
    },
    actions: {
      tax: [
        '嗯，这次税报归档还算利索。零逾期是常规操作，但——干得不错。',
        '准时且干净。我就知道这种难度难不倒你。',
      ],
      invoice: ['发票校验闭环。账面干净利落，继续保持。'],
      social_security: ['社保节点已落袋，节奏控制得很好。'],
      treasury: ['资金与薪酬节点已妥善处理，稳妥。'],
      closing: ['结账进度向前推进。别急，稳比快更重要。'],
      stats: ['统计报表已落袋。效率在线，保持这个节奏。'],
      fx_rebate: ['汇率核对无误。少了一件琐事，很好。'],
      other: ['事项已归档。干脆利落。'],
      note: ['备忘已清掉一条，界面清爽了不少。'],
      preparer_check: ['经办核对已提交。交接给下一棒，你可以先歇两分钟。'],
      reviewer_approve: ['审核放行。双人把关，滴水不漏。'],
      reviewer_reject: ['已退回修正。现在挑出问题，好过报上去返工。'],
      fx_sync: ['官方汇率已拉取完毕。省了手动核对的功夫。'],
      approval_done: ['配置审批已落定。规则清晰，省心。'],
    },
    combo: [
      '连结 {count} 项。手速够快，但别忘了起身活动一下颈椎。',
      '今天已经搞定 {count} 项，推进很稳。去接杯水再继续。',
    ],
    trophy: [
      '{monthLabel} 全月零逾期归档。虽然本来就知道你做得到，但还是要说一句——非常稳妥。',
    ],
    todoEmpty: '待办队列已清零。难得清静，去歇一会儿。',
    pokes: [
      '别戳了。肩膀放松点，顺便去接杯水。',
      '有空戳我，不如看看今天能不能提前五分钟收拾包。',
      '状态还行，保持住，别被琐事带乱节奏。',
      '声明一下，我不是在关心你，只是怕你累坏了台账没人看。',
      '{countdown}',
    ],
    fluster: '……再戳下去，待办也不会自己归档。行了，去歇五分钟。',
    bubbleShift: {
      morning: '早。今天按清单节奏推进就行。',
      makeup: '补班日速战速决，别干耗时间。',
      offwork: '时间到了，今晚不批加班，准点走人。',
      overtime: '热美式给你备好了，这条弄完赶紧收工。',
    },
  },

  quirky: {
    greetings: {
      morning: [
        '起立！欢迎全公司最稳的财务特种兵 {name} 上线！{todoHint}，今天直接拿捏！',
        '早安打工人！今日精神状态预测：上午冷静平账，下午想准点下班！',
      ],
      taxrush: [
        '征期警报拉响！别慌，深呼吸，咱们主打一个表面波澜不惊、手里申报如飞！',
      ],
      makeup: [
        '是谁发明的调休补班？先别管了，咱们今天光速清场、体面跑路、拒绝内耗！',
      ],
      lunch: ['干饭铃响了！天大地大吃饭最大，表格又不会长腿跑掉，速去干饭！'],
      afternoon_tea: [
        '下午三点电量告急！请立刻起身晃晃脖子、吨吨喝水，给大脑充个电！',
      ],
      offwork: [
        '下班铃响了（{offTime}）！快拔电源提包跑路，再多看一秒数字我就要替你原地尖叫了！',
      ],
      overtime: [
        '加班？谁爱加谁加……噢是你啊 {name}，那行，本鸭提着小马灯陪你打着哈欠发会儿疯，弄完赶紧撤！',
      ],
      latenight: [
        '救命，本鸭眼皮都在打架了你怎么还在看表！强制下令：收尾回家躺平！',
      ],
      holiday_work: [
        '大过节的居然在电脑前相见，这份缘分有点沉重。火速办完火速去玩！',
      ],
      pre_holiday: [
        '明天放假啦！此刻全公司没人能阻挡我们归档完光速奔向自由的脚步！',
      ],
      special_day: ['{specialName}快乐！祝 {name} 凭证次次一把平，好运挡都挡不住！'],
    },
    actions: {
      tax: [
        '报完啦！恭喜你又一次从征期战场全须全尾杀出来了！快给自己鼓三秒钟掌！',
        '拿下！这笔申报干脆利落，建议原地奖励自己一杯冰美式或全糖奶茶！',
      ],
      invoice: ['发票核对通关！小数点全都老老实实排好队了！'],
      social_security: ['社保搞定！又消灭一只月度 Boss，血条回满！'],
      treasury: ['发薪与资金节点稳稳落地，全员快乐指数直线飙升！'],
      closing: ['结账又推进一步！离彻底合上账本放飞自我不远了！'],
      stats: ['统计直报秒过！数字全都乖乖听话，你就是表格驯兽师！'],
      fx_rebate: ['汇率搞定！今天大脑算力超标，记得给 CPU 降降温！'],
      other: ['咔嚓一声搞定！待办列表又瘦身成功！'],
      note: ['小备忘划掉！爽感拉满，继续保持！'],
      preparer_check: [
        '接力棒甩出去了！剩下的压力暂且交给复核人，咱们先吨吨喝口水！',
      ],
      reviewer_approve: ['准奏！复核盖章通过，离全员早下班又近了一大步！'],
      reviewer_reject: ['先退回修一下小毛病！问题扼杀在摇篮里，绝不给税局留把柄！'],
      fx_sync: ['汇率自己跑进格子里了！科技改变财务人命运！'],
      approval_done: ['批准生效！这波团队配合堪称行云流水！'],
    },
    combo: [
      '连斩 {count} 项！今天这手速是开了二倍速吗？快停三秒喝口水！',
      '已经干掉 {count} 项啦！再这么快下午都要没事干了！',
    ],
    trophy: [
      '{monthLabel} 全月通关！此刻你就是财税界绝对的主角，建议原地放空五分钟以示尊重！',
    ],
    todoEmpty: '待办居然全空了！建议拍照留念，然后安心喝水摸鱼两分钟！',
    pokes: [
      '今日精神状态：表面稳如老狗，内心只想早点下班。',
      '算盘一响，黄金万两——虽然是公司的，但开心是自己的！',
      '脖子僵了吧？快跟着本鸭左右各晃两下！',
      '别怕，只要提交够快，逾期就追不上我们！',
      '{countdown}',
    ],
    fluster: '别戳了别戳了再戳领带都要歪到后背去了！求放过，快去倒杯水歇会儿！',
    bubbleShift: {
      morning: '打工人集结！今天也要光速拿捏全部待办！',
      makeup: '补班日主打一个速战速决，绝不加班一分钟！',
      offwork: '下班铃响了！快收拾东西准备撤退！',
      overtime: '本鸭拎着复古马灯陪你，弄完咱们马上跑路！',
    },
  },

  tea: {
    greetings: {
      morning: [
        '早安，{name}。新的一天慢慢铺开就好，{todoHint}，按节奏来都在掌控里。',
        '早上好，{name}。泡一杯温茶，把今天的事项缓缓理顺，不必急躁。',
      ],
      taxrush: [
        '进入征期关键几天了，事项虽密，但一项一项落定后心里就会踏实许多。',
      ],
      makeup: [
        '调休日难免有些倦意，今天把关键节点收稳即可，其余不必太勉强自己。',
      ],
      lunch: ['午间暂歇片刻吧，好好吃顿午饭、闭目养神一会儿，下午思路会清明许多。'],
      afternoon_tea: [
        '午后容易犯困，起来倒杯温水、舒展下肩颈，再回来会轻松不少。',
      ],
      offwork: [
        '暮色降下来了（{offTime}），今天辛苦了。把未完的折个页留给明天，下班路上慢些走。',
      ],
      overtime: [
        '窗外已经暗了，今晚辛苦你了。清茶提着暖光小灯笼陪你，忙完这一项就早些回家。',
      ],
      latenight: ['夜已很深，灯光久看伤眼。能留到明早的便放心放下，早些安歇吧。'],
      holiday_work: [
        '假期里还挂心着节点，辛苦了。处理妥当便合上电脑，把时间还给自己。',
      ],
      pre_holiday: ['明日便是假期，今天从容收好尾，愿你度过一段松弛舒心的时光。'],
      special_day: ['{specialName}安好，{name}。愿岁序常易、案牍顺遂，身心自在。'],
    },
    actions: {
      tax: [
        '又落定一件心头事，辛苦了。进度向前迈了一步，顺手喝口温水歇歇眼。',
        '妥善归档，零逾期守得很稳。这一阵的细致付出都值得肯定。',
      ],
      invoice: ['发票核验已归档，账目清朗，辛苦了。'],
      social_security: ['社保节点已妥帖办结，可以舒一口气了。'],
      treasury: ['资金与薪酬节点已安排周全，辛苦了。'],
      closing: ['结账进程稳步落定，一切井然有序。'],
      stats: ['统计申报已稳妥交卷，数字清爽明朗，辛苦了。'],
      fx_rebate: ['汇率基准已核对归档，后续核算会顺畅许多。'],
      other: ['这一项已稳妥归档，辛苦了。'],
      note: ['备忘已了结一条，心情也跟着轻快几分。'],
      preparer_check: ['经办核对已妥善提交，静候复核确认即可，先轻缓片刻。'],
      reviewer_approve: ['复核已确认放行，严谨把关辛苦了。'],
      reviewer_reject: ['已退回经办补充细节。多一分确认，便多一分踏实。'],
      fx_sync: ['官方汇率已自动同步到位，省去不少琐碎校对。'],
      approval_done: ['变更审批已妥善完成，流程顺畅许多。'],
    },
    combo: [
      '今日已稳妥办结 {count} 项，节奏极好。不妨望望窗外让眼睛松弛片刻。',
      '连续落定 {count} 项事务，辛苦了，记得给茶杯续点热水。',
    ],
    trophy: [
      '{monthLabel} 事项已悉数归档，辛苦了一个月。长舒一口气，好好犒劳一下自己。',
    ],
    todoEmpty: '待办皆已清朗，泡杯淡茶从容歇息吧。',
    pokes: [
      '抬头看看远处十秒钟，让眼睛和思绪都松一口气。',
      '慢慢来反而比较快，你一直做得很好。',
      '记得喝一口温水，照顾好自己也是重要的日常事项。',
      '手头的事一件件在变少，安心往前走就好。',
      '{countdown}',
    ],
    fluster: '看来今天确实有些疲惫了，连点我好几下呢——真的去喝口温水歇三分钟吧。',
    bubbleShift: {
      morning: '早安，愿今天的一切都井然从容。',
      makeup: '调休日慢慢推进即可，莫要太劳累。',
      offwork: '天色渐晚，今日辛苦了，早些回家吧。',
      overtime: '夜色已深，我提着小灯笼陪你收好这一笔。',
    },
  },
};

const lastPickedIndex = new Map<string, number>();

export function pickNonRepeating(bucketKey: string, lines: readonly string[]): string {
  if (lines.length === 0) return '';
  if (lines.length === 1) return lines[0];
  const prev = lastPickedIndex.get(bucketKey);
  let idx = Math.floor(Math.random() * lines.length);
  if (prev !== undefined && idx === prev) {
    idx = (idx + 1) % lines.length;
  }
  lastPickedIndex.set(bucketKey, idx);
  return lines[idx];
}

export function interpolateCareCopy(
  template: string,
  vars: Record<string, string | number | undefined>
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const val = vars[key];
    return val === undefined ? '' : String(val);
  });
}
