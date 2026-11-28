import { ENGLISH_PAGE_FILE, englishPageFile, navFileByName, parentPageName, type ProtoNavPage } from './protoNav'
import { blockSpans, markProblems } from './protoMarks'
import { emojiReasons } from './protoAccept'
import { auditPrototypeBreadcrumbs, breadcrumbGateReasons, type BreadcrumbPage } from './protoBreadcrumbGate'

export { breadcrumbGateReasons }
export { crumbSpan, fixBreadcrumbLinks, stripListBreadcrumb } from './protoBreadcrumbGate'

export type { BreadcrumbPage }
export { ENGLISH_PAGE_FILE, englishPageFile }

function fileOf(href: string): string {
  return decodeURIComponent(href.split('/').pop()?.split(/[?#]/)[0] || '').toLowerCase()
}

export function englishFileReasons(html: string): string[] {
  const bad = [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)]
    .map((match) => fileOf(match[1]))
    .filter((file) => file.endsWith('.html') && !ENGLISH_PAGE_FILE.test(file))
  if (!bad.length) return []
  return [`链接文件名要用英文小写：${[...new Set(bad)].slice(0, 4).join('、')}`]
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
  const candidates = panelPages.filter(page => isDetailPage(page) && parentPageName(page.name, panelPages) === listName)
  return candidates.length === 1 ? candidates[0] : undefined
}

function listForDetail(detailName: string, panelPages: BreadcrumbPage[]): string {
  return parentPageName(detailName, panelPages)
}

function hrefsOf(html: string): string[] {
  return [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1].trim())
}

/** 顶栏 header、nav 里出现的页面文件；卡片链接不算 */
export function headerFiles(pages: ProtoNavPage[]): Set<string> {
  const out = new Set<string>(['index.html'])
  for (const page of pages) {
    for (const part of page.html.match(/<header\b[\s\S]*?<\/header>|<nav\b[\s\S]*?<\/nav>/gi) || []) {
      for (const href of hrefsOf(part)) if (fileOf(href).endsWith('.html')) out.add(fileOf(href))
    }
  }
  return out
}

/** 列表文件名去掉复数，加 -detail，例如 products.html → product-detail.html */
export function detailFileFor(listFile: string): string {
  const stem = fileOf(listFile).replace(/\.html$/, '')
  if (!stem) return ''
  const one = stem.endsWith('ies') ? `${stem.slice(0, -3)}y` : stem.endsWith('s') && !stem.endsWith('ss') ? stem.slice(0, -1) : stem
  return `${one}-detail.html`
}

type FilePage = ProtoNavPage & { file?: string }

/** 每个详情页对应的英文文件名，由所属列表页的文件名推出 */
export function detailFiles(panelPages: BreadcrumbPage[], routePages: FilePage[]): Map<string, string> {
  const nav = navFileByName(routePages)
  const out = new Map<string, string>()
  for (const spec of panelPages) {
    if (!isDetailPage(spec)) continue
    const listName = listForDetail(spec.name, panelPages)
    if (!listName) continue
    const listFile = routePages.find((p) => p.name === listName)?.file || nav.get(listName) || ''
    const own = englishPageFile(routePages.find(page => page.name === spec.name)?.file || '')
    const file = own || englishPageFile(detailFileFor(listFile))
    if (file) out.set(spec.name, file)
  }
  const counts = new Map<string, number>()
  for (const file of out.values()) counts.set(file, (counts.get(file) || 0) + 1)
  return new Map([...out].filter(([, file]) => counts.get(file) === 1))
}

export function prototypePageFile(page: FilePage, panelPages: BreadcrumbPage[], routePages: FilePage[]): string {
  if (page.name === '首页') return 'index.html'
  const fromNav = englishPageFile(navFileByName(routePages).get(page.name.trim()) || '')
  if (fromNav && fromNav !== 'index.html') return fromNav
  const existing = englishPageFile(routePages.find(row => row.name === page.name)?.file || '')
  return existing || englishPageFile(page.file || '') || detailFiles(panelPages, routePages).get(page.name) || englishPageFile('', page.name)
}

/** 站内已有或会有的页面文件：顶栏里的栏目、各详情页、已交付的页 */
export function knownPageFiles(panelPages: BreadcrumbPage[], routePages: FilePage[]): Set<string> {
  const known = new Set([...headerFiles(routePages), ...detailFiles(panelPages, routePages).values()])
  for (const p of routePages) if (p.file) known.add(fileOf(p.file))
  const search = searchPageFile(panelPages, routePages)
  if (search) known.add(search)
  return known
}

/** 需求里「搜索结果」页的文件名；需求里没有这一页时为空 */
export function searchPageFile(panelPages: BreadcrumbPage[], routePages: FilePage[]): string {
  const spec = panelPages.find((p) => /搜索/.test(p.name))
  if (!spec) return ''
  return englishPageFile(routePages.find((p) => p.name === spec.name)?.file || '') || 'search.html'
}

function isSearchForm(form: string): boolean {
  const open = form.match(/^<form\b[^>]*>/i)?.[0] || ''
  return /role\s*=\s*["']search["']|class\s*=\s*["'][^"']*\bsearch\b/i.test(open) || /<input\b[^>]*type\s*=\s*["']search["']/i.test(form)
}

function searchForms(html: string): string[] {
  return [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)].map((m) => m[0]).filter(isSearchForm)
}

