/** stub：接 DashboardService 后由主进程聚合；Token 为用户自有 Key 消耗，平台不卖额度 */
export type TokenUsage = {
  id: 'need' | 'dev' | 'image'
  label: string
  model: string
  /** 本月累计消耗（统计用，计费在模型商） */
  used: number
  unit: string
  keyConfigured: boolean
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
    tokenDev: number[]
    tokenImage: number[]
    tokenTotal: number[]
    sitesOnline: number[]
    sitesLocal: number[]
    serversOnline: number[]
    aiTasks: number[]
  }
}

export const DASHBOARD_STATS: DashboardStats = {
  account: {
    plan: '专业版',
    expireAt: '2027-03-15',
    deployQuota: { used: 2, total: 3 }
  },
  sites: {
    online: 1,
    onlineDelta: '+0 本月',
    local: 2,
    localInProgress: 2
  },
  servers: {
    total: 48,
    online: 46,
    offline: 2,
    regions: 6
  },
  tokens: [
    { id: 'need', label: '需求模型', model: 'DeepSeek-V3', used: 128_400, unit: 'Token', keyConfigured: true },
    { id: 'dev', label: '开发模型', model: 'DeepSeek-Coder', used: 892_600, unit: 'Token', keyConfigured: true },
    { id: 'image', label: '生图模型', model: '通义万相', used: 36, unit: '张', keyConfigured: false }
  ],
  tokenMonthTotal: 1_021_036,
  aiTasksToday: 12,
  localEnv: {
    status: 'partial',
    statusLabel: '部分就绪',
    primary: '小皮面板 · PHP 8.2',
    detail: '宝塔 Windows 未安装 · MySQL / Nginx 正常',
    checkedAt: '2026-09-20 14:32'
  },
  activeTask: {
    site: 'cesee 验收站',
    phase: '开发',
    progress: 60,
    detail: '已完成 12 个文件'
  },
  trends: {
    labels: ['9/8', '9/9', '9/10', '9/11', '9/12', '9/13', '9/14', '9/15', '9/16', '9/17', '9/18', '9/19', '9/20', '9/21'],
    tokenNeed: [4200, 5100, 4800, 6200, 5800, 7100, 6900, 8200, 7600, 9100, 8800, 10200, 9800, 11400],
    tokenDev: [28000, 32000, 35000, 41000, 39000, 48000, 52000, 61000, 58000, 72000, 68000, 81000, 79000, 92000],
    tokenImage: [1, 2, 1, 3, 2, 4, 3, 5, 4, 6, 5, 7, 6, 8],
    tokenTotal: [32200, 37100, 39800, 47200, 44800, 55100, 59100, 69200, 65600, 81100, 76800, 91200, 88800, 103400],
    sitesOnline: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1],
    sitesLocal: [1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
    serversOnline: [42, 43, 43, 44, 44, 45, 45, 45, 46, 46, 45, 46, 46, 46],
    aiTasks: [3, 5, 4, 6, 5, 8, 7, 9, 8, 11, 10, 12, 11, 12]
  }
}

/** Token 数量：≥1万用「万」，≥1千用「千」，避免 M/K 歧义 */
export function formatToken(n: number): string {
  if (n >= 10_000) return `${(n / 10_000).toFixed(1)}万`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}千`
  return String(n)
}
