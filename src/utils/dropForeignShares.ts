import { htmlAttr, htmlElements, type HtmlElement } from './protoHtmlTree'

/** 模板带进来的国外分享。顶栏里的整条去掉，页脚和其他位置只去掉图标。 */
const FOREIGN =
  /facebook|fb\.com|instagram|pinterest|linkedin|tiktok|whatsapp|youtube|youtu\.be|twitter\.com|fa-x-twitter|fa-twitter|icon-twitter|icon-facebook|icon-instagram|icon-pinterest|(?:^|[^a-z0-9])x\.com/i

const TOP_BAR =
  /(?:^|[\s_])(?:header[-_]?top|top[-_]?bar|topbar|top[-_]?header|hd[-_]?top|header[-_]?bar|top[-_]?info|top[-_]?wrap|top[-_]?social|header[-_]?social|h[-_]?top)(?:$|[\s_])/i

function outsideCode(html: string): string {
  return html.replace(/<style[\s>][\s\S]*?<\/style>/gi, '').replace(/<script[\s>][\s\S]*?<\/script>/gi, '')
}

function isTopBar(el: HtmlElement): boolean {
  const mark = `${htmlAttr(el, 'class') || ''} ${htmlAttr(el, 'id') || ''}`
  return TOP_BAR.test(mark)
}

function isShareBit(el: HtmlElement, html: string): boolean {
  if (/^(script|style|link|meta)$/.test(el.name)) return false
  const cls = `${htmlAttr(el, 'class') || ''} ${htmlAttr(el, 'id') || ''}`
  const socialBox = /social|share|follow/i.test(cls)
  if (!/^(a|li|i|span|svg|em|button)$/.test(el.name) && !socialBox) return false
  const size = el.closeEnd - el.start
  if ((el.name === 'div' || el.name === 'ul' || el.name === 'ol') && size > 2500) return false
  if (!socialBox && size > 800) return false
  const blob = el.attrs + html.slice(el.openEnd, Math.min(el.closeStart, el.openEnd + 800))
  return FOREIGN.test(blob)
}

function shouldDrop(el: HtmlElement, html: string): boolean {
  if (!el.closed || /^(script|style|link|meta|head|html|body|header|footer|nav|main|section)$/.test(el.name)) return false
  if (isTopBar(el)) {
    const block = html.slice(el.start, el.closeEnd)
    return block.length < 12000 && FOREIGN.test(block)
  }
  return isShareBit(el, html)
}

function ancestorDropped(el: HtmlElement, dropped: Set<HtmlElement>): boolean {
  for (let parent = el.parent; parent; parent = parent.parent) {
    if (dropped.has(parent)) return true
  }
  return false
}

function removeMatched(html: string): string {
  const elements = htmlElements(html)
  const dropped = new Set<HtmlElement>()
  const ranges: HtmlElement[] = []
  for (const el of elements) {
    if (ancestorDropped(el, dropped)) continue
    if (!shouldDrop(el, html)) continue
    dropped.add(el)
    ranges.push(el)
  }
  let out = html
  for (const el of ranges.sort((a, b) => b.start - a.start)) {
    out = out.slice(0, el.start) + out.slice(el.closeEnd)
  }
  return out
}

export function dropForeignShares(html: string): string {
  if (!html || !FOREIGN.test(outsideCode(html))) return html
  const next = removeMatched(html)
    .replace(/<li\b[^>]*>\s*<\/li>/gi, '')
    .replace(/<(ul|ol)\b[^>]*>\s*<\/\1>/gi, '')
    .replace(/<div\b[^>]*class\s*=\s*["'][^"']*(?:social|share)[^"']*["'][^>]*>\s*<\/div>/gi, '')
  return next
}
