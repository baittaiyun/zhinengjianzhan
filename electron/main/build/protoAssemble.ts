import type { NeedPanelState, ProtoKit } from '../agent/buildSession'
import { markNavCurrent } from '../../../src/utils/protoNav'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** 程序拼装整页：kit 的头/尾/css + 本页 sections。内容打开就要看得见，不注入进场脚本。 */
export function assemblePage(kit: ProtoKit, page: { name: string; file: string }, sectionsHtml: string, panel: NeedPanelState): string {
  const mapRow = kit.siteMap.find((row) => row.name === page.name)
  const navFile = mapRow?.navFile || page.file
  const header = markNavCurrent(kit.header, navFile)
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(page.name)} - ${esc(panel.brand)}</title><style data-jz-kit>${kit.css}</style></head><body>${header}<main>${sectionsHtml}</main>${kit.footer}</body></html>`
}

export type BlockSpan = { start: number; end: number; name: string }

/** 顶层 <section> 的位置和 data-block 名（嵌套 section 不算） */
export function blockSpans(html: string): BlockSpan[] {
  const spans: BlockSpan[] = []
  const re = /<section\b[^>]*>|<\/section>/gi
  const stack: { start: number; open: string }[] = []
  let hit: RegExpExecArray | null
  while ((hit = re.exec(html))) {
    if (!hit[0].startsWith('</')) {
      stack.push({ start: hit.index, open: hit[0] })
      continue
    }
    const open = stack.pop()
    if (!open || stack.length) continue
    const name = open.open.match(/\sdata-block\s*=\s*["']([^"']*)["']/i)?.[1] || ''
    spans.push({ start: open.start, end: hit.index + hit[0].length, name })
  }
  return spans
}

/** 整页里取回 <main> 内的 sections（改稿流程用） */
export function disassemble(html: string): { sections: string } {
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)
  return { sections: main ? main[1] : '' }
}

/** 某一块的完整 section HTML；没有就空串 */
export function blockHtml(sectionsHtml: string, name: string): string {
  const span = blockSpans(sectionsHtml).find((s) => s.name === name)
  return span ? sectionsHtml.slice(span.start, span.end) : ''
}

export function replaceBlock(sectionsHtml: string, name: string, newSection: string): string {
  const span = blockSpans(sectionsHtml).find((s) => s.name === name)
  if (!span) return sectionsHtml
  return sectionsHtml.slice(0, span.start) + newSection + sectionsHtml.slice(span.end)
}

/** 插在指定块后面；name 为空或没找到就排在最后 */
export function insertBlockAfter(sectionsHtml: string, name: string, newSection: string): string {
  const span = blockSpans(sectionsHtml).find((s) => s.name === name)
  if (!span) return sectionsHtml + newSection
  return sectionsHtml.slice(0, span.end) + newSection + sectionsHtml.slice(span.end)
}

/** 取第一个 <tag>…</tag>（同标签嵌套按深度配对），没有就空串 */
export function extractTag(html: string, tag: string): string {
  const open = new RegExp(`<${tag}\\b[^>]*>`, 'i').exec(html)
  if (!open) return ''
  const re = new RegExp(`<${tag}\\b[^>]*>|</${tag}>`, 'gi')
  re.lastIndex = open.index
  let depth = 0
  let hit: RegExpExecArray | null
  while ((hit = re.exec(html))) {
    if (!hit[0].startsWith('</')) {
      depth += 1
      continue
    }
    depth -= 1
    if (!depth) return html.slice(open.index, hit.index + hit[0].length)
  }
  return ''
}
