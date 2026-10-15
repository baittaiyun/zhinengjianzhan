/** 体验是否已到期。登录带回的套餐名和到期时间是同一套判断。 */
export function isTrialEnded(user: { plan?: string; expire?: string } | null | undefined, now = Date.now()): boolean {
  if (!user) return false
  if (user.plan === '体验已结束') return true
  if (user.plan !== '体验') return false
  const raw = String(user.expire || '').trim()
  if (!raw) return false
  const end = Date.parse(raw.replace(' ', 'T'))
  return !Number.isNaN(end) && now >= end
}

const LOCKED = ['/sites', '/build', '/servers', '/localenv', '/preview']

export function trialLocksPath(path: string): boolean {
  return LOCKED.some((item) => path === item || path.startsWith(`${item}/`))
}
