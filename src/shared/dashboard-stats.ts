/** 工作台只展示当前登录账号的汇总。Token 为用户自有 Key 的消耗，平台不卖额度。还没有用量账本时记 0。 */
export type TokenUsage = {
  id: 'need' | 'design' | 'dev' | 'image'
  label: string
  model: string
  /** 本月累计消耗（统计用，计费在模型商） */
  used: number
  unit: string
  keyConfigured: boolean
  /** 输入、输出、缓存命中，模型商返回了才有 */
  detail?: string
}

export type DashboardSiteRow = {
  id: string
  name: string
  badge: string
  badgeCls: 'b-ok' | 'b-info' | 'b-gray'
}

export type DashboardStats = {
  account: {
    plan: string
    expireAt: string
    deployQuota: { used: number; total: number }
  }
  sites: {
    online: number
    onlineDelta: string
    local: number
    localInProgress: number
  }
  siteRows: DashboardSiteRow[]
  servers: {
    total: number
    online: number
    offline: number
    regions: number
  }
  tokens: TokenUsage[]
  tokenMonthTotal: number
  aiTasksToday: number
  localEnv: {
    status: 'ready' | 'partial' | 'missing'
    statusLabel: string
    primary: string
    detail: string
    checkedAt: string
  }
  activeTask: {
    site: string
    phase: string
    progress: number
    detail: string
  } | null
  trends: {
    labels: string[]
    tokenNeed: number[]
    tokenDesign: number[]
    tokenDev: number[]
    tokenImage: number[]
    tokenTotal: number[]
    sitesOnline: number[]
    sitesLocal: number[]
    serversOnline: number[]
    aiTasks: number[]
  }
}

function recentLabels(days: number): string[] {
  const labels: string[] = []
  const now = new Date()
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = new Date(now)
    date.setDate(date.getDate() - i)
    labels.push(`${date.getMonth() + 1}/${date.getDate()}`)
  }
  return labels
}

function zeros(days: number): number[] {
  return Array.from({ length: days }, () => 0)
}

export function emptyDashboard(): DashboardStats {
  const days = 14
  return {
    account: { plan: '未开通', expireAt: '', deployQuota: { used: 0, total: 0 } },
    sites: { online: 0, onlineDelta: '本月 0 个', local: 0, localInProgress: 0 },
    siteRows: [],
    servers: { total: 0, online: 0, offline: 0, regions: 0 },
    tokens: [
      { id: 'need', label: '需求模型', model: '未配置', used: 0, unit: 'Token', keyConfigured: false },
      { id: 'design', label: '原型模型', model: '未配置', used: 0, unit: 'Token', keyConfigured: false },
      { id: 'dev', label: '开发模型', model: '未配置', used: 0, unit: 'Token', keyConfigured: false },
      { id: 'image', label: '生图模型', model: '未配置', used: 0, unit: '张', keyConfigured: false }
    ],
    tokenMonthTotal: 0,
    aiTasksToday: 0,
    localEnv: {
      status: 'missing',
      statusLabel: '还没选择',
      primary: '这台电脑还没选定本地环境',
      detail: '本地环境跟电脑走。去本地环境里检测并选择。',
      checkedAt: '还没有记录'
    },
    activeTask: null,
    trends: {
      labels: recentLabels(days),
      tokenNeed: zeros(days),
      tokenDesign: zeros(days),
      tokenDev: zeros(days),
      tokenImage: zeros(days),
      tokenTotal: zeros(days),
      sitesOnline: zeros(days),
      sitesLocal: zeros(days),
      serversOnline: zeros(days),
      aiTasks: zeros(days)
    }
  }
}

/** Token 数量：≥1万用「万」，≥1千用「千」，避免 M/K 歧义 */
export function formatToken(n: number): string {
  if (n >= 10_000) return `${(n / 10_000).toFixed(1)}万`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}千`
  return String(n)
}
