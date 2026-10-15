export type ProtoNavPage = { name: string; html: string; file?: string }
type FilePage = ProtoNavPage & { file?: string }

export const ENGLISH_PAGE_FILE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.html$/

/** 空字符串表示不是英文文件名。首页固定 index.html。 */
export function englishPageFile(raw: string, pageName = ''): string {
  if (pageName.trim() === '首页') return 'index.html'
  const text = raw.trim().toLowerCase().replace(/^\//, '')
  const file = text.endsWith('.html') ? text : text ? `${text}.html` : ''
  return ENGLISH_PAGE_FILE.test(file) ? file : ''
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
