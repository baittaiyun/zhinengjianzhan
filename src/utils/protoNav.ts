export type ProtoNavPage = { name: string; html: string; file?: string }
type FilePage = ProtoNavPage & { file?: string }

export const ENGLISH_PAGE_FILE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.html$/

/** 页名兜底：文件名为空时按页名给常用栏目的英文文件名（详情页不兜底） */
const PAGE_NAME_FILES: Array<[RegExp, string]> = [
  [/搜索/, 'search.html'],
  [/关于/, 'about.html'],
  [/联系/, 'contact.html'],
  [/新闻|资讯|动态/, 'news.html'],
  [/解决方案/, 'solutions.html'],
  [/产品/, 'products.html'],
  [/案例/, 'cases.html'],
  [/服务|支持/, 'services.html'],
  [/招聘|人才/, 'careers.html'],
  [/加盟|合作/, 'join.html'],
  [/下载|资料/, 'download.html']
]

/** 空字符串表示不是英文文件名。首页固定 index.html。 */
export function englishPageFile(raw: string, pageName = ''): string {
  if (pageName.trim() === '首页') return 'index.html'
  const text = raw.trim().toLowerCase().replace(/^\//, '')
  const file = text.endsWith('.html') ? text : text ? `${text}.html` : ''
  if (ENGLISH_PAGE_FILE.test(file)) return file
  if (pageName.includes('详情')) return ''
  return PAGE_NAME_FILES.find(([re]) => re.test(pageName))?.[1] || ''
}

export function parentPageName(detailName: string, pages: { name: string; kind?: string }[]): string {
  const normalize = (name: string) => name.trim().replace(/详情$/, '').replace(/(?:中心|列表|展示|介绍)$/, '')
  const base = normalize(detailName)
  const candidates = pages.filter(page => page.name !== detailName && !/详情/.test(page.name) && page.kind !== '详情页')
  const exact = candidates.filter(page => normalize(page.name) === base)
  if (exact.length) return exact.length === 1 ? exact[0].name : ''
  const family = /案例/.test(base) ? /案例/ : /产品|设备/.test(base) ? /产品|设备/ : /新闻|资讯|动态/.test(base) ? /新闻|资讯|动态/ : null
  const related = family ? candidates.filter(page => family.test(page.name)) : []
  return related.length === 1 ? related[0].name : ''
}

function linkFile(href: string): string {
  const last = href.split('/').pop()?.split(/[?#]/)[0] || ''
  try {
    return decodeURIComponent(last).trim().toLowerCase()
  } catch {
    return last.trim().toLowerCase()
  }
}

function isExternal(href: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(href.trim()) || href.trim().startsWith('//')
}

/** 导航链接对应的页面文件。`/`、空链接算首页。页内锚点不算页面。 */
export function hrefFile(href: string): string {
  const raw = href.trim()
  if (!raw || raw === '/' || raw === './' || raw === '#' || raw === '/#') return 'index.html'
  if (raw.startsWith('#')) return ''
  const file = decodeURIComponent(raw.split('/').pop()?.split(/[?#]/)[0] || '').toLowerCase()
  if (!file || file === 'index' || file === 'index.html') return 'index.html'
  return file.endsWith('.html') ? file : `${file}.html`
}

function stripCurrent(tag: string): string {
  const cleared = tag.replace(/\saria-current\s*=\s*["'][^"']*["']/gi, '')
  return cleared.replace(/\sclass\s*=\s*(["'])([^"']*)\1/i, (_m, q: string, cls: string) => {
    const next = cls.split(/\s+/).filter((item) => item && item !== 'is-current').join(' ')
    return next ? ` class=${q}${next}${q}` : ''
  })
}

function addCurrent(tag: string): string {
  let out = tag
  if (!/\saria-current\s*=/.test(out)) out = out.replace(/>$/, ' aria-current="page">')
  if (/\sclass\s*=\s*["'][^"']*["']/i.test(out)) {
    return out.replace(/\sclass\s*=\s*(["'])([^"']*)\1/i, (_m, q: string, cls: string) => ` class=${q}${cls} is-current${q}`)
  }
  return out.replace(/<a\b/i, '<a class="is-current"')
}

function markHeaderLinks(header: string, want: string): string {
  return header.replace(/<a\b[^>]*>/gi, (tag) => {
    if (/\b(?:s-btn|s-brand)\b/.test(tag)) return stripCurrent(tag)
    const href = tag.match(/\shref\s*=\s*["']([^"']*)["']/i)?.[1] || ''
    const cleared = stripCurrent(tag)
    return hrefFile(href) === want ? addCurrent(cleared) : cleared
  })
}

/** 顶栏里只有指向当前页的栏目高亮。首页用 index.html，打开其他栏目时首页不再高亮。 */
export function markNavCurrent(html: string, currentFile: string): string {
  const want = hrefFile(currentFile || 'index.html')
  if (!want || !html) return html
  if (!/<header\b/i.test(html)) return markHeaderLinks(html, want)
  return html.replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi, (header) => markHeaderLinks(header, want))
}

/** 从各页导航链接得到「页名 → /文件名.html」，先出现的为准 */
export function navFileByName(pages: ProtoNavPage[]): Map<string, string> {
  const routes = new Map<string, string>()
  for (const page of pages) {
    const link = /<a\b[^>]*href=["']([^"'#?]+\.html)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi
    let match: RegExpExecArray | null
    while ((match = link.exec(page.html))) {
      const file = decodeURIComponent(match[1].split('/').pop() || '').trim()
      const label = match[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
      if (!file || !label || routes.has(label)) continue
      routes.set(label, `/${file}`)
    }
  }
  return routes
}

/** 用导航里的 href 反查页名；对不上就返回空字符串 */
export function pageNameForHref(href: string, pages: ProtoNavPage[]): string {
  const file = decodeURIComponent(href.split('/').pop()?.split(/[?#]/)[0] || '').trim()
  if (!file) return ''
  const byFile = pages.find((page) => page.file && page.file.toLowerCase() === file.toLowerCase())
  if (byFile) return byFile.name
  const route = `/${file}`.toLowerCase()
  const known = new Set(pages.map((page) => page.name))
  for (const [name, path] of navFileByName(pages)) {
    if (path.toLowerCase() === route && known.has(name)) return name
  }
  if (file.toLowerCase() === 'index.html' && known.has('首页')) return '首页'
  const stem = file.replace(/\.html?$/i, '')
  if (known.has(stem)) return stem
  return ''
}

/** 补上每页的英文文件名，把链接里的「中文页名.html」换成这一页的英文文件名。 */
export function normalizePageLinks<T extends FilePage>(pages: T[], prev: FilePage[] = []): T[] {
  const routes = navFileByName(pages)
  const old = new Map(prev.map((page) => [page.name, page.file || '']))
  const withFile = pages.map((page) => {
    const file =
      englishPageFile(page.file || '', page.name) ||
      englishPageFile(old.get(page.name) || '', page.name) ||
      englishPageFile(routes.get(page.name.trim()) || '')
    return file ? { ...page, file } : page
  })
  const alias = new Map<string, string>()
  for (const page of withFile) {
    if (page.file) alias.set(linkFile(`${page.name.trim()}.html`), page.file)
  }
  return withFile.map((page) => {
    const html = page.html.replace(/href\s*=\s*(["'])([^"']*)\1/gi, (all, quote: string, href: string) => {
      if (isExternal(href)) return all
      const name = linkFile(href)
      const file = alias.get(name)
      if (!file || ENGLISH_PAGE_FILE.test(name)) return all
      const rest = href.match(/[?#].*$/)?.[0] || ''
      return `href=${quote}${file}${rest}${quote}`
    })
    return html === page.html ? page : { ...page, html }
  })
}

/** 确认原型时用：哪一页没有英文文件名，哪一页链接里还有非英文的 .html。 */
export function pageLinkProblems(pages: FilePage[]): string[] {
  const out: string[] = []
  for (const page of pages) {
    if (!englishPageFile(page.file || '', page.name)) out.push(`「${page.name}」没有英文文件名`)
    const bad = [...page.html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)]
      .map((match) => match[1])
      .filter((href) => !isExternal(href))
      .map(linkFile)
      .filter((file) => file.endsWith('.html') && !ENGLISH_PAGE_FILE.test(file))
    if (bad.length) out.push(`「${page.name}」的链接文件名不是英文：${[...new Set(bad)].slice(0, 4).join('、')}`)
  }
  return out
}
