import { formatSiteCap, PLAN_SITE_CAP, planNameToTier, type PlanTier } from '@/shared/plan-quota'

export type { PlanTier }
export { planNameToTier }

export type PlanItem = {
  id: PlanTier
  name: string
  price: string
  priceNote: string
  siteLimit: string
  deployLimit: string
  features: string[]
  highlight?: boolean
}

export const PLAN_CATALOG: PlanItem[] = [
  {
    id: 'free',
    name: '免费版',
    price: '¥0',
    priceNote: '永久免费',
    siteLimit: formatSiteCap(PLAN_SITE_CAP.free),
    deployLimit: '0 次/月',
    features: ['本地预览', 'AI 建站对话', '基础模型配置']
  },
  {
    id: 'pro',
    name: '专业版',
    price: '¥99',
    priceNote: '/ 月',
    siteLimit: formatSiteCap(PLAN_SITE_CAP.pro),
    deployLimit: '3 次/月',
    features: ['宝塔一键上线', 'SSL 证书', '站点备份', '服务器协同'],
    highlight: true
  },
  {
    id: 'flagship',
    name: '旗舰版',
    price: '¥299',
    priceNote: '/ 月',
    siteLimit: formatSiteCap(PLAN_SITE_CAP.flagship),
    deployLimit: '不限',
    features: ['全部专业版能力', '优先技术支持', '多服务器编排', '团队协作（规划中）']
  }
]

export function tierToPlanName(tier: PlanTier): string {
  return PLAN_CATALOG.find((p) => p.id === tier)?.name ?? '免费版'
}