const SEARCH_NAME_Q = /<input\b[^>]*\bname\s*=\s*["']q["']/i
const SEARCH_SUBMIT = /<button\b(?![^>]*\btype\s*=\s*["'](?:button|reset)["'])[^>]*>|<input\b[^>]*\btype\s*=\s*["'](?:submit|image)["']/i
const SEARCH_GO_CSS = '.search-go{display:inline-flex;align-items:center;justify-content:center;flex:none;padding:0;border:0;background:none;color:inherit;font:inherit;cursor:pointer}'
const SEARCH_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M10 2a8 8 0 105.3 14l4.4 4.4 1.4-1.4-4.4-4.4A8 8 0 0010 2zm0 2a6 6 0 110 12 6 6 0 010-12z"/></svg>'

/** 搜索框里没有提交按钮时，把放大镜包成 <button type="submit">；没有放大镜就补一个 */
function withSearchButton(body: string): string {
  if (SEARCH_SUBMIT.test(body)) return body
  let done = false
  const wrapped = body.replace(/<svg\b[\s\S]*?<\/svg>/i, (svg) => {
    done = true
    return `<button type="submit" class="search-go" aria-label="搜索">${svg}</button>`
  })
  if (done) return wrapped
  return body.replace(/<\/form>\s*$/i, `<button type="submit" class="search-go" aria-label="搜索">${SEARCH_ICON}</button></form>`)
}

/** 搜索框要提交到搜索结果页，关键词叫 q，提交不能被拦掉；首页还查需求里有没有搜索结果页 */
export function searchFormReasons(html: string, pageName: string, panelPages: BreadcrumbPage[], routePages: FilePage[]): string[] {
  const forms = searchForms(html)
  if (!forms.length) return []
  const file = searchPageFile(panelPages, routePages)
  if (!file) return pageName === '首页' ? ['顶栏有搜索框，需求里没有「搜索结果」页，搜了没地方去'] : []
  const reasons: string[] = []
  for (const form of forms) {
    const open = form.match(/^<form\b[^>]*>/i)?.[0] || ''
    if (/\sonsubmit\s*=\s*["'][^"']*(?:preventDefault|return\s+false)/i.test(open)) reasons.push('搜索框的提交被拦掉了')
    if (fileOf(open.match(/\saction\s*=\s*["']([^"']*)["']/i)?.[1] || '') !== file) reasons.push(`搜索框要提交到 ${file}`)
    if (!SEARCH_NAME_Q.test(form)) reasons.push('搜索输入框要写 name="q"')
    if (!SEARCH_SUBMIT.test(form)) reasons.push('搜索框要有提交按钮（放大镜做成 <button type="submit">）')
  }
  return [...new Set(reasons)]
}

/** 搜索结果页本身：正文搜索框、读 ?q=、至少 3 条示例结果、没有结果的提示；首页查顶栏不能链到这一页 */
export function searchPageReasons(html: string, pageName: string, panelPages: BreadcrumbPage[], routePages: FilePage[]): string[] {
  const file = searchPageFile(panelPages, routePages)
  if (!file) return []
  if (pageName === '首页') {
    const header = html.match(/<header\b[\s\S]*?<\/header>/i)?.[0] || ''
    return hrefsOf(header).some((h) => fileOf(h) === file) ? ['顶栏导航里不要放搜索结果页的链接'] : []
  }
  if (!/搜索/.test(pageName)) return []
  const body = html.replace(/<header\b[\s\S]*?<\/header>/gi, '').replace(/<footer\b[\s\S]*?<\/footer>/gi, '')
  const js = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join('\n')
  const reasons: string[] = []
  if (!SEARCH_NAME_Q.test(body)) reasons.push('搜索结果页正文里要有搜索框，输入框 name="q"')
  if (!/location\.search|URLSearchParams/.test(js)) reasons.push('搜索结果页要用脚本读地址里的 ?q=，把关键词填回搜索框')
  if ((body.match(/\sdata-item\b/gi) || []).length < 3) reasons.push('搜索结果页至少放 3 条示例结果，每条标 data-item')
  if (!/没有(?:找到)?(?:相关|匹配)|未找到|无结果|没有结果|暂无/.test(body)) reasons.push('搜索结果页要有没有结果时的提示')
  return reasons
}

/** 搜索结果页和详情页一样不进导航：顶栏里链到这一页的菜单项直接去掉 */
export function fixSearchNav(html: string, panelPages: BreadcrumbPage[], routePages: FilePage[]): string {
  const file = searchPageFile(panelPages, routePages)
  if (!file) return html
  return html.replace(/<header\b[\s\S]*?<\/header>/i, (header) => {
    const hit = (tag: string) => [...tag.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].some((m) => fileOf(m[1]) === file)
    return header
      .replace(/<li\b[^>]*>\s*<a\b[^>]*>[\s\S]*?<\/a>\s*<\/li>/gi, (li) => (hit(li) ? '' : li))
      .replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, (a) => (hit(a.match(/^<a\b[^>]*>/i)?.[0] || '') ? '' : a))
  })
}

/** 需求里有搜索结果页时，程序直接把搜索框改成 GET 提交到这一页、关键词叫 q，放大镜做成提交按钮 */
export function fixSearchForms(html: string, panelPages: BreadcrumbPage[], routePages: FilePage[]): string {
  const file = searchPageFile(panelPages, routePages)
  if (!file) return html
  const out = html.replace(/<form\b[^>]*>[\s\S]*?<\/form>/gi, (form) => {
    if (!isSearchForm(form)) return form
    const open = form.match(/^<form\b[^>]*>/i)?.[0] || ''
    const head = open
      .replace(/\s+(?:onsubmit|action|method)\s*=\s*(["'])[\s\S]*?\1/gi, '')
      .replace(/^<form\b/i, `<form action="${file}" method="get"`)
    let body = form.slice(open.length)
    if (!SEARCH_NAME_Q.test(body)) {
      let done = false
      body = body.replace(/<input\b[^>]*>/gi, (tag) => {
        const type = tag.match(/\stype\s*=\s*["']([^"']*)["']/i)?.[1].toLowerCase() || 'text'
        if (done || (type !== 'search' && type !== 'text')) return tag
        done = true
        return tag.replace(/\s+name\s*=\s*(["'])[^"']*\1/i, '').replace(/^<input\b/i, '<input name="q"')
      })
    }
    return head + withSearchButton(body)
  })
  if (!out.includes('class="search-go"') || out.includes('.search-go{')) return out
  return /<\/head>/i.test(out) ? out.replace(/<\/head>/i, `<style>${SEARCH_GO_CSS}</style></head>`) : out
}

function deadIn(part: string, known: Set<string>): string[] {
  return [...new Set(hrefsOf(part).filter((h) => !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(h)).map(fileOf))].filter(
    (f) => f.endsWith('.html') && ENGLISH_PAGE_FILE.test(f) && !known.has(f)
  )
}

function bodyParts(html: string): string[] {
  return blockSpans(html)
    .filter((s) => s.end > s.start)
    .map((s) => html.slice(s.start, s.end))
}

/** 正文里链到不存在的页面（顶栏、页脚不查） */
export function deadLinkReasons(html: string, panelPages: BreadcrumbPage[], routePages: FilePage[]): string[] {
  const known = knownPageFiles(panelPages, routePages)
  const dead = [...new Set(bodyParts(html).flatMap((part) => deadIn(part, known)))]
  return dead.length ? [`链到了不存在的页面：${dead.slice(0, 4).join('、')}`] : []
}

/** 死链的文件名里只含一个已有页面的名字时，直接改成那一页，例如 service-support.html → support.html */
export function fixDeadLinks(html: string, panelPages: BreadcrumbPage[], routePages: FilePage[]): string {
  const known = knownPageFiles(panelPages, routePages)
  const stems = [...known].map((f) => f.replace(/\.html$/, '')).filter((s) => s && s !== 'index')
  let out = html
  for (const span of blockSpans(html).sort((a, b) => b.start - a.start)) {
    if (span.end <= span.start) continue
    const part = out.slice(span.start, span.end)
    const dead = deadIn(part, known)
    if (!dead.length) continue
    const next = part.replace(/href\s*=\s*(["'])([^"']+)\1/gi, (all, quote: string, href: string) => {
      const file = fileOf(href)
      if (!dead.includes(file)) return all
      const words = file.replace(/\.html$/, '').split('-')
      const hit = stems.filter((s) => s.split('-').every((w) => words.includes(w)))
      if (hit.length !== 1) return all
      const rest = href.match(/[?#].*$/)?.[0] || ''
      return `href=${quote}${hit[0]}.html${rest}${quote}`
    })
    out = out.slice(0, span.start) + next + out.slice(span.end)
  }
  return out
}

/** 卡片链到不存在的页面时，改成所属栏目的详情页 */
export function fixCardLinks(html: string, page: BreadcrumbPage, panelPages: BreadcrumbPage[], routePages: FilePage[]): string {
  const details = detailFiles(panelPages, routePages)
  const known = new Set([...headerFiles(routePages), ...details.values()])
  for (const p of routePages) if (p.file) known.add(fileOf(p.file))
  const nav = navFileByName(routePages)
  const listFile = (name: string) => fileOf(routePages.find((p) => p.name === name)?.file || nav.get(name) || '')
  const detailOfList = (name: string) => {
    const spec = detailForList(name, panelPages)
    return spec ? details.get(spec.name) || '' : ''
  }
  const own = isListPage(page) ? detailOfList(page.name) : ''
  let out = html
  for (const span of blockSpans(html).sort((a, b) => b.start - a.start)) {
    if (span.end <= span.start) continue
    const part = out.slice(span.start, span.end)
    const column = part.match(/\sdata-column=["']([^"']+)["']/i)?.[1] || ''
    const list = column ? panelPages.find((p) => isListPage(p) && listFile(p.name) === `${column.toLowerCase()}.html`) : undefined
    const target = (list && detailOfList(list.name)) || own
    if (!target) continue
    const next = part.replace(/href\s*=\s*(["'])([^"']+)\1/gi, (all, quote: string, href: string) => {
      const file = fileOf(href)
      if (!file.endsWith('.html') || known.has(file) || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(href)) return all
      return `href=${quote}${target}${quote}`
    })
    out = out.slice(0, span.start) + next + out.slice(span.end)
  }
  return out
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
  const navFiles = headerFiles(routePages)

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

export type HomePileHit = { html: string; title: string }

function sectionHtmlList(html: string): string[] {
  const out: string[] = []
  const openRe = /<section\b[^>]*>/gi
  let match: RegExpExecArray | null
  while ((match = openRe.exec(html))) {
    const start = match.index
    let depth = 1
    const tagRe = /<\/?section\b[^>]*>/gi
    tagRe.lastIndex = start + match[0].length
    let end = -1
    let tag: RegExpExecArray | null
    while ((tag = tagRe.exec(html))) {
      if (tag[0].startsWith('</')) depth -= 1
      else depth += 1
      if (depth === 0) {
        end = tag.index + tag[0].length
        break
      }
    }
    if (end < 0) break
    out.push(html.slice(start, end))
    openRe.lastIndex = end
  }
  return out
}

function blockIsPile(block: string): boolean {
  const cards = (block.match(/<article\b/gi) || []).length
  const headings = (block.match(/<h3\b/gi) || []).length
  const units = Math.max(cards, headings)
  const hasSwitch = /role\s*=\s*["']tab["']/i.test(block) || /aria-selected/i.test(block) || /<button\b/i.test(block)
  return units >= 8 && !hasSwitch
}

/** 首页里摊成一长串的那些块。整页不因此作废，只把这些块交回去重写。 */
export function homepagePileSections(html: string, pageName: string): HomePileHit[] {
  if (pageName !== '首页') return []
  return sectionHtmlList(html).filter(blockIsPile).map((block) => {
    const raw = (block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1] || '').replace(/<[^>]+>/g, '')
    const title = raw.replace(/\s+/g, ' ').trim() || '这一块'
    return { html: block, title }
  })
}

export function prototypeLinkGateReasons(
  html: string,
  page: BreadcrumbPage | undefined,
  panelPages: BreadcrumbPage[],
  routePages: ProtoNavPage[]
): string[] {
  const spec = page || { name: '', brief: '' }
  const files = [...navFileByName([...routePages, { name: spec.name, html }]).values()]
    .map((file) => fileOf(file).replace(/\.html$/, ''))
    .filter((file) => file && file !== 'index')
  const reasons = [
    ...breadcrumbGateReasons(html, spec, panelPages, routePages),
    ...listDetailLinkReasons(html, spec, panelPages, routePages),
    ...englishFileReasons(html),
    ...deadLinkReasons(html, panelPages, routePages),
    ...searchFormReasons(html, spec.name, panelPages, routePages),
    ...searchPageReasons(html, spec.name, panelPages, routePages),
    ...emojiReasons(html),
    ...markProblems(html, spec.name, [...new Set(files)])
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
