/** 原型结构标记：data-block 板块、data-item 列表项、data-column 属于某栏目、data-site 站点设置。 */

type Node = { tag: string; attrs: string; children: Node[]; text: string; parent: Node | null; start: number; end: number }

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'])
const INLINE = new Set(['strong', 'b', 'em', 'i', 'span', 'small', 'sup', 'sub', 'u', 'mark', 'br', 'code', 'abbr', 'font', 'time', 'a'])
const BLOCKISH = /^(div|p|h[1-6]|ul|ol|li|section|article|figure|img|dl|table|blockquote|header|footer)$/
const LIST_TAGS = new Set(['li', 'article', 'div', 'a', 'figure', 'details', 'dl', 'tr', 'blockquote', 'section'])
const SKIP_LIST_INSIDE = new Set(['form', 'nav', 'select', 'thead', 'header', 'footer'])

export const BLOCK_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const SITE_KEY = /^[a-z][a-z0-9]*(?:[_-][a-z0-9]+)*$/

function decode(text: string): string {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

function parse(html: string): Node {
  const root: Node = { tag: '#root', attrs: '', children: [], text: '', parent: null, start: 0, end: -1 }
  const blank = (part: string) => part.replace(/[^\n]/g, ' ')
  const src = String(html || '')
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/<(head|script|style|svg|template)\b[\s\S]*?<\/\1>/gi, blank)
    .replace(/<![^>]*>/g, blank)
    .replace(/\{[^{}]*\}/g, blank)
  let cur = root
  const re = /<(\/?)([a-zA-Z][\w:-]*)\b([^>]*)>|([^<]+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(src))) {
    if (m[4] !== undefined) {
      cur.children.push({ tag: '#text', attrs: '', children: [], text: decode(m[4]), parent: cur, start: m.index, end: re.lastIndex })
      continue
    }
    const tag = m[2].toLowerCase()
    if (m[1]) {
      let at: Node | null = cur
      while (at && at.tag !== tag) at = at.parent
      if (at) at.end = re.lastIndex
      if (at?.parent) cur = at.parent
      continue
    }
    const node: Node = { tag, attrs: m[3] || '', children: [], text: '', parent: cur, start: m.index, end: -1 }
    cur.children.push(node)
    if (!VOID.has(tag) && !/\/\s*$/.test(node.attrs)) cur = node
    else node.end = re.lastIndex
  }
  return root
}

function attr(node: Node, name: string): string | null {
  const re = new RegExp(`(?:^|\\s)${name}(?:\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+)))?(?=[\\s/>]|$)`, 'i')
  const m = re.exec(node.attrs)
  if (!m) return null
  return (m[1] ?? m[2] ?? m[3] ?? '').trim()
}

function elements(node: Node): Node[] {
  return node.children.filter((child) => child.tag !== '#text')
}

function textAll(node: Node): string {
  if (node.tag === '#text') return node.text
  return node.children.map(textAll).join(node.tag === 'br' ? ' ' : '')
}

