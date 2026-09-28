export type PlanTier = 'free' | 'pro' | 'flagship'

/**
 * 未接运营后台时的本机兜底。
 * 后台对接后：登录接口带 siteLimit，AuthService 优先用接口值，不再读这张表。
 */
export const PLAN_SITE_CAP: Record<PlanTier, number | null> = {
  free: 1,
  pro: 5,
  flagship: null
}

export function planNameToTier(plan: string): PlanTier {
  if (plan.includes('旗舰')) return 'flagship'
  if (plan.includes('专业')) return 'pro'
  return 'free'
}

export function siteCapForPlan(plan: string): number | null {
  return PLAN_SITE_CAP[planNameToTier(plan)]
}

export function formatSiteCap(cap: number | null): string {
  return cap === null ? '不限' : `${cap} 个`
}

export function formatSiteQuota(used: number, limit: number | null): string {
  if (limit === null) return `${used} 个 · 不限`
  return `${used} / ${limit}`
}
