import { AuthService } from '../auth/AuthService'
import { SiteService } from '../sites/SiteService'
import { listServers } from '../server/ServerService'
import { listModelSlots } from '../model/ModelConfigService'
import { autoPickEnv } from '../localenv/detect'
import { deployedSites } from '../deploy/DeployService'
import { noteDaily, usageSummary, type UsageDetail } from './usageLedger'
import {
  emptyDashboard,
  type DashboardSiteRow,
  type DashboardStats,
  type TokenUsage
} from '../../../src/shared/dashboard-stats'

function badgeOf(status: string, label: string): Pick<DashboardSiteRow, 'badge' | 'badgeCls'> {
  if (status === 'online') return { badge: label || '线上', badgeCls: 'b-ok' }
  if (status === 'dev') return { badge: label || '开发中', badgeCls: 'b-info' }
  return { badge: label || '草稿', badgeCls: 'b-gray' }
}

function tokenRow(
  id: TokenUsage['id'],
  label: string,
  model: string,
  keyConfigured: boolean,
  unit: string,
  used: number,
  detail?: UsageDetail
): TokenUsage {
  return { id, label, model: model || '未配置', used, unit, keyConfigured, detail: detail ? detailText(used, detail) : '' }
}

function short(n: number): string {
  return n >= 10_000 ? `${(n / 10_000).toFixed(1)}万` : String(n)
}

function detailText(used: number, d: UsageDetail): string {
  if (!used) return ''
  if (!d.input && !d.output) return '这些调用没有输入输出明细'
  const hit = d.input ? Math.round((d.cached / d.input) * 100) : 0
  const rest = used - d.input - d.output
  return [
    `输入 ${short(d.input)}（缓存命中 ${hit}%）· 输出 ${short(d.output)}`,
    rest > 0 ? `另有 ${short(rest)} 没有明细` : ''
  ].filter(Boolean).join('，')
}

/** 只读当前账号的站点、服务器、模型 Key、用量账本和登录套餐。不写站点，也不沿用别的手机号目录。 */
export function dashboardSnapshot(): DashboardStats {
  const base = emptyDashboard()
  const user = AuthService.session()
  const sites = SiteService.list()
  const servers = listServers()
  const slots = listModelSlots()
  const envId = autoPickEnv()
  const days = base.trends.labels.length

  const online = sites.filter((site) => site.status === 'online').length
  const local = sites.length - online
  const localInProgress = sites.filter((site) => site.status === 'dev').length
  const serverOnline = servers.filter((row) => row.status === 'ok').length
  const slot = (id: string) => slots.find((row) => row.id === id)
  const need = slot('need')
  const design = slot('design')
  const code = slot('code')
  const image = slot('image')

  const month = new Date().toISOString().slice(0, 7)
  const liveThisMonth = new Set(deployedSites().filter((row) => row.deployedAt.slice(0, 7) === month).map((row) => row.siteRoot)).size

  noteDaily(online, local, serverOnline)
  const usage = usageSummary(days)

  const plan = user?.plan?.trim() || '未开通'
  const expireAt = user?.expire?.trim() || ''

  return {
    ...base,
    account: {
      plan,
      expireAt,
      deployQuota: { used: 0, total: 0 }
    },
    sites: {
      online,
      onlineDelta: liveThisMonth ? `本月上线 ${liveThisMonth} 个` : '本月还没有上线',
      local,
      localInProgress
    },
    siteRows: sites.slice(0, 6).map((site) => ({
      id: site.id,
      name: site.name,
      ...badgeOf(site.status, site.statusLabel)
    })),
    servers: {
      total: servers.length,
      online: serverOnline,
      offline: Math.max(0, servers.length - serverOnline),
      regions: 0
    },
    tokens: [
      tokenRow('need', '需求模型', need?.model || '', Boolean(need?.hasKey), 'Token', usage.month.need, usage.monthDetail.need),
      tokenRow('design', '原型模型', design?.model || '', Boolean(design?.hasKey), 'Token', usage.month.design, usage.monthDetail.design),
      tokenRow('dev', '开发模型', code?.model || '', Boolean(code?.hasKey), 'Token', usage.month.code, usage.monthDetail.code),
      tokenRow('image', '生图模型', image?.model || '', Boolean(image?.hasKey), '张', usage.month.image)
    ],
    tokenMonthTotal: usage.month.need + usage.month.design + usage.month.code,
    aiTasksToday: usage.callsToday,
    localEnv: envId
      ? {
          status: 'ready',
          statusLabel: '已选择',
          primary: envId === 'bt' ? '宝塔 Windows 面板' : '小皮面板',
          detail: '这是这台电脑的环境，换账号不会换成另一台。',
          checkedAt: '以本地环境页为准'
        }
      : base.localEnv,
    activeTask: null,
    trends: {
      ...base.trends,
      tokenNeed: usage.daily.need,
      tokenDesign: usage.daily.design,
      tokenDev: usage.daily.code,
      tokenImage: usage.daily.image,
      tokenTotal: usage.daily.total,
      sitesOnline: usage.daily.sitesOnline,
      sitesLocal: usage.daily.sitesLocal,
      serversOnline: usage.daily.serversOnline,
      aiTasks: usage.daily.calls
    }
  }
}