function clean(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function hasText(node: Node): boolean {
  return /[\p{L}\p{N}]/u.test(textAll(node))
}

function sig(node: Node): string {
  const cls = (attr(node, 'class') || '').split(/\s+/).filter(Boolean)[0] || ''
  return `${node.tag}.${cls}`
}

function inShell(node: Node): boolean {
  for (let at: Node | null = node; at; at = at.parent) if (at.tag === 'header' || at.tag === 'footer') return true
  return false
}

function walk(node: Node, visit: (node: Node) => boolean | void): void {
  for (const child of elements(node)) if (visit(child) !== false) walk(child, visit)
}

export function hasMarks(html: string): boolean {
  return /\sdata-block\s*=/i.test(String(html || ''))
}

/** 连续重复、带文字的同类元素（列表项候选）。 */
function repeatGroups(scope: Node): Node[][] {
  const out: Node[][] = []
  const visit = (parent: Node) => {
    if (SKIP_LIST_INSIDE.has(parent.tag)) return
    const kids = elements(parent)
    for (let i = 0; i < kids.length; ) {
      let j = i
      while (j + 1 < kids.length && sig(kids[j + 1]) === sig(kids[i])) j += 1
      const group = kids.slice(i, j + 1)
      const tag = kids[i].tag
      const blocky = tag !== 'a' || group.every((row) => elements(row).some((child) => BLOCKISH.test(child.tag)))
      if (group.length >= 2 && LIST_TAGS.has(tag) && blocky && group.every(hasText)) out.push(group)
      i = j + 1
    }
    for (const kid of kids) visit(kid)
  }
  visit(scope)
  return out
}

function topBlocks(root: Node): { node: Node; name: string }[] {
  const out: { node: Node; name: string }[] = []
  walk(root, (node) => {
    if (node.tag === 'header' || node.tag === 'footer') return false
    const name = attr(node, 'data-block')
    if (name !== null) {
      out.push({ node, name })
      return false
    }
    if (node.tag === 'section') {
      out.push({ node, name: '' })
      return false
    }
  })
  return out
}

/** 标记写得对不对。pageFiles：已确认页面的英文文件名（不带 .html），为空时不查 data-column 的值。 */
export function markProblems(html: string, pageName: string, pageFiles: string[] = []): string[] {
  const root = parse(html)
  const out: string[] = []
  const blocks = topBlocks(root)
  if (!blocks.some((row) => row.name)) return ['页面正文没有 data-block 板块标记']
  const seen = new Set<string>()
  for (const { node, name } of blocks) {
    if (!name) {
      out.push(`有一个 <section> 没写 data-block（开头文字：${clean(textAll(node)).slice(0, 16) || '无'}）`)
      continue
    }
    if (!BLOCK_NAME.test(name)) out.push(`data-block="${name}" 要用小写英文和连字符`)
    else if (seen.has(name)) out.push(`data-block="${name}" 在这一页重复了`)
    seen.add(name)
  }
  if (pageName.trim() === '首页' && blocks[0]?.name !== 'hero') out.push('首页第一个板块要写 data-block="hero"')
  walk(root, (node) => {
    if (inShell(node)) return false
    const nested = attr(node, 'data-block') !== null && blocks.every((row) => row.node !== node)
    if (nested) out.push(`data-block="${attr(node, 'data-block')}" 不能套在另一个板块里`)
    const column = attr(node, 'data-column')
    if (column !== null) {
      if (!BLOCK_NAME.test(column) || column === 'index') out.push(`data-column="${column}" 要写栏目页的英文文件名（不带 .html）`)
      else if (pageFiles.length && !pageFiles.includes(column)) out.push(`data-column="${column}" 不是已确认页面的文件名（可用：${pageFiles.join('、')}）`)
    }
    const site = attr(node, 'data-site')
    if (site !== null && !SITE_KEY.test(site)) out.push(`data-site="${site}" 要用小写英文键名`)
  })
  for (const { node, name } of blocks) {
    for (const group of repeatGroups(node)) {
      if (group.every((row) => attr(row, 'data-item') !== null || attr(row, 'data-site') !== null)) continue
      out.push(`板块 ${name || '（未命名）'} 里有 ${group.length} 个连续重复的 <${sig(group[0]).replace(/\.$/, '')}>，每一项都要加 data-item`)
    }
  }
  return [...new Set(out)].slice(0, 8)
}

const CONTROL_TAG = /<(?:button|input|select|option|textarea)\b[^>]*>|<[a-z][\w-]*\b[^>]*\srole=["']tab["'][^>]*>/gi

/** 筛选、排序、分页、标签切换这类按钮不是列表项，去掉上面的 data-item。 */
export function dropControlItems(html: string): string {
  return html.replace(CONTROL_TAG, (tag) => tag.replace(/\sdata-item(?![\w-])(?:=["'][^"']*["'])?/i, ''))
}

/** 连续重复的同类条目由程序补 data-item，不让模型为这个重画。没有板块标记的旧原型不动。 */
export function fillItems(html: string): string {
  const raw = String(html || '')
  if (!hasMarks(raw) || raw.includes('data-jzk=')) return raw
  const src = dropControlItems(raw)
  let n = 0
  const tagged = src.replace(/<([a-zA-Z][\w:-]*)(?=[\s/>])/g, (all) => `${all} data-jzk="${n++}"`)
  const pick = new Set<string>()
  for (const { node } of topBlocks(parse(tagged))) {
    for (const group of repeatGroups(node)) {
      for (const row of group) {
        if (attr(row, 'data-item') !== null || attr(row, 'data-site') !== null) continue
        const id = attr(row, 'data-jzk')
        if (id) pick.add(id)
      }
    }
  }
  return tagged.replace(/ data-jzk="(\d+)"/g, (_, id: string) => (pick.has(id) ? ' data-item' : ''))
}

export type BlockSpan = { index: number; name: string; start: number; end: number; text: string }

/** 正文顶层板块在原文里的位置。end 为 -1 表示没找到结束标签。 */
export function blockSpans(html: string): BlockSpan[] {
  return topBlocks(parse(html)).map(({ node, name }, index) => ({
    index,
    name,
    start: node.start,
    end: node.end,
    text: clean(textAll(node)).slice(0, 80)
  }))
}

function finalNames(blocks: { name: string }[], pageName: string, given: Map<number, string>): string[] {
  const names = blocks.map((row, i) => given.get(i) ?? row.name)
  if (pageName.trim() === '首页' && names.length) {
    for (let i = 1; i < names.length; i += 1) if (names[i] === 'hero' && !given.has(i)) names[i] = ''
    names[0] = 'hero'
  }
  const seen = new Set<string>()
  return names.map((name) => {
    if (!BLOCK_NAME.test(name)) return name
    let next = name
    for (let k = 2; seen.has(next); k += 1) next = `${name}-${k}`
    seen.add(next)
    return next
  })
}

/** 哪几块要模型起板块名：没写、写得不合格。首页第一块、重名由程序处理。 */
export function blocksToName(html: string, pageName: string): number[] {
  const blocks = topBlocks(parse(html))
  return finalNames(blocks, pageName, new Map())
    .map((name, i) => (BLOCK_NAME.test(name) ? -1 : i))
    .filter((i) => i >= 0)
}

function editOpenTag(html: string, start: number, name: string | null): string {
  const close = html.indexOf('>', start)
  if (close < 0) return html
  const tag = html.slice(start, close + 1)
  let next = tag.replace(/\sdata-block(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/i, '')
  if (name) next = next.replace(/^<[a-zA-Z][\w:-]*/, (open) => `${open} data-block="${name}"`)
  return html.slice(0, start) + next + html.slice(close + 1)
}

/** 程序补板块名：given 是模型起的名字（按板块序号）；首页第一块写 hero，重名加序号，板块里套的 data-block 去掉。 */
export function fixBlockNames(html: string, pageName: string, given: Map<number, string> = new Map()): string {
  const root = parse(html)
  const blocks = topBlocks(root)
  if (!blocks.some((row) => row.name) && !given.size) return html
  const names = finalNames(blocks, pageName, given)
  const edits: { start: number; name: string | null }[] = []
  blocks.forEach((row, i) => {
    if (names[i] !== row.name && BLOCK_NAME.test(names[i])) edits.push({ start: row.node.start, name: names[i] })
  })
  walk(root, (node) => {
    if (inShell(node)) return false
    if (attr(node, 'data-block') !== null && blocks.every((row) => row.node !== node)) edits.push({ start: node.start, name: null })
  })
  let out = html
  for (const edit of edits.sort((a, b) => b.start - a.start)) out = editOpenTag(out, edit.start, edit.name)
  return out
}

/** data-column、data-site 写错在哪一块。index 是板块序号。 */
export function markIssuesByBlock(html: string, pageFiles: string[] = []): { index: number; reasons: string[] }[] {
  const out: { index: number; reasons: string[] }[] = []
  topBlocks(parse(html)).forEach(({ node }, index) => {
    const reasons: string[] = []
    const check = (row: Node) => {
      const column = attr(row, 'data-column')
      if (column !== null) {
        if (!BLOCK_NAME.test(column) || column === 'index') reasons.push(`data-column="${column}" 要写栏目页的英文文件名（不带 .html）`)
        else if (pageFiles.length && !pageFiles.includes(column)) reasons.push(`data-column="${column}" 不是已确认页面的文件名（可用：${pageFiles.join('、')}）`)
      }
      const site = attr(row, 'data-site')
      if (site !== null && !SITE_KEY.test(site)) reasons.push(`data-site="${site}" 要用小写英文键名`)
    }
    check(node)
    walk(node, (row) => {
      check(row)
    })
    if (reasons.length) out.push({ index, reasons: [...new Set(reasons)] })
  })
  return out
}

export type MarkSegment = { text: string; block: string; item?: number; column?: string; site?: string }

/** 按标记把正文切成一段段文字，每段带上板块、第几条、栏目、站点键名。header、footer 不算。 */
export function markSegments(html: string): MarkSegment[] {
  const root = parse(html)
  const out: MarkSegment[] = []
  type Ctx = { block: string; item?: number; column?: string; site?: string }
  const push = (raw: string, ctx: Ctx) => {
    const text = clean(raw)
    if (/[\p{L}\p{N}]/u.test(text)) out.push({ text, ...ctx })
  }
  const visit = (node: Node, ctx: Ctx) => {
    let buf = ''
    const flush = () => {
      push(buf, ctx)
      buf = ''
    }
    for (const child of node.children) {
      if (child.tag === '#text') {
        buf += child.text
        continue
      }
      if (child.tag === 'header' || child.tag === 'footer') continue
      const marked = ['data-block', 'data-item', 'data-column', 'data-site'].some((name) => attr(child, name) !== null)
      const inline = INLINE.has(child.tag) && !elements(child).some((kid) => BLOCKISH.test(kid.tag))
      if (inline && !marked) {
        buf += ` ${textAll(child)} `
        for (const name of ['alt', 'placeholder', 'title', 'value']) {
          const value = attr(child, name)
          if (value) push(value, ctx)
        }
        continue
      }
      flush()
      const next: Ctx = { ...ctx }
      const block = attr(child, 'data-block')
      if (block) next.block = block
      const column = attr(child, 'data-column')
      if (column) next.column = column
      const site = attr(child, 'data-site')
      if (site) next.site = site
      // 条目里再套的 data-item（卡片里的特点列表等）仍算外层这一条
      if (attr(child, 'data-item') !== null && ctx.item === undefined) {
        const parent = child.parent ? elements(child.parent) : []
        next.item = parent.slice(0, parent.indexOf(child) + 1).filter((row) => attr(row, 'data-item') !== null).length
      }
      for (const name of ['alt', 'placeholder', 'title', 'value']) {
        const value = attr(child, name)
        if (value) push(value, next)
      }
      visit(child, next)
    }
    flush()
  }
  visit(root, { block: 'main' })
  return out
}

const FORM_WISH = /留言|表单|预约|报名|询价|申请试用|试用申请|反馈|提交需求/

/** 明确要的里面，要画成真表单的那几条 */
export function formWishes(must: string[]): string[] {
  return must.filter((item) => FORM_WISH.test(item))
}

/** 有没有真的表单：有提交按钮，至少一个多行输入框，或者至少两个填写项 */
export function hasRealForm(html: string): boolean {
  for (const hit of html.matchAll(/<form\b[\s\S]*?<\/form>/gi)) {
    const body = hit[0]
    const inputs = [...body.matchAll(/<input\b[^>]*>/gi)].map((m) => m[0])
    const fields = inputs.filter((tag) => !/type\s*=\s*["']?(hidden|submit|button|search|checkbox|radio|reset|image)\b/i.test(tag)).length
    const areas = (body.match(/<textarea\b/gi) || []).length
    const selects = (body.match(/<select\b/gi) || []).length
    const submit = /<button\b(?![^>]*type\s*=\s*["']?(button|reset)\b)[^>]*>/i.test(body) || inputs.some((tag) => /type\s*=\s*["']?submit\b/i.test(tag))
    if (submit && (areas > 0 || fields + selects >= 2)) return true
  }
  return false
}
