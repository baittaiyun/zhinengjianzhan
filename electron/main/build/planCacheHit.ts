/** 盘点缓存是否可早退（降级计划不命中，须重新完整盘点）。 */
export function planCacheHit(
  saved: { protoHash: string; degraded?: boolean } | null,
  hash: string
): boolean {
  return !!(saved && saved.protoHash === hash && !saved.degraded)
}
