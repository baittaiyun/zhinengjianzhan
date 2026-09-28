import { hasSiteFooter, hasSiteHeader, isCompletePrototypeHtml } from './protoHtmlValid'

export type SiteChrome = { css: string; header: string; footer: string }

/** 正文片段套上已生成的头尾；已经是整页则只补缺的头或尾 */
export function composePage(fragment: string, chrome: SiteChrome): string {
  const body = fragment.trim()
  if (/<!DOCTYPE/i.test(body) || /<html[\s>]/i.test(body)) return applySiteChrome(body, chrome)
  const style = body.match(/<style[\s>][\s\S]*?<\/style>/i)?.[0] || ''
  const main = style ? body.replace(style, '').trim() : body
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${style}<style>${chrome.css}</style></head><body>${chrome.header}${main}${chrome.footer}</body></html>`
}

export function applySiteChrome(html: string, chrome: SiteChrome): string {
  if (!isCompletePrototypeHtml(html)) return html
  let out = html
  if (chrome.css.trim() && !out.includes(chrome.css.slice(0, 40))) {
    out = out.includes('</style>')
      ? out.replace('</style>', `\n${chrome.css}\n</style>`)
      : out.replace('</head>', `<style>${chrome.css}</style></head>`)
  }
  if (!hasSiteHeader(out) && chrome.header.trim()) {
    out = out.replace(/<body([^>]*)>/i, `<body$1>\n${chrome.header}`)
  }
  if (!hasSiteFooter(out) && chrome.footer.trim()) {
    out = out.replace(/<\/body>/i, `${chrome.footer}\n</body>`)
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
