/** 原型验收里看代码就能定的两条：板块里拿 emoji 当图标；页脚右下角的备案号。 */
import { blockSpans } from './protoMarks'

const EMOJI = /\p{Extended_Pictographic}/gu
const NOT_EMOJI = new Set(['©', '®', '™'])
const BEIAN_NO = /[\u4e00-\u9fa5]ICP备\d{4,}号(?:-\d+)?/
const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr|path|circle|rect|line|polyline|polygon|ellipse|use|stop)$/i

function shownText(part: string): string {
  return part.replace(/<(style|script|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
}

export function emojiIn(part: string): string[] {
  return [...new Set([...shownText(part).matchAll(EMOJI)].map((m) => m[0]).filter((c) => !NOT_EMOJI.has(c)))]
}

/** 正文每个板块里显示出来的 emoji（© ® ™ 不算） */
export function emojiByBlock(html: string): { start: number; end: number; reason: string }[] {
  return blockSpans(html)
    .filter((span) => span.end > span.start)
    .flatMap((span) => {
      const found = emojiIn(html.slice(span.start, span.end))
      if (!found.length) return []
      return [{ start: span.start, end: span.end, reason: `板块 ${span.name || '（未命名）'} 用了 emoji：${found.slice(0, 6).join('')}，图标要用 inline SVG` }]
    })
}

export function emojiReasons(html: string): string[] {
  return emojiByBlock(html).map((row) => row.reason)
}

/** 需求里写了真备案号就用真号，没有就写占位 */
export function beianText(needText: string): string {
  return needText.match(BEIAN_NO)?.[0] || '备案号：XXXX'
}

type El = { tag: string; start: number; openEnd: number; end: number; parent: El | null; kids: El[] }

function tree(html: string): El {
  const root: El = { tag: '#root', start: 0, openEnd: 0, end: html.length, parent: null, kids: [] }
  let cur = root
  const src = html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, (m) => ' '.repeat(m.length))
  for (const m of src.matchAll(/<(\/?)([a-zA-Z][\w-]*)\b[^>]*?(\/?)>/g)) {
    const tag = m[2].toLowerCase()
    const at = m.index || 0
    if (m[1]) {
      let hit: El | null = cur
      while (hit && hit.tag !== tag) hit = hit.parent
      if (hit && hit.parent) {
        hit.end = at + m[0].length
        cur = hit.parent
      }
      continue
    }
    const el: El = { tag, start: at, openEnd: at + m[0].length, end: -1, parent: cur, kids: [] }
    cur.kids.push(el)
    if (m[3] || VOID.test(tag)) el.end = el.openEnd
    else cur = el
  }
  return root
}

function deepest(el: El, pos: number): El {
  const kid = el.kids.find((k) => k.start < pos && pos < k.end)
  return kid ? deepest(kid, pos) : el
}

/** 网站页脚：最后一个不在引语、插图、文章卡里的 <footer> */
function siteFooterRange(html: string): [number, number] | null {
  const opens = [...html.matchAll(/<footer\b/gi)].map((m) => m.index || 0)
  for (const at of opens.reverse()) {
    const before = html.slice(0, at)
    const inside = ['blockquote', 'figure', 'article', 'aside'].some((tag) => {
      const open = (before.match(new RegExp(`<${tag}\\b`, 'gi')) || []).length
      const close = (before.match(new RegExp(`</${tag}>`, 'gi')) || []).length
      return open > close
    })
    if (inside) continue
    const end = html.indexOf('</footer>', at)
    if (end > at) return [at, end + '</footer>'.length]
  }
  return null
}

function withBeianAttr(open: string): string {
  if (/\sdata-site\s*=/i.test(open)) return open.replace(/\sdata-site\s*=\s*(["'])[^"']*\1/i, ' data-site="beian"')
  return open.replace(/^<([a-zA-Z][\w-]*)/, '<$1 data-site="beian"')
}

/** 页脚最底一行：左边版权，右下角换成备案号；已经有备案号就不动 */
export function fixBeian(html: string, text: string): string {
  const range = siteFooterRange(html)
  if (!range) return html
  const [from, to] = range
  const foot = html.slice(from, to)
  if (/备案|ICP/i.test(shownText(foot))) return html
  const root = tree(foot)
  const mark = foot.search(/©|&copy;|Copyright/i)
  const put = (at: number, piece: string) => html.slice(0, from) + foot.slice(0, at) + piece + foot.slice(at) + html.slice(to)
  if (mark < 0 || !root.kids.length) {
    const close = foot.lastIndexOf('</footer>')
    return put(close, `<div class="foot-beian" data-site="beian">${text}</div>`)
  }
  let own = deepest(root, mark)
  while (own.parent && /^(a|span|small|strong|em|b|i)$/.test(own.tag) && own.parent.tag !== 'footer') own = own.parent
  const row = own.parent
  const tag = own.tag === 'footer' || own.tag === '#root' ? 'div' : own.tag
  if (row && row.tag !== '#root' && row.kids.length <= 4 && row.kids.indexOf(own) <= 1) {
    const side = row.kids[row.kids.length - 1]
    if (side !== own && side.end > side.openEnd && !/<a\b/i.test(foot.slice(side.openEnd, side.end))) {
      const closeAt = foot.lastIndexOf('</', side.end)
      const next = withBeianAttr(foot.slice(side.start, side.openEnd)) + text + foot.slice(closeAt, side.end)
      return html.slice(0, from) + foot.slice(0, side.start) + next + foot.slice(side.end) + html.slice(to)
    }
  }
  if (own.end < 0 || own.tag === 'footer' || own.tag === '#root') {
    const close = foot.lastIndexOf('</footer>')
    return put(close, `<div class="foot-beian" data-site="beian">${text}</div>`)
  }
  return put(own.end, `<${tag} data-site="beian">${text}</${tag}>`)
}
