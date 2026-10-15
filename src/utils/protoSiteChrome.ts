import { hasSiteFooter, hasSiteHeader, isCompletePrototypeHtml } from './protoHtmlValid'

export type SiteChrome = { css: string; header: string; footer: string; overlay?: string }

/** 正文片段套上已生成的头尾；已经是整页则只补缺的头或尾 */
export function composePage(fragment: string, chrome: SiteChrome): string {
  const body = fragment.trim()
  if (/<!DOCTYPE/i.test(body) || /<html[\s>]/i.test(body)) return applySiteChrome(body, chrome)
  const styles = body.match(/<style[\s>][\s\S]*?<\/style>/gi) || []
  const style = styles.join('')
  const main = body.replace(/<style[\s>][\s\S]*?<\/style>/gi, '').trim()
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${chrome.css.trim() ? `<style>${chrome.css}</style>` : ''}${style}</head><body>${chrome.header}${chrome.overlay || ''}${main}${chrome.footer}</body></html>`
}

export function applySiteChrome(html: string, chrome: SiteChrome): string {
  if (!isCompletePrototypeHtml(html)) return html
  let out = html
  if (chrome.css.trim() && !out.includes(chrome.css.slice(0, 40))) {
    const tag = `<style>${chrome.css}</style>`
    out = /<head[^>]*>/i.test(out)
      ? out.replace(/<head([^>]*)>/i, (m) => `${m}${tag}`)
      : out.replace(/<body([^>]*)>/i, (m) => `${tag}${m}`)
  }
  if (!hasSiteHeader(out) && chrome.header.trim()) {
    out = out.replace(/<body([^>]*)>/i, (m) => `${m}\n${chrome.header}`)
  }
  out = withOverlay(out, chrome.overlay || '')
  if (!hasSiteFooter(out) && chrome.footer.trim()) {
    out = out.replace(/<\/body>/i, () => `${chrome.footer}\n</body>`)
  }
  return out
}

/** 从已有页面抽出站点顶栏（header，或主导航 nav） */
export function siteHeaderHtml(html: string): string {
  const header = html.match(/<header\b[^>]*>[\s\S]*?<\/header>/i)?.[0] || ''
  if (header && hasSiteHeader(header)) return header
  return html.match(/<nav\b[^>]*class=["'][^"']*\b(nav-main|main-nav)\b[^"']*["'][^>]*>[\s\S]*?<\/nav>/i)?.[0] || ''
}

/** 整页缺顶栏时套上已有顶栏，并把当前页标成选中 */
export function graftSiteHeader(html: string, header: string, pageName = ''): string {
  if (!header || hasSiteHeader(html)) return html
  const marked = pageName
    ? header
        .replace(/ class="nav-item active"/g, ' class="nav-item"')
        .replace(new RegExp(`(<a\\b[^>]*class=")nav-item(">${pageName}</a>)`), '$1nav-item active$2')
    : header
  return applySiteChrome(html, { css: '', header: marked, footer: '' })
}

/** 从首页整页取出全站顶栏、页脚和样式，其他页原样照抄 */
export function chromeFromPage(html: string): SiteChrome | null {
  if (!isCompletePrototypeHtml(html)) return null
  const header = siteHeaderHtml(html)
  const footers = html.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi) || []
  const footer = footers[footers.length - 1] || ''
  if (!header || !footer) return null
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] || ''
  const css = [...head.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((m) => m[1].trim())
    .filter(Boolean)
    .join('\n')
  return { css, header, footer, overlay: headerOverlay(html) }
}

const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const hasId = (html: string, id: string) => new RegExp(`\\bid=["']${reEsc(id)}["']`).test(html)
const idsIn = (html: string) => [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1])

/** 首页 </header> 和 <main> 之间的抽屉、遮罩（顶栏按钮要用的元素） */
export function headerOverlay(html: string): string {
  const after = html.split(/<\/header>/i)[1]
  if (after === undefined || !/<main\b/i.test(after)) return ''
  const seg = after.split(/<main\b/i)[0].trim()
  return idsIn(seg).length && !/<(section|footer)\b|data-block=/i.test(seg) ? seg : ''
}

function withOverlay(html: string, overlay: string): string {
  if (!overlay || !/<\/header>/i.test(html) || idsIn(overlay).some((id) => hasId(html, id))) return html
  return html.replace(/<\/header>/i, (m) => `${m}\n${overlay}\n`)
}

/** 顶栏用到的 id 本页没有：抽屉从首页补；锚点（如 #contact）改链到有这个锚点的页，优先联系、服务支持页 */
export function fixHeaderRefs(html: string, pages: { name: string; file?: string; html: string }[], selfFile = ''): string {
  const header = siteHeaderHtml(html)
  if (!header) return html
  let out = html
  const home = pages.find((p) => p.name === '首页')
  const overlay = home ? headerOverlay(home.html) : ''
  const used = [...header.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)|aria-controls=["']([^"']+)["']|data-(?:bs-)?target=["']#([^"']+)["']/g)].map((m) => m[1] || m[2] || m[3])
  if (overlay && used.some((id) => !hasId(out, id) && hasId(overlay, id))) out = withOverlay(out, overlay)
  const body = (h: string) => h.replace(siteHeaderHtml(h), '')
  let head = header
  for (const id of new Set([...header.matchAll(/href=["']#([A-Za-z][\w-]*)["']/g)].map((m) => m[1]))) {
    if (hasId(body(out), id)) continue
    const owners = pages.filter((p) => p.html && p.file && p.file !== selfFile && hasId(body(p.html), id))
    const pick = owners.find((p) => p.name !== '首页' && /联系|支持|服务|咨询/.test(p.name)) || owners.find((p) => p.name !== '首页') || owners[0]
    if (pick) head = head.split(`href="#${id}"`).join(`href="${pick.file}#${id}"`)
  }
  return head === header ? out : out.replace(header, () => head)
}
