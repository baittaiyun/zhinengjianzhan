import { navFileByName, parentPageName, type ProtoNavPage } from './protoNav'

export type BreadcrumbPage = { name: string; kind?: string; brief?: string }

/** 面包屑只放文章详情。列表页、单页、首页不放。 */
export function isArticleDetail(page: BreadcrumbPage): boolean {
  if (!page.name || page.name === '首页') return false
  if (page.kind === '列表页' || page.kind === '单页') return false
  if (page.kind === '详情页') return true
  return /详情/.test(page.name)
}

function needsBreadcrumb(page: BreadcrumbPage): boolean {
  return isArticleDetail(page)
}

/** 列表页、单页、首页上的面包屑删掉。文章详情页留下。 */
export function stripListBreadcrumb(html: string, page: BreadcrumbPage): string {
  if (isArticleDetail(page)) return html
  return html.replace(/<nav\b[^>]*(?:breadcrumb|\bcrumb\b|aria-label\s*=\s*["']面包屑["'])[^>]*>[\s\S]*?<\/nav>/gi, '')
}

function crumbBlocks(html: string): string[] {
  const blocks: string[] = []
  const re = /<nav\b[^>]*(?:breadcrumb|\bcrumb\b)[^>]*>[\s\S]*?<\/nav>/gi
  let match: RegExpExecArray | null
  while ((match = re.exec(html))) blocks.push(match[0])
  return blocks
}

function plainText(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

function crumbLinks(block: string): { href: string; label: string }[] {
  const out: { href: string; label: string }[] = []
  const re = /<a\b[^>]*href\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi
  let match: RegExpExecArray | null
  while ((match = re.exec(block))) {
    out.push({ href: match[1].trim(), label: plainText(match[2]) })
  }
  return out
}

function badHref(href: string): boolean {
  if (!href || href === '#') return true
  if (/^javascript:/i.test(href)) return true
  return false
}

function fileOf(href: string): string {
  return decodeURIComponent(href.split('/').pop()?.split(/[?#]/)[0] || '').toLowerCase()
}

function parentListName(detailName: string, panelPages: BreadcrumbPage[]): string {
  return parentPageName(detailName, panelPages)
}

function routeFile(listName: string, routes: Map<string, string>): string {
  const path = routes.get(listName) || ''
  return path.replace(/^\//, '').toLowerCase()
}

/** 面包屑链接是否齐全、可跳到对应页（与顶栏 .html 一致） */
export function breadcrumbGateReasons(
  html: string,
  page: BreadcrumbPage | undefined,
  panelPages: BreadcrumbPage[],
  routePages: ProtoNavPage[]
): string[] {
  const spec = page || { name: '', brief: '' }
  if (!needsBreadcrumb(spec)) return []
  const blocks = crumbBlocks(html)
  if (!blocks.length) return ['缺少面包屑区域']

  const routes = navFileByName(routePages)
  const homeFile = (routeFile('首页', routes) || 'index.html').toLowerCase()
  const reasons: string[] = []

  for (const block of blocks) {
    const links = crumbLinks(block)
    if (!links.length) {
      reasons.push('面包屑里没有可点的链接')
      continue
    }
    const home = links.find((item) => item.label === '首页' || item.label.includes('首页'))
    if (!home) reasons.push('面包屑缺少「首页」链接')
    else if (badHref(home.href)) reasons.push('面包屑「首页」不能用 # 或 javascript')
    else if (fileOf(home.href) !== homeFile) reasons.push(`面包屑「首页」应链到 ${homeFile}`)

    if (/详情/.test(spec.name)) {
      const listName = parentListName(spec.name, panelPages)
      if (!listName) {
        reasons.push(`无法唯一确定「${spec.name}」所属栏目，请明确详情与栏目关系`)
        continue
      }
      const expect = routeFile(listName, routes)
      if (!expect) {
        reasons.push(`顶栏里还没有「${listName}」对应的 .html，无法核对面包屑`)
      } else {
        const mid = links.find((item) => item.label === listName || item.label.includes(listName))
        if (!mid) reasons.push(`详情页面包屑缺少「${listName}」链接`)
        else if (badHref(mid.href)) reasons.push(`面包屑「${listName}」不能用 # 或 javascript`)
        else if (fileOf(mid.href) !== expect) reasons.push(`面包屑「${listName}」应链到 ${expect}`)
      }
    }
  }

  return [...new Set(reasons)]
}

export function auditPrototypeBreadcrumbs(
  pages: ProtoNavPage[],
  panelPages: BreadcrumbPage[]
): { name: string; reasons: string[] }[] {
  const out: { name: string; reasons: string[] }[] = []
  for (const row of pages) {
    const spec = panelPages.find((p) => p.name === row.name)
    const reasons = breadcrumbGateReasons(row.html, spec || { name: row.name }, panelPages, pages)
    if (reasons.length) out.push({ name: row.name, reasons })
  }
  return out
}

/** 第一个面包屑 nav 在原文里的位置 */
export function crumbSpan(html: string): { start: number; end: number } | null {
  const match = /<nav\b[^>]*(?:breadcrumb|\bcrumb\b)[^>]*>[\s\S]*?<\/nav>/i.exec(html)
  return match ? { start: match.index, end: match.index + match[0].length } : null
}

/** 面包屑里已有的「首页」和所属列表链接，由程序改成正确的 .html */
export function fixBreadcrumbLinks(
  html: string,
  page: BreadcrumbPage | undefined,
  panelPages: BreadcrumbPage[],
  routePages: ProtoNavPage[]
): string {
  const spec = page || { name: '', brief: '' }
  if (!needsBreadcrumb(spec)) return html
  const routes = navFileByName(routePages)
  const homeFile = (routeFile('首页', routes) || 'index.html').toLowerCase()
  const listName = /详情/.test(spec.name) ? parentListName(spec.name, panelPages) : ''
  const listFile = listName ? routeFile(listName, routes) : ''
  return html.replace(/<nav\b[^>]*(?:breadcrumb|\bcrumb\b)[^>]*>[\s\S]*?<\/nav>/gi, (block) =>
    block.replace(/(<a\b[^>]*href\s*=\s*["'])([^"']*)(["'][^>]*>)([\s\S]*?)(<\/a>)/gi, (all, head: string, href: string, mid: string, label: string, tail: string) => {
      const text = plainText(label)
      const want = text.includes('首页') ? homeFile : listName && text.includes(listName) ? listFile : ''
      if (!want || fileOf(href) === want) return all
      return `${head}${want}${mid}${label}${tail}`
    })
  )
}
