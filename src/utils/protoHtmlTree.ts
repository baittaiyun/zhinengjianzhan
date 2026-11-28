export type HtmlElement = {
  name: string
  attrs: string
  start: number
  openEnd: number
  closeStart: number
  closeEnd: number
  closed: boolean
  parent: HtmlElement | null
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])

export function htmlElements(html: string): HtmlElement[] {
  const all: HtmlElement[] = []
  const stack: HtmlElement[] = []
  const re = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    if (!m[2]) continue
    const name = m[2].toLowerCase()
    if (m[1]) {
      const i = stack.map((el) => el.name).lastIndexOf(name)
      if (i < 0) continue
      stack[i].closeStart = m.index
      stack[i].closeEnd = re.lastIndex
      stack[i].closed = true
      stack.length = i
      continue
    }
    const selfClose = m[3].trimEnd().endsWith('/') || VOID.has(name)
    const el: HtmlElement = { name, attrs: m[3], start: m.index, openEnd: re.lastIndex, closeStart: re.lastIndex, closeEnd: re.lastIndex, closed: selfClose, parent: stack[stack.length - 1] || null }
    all.push(el)
    if (/^(script|style|textarea|title)$/.test(name)) {
      const end = new RegExp(`</${name}\\s*>`, 'gi')
      end.lastIndex = re.lastIndex
      const close = end.exec(html)
      if (close) {
        el.closeStart = close.index
        el.closeEnd = end.lastIndex
        el.closed = true
      }
      re.lastIndex = close ? end.lastIndex : html.length
    } else if (!selfClose) stack.push(el)
  }
  return all
}

export function htmlAttr(el: HtmlElement, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = new RegExp(`(?:^|\\s)${escaped}(?:\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+)))?(?=\\s|$)`, 'i').exec(el.attrs)
  return m ? m[1] ?? m[2] ?? m[3] ?? '' : undefined
}

export function htmlClass(el: HtmlElement, name: string): boolean {
  return (htmlAttr(el, 'class') || '').split(/\s+/).includes(name)
}

export function insideHtml(el: HtmlElement, match: (parent: HtmlElement) => boolean): boolean {
  for (let p = el.parent; p; p = p.parent) if (match(p)) return true
  return false
}
