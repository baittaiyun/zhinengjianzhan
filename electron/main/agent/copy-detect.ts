/** 原型 / 前台模板里的写死中文检测。write-guard 与开发盘点共用这一份。 */

/** 文章循环之前的那段，当作页面首屏（版式不限）。 */
export function leadingScreen(html: string): string {
  const cut = html.search(/\{volist\b|\{foreach\b/i)
  return cut > 0 ? html.slice(0, cut) : html
}

/**
 * 抽出首屏里写死的中文。
 * 先剥模板表达式再判属性值，避免 title="{:__('产品中心')}" 被误杀；
 * title="产品中心" 这种真写死仍要拦。
 */
export function hardcodedChinese(html: string): string {
  let s = leadingScreen(html)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/\{php\}[\s\S]*?\{\/php\}/gi, '')
  s = s.replace(/\{[^{}]*\}/g, '')
  const attrs: string[] = []
  const attrRe = /\b(?:placeholder|alt|title|value)\s*=\s*(['"])([\s\S]*?)\1/gi
  let matched: RegExpExecArray | null
  while ((matched = attrRe.exec(s))) attrs.push(matched[2])
  s = s.replace(/<[^>]+>/g, '\n')
  const hit = `${s}\n${attrs.join('\n')}`.replace(/首页|上一篇|下一篇|返回列表|没有了|当前位置/g, ' ').match(/[\u4e00-\u9fff]{2,}/)
  return hit ? hit[0] : ''
}

/** 从整页（不限首屏）抽出所有写死中文片段，供开发盘点核对归属。 */
export function listHardcodedChinese(html: string): string[] {
  let s = String(html || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/\{php\}[\s\S]*?\{\/php\}/gi, '')
  s = s.replace(/\{[^{}]*\}/g, '')
  const attrs: string[] = []
  const attrRe = /\b(?:placeholder|alt|title|value)\s*=\s*(['"])([\s\S]*?)\1/gi
  let matched: RegExpExecArray | null
  while ((matched = attrRe.exec(s))) attrs.push(matched[2])
  s = s.replace(/<[^>]+>/g, '\n')
  const blob = `${s}\n${attrs.join('\n')}`
  const out: string[] = []
  const re = /[\u4e00-\u9fff]{2,}/g
  let hit: RegExpExecArray | null
  while ((hit = re.exec(blob))) {
    const word = hit[0].trim()
    if (word && !out.includes(word)) out.push(word)
  }
  return out
}

function cleanHtml(html: string): string {
  return String(html || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    .replace(/\{php\}[\s\S]*?\{\/php\}/gi, '')
    .replace(/\{[^{}]*\}/g, '')
}

function decodeText(text: string): string {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

/** 页面公共头尾（header、footer、导航）和正文分开；面包屑留在正文。 */
export function splitSharedChrome(html: string): { shared: string; body: string } {
  const parts: string[] = []
  const take = (match: string) => {
    parts.push(match)
    return ''
  }
  const body = String(html || '')
    .replace(/<(header|footer)\b[\s\S]*?<\/\1>/gi, take)
    .replace(/<nav\b(?![^>]*breadcrumb)[\s\S]*?<\/nav>/gi, take)
  return { shared: parts.join('\n'), body }
}

const INLINE_TAGS = /<\/?(?:strong|b|em|i|span|small|sup|sub|u|mark|br|code|abbr|font)\b[^>]*>/gi

/** 整段取页面上写死的文字：行内标签并进所在的那一段，英文和数字保留。 */
export function listPageTexts(html: string): string[] {
  const s = cleanHtml(html)
  const out: string[] = []
  const push = (raw: string) => {
    const text = decodeText(raw)
    if (/[\u4e00-\u9fff]/.test(text) && !out.includes(text)) out.push(text)
  }
  const attrRe = /\b(?:placeholder|alt|title|value)\s*=\s*(['"])([\s\S]*?)\1/gi
  let matched: RegExpExecArray | null
  for (const line of s.replace(/\s+/g, ' ').replace(INLINE_TAGS, '').replace(/<[^>]+>/g, '\n').split('\n')) push(line)
  while ((matched = attrRe.exec(s))) push(matched[2])
  return out
}

/** 同一个 class 出现两次以上的元素，当作列表的一项，给盘点提示。 */
export function repeatedBlocks(html: string): string[] {
  const counts = new Map<string, number>()
  const re = /<(div|li|article|section|details|a|tr|dl|figure)\b[^>]*\bclass\s*=\s*["']([^"']+)["']/gi
  let hit: RegExpExecArray | null
  while ((hit = re.exec(cleanHtml(html)))) {
    const key = `${hit[1].toLowerCase()}.${hit[2].trim().split(/\s+/)[0]}`
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  return [...counts.entries()].filter(([, n]) => n >= 2).map(([key, n]) => `${key} ×${n}`).slice(0, 30)
}

/** 整页结构提纲：去掉样式和属性，只留标签名、第一个 class 和文字。 */
export function outlineHtml(html: string, max = 14000): string {
  const s = cleanHtml(html)
    .replace(INLINE_TAGS, '')
    .replace(/<(\w+)\b([^>]*)>/g, (_m, tag: string, attrs: string) => {
      const cls = /\bclass\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1].trim().split(/\s+/)[0]
      const alt = /\b(?:alt|placeholder)\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1]
      return `<${tag}${cls ? `.${cls}` : ''}${alt ? ` "${alt}"` : ''}>`
    })
    .replace(/\s+/g, ' ')
    .replace(/> </g, '><')
  return s.length > max ? `${s.slice(0, max)} …（后面省略）` : s
}
