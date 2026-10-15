export type DayPeriod = 'lateNight' | 'morning' | 'noon' | 'afternoon' | 'evening'

/** 深夜 22–6 · 早上 6–11 · 中午 11–14 · 下午 14–18 · 晚上 18–22 */
export function getDayPeriod(hour = new Date().getHours()): DayPeriod {
  if (hour >= 22 || hour < 6) return 'lateNight'
  if (hour < 11) return 'morning'
  if (hour < 14) return 'noon'
  if (hour < 18) return 'afternoon'
  return 'evening'
}

const GREET_LABEL: Record<DayPeriod, string> = {
  lateNight: '深夜好',
  morning: '早上好',
  noon: '中午好',
  afternoon: '下午好',
  evening: '晚上好'
}

const MOTIVATIONAL: Record<DayPeriod, string[]> = {
  lateNight: [
    '夜深了，再推进一点，明天会感谢现在的你。',
    '安静时刻最适合把想法落成页面，慢慢来也很棒。',
    '别熬太晚，但把最后一个细节收好再休息。',
    '深夜的专注，是留给重要项目的小时。'
  ],
  morning: [
    '新的一天，从一个清晰的站点目标开始。',
    '早起的每一分钟，都能换成更好的首页。',
    '先把最难的需求理清，剩下的交给 AI 协作。',
    '今天也要把想法，变成可访问的网页。'
  ],
  noon: [
    '午间小憩后，继续把站点往前推一步。',
    '上午的积累，下午换成可见的进度条。',
    '吃口饭，回来把原型再打磨一轮。',
    '稳住节奏，比一口气赶工更长久。'
  ],
  afternoon: [
    '下午适合把上午定下的页面做出来。',
    '再往前推一小节，下班前就能看到变化。',
    '把还没确认的需求收一收，后面会轻松很多。',
    '稳住节奏，比一口气赶完更稳。'
  ],
  evening: [
    '收工前再看一眼数据，明天从哪继续一目了然。',
    '今天多上线一个模块，离发布就更近一步。',
    '把未完成写成待办，晚上也能安心休息。',
    '持续小步交付，比一次完美更可靠。'
  ]
}

export function dashboardGreet(hour = new Date().getHours()): string {
  return GREET_LABEL[getDayPeriod(hour)]
}

/** 同一天同一时段固定一句，避免每次刷新乱跳 */
export function dashboardMotivation(hour = new Date().getHours(), daySeed = Math.floor(Date.now() / 86_400_000)): string {
  const period = getDayPeriod(hour)
  const list = MOTIVATIONAL[period]
  return list[(daySeed + period.charCodeAt(0)) % list.length]
}
