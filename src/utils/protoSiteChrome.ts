import { hasSiteFooter, hasSiteHeader, isCompletePrototypeHtml } from './protoHtmlValid'
import { htmlElements, htmlAttr, htmlClass, insideHtml } from './protoHtmlTree'

export type SiteChrome = { css: string; header: string; footer: string; overlay?: string; htmlAttrs?: string }

type CssRule = { selector: string; body: string }
function cssRules(css: string): CssRule[] {
  const rules: CssRule[] = []
  let start = 0, open = -1, depth = 0, parens = 0
  let quote = '', comment = false
  for (let i = 0; i < css.length; i++) {
    const ch = css[i]
    if (comment) { if (ch === '*' && css[i + 1] === '/') { comment = false; i++ } continue }
    if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = ''; continue }
    if (ch === '/' && css[i + 1] === '*') { comment = true; i++; continue }
    if (ch === '"' || ch === "'") { quote = ch; continue }
    if (ch === '(' || ch === '[') parens++
    if (ch === ')' || ch === ']') parens--
    if (parens) continue
    if (ch === '{') { if (depth++ === 0) open = i }
    if (ch === '}' && depth && --depth === 0) {
      rules.push({ selector: css.slice(start, open).replace(/\/\*[\s\S]*?\*\//g, '').trim(), body: css.slice(open + 1, i) })
      start = i + 1
    }
    if (ch === ';' && !depth) start = i + 1
  }
  return rules
}

function sharedBodyCss(css: string, chrome: string): string {
  const classes = new Set([...chrome.matchAll(/\bclass\s*=\s*["']([^"']*)["']/gi)].flatMap(match => match[1].split(/\s+/)))
  const ids = new Set(idsIn(chrome))
  const frames: CssRule[] = []
  const filter = (source: string): string => cssRules(source).map(rule => {
    const { selector, body } = rule
    if (/^@(?:-webkit-)?keyframes\b/i.test(selector)) { frames.push(rule); return '' }
    if (/^@(?:media|supports|container|layer)\b/i.test(selector)) { const nested = filter(body); return nested ? `${selector}{${nested}}` : '' }
    if (/^@font-face\b/i.test(selector)) return `${selector}{${body}}`
    if (selector.startsWith('@')) return ''
    const selectors = selector.split(/,(?![^()]*\))/).filter(one => {
      const t = one.trim()
      if (t === ':root' || t === 'html' || t === 'body') return true
      if (/^(html|body)\b/.test(t) && !/[\.#\[]/.test(t)) return true
      const names = [...one.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map(match => match[1])
      const keys = [...one.matchAll(/#([a-zA-Z_][\w-]*)/g)].map(match => match[1])
      if (names.some(name => !classes.has(name)) || keys.some(id => !ids.has(id))) return false
      return names.length > 0 || keys.length > 0 || /\b(?:header|footer)\b/.test(one)
    })
    return selectors.length ? `${selectors.join(',')}{${body}}` : ''
  }).join('\n')
  const selected = filter(css)
  const dependencies = frames.filter(frame => {
    const name = frame.selector.replace(/^@(?:-webkit-)?keyframes\s+/i, '').trim()
    return selected.includes(name)
  }).map(frame => `${frame.selector}{${frame.body}}`).join('\n')
  return [selected, dependencies].filter(Boolean).join('\n')
}

/** 正文片段套上已生成的头尾；已经是整页则只补缺的头或尾 */
export function composePage(fragment: string, chrome: SiteChrome): string {
  const body = fragment.trim()
  if (/<!DOCTYPE/i.test(body) || /<html[\s>]/i.test(body)) return applySiteChrome(body, chrome)
  const styles = body.match(/<style[\s>][\s\S]*?<\/style>/gi) || []
  const style = styles.join('')
  const main = body.replace(/<style[\s>][\s\S]*?<\/style>/gi, '').trim()
  return `<!DOCTYPE html><html${chrome.htmlAttrs || ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${style}${chrome.css.trim() ? `<style data-jz-site-chrome="">${chrome.css}</style>` : ''}</head><body>${chrome.header}${chrome.overlay || ''}${main}${chrome.footer}</body></html>`
}

export function applySiteChrome(html: string, chrome: SiteChrome): string {
  if (!isCompletePrototypeHtml(html)) return html
  let out = withPageBgAttr(html, chrome.htmlAttrs || '')
  const sharedStyle = /<style\b[^>]*\bdata-jz-site-chrome(?:\s*=\s*["'][^"']*["'])?[^>]*>([\s\S]*?)<\/style>/gi
  const existing = [...out.matchAll(sharedStyle)]
  if (chrome.css.trim() && !(existing.length === 1 && existing[0][1].trim() === chrome.css.trim())) {
    out = out.replace(sharedStyle, '')
    const tag = `<style data-jz-site-chrome="">${chrome.css}</style>`
    out = /<\/head>/i.test(out)
      ? out.replace(/<\/head>/i, () => `${tag}</head>`)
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

export function enforceSiteChrome(html: string, chrome: SiteChrome): string {
  if (!isCompletePrototypeHtml(html) || !chrome.header.trim() || !chrome.footer.trim()) return html
  const els = htmlElements(html)
  const overlayIds = new Set(idsIn(chrome.overlay || ''))
  const remove = els.filter((el) => {
    if (!el.closed || insideHtml(el, (p) => /^(article|aside|figure|blockquote|template)$/.test(p.name))) return false
    if (el.name === 'header') return htmlClass(el, 'main-header') || htmlClass(el, 'site-header') || !insideHtml(el, (p) => /^(main|section|footer)$/.test(p.name))
    if (el.name === 'nav') return htmlClass(el, 'nav-main') || htmlClass(el, 'main-nav')
    if (el.name === 'footer') return !insideHtml(el, (p) => p.name === 'section') || htmlClass(el, 'site-footer')
    return htmlClass(el, 'mobile-nav__wrapper') || overlayIds.has(htmlAttr(el, 'id') || '')
  }).filter((el, _i, all) => !all.some((p) => p !== el && p.start <= el.start && p.closeEnd >= el.closeEnd))
  let out = html
  for (const el of remove.sort((a, b) => b.start - a.start)) out = out.slice(0, el.start) + out.slice(el.closeEnd)
  out = out.replace(/<body\b[^>]*>/i, (tag) => `${tag}${chrome.header}${chrome.overlay || ''}`)
  out = out.replace(/<\/body>/i, () => `${chrome.footer}</body>`)
  return applySiteChrome(out, chrome)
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
  const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || ''
  const chromeHtml = header + footer + headerOverlay(html)
  const localStyle = (attrs: string, text: string) => !/data-jz-(?:layout|readability|site-chrome|theme-alias)/i.test(attrs) && !text.trim().startsWith('/* jz-fx:') && !/\.jz-float\{/.test(text)
  const headCss = [...head.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi)]
    .filter(match => localStyle(match[1], match[2]))
    .map(match => sharedBodyCss(match[2].trim(), chromeHtml))
  const bodyCss = [...body.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi)]
    .filter(match => localStyle(match[1], match[2]))
    .map(match => sharedBodyCss(match[2], chromeHtml))
  const css = [...new Set([...headCss, ...bodyCss].filter(Boolean))].join('\n')
  const htmlAttrs = html.match(/<html\b([^>]*)>/i)?.[1] || ''
  return { css, header, footer, overlay: headerOverlay(html), htmlAttrs }
}

/** 首页 <html data-page-bg="…"> 选的页面底纹，其他页的 <html> 上也要有，底纹壳的 CSS 才生效 */
function withPageBgAttr(html: string, htmlAttrs: string): string {
  const bg = htmlAttrs.match(/\sdata-page-bg=["'][^"']*["']/i)?.[0] || ''
  if (!bg) return html
  return html.replace(/<html\b([^>]*)>/i, (m, attrs: string) => (/data-page-bg=/i.test(attrs) ? m : `<html${attrs}${bg}>`))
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
