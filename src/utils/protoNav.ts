export type ProtoNavPage = { name: string; html: string }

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
