import { navFileByName, type ProtoNavPage } from './protoNav'
import { auditPrototypeBreadcrumbs, breadcrumbGateReasons, type BreadcrumbPage } from './protoBreadcrumbGate'

export type { BreadcrumbPage }

function fileOf(href: string): string {
  return decodeURIComponent(href.split('/').pop()?.split(/[?#]/)[0] || '').toLowerCase()
}

function isListPage(page: BreadcrumbPage): boolean {
  if (page.kind === '列表页') return true
  if (page.kind === '列表加详情') return true
  return false
}

function isDetailPage(page: BreadcrumbPage): boolean {
  if (page.kind === '详情页') return true
  if (/详情/.test(page.name)) return true
  return false
}

function detailForList(listName: string, panelPages: BreadcrumbPage[]): BreadcrumbPage | undefined {
  const exact = panelPages.find((p) => p.name === `${listName}详情`)
  if (exact) return exact
  return panelPages.find((p) => isDetailPage(p) && p.name.replace(/详情$/, '') === listName)
}

function listForDetail(detailName: string, panelPages: BreadcrumbPage[]): string {
  const short = detailName.replace(/详情$/, '').trim()
  if (panelPages.some((p) => p.name === short && isListPage(p))) return short
  if (/案例/.test(detailName)) {
    const list = panelPages.find((p) => p.name === '客户案例' || (p.name.includes('案例') && !isDetailPage(p)))
    if (list) return list.name
  }
  return short
}

/** 列表页是否至少有一个「进详情」用的 .html 链（排除顶栏已知栏目文件） */
export function listDetailLinkReasons(
  listHtml: string,
  listPage: BreadcrumbPage,
  panelPages: BreadcrumbPage[],
  routePages: ProtoNavPage[]
): string[] {
  if (!isListPage(listPage)) return []
  const detailSpec = detailForList(listPage.name, panelPages)
  if (!detailSpec) return []

  const detailDelivered = routePages.some((p) => p.name === detailSpec.name && p.html.includes('<'))
  const routes = navFileByName(routePages)
  const navFiles = new Set([...routes.values()].map((p) => fileOf(p)))

  const hrefs = [...listHtml.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1].trim())
  const htmlLinks = hrefs.filter((h) => /\.html/i.test(h) && h !== '#' && !/^javascript:/i.test(h))
  const offNav = htmlLinks.filter((h) => !navFiles.has(fileOf(h)))

  if (!detailDelivered) {
    const onlyHash = hrefs.some((h) => h === '#') && offNav.length === 0
    if (onlyHash || offNav.length === 0) {
      return [`panel 要求「${detailSpec.name}」单独一页；列表卡片须链到该页 .html，禁止用 # 或页内切换冒充`]
    }
  }

  if (detailDelivered && offNav.length === 0) {
    return [`列表须链到「${detailSpec.name}」对应 .html（顶栏栏目文件不算进详情）`]
  }

  return []
}

export function prototypeLinkGateReasons(
  html: string,
  page: BreadcrumbPage | undefined,
  panelPages: BreadcrumbPage[],
  routePages: ProtoNavPage[]
): string[] {
  const spec = page || { name: '', brief: '' }
  const reasons = [
    ...breadcrumbGateReasons(html, spec, panelPages, routePages),
    ...listDetailLinkReasons(html, spec, panelPages, routePages)
  ]
  return [...new Set(reasons)]
}

export function auditPrototypeLinks(
  pages: ProtoNavPage[],
  panelPages: BreadcrumbPage[]
): { name: string; reasons: string[] }[] {
  const byName = new Map(pages.map((p) => [p.name, p]))
  const out: { name: string; reasons: string[] }[] = []

  for (const row of auditPrototypeBreadcrumbs(pages, panelPages)) {
    out.push(row)
  }

  for (const spec of panelPages) {
    if (!isDetailPage(spec)) continue
    if (byName.has(spec.name)) continue
    const listName = listForDetail(spec.name, panelPages)
    out.push({
      name: spec.name,
      reasons: [`panel 要求交付「${spec.name}」，稿中尚无该页 HTML`]
    })
    const listRow = byName.get(listName)
    if (listRow) {
      const extra = listDetailLinkReasons(listRow.html, { name: listName, kind: '列表页' }, panelPages, pages)
      if (extra.length) {
        const existing = out.find((r) => r.name === listName)
        if (existing) existing.reasons.push(...extra)
        else out.push({ name: listName, reasons: extra })
      }
    }
  }

  for (const spec of panelPages) {
    if (!isListPage(spec)) continue
    const row = byName.get(spec.name)
    if (!row) continue
    const reasons = listDetailLinkReasons(row.html, spec, panelPages, pages)
    if (!reasons.length) continue
    const existing = out.find((r) => r.name === spec.name)
    if (existing) existing.reasons.push(...reasons.filter((r) => !existing.reasons.includes(r)))
    else out.push({ name: spec.name, reasons })
  }

  for (const item of out) {
    item.reasons = [...new Set(item.reasons)]
  }
  return out
}
